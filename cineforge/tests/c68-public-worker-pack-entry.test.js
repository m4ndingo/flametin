import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Worker as NodeWorker} from 'node:worker_threads';
import {registerHooks} from 'node:module';
import {createHash} from 'node:crypto';
import {WebGpuRenderer} from '../src/webgpu-renderer.js';
import {applyProjectParameters,updateProjectParameter,parameterSettingsKey} from '../src/project-parameters.js';

const html=fs.readFileSync(new URL('../gpu.html',import.meta.url),'utf8');
const bridge=new URL('data:text/javascript,'+encodeURIComponent(`import {parentPort,workerData} from 'node:worker_threads'; globalThis.addEventListener=(kind,fn)=>{if(kind==='message')parentPort.on('message',data=>fn({data}));};globalThis.postMessage=(value,transfer)=>parentPort.postMessage(value,transfer);await import(workerData.entry);`));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const waitFor=async(fn,label)=>{for(let i=0;i<6000;i++){if(fn())return;await delay(5);}throw Error('timed out '+label);};
class Elem{
 constructor(id){this.id=id;this.value='';this.attrs={};this.children=[];this.dataset={};this.events={};this.style={setProperty(){}};this.classList={add(){},toggle(){}};this.hidden=false;this.checked=false;this.textContent='';}
 append(...e){this.children.push(...e)} addEventListener(name,fn){this.events[name]=fn} click(){return this.events.click?.({target:this})} removeEventListener(){} setAttribute(k,v){this.attrs[k]=String(v)} removeAttribute(k){delete this.attrs[k]} querySelector(){return new Elem()} pause(){} load(){} getContext(){throw Error('Unexpected raw graphics context');} getBoundingClientRect(){return {left:0,width:426,height:240}} focus(){} async decode(){}
}
function digest(value){
 const h=createHash('sha256');
 const walk=x=>{
  if(ArrayBuffer.isView(x)){h.update(x.constructor.name+'|'+x.length+'|');h.update(Buffer.from(x.buffer,x.byteOffset,x.byteLength));return;}
  if(x===null||typeof x!=='object'){h.update(typeof x+':'+String(x)+';');return;}
  h.update(Array.isArray(x)?'[':'{');
  for(const k of Object.keys(x).sort()){h.update(k+':');walk(x[k]);}
  h.update(Array.isArray(x)?']':'}');
 };
 walk(value);return h.digest('hex');
}


const bytes=data=>new Uint8Array(data.buffer,data.byteOffset,data.byteLength);
const noop=()=>{};
function mockGpu(traversal='compat',mobile='balanced',options={}){
 globalThis.GPUTextureUsage={COPY_DST:2,RENDER_ATTACHMENT:16,COPY_SRC:1};
 globalThis.GPUBufferUsage={STORAGE:128,COPY_DST:8,COPY_SRC:4,UNIFORM:64,MAP_READ:1};
 globalThis.GPUMapMode={READ:1};
 const buffers=[],writes=[],statuses=[],scopes=[];let dispatches=0,statusHook=null,allocationHook=null,lose;
 const pass=()=>({setPipeline:noop,setBindGroup:noop,dispatchWorkgroups(){dispatches++;},setScissorRect:noop,draw:noop,end:noop});
 const device={limits:{maxBufferSize:2**28,maxStorageBufferBindingSize:2**27,maxTextureDimension2D:4096,maxComputeWorkgroupsPerDimension:65535},lost:new Promise(resolve=>{lose=resolve;}),
   queue:{writeBuffer(b,offset,data){b.data.set(bytes(data),offset);writes.push({label:b.label,offset,dataBytes:data.byteLength});},submit:noop,async onSubmittedWorkDone(){}},
   createBuffer(d){const b={...d,data:new Uint8Array(d.size),destroy(){this.destroyed=true;},async mapAsync(){},getMappedRange(){return this.data.buffer;},unmap:noop};buffers.push(b);allocationHook?.(b);return b;},
   createTexture(){return {createView(){return {};},destroy:noop};},createBindGroup(){return {};},
   createCommandEncoder(){return {beginComputePass:pass,beginRenderPass:pass,copyTextureToTexture:noop,copyBufferToBuffer(src,from,dst,to,size){dst.data.set(src.data.subarray(from,from+size),to);},finish(){return {};}};},
   pushErrorScope(f){scopes.push(f);},async popErrorScope(){assert(scopes.pop());return null;},destroy:noop};
 const context={configure:noop,unconfigure:noop,getCurrentTexture(){return {};}};
 const r=new WebGpuRenderer({width:64,height:32},{info:{}},device,context,'rgba8unorm',event=>{statuses.push(event.state);statusHook?.(event);options.onStatus?.(event);},traversal,mobile,options);
 r.tracePipeline=r.presentPipeline={getBindGroupLayout(){return {};}};
 return {r,device,buffers,writes,statuses,scopes,setStatusHook:f=>{statusHook=f;},setAllocationHook:f=>{allocationHook=f;},lose:()=>lose({reason:'destroyed',message:'test device lost'}),dispatches:()=>dispatches,read:label=>buffers.findLast(b=>b.label===label)};
}

