import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {Worker as NodeWorker} from 'node:worker_threads';
import {registerHooks} from 'node:module';
import {createHash} from 'node:crypto';
import {WebGpuRenderer} from '../src/webgpu-renderer.js';
import {applyProjectParameters,updateProjectParameter,parameterSettingsKey} from '../src/project-parameters.js';

const root=fileURLToPath(new URL('../',import.meta.url));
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
function mockGpu(traversal='compat',mobile='balanced',options={},Renderer=WebGpuRenderer){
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
 const r=new Renderer({width:64,height:32},{info:{}},device,context,'rgba8unorm',event=>{statuses.push(event.state);statusHook?.(event);options.onStatus?.(event);},traversal,mobile,options);
 r.tracePipeline=r.presentPipeline={getBindGroupLayout(){return {};}};
 return {r,device,buffers,writes,statuses,scopes,setStatusHook:f=>{statusHook=f;},setAllocationHook:f=>{allocationHook=f;},lose:()=>lose({reason:'destroyed',message:'test device lost'}),dispatches:()=>dispatches,read:label=>buffers.findLast(b=>b.label===label)};
}

test('C68 actual Mi GPU entry using real selected Worker and real renderer / synthetic GPU', {timeout:180000}, async t=>{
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

 const restores=[];
 function installGpu(Renderer){
 const original=Renderer.create;restores.push(()=>{Renderer.create=original;});
 Renderer.create=async(_canvas,opts)=>{
   const mobile=config.stack?'auto':opts.mobileMode==='safe'?'safe':'balanced';
   const m=mockGpu(config.stack?'fast':'compat',mobile,{onStatus:opts.onStatus},Renderer);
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
 }
 installGpu(WebGpuRenderer);
 const go=async(query,options={},checkout=root)=>{
   config=options;onPost=null;setup(query);
   const url=pathToFileURL(join(checkout,'src/gpu-player.js'));url.search='c68-entry-'+creates+'-'+workers.length+'-'+Math.random();
   await import(url);await waitFor(()=>window.cineforgeGpu?.state.film,'shell');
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

   // A real generated local registration in an isolated checkout, not a
   // shipped study or an injected catalogue mock. Use its returned Mi GPU URL.
   const dir=fs.mkdtempSync(join(tmpdir(),'cineforge-exact-local-rpack-'));
   t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
   fs.cpSync(join(root,'src'),join(dir,'src'),{recursive:true});fs.mkdirSync(join(dir,'examples'));fs.mkdirSync(join(dir,'scripts'));
   for(const name of ['package.json','index.html','gpu.html','research.html','examples/local-projects.js','scripts/register_project.mjs','scripts/local_server.mjs','scripts/serve_local.py'])fs.copyFileSync(join(root,name),join(dir,name));
   const moduleBody=`import {sphere} from '../src/geometry.js';
    const mesh=sphere(.19,24,12),color=[.45,.38,.31];
    const make=(id,kind='ordinary',meta={})=>({id,title:id,duration:4,fps:24,...meta,frame:time=>({time,
      objects:Array.from({length:64},(_,i)=>({mesh,position:[(i%8-3.5)*.49,(Math.floor(i/8)-3.5)*.49,((i%3)-1)*.07+time*.02],rotation:[time*.03,0,0],scale:[1,1,1],castShadow:true,material:{kind:'default',color,roughness:.7,metallic:0,grain:0}})),
      camera:{eye:[0,0,6],target:[0,0,0],fov:48},sun:{direction:[1,1,1],color:[1,1,1],intensity:1},
      environment:{skyTop:[.1,.2,.3],skyHorizon:[.2,.3,.4],fogColor:[0,0,0],fogDensity:0,ambient:.2,volumetricFog:kind==='shaft'||kind==='later'&&time>1},
      lights:kind==='extended'?Array.from({length:9},(_,i)=>({position:[i,1,1],color:[1,1,1],intensity:.3})):[]})});
    export const films=[make('local-rpack-ordinary'),make('local-rpack-advertised','shaft',{hasVolumetricFog:true}),make('local-rpack-later','later'),make('local-rpack-extended','extended'),make('local-rpack-spot-meta','ordinary',{hasSpotLight:true})];`;
   fs.writeFileSync(join(dir,'examples/ordinary-local.js'),moduleBody);
   fs.writeFileSync(join(dir,'examples/runtime-only.js'),moduleBody.slice(0,moduleBody.indexOf('export const films='))+"export const film=make('runtime-only');");
   fs.writeFileSync(join(dir,'examples/films.js'),moduleBody.slice(0,moduleBody.indexOf('export const films='))+"export const films=[make('alta')];");
   fs.writeFileSync(join(dir,'examples/research-catalog.js'),'export const researchEntries=[];');
   const registration=spawnSync(process.execPath,['scripts/register_project.mjs','--module','ordinary-local.js','--time','.25','--port','18771','--json'],{cwd:dir,encoding:'utf8',timeout:120000});
   assert.equal(registration.status,0,registration.stderr);const localReceipt=JSON.parse(registration.stdout);
   t.after(()=>{try{process.kill(localReceipt.server.pid);}catch(error){if(error.code!=='ESRCH')throw error;}});
   assert.equal(localReceipt.visualApproval,false);assert.equal(localReceipt.entries.length,5);assert.ok(localReceipt.checks.length>=5);assert(localReceipt.checks.every(c=>c.bytes>0&&/^[a-f0-9]{64}$/.test(c.sha256)));
   const localLink=(id,append='')=>{const url=new URL(localReceipt.entries.find(e=>e.id===id).links.gpu);return url.search+'&w=64&h=32'+append;};
   const localId='local-rpack-ordinary',localUrl=localLink(localId),localOptin=localLink(localId,'&rpack=worker');
   const {WebGpuRenderer:LocalRenderer}=await import(pathToFileURL(join(dir,'src/webgpu-renderer.js')));installGpu(LocalRenderer);
   const localImports=mainImports.length;
   n=requests.length;const localCreates=creates,wr=workers.length;g=await go(localOptin,{},dir);
   assert.equal(creates,localCreates);assert.equal(workers.length,wr);assert.equal(typeof g.state.film.frame,'undefined');assert.equal(g.state.time,.25);
   const pLocal=updateProjectParameter(g.state.parameters,'exposure',1.45);g.state.parameters=pLocal;
   await run(g,'registered local exact pack');done(g,'registered local exact pack');noRaw(n);assert.equal(since(n,'load').length,1);assert.equal(since(n,'pack-ordinary-r').length,1);assert.equal(mainImports.length,localImports);
   assert.equal(g.state.framePreparation.source,'worker-pack');assert.match(el('gpu-perf-details-text').textContent,/Escena\/BVH Worker/);const actualLocal=renders.at(-1),localR=g.renderer,localRReceipt=localR.getOrdinaryWorkerReceipt();
   assert.equal(localRReceipt.projectId,localId);assert.equal(localRReceipt.moduleName,'ordinary-local.js');assert.equal(localRReceipt.time,.25);assert.equal(localRReceipt.parameterMode,'B');assert.equal(localRReceipt.parameterKey,parameterSettingsKey(pLocal));
   const authoredLocal=(await import(pathToFileURL(join(dir,'examples/ordinary-local.js')))).films.find(f=>f.id===localId);
   const stockLocal=mockGpu('compat','balanced',{},LocalRenderer);
   await stockLocal.r.setFrame(applyProjectParameters(authoredLocal.frame(.25),pLocal),{width:64,height:32});
   const exactHashes={};for(const label of ['triangles','BVH','materials','threaded BVH directional ropes']){const h=digest(actualLocal.read(label).data);assert.equal(h,digest(stockLocal.read(label).data),label);exactHashes[label]=h;}
   for(const name of ['f32','postF32']){const h=digest(localR._params[name]);assert.equal(h,digest(stockLocal.r._params[name]));exactHashes[name]=h;}assert.deepEqual(localR._expectedProbe,stockLocal.r._expectedProbe);stockLocal.r.dispose();assert.equal(g.state.frameVerification.maskStatus,'match');assert.equal(localR.samples,1);
   console.log(JSON.stringify({scope:'C87 real registered local CLI / Node Worker / actual renderer + synthetic GPU',registeredFields:localReceipt.entries.map(e=>({id:e.id,moduleName:e.moduleName,time:e.time})),httpChecks:localReceipt.checks.length,triangles:localR.info.triangleCount,resultBytes:localRReceipt.resultBytes,hashes:exactHashes,timings:localRReceipt.timings,source:g.state.framePreparation.source,actualCompactMask:g.state.frameVerification.maskStatus}));close();
   // Cancellation and parameter changes are still latest-generation-wins on
   // this exact registered user route, with no raw packet even on retry.
   n=requests.length;g=await go(localOptin,{},dir);onPost=data=>{if(data.kind==='pack-ordinary-r'){onPost=null;g.cancel();}};
   await run(g,'local pack cancel');assert.equal(g.state.hasFrame,false);assert.equal(g.state.prepared,false);noRaw(n);assert(workers.at(-1).terminated);
   await run(g,'local retry');done(g,'local retry');noRaw(n);assert.equal(since(n,'load').length,2);assert.equal(since(n,'pack-ordinary-r').length,2);close();
   n=requests.length;g=await go(localOptin,{},dir);const localBefore=events.length;
   onPost=data=>{if(data.kind==='pack-ordinary-r'){onPost=null;g.state.parameters=updateProjectParameter(g.state.parameters,'exposure',1.7);}};
   await run(g,'local stale parameter');assert.equal(g.state.hasFrame,false);assert.equal(g.state.prepared,false);assert.equal(events.slice(localBefore).filter(e=>e.kind==='sample'||e.kind==='present').length,0);noRaw(n);
   await run(g,'local stale retry');done(g,'local stale retry');noRaw(n);assert.equal(g.renderer.getOrdinaryWorkerReceipt().parameterKey,parameterSettingsKey(g.state.parameters));close();
   // Eligibility is strictly the unique persisted ID+module pair, never a
   // fallback, runtime-only registration, omitted or repeated local fields.
   for(const [label,query] of [['ordinary local default',localUrl],['local duplicate rpack',localOptin+'&rpack=worker'],['local duplicate film',localOptin+'&film='+localId],['local duplicate module',localOptin+'&module=ordinary-local.js'],['local missing module','?film='+localId+'&t=.25&w=64&h=32&rpack=worker'],['local inspection',localOptin+'&inspection=1'],['local Worker off',localOptin+'&worker=off'],['local mismatched module','?film='+localId+'&module=runtime-only.js&t=.25&w=64&h=32&rpack=worker'],['module-only local','?module=ordinary-local.js&t=.25&w=64&h=32&rpack=worker'],['runtime only','?film=runtime-only&module=runtime-only.js&t=.25&w=64&h=32&rpack=worker']]){
    n=requests.length;g=await go(query,{},dir);await run(g,label);done(g,label);assert.equal(since(n,'pack-ordinary-r').length,0,label);assert.notEqual(g.state.framePreparation.source,'worker-pack');assert.doesNotMatch(el('gpu-perf-details-text').textContent,/Escena\/BVH Worker/);close();
   }
   n=requests.length;g=await go('?w=64&h=32&rpack=worker',{},dir);
   // Latest local fixture has a protected metadata flag but its ordinary raw
   // frame remains supported; implicit default may not opt in to R pack.
   await run(g,'implicit registration');done(g,'implicit registration');assert.equal(since(n,'pack-ordinary-r').length,0);assert.equal(since(n,'load')[0].prepareFrame,true);close();
   n=requests.length;g=await go(localOptin,{},dir);g.changeScene('local-rpack-spot-meta',.25);await run(g,'other registered project from dropdown');done(g,'other registered project from dropdown');assert.equal(since(n,'pack-ordinary-r').length,0);close();
   // Advertised protected films fail at metadata-only load, and unadvertised
   // extended or changing protected frames fail within the worker guard.
   for(const id of ['local-rpack-advertised','local-rpack-spot-meta']){
    n=requests.length;const beforeGpu=creates;g=await go(localLink(id,'&rpack=worker'),{},dir);await run(g,id);assert.equal(g.state.hasFrame,false);assert.match(el('gpu-status').textContent,/Worker R:.*ruta física no admitida/);assert.equal(creates,beforeGpu);noRaw(n);assert.equal(since(n,'pack-ordinary-r').length,0);assert(workers.at(-1).terminated);close();
   }
   for(const id of ['local-rpack-extended','local-rpack-later']){
    n=requests.length;const query=new URLSearchParams(localLink(id,'&rpack=worker'));if(id==='local-rpack-later')query.set('t','1.5');g=await go('?'+query,{},dir);const beforeEvents=events.length;await run(g,id);assert.equal(g.state.hasFrame,false);assert.equal(g.state.prepared,false);assert.match(g.state.error,/outside ordinary legacy/);noRaw(n);assert.equal(since(n,'pack-ordinary-r').length,1);assert.equal(events.slice(beforeEvents).filter(e=>e.kind==='sample'||e.kind==='present').length,0);assert(workers.at(-1).terminated);close();
   }
   console.log('PASS explicit registered local route exact pack parity, cancellation/latest-wins, default/ambiguous/runtime/inspection exclusions and protected metadata/frame rejection');
 }finally{hook.deregister();for(const restore of restores)restore();for(const w of workers)if(!w.terminated)await w.terminate();if(oldWorker===undefined)delete globalThis.Worker;else globalThis.Worker=oldWorker;delete globalThis.__c67GpuPreview;}
});