test('C68 actual Mi GPU entry using real selected Worker and real renderer / synthetic GPU', {timeout:180000}, async()=>{
 let onPost=null,config={};
 let elems,el,winEvents;
 const frames=[],previews=[],workers=[],requests=[],mainImports=[],captures=[],renders=[],events=[];
 const oldWorker=globalThis.Worker;
 class BrowserWorker{
  constructor(url,opts){
   assert.equal(opts.type,'module');
   this.thread=new NodeWorker(bridge,{workerData:{entry:url.href}});this.terminated=false;workers.push(this);
  }
  addEventListener(kind,fn){this.thread.on(kind,kind==='message'?data=>fn({data}):error=>fn({message:error?.message,preventDefault(){}}));}
  postMessage(data,transfer){requests.push({worker:workers.indexOf(this),...data});this.thread.postMessage(data,transfer);onPost?.(data,this);}
  terminate(){this.terminated=true;return this.thread.terminate();}
 }
 const callbacks=new Map();let serial=0,creates=0,enforceGpu=true;
 const setup=query=>{
  elems=new Map();el=id=>{if(!elems.has(id))elems.set(id,new Elem(id));return elems.get(id);};
  for(const m of html.matchAll(/\bid="([^"]+)"/g))el(m[1]);
  for(const m of html.matchAll(/<select\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){const match=m[2].match(/<option\b[^>]*value="([^"]+)"[^>]*selected/)||m[2].match(/<option\b[^>]*value="([^"]+)"/);if(match)el(m[1]).value=match[1];}
  winEvents={};globalThis.location={search:query,href:'https://example.test/gpu.html'+query};
  globalThis.document={body:new Elem(),getElementById:id=>{const x=elems.get(id);assert.ok(x,'missing HTML id '+id);return x},querySelector:()=>new Elem(),addEventListener(){},createElement:()=>new Elem()};
  globalThis.window={addEventListener(k,f){winEvents[k]=f;}};globalThis.cancelAnimationFrame=id=>callbacks.delete(id);globalThis.requestAnimationFrame=fn=>{callbacks.set(++serial,fn);return serial;};callbacks.clear();
  Object.defineProperty(globalThis,'navigator',{value:{gpu:{}},configurable:true});
 };
 const paint=()=>{const q=[...callbacks.values()];callbacks.clear();for(const f of q)f();};
 globalThis.Worker=BrowserWorker;
 globalThis.__c67GpuPreview=({onStatus})=>({mode:'off',suspended:false,setMode(mode){this.mode=mode;},invalidateIntent(){},
  request(frame,meta){previews.push({frame,meta,mode:this.mode});if(this.mode==='raster')onStatus({mode:'raster',state:'frame',width:768,height:432,elapsedMs:1,comparison:!!meta.comparison,...meta});},
  suspend(){this.suspended=true;return Promise.resolve();},resume(){this.suspended=false;},dispose(){},snapshot(){return Promise.resolve(new Blob(['raster'],{type:'image/png'}));},
  async captureRasterFrame(frame,opts){captures.push({frame,opts});return {blob:new Blob(['fresh exact raster'],{type:'image/png'}),width:768,height:432};}
 });
 const hook=registerHooks({resolve(specifier,context,next){
  if(specifier==='./live-preview.js'&&context.parentURL?.includes('/src/gpu-player.js'))return {url:'data:text/javascript,'+encodeURIComponent('export const createLivePreview=opts=>globalThis.__c67GpuPreview(opts)'),shortCircuit:true};
  if(context.parentURL?.endsWith('/src/project-catalog.js')&&specifier.startsWith('../examples/')&&!['../examples/films.js','../examples/research-catalog.js','../examples/local-projects.js'].includes(specifier))mainImports.push(specifier);
  return next(specifier,context);
 }});

 const original=WebGpuRenderer.create;
 WebGpuRenderer.create=async(_canvas,opts)=>{
   const mobile=config.stack?'auto':opts.mobileMode==='safe'?'safe':'balanced';
   const m=mockGpu(config.stack?'fast':'compat',mobile,{onStatus:opts.onStatus});
   const r=m.r;renders.push(m);creates++;
   const originalSet=r.setFrame.bind(r),originalPack=r.setOrdinaryWorkerFrame.bind(r),originalVerify=r.verifyFrame.bind(r),originalSample=r.sample.bind(r),originalPresent=r.present.bind(r);
   r.setFrame=async(frame,settings)=>{frames.push({frame,settings});return originalSet(frame,settings);};
   if(config.missingMethod)r.setOrdinaryWorkerFrame=undefined;
   else r.setOrdinaryWorkerFrame=async(client,settings)=>{events.push({kind:'set-pack',settings});return originalPack(client,settings);};
   r.verifyFrame=async()=>{events.push({kind:'verify'});const d=m.read('normal/depth guides');if(r._expectedProbe&&d){const g=new Float32Array(d.data.buffer);for(let i=0;i<r._expectedProbe.indices.length;i++)g[(r.traversal==='threaded-compat'?r.width*r.height+i:r._expectedProbe.indices[i])*4+3]=Boolean(r._expectedProbe.hits[i])!==Boolean(config.mismatch&&i===0)?1:-1;}return originalVerify();};
   r.sample=async(n,settings)=>{events.push({kind:'sample',settings});const out=await originalSample(n,settings);config.afterSample?.(r);return out;};
   r.present=async()=>{events.push({kind:'present'});return originalPresent();};
   if(config.uploadCancel)m.setAllocationHook(b=>{if(b.label==='triangles'){config.uploadCancel=false;window.cineforgeGpu.cancel();}});
   if(config.lowLimits){m.device.limits.maxStorageBufferBindingSize=10000;}
   if(config.onRenderer)config.onRenderer(m);
   return r;
 };
 const go=async(query,options={})=>{
   config=options;onPost=null;setup(query);
   await import('../src/gpu-player.js?c68-entry-'+creates+'-'+workers.length+'-'+Math.random());await waitFor(()=>window.cineforgeGpu?.state.film,'shell');
   const g=window.cineforgeGpu;el('gpu-spp-1').click();
   return g;
 };
 const base='?film=transfer&t=.3&w=64&h=32';
 const optin=base+'&rpack=worker';
 const since=(n,kind)=>requests.slice(n).filter(r=>r.kind===kind);
 const run=async(g,label,action=()=>g.startStill(false))=>{assert.equal(action(),true,label+' start');await waitFor(()=>!g.busy,label);};
 const done=(g,message)=>assert.equal(g.state.hasFrame,true,message+': '+g.state.error+' '+el('gpu-status').textContent);
 const noRaw=n=>{assert.equal(since(n,'frame').length,0);assert(since(n,'load').every(r=>r.prepareFrame===false));};
 const close=()=>winEvents.pagehide();
 try{
   let n=requests.length,g=await go(optin),raw=frames.length;
   assert.equal(workers.length,0);assert.equal(renders.length,0);assert.equal(previews.length,0);
   const p=updateProjectParameter(g.state.parameters,'exposure',1.45);g.state.parameters=p;
   await run(g,'cold combined');done(g,'cold combined');
   noRaw(n);assert.equal(since(n,'load').length,1);assert.equal(since(n,'pack-ordinary-r').length,1);assert.equal(frames.length,raw);assert.equal(previews.length,0);assert.equal(captures.length,0);assert.deepEqual(mainImports,[]);
   assert.equal(g.state.framePreparation.source,'worker-pack');assert.equal(g.state.framePreparation.receipt.parameterMode,p.mode);const r=g.renderer;
   assert.equal(r._probeFrame,null);assert.equal(r.getOrdinaryWorkerReceipt().time,.3);
   assert.equal(r.getOrdinaryWorkerReceipt().parameterKey,parameterSettingsKey(p));assert.equal(r.getOrdinaryWorkerReceipt().projectId,'transfer');assert.equal(r.getOrdinaryWorkerReceipt().moduleName,'');
   const authored=(await import('../examples/films.js')).films.find(f=>f.id==='transfer');
   const stock=mockGpu('compat','balanced');
   await stock.r.setFrame(applyProjectParameters(authored.frame(.3),p),{width:64,height:32});
   for(const label of ['triangles','BVH','materials','threaded BVH directional ropes'])assert.equal(digest(renders[0].read(label).data),digest(stock.read(label).data),label);
   assert.equal(digest(r._params.f32),digest(stock.r._params.f32));assert.equal(digest(r._params.postF32),digest(stock.r._params.postF32));assert.deepEqual(r._expectedProbe,stock.r._expectedProbe);stock.r.dispose();
   assert.equal(events.filter(x=>x.kind==='sample').every(x=>x.settings.present===false),true);assert.equal(g.state.frameVerification.maskStatus,'match');assert.equal(r.samples,1);
   console.log('PASS cold exact same-worker pack, no raw/P, exact parameter mode, synthetic verification');
   close();
   n=requests.length;g=await go(optin,{mismatch:true});const presentBefore=events.filter(e=>e.kind==='present').length;
   await run(g,'packed compact mismatch');assert.equal(g.state.hasFrame,false);assert.equal(g.state.prepared,false);assert.equal(g.state.frameVerification?.status,'unavailable');assert.equal(g.state.frameVerification.maskStatus,'mismatch');assert.equal(events.filter(e=>e.kind==='present').length,presentBefore);noRaw(n);
   config.mismatch=false;await run(g,'retry exact compact mismatch');done(g,'retry exact compact mismatch');noRaw(n);assert.equal(since(n,'pack-ordinary-r').length,2);
   console.log('PASS public packed strict compact mask mismatch cannot present and retry remains pack');close();
   n=requests.length;g=await go(optin,{stack:true});
   await run(g,'stack preflight');done(g,'stack preflight');
   assert.equal(since(n,'pack-ordinary-r').length,0);assert.equal(since(n,'frame').length,1);assert.equal(since(n,'load')[0].prepareFrame,false);assert.equal(g.state.framePreparation.source,'worker');
   console.log('PASS stack actual route raw only before pack attempt');close();
   n=requests.length;g=await go(optin,{missingMethod:true});
   await run(g,'missing method preflight');done(g,'missing method preflight');
   assert.equal(since(n,'pack-ordinary-r').length,0);assert.equal(since(n,'frame').length,1);
   console.log('PASS missing method raw before attempt');close();
   n=requests.length;g=await go(optin,{lowLimits:true});
   await run(g,'failed pack');assert.equal(g.state.hasFrame,false);assert.match(g.state.error,/storage exceeds WebGPU adapter limits|buffer/i);assert.equal(since(n,'pack-ordinary-r').length,1);noRaw(n);
   config.lowLimits=false;await run(g,'retry failed pack');done(g,'retry failed pack');
   assert.equal(since(n,'pack-ordinary-r').length,2);noRaw(n);
   console.log('PASS no fallback after failed pack, explicit retry remains worker');close();
   n=requests.length;g=await go(optin,{lowLimits:true});
   await run(g,'failed pack owner open');assert.equal(g.state.hasFrame,false);noRaw(n);
   config.lowLimits=false;await run(g,'benchmark raw on open owner',()=>g.runBenchmark());done(g,'benchmark open owner');
   assert.equal(since(n,'pack-ordinary-r').length,1);assert.equal(since(n,'load').length,1);assert.equal(since(n,'frame').length,1);assert.equal(g.state.framePreparation.source,'worker');
   console.log('PASS benchmark does not inherit failed owner packCold');close();
   n=requests.length;g=await go(optin,{uploadCancel:true});
   await run(g,'cancel during upload');assert.equal(g.state.hasFrame,false);assert.equal(g.state.prepared,false);noRaw(n);
   await run(g,'retry upload cancel');done(g,'retry upload cancel');noRaw(n);assert.equal(since(n,'pack-ordinary-r').length,2);assert.equal(since(n,'load').length,2);
   console.log('PASS cancellation in real host upload, retry reload metadata only');close();
   n=requests.length;g=await go(optin);
   onPost=(data)=>{if(data.kind==='pack-ordinary-r'){onPost=null;g.cancel();}};
   await run(g,'cancel posted pack');assert.equal(g.state.hasFrame,false);assert.equal(g.state.prepared,false);noRaw(n);
   // A benchmark must not inherit packCold/consumed nor the retry marker
   await run(g,'benchmark raw after cancel',()=>g.runBenchmark());done(g,'benchmark raw');
   assert.equal(since(n,'pack-ordinary-r').length,1);assert.equal(since(n,'load').at(-1).prepareFrame,true);
   console.log('PASS post cancellation + benchmark remains raw');close();
   n=requests.length;g=await go(optin);
   onPost=(data)=>{if(data.kind==='pack-ordinary-r'){onPost=null;g.state.parameters=updateProjectParameter(g.state.parameters,'exposure',1.55);}};
   await run(g,'stale edit');assert.equal(g.state.hasFrame,false);assert.equal(g.state.prepared,false);noRaw(n);
   await run(g,'stale edit retry');done(g,'stale edit retry');noRaw(n);assert.equal(since(n,'pack-ordinary-r').length,2);
   console.log('PASS stale edited parameters not sampled/presented, retry uses new exact selection');close();
   n=requests.length;g=await go(optin);
   onPost=(data)=>{if(data.kind==='pack-ordinary-r'){onPost=null;g.state.parameters={...g.state.parameters,mode:'B'};}};
   const preModeEvents=events.length;await run(g,'stale mode equal settings');assert.equal(g.state.hasFrame,false);assert.equal(g.state.prepared,false);
   assert.equal(events.slice(preModeEvents).filter(e=>e.kind==='sample'||e.kind==='present').length,0);noRaw(n);
   await run(g,'mode retry');done(g,'mode retry');assert.equal(g.renderer.getOrdinaryWorkerReceipt().parameterMode,'B');noRaw(n);
   console.log('PASS exact A/B mode even identical physical values');close();
   n=requests.length;g=await go(optin);
   el('gpu-spp-8').click();config.afterSample=()=>{config.afterSample=null;g.pause();};
   await run(g,'pause worker frame');assert.equal(g.state.mode,'paused');assert(g.state.prepared);assert.equal(g.renderer.samples,1);
   await run(g,'resume worker frame',()=>g.startStill(true));done(g,'resume worker frame');
   assert.equal(g.renderer.samples,8);assert.equal(since(n,'pack-ordinary-r').length,1);noRaw(n);
   console.log('PASS pause/resume same certified generation and exact spp');close();
   n=requests.length;g=await go(optin);
   onPost=(data)=>{if(data.kind==='pack-ordinary-r'){onPost=null;renders.at(-1).lose();}};
   await run(g,'device loss auto safe');done(g,'device loss auto safe');noRaw(n);
   assert.equal(g.state.retryCount,1);assert.equal(g.state.mobileModeActual,'safe');assert.equal(since(n,'load').length,2);assert.equal(since(n,'pack-ordinary-r').length,2);
   console.log('PASS balanced lost → same request and metadata-only safe retry');close();
   n=requests.length;g=await go(base);
   await run(g,'no opt-in');done(g,'no opt-in');
   assert.equal(since(n,'pack-ordinary-r').length,0);assert.equal(since(n,'load')[0].prepareFrame,true);
   console.log('PASS default unchanged');close();
   n=requests.length;g=await go(optin+'&rpack=worker');await run(g,'duplicate optin');done(g,'duplicate optin');assert.equal(since(n,'pack-ordinary-r').length,0);assert.equal(since(n,'load')[0].prepareFrame,true);close();
   console.log('PASS duplicate query rpack cannot activate');
   n=requests.length;g=await go(optin+'&worker=off');await run(g,'worker off');done(g,'worker off');assert.equal(requests.length,n);assert.equal(g.state.framePreparation.source,'main');close();
   console.log('PASS explicit worker=off retains local route');
   n=requests.length;g=await go(optin);await run(g,'benchmark first',()=>g.runBenchmark());done(g,'benchmark first');assert.equal(since(n,'pack-ordinary-r').length,0);assert.equal(since(n,'load')[0].prepareFrame,true);close();
   console.log('PASS benchmark first uses raw route, never pack');
   n=requests.length;g=await go(optin);onPost=data=>{if(data.kind==='load'){onPost=null;g.cancel();}};
   await run(g,'cancel metadata');assert.equal(g.state.hasFrame,false);assert.equal(since(n,'pack-ordinary-r').length,0);assert(workers.at(-1).terminated);await run(g,'retry cold metadata');done(g,'retry cold metadata');noRaw(n);assert.equal(since(n,'load').length,2);assert.equal(since(n,'pack-ordinary-r').length,1);close();
   console.log('PASS cold metadata cancellation terminates worker and retry is metadata-only');
   n=requests.length;g=await go(optin);
   assert.equal(g.startStill(false),true);
   await waitFor(()=>since(n,'load').length,'cold load');
   g.changeScene('kinema',2);assert.equal(g.state.film.id,'kinema');assert.equal(g.busy,false);assert.equal(since(n,'pack-ordinary-r').length,0);
   await run(g,'switched');done(g,'switched');
   assert.equal(since(n,'pack-ordinary-r').length,0);assert.equal(since(n,'load').at(-1).prepareFrame,true);
   console.log('PASS cancel/switch while cold loading, non-allowlist remains raw');close();
   for(const [id,module,t] of [['arcus','research-arcus-active.js',4]]){
     n=requests.length;g=await go('?film='+id+'&module='+module+'&t='+t+'&w=64&h=32&rpack=worker');
     await run(g,id+' actual allowed combined');done(g,id+' actual allowed combined');assert.equal(g.renderer.getOrdinaryWorkerReceipt().projectId,id);assert.equal(g.renderer.getOrdinaryWorkerReceipt().moduleName,module);assert.equal(g.renderer.getOrdinaryWorkerReceipt().time,t);noRaw(n);assert.equal(since(n,'pack-ordinary-r').length,1);assert.equal(g.state.frameVerification.maskStatus,'match');
     console.log('PASS actual '+id+' combined pack / synthetic mask, triangles '+g.renderer.info.triangleCount);close();
   }
   for(const [module,id,t] of [['extended-lighting-regression.js','extended-local-spot-center',1],['c65-finite-dry-chart.js','c65-fog-combined-on-default',2]]){
     n=requests.length;g=await go(optin);
     await g.registerProjectModule(module);g.changeScene(id,t);
     assert.equal(g.startStill(false),true);await waitFor(()=>since(n,'load').length,'protected '+id+' load');
     assert.equal(since(n,'load')[0].prepareFrame,true);assert.equal(since(n,'pack-ordinary-r').length,0);g.cancel();close();
     console.log('PASS '+id+' protected route starts stock raw load only');
   }
   n=requests.length;g=await go(optin+'&ui=0');
   assert.equal(typeof g.state.film.frame,'function');
   assert.equal(requests.length,n);assert.equal(g.state.previewMode,'raster');close();
   console.log('PASS explicit ui=0 is existing synchronous route, no worker pack');
   n=requests.length;g=await go(optin+'&guidedInspection=invalid');
   await run(g,'legacy public query remains raw');done(g,'legacy public query');assert.equal(since(n,'pack-ordinary-r').length,0);assert.equal(since(n,'load')[0].prepareFrame,true);close();
   console.log('PASS public unsupported guided transfer flag does not opt into pack');
 }finally{hook.deregister();WebGpuRenderer.create=original;for(const w of workers)if(!w.terminated)await w.terminate();if(oldWorker===undefined)delete globalThis.Worker;else globalThis.Worker=oldWorker;delete globalThis.__c67GpuPreview;}
});
