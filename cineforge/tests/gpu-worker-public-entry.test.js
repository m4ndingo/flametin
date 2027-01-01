import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {registerHooks} from 'node:module';
import {createHash} from 'node:crypto';
import {NodeFrameWorker} from './frame-preparation-node-adapter.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const waitFor=async(fn,label)=>{for(let i=0;i<6000;i++){if(fn())return;await delay(5);}throw Error('timed out '+label);};
class Elem{
 constructor(id){this.id=id;this.value='';this.attrs={};this.children=[];this.dataset={};this.events={};this.style={setProperty(){}};this.classList={add(){},toggle(){}};this.hidden=false;this.checked=false;this.textContent='';}
 append(...e){this.children.push(...e);} addEventListener(name,fn){this.events[name]=fn;} click(){return this.events.click?.({target:this});} removeEventListener(){} setAttribute(k,v){this.attrs[k]=String(v);} removeAttribute(k){delete this.attrs[k];} querySelector(){return new Elem();} pause(){} load(){} getContext(){throw Error('Unexpected raw graphics context');} getBoundingClientRect(){return {left:0,width:426,height:240};} focus(){} async decode(){}
}
function digest(value){const h=createHash('sha256');const visit=x=>{if(ArrayBuffer.isView(x)){h.update(x.constructor.name+'|'+x.length+'|');h.update(Buffer.from(x.buffer,x.byteOffset,x.byteLength));return;}if(x===null||typeof x!=='object'){h.update(typeof x+':'+String(x)+';');return;}h.update(Array.isArray(x)?'[':'{');for(const k of Object.keys(x).sort()){h.update(k+':');visit(x[k]);}h.update(Array.isArray(x)?']':'}');};visit(value);return h.digest('hex');}

test('public Mi GPU Worker: demand-only R/P, strict finite mask, newest-valid-local fallback and exact cursor',async t=>{
 const html=await fs.readFile(join(root,'gpu.html'),'utf8'),workers=[],requests=[],mainImports=[],frames=[],previews=[],captures=[],restores=[];
 const oldWorker=globalThis.Worker;let serial=0,elems,el,winEvents,creates=0,maskGood=true;
 const callbacks=new Map(),paint=()=>{const q=[...callbacks.values()];callbacks.clear();for(const f of q)f();};
 class InstrumentedWorker extends NodeFrameWorker{
  constructor(url,opts){assert.equal(opts.type,'module');super(url);this.terminated=false;workers.push(this);}
  postMessage(data){requests.push({worker:workers.indexOf(this),...data});super.postMessage(data);}
  terminate(){this.terminated=true;return super.terminate();}
 }
 const setup=query=>{
  elems=new Map();el=id=>{if(!elems.has(id))elems.set(id,new Elem(id));return elems.get(id);};
  for(const m of html.matchAll(/\bid="([^"]+)"/g))el(m[1]);
  for(const m of html.matchAll(/<select\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){const match=m[2].match(/<option\b[^>]*value="([^"]+)"[^>]*selected/)||m[2].match(/<option\b[^>]*value="([^"]+)"/);if(match)el(m[1]).value=match[1];}
  winEvents={};globalThis.location={search:query,href:'https://example.test/gpu.html'+query};
  globalThis.document={body:new Elem(),getElementById:id=>{const x=elems.get(id);assert.ok(x,'missing HTML id '+id);return x},querySelector:()=>new Elem(),addEventListener(){},createElement:()=>new Elem()};
  globalThis.window={addEventListener(k,f){winEvents[k]=f;}};globalThis.cancelAnimationFrame=id=>callbacks.delete(id);globalThis.requestAnimationFrame=fn=>{callbacks.set(++serial,fn);return serial;};callbacks.clear();
  Object.defineProperty(globalThis,'navigator',{value:{gpu:{}},configurable:true});
 };
 globalThis.Worker=InstrumentedWorker;
 globalThis.__publicGpuWorkerPreview=({onStatus})=>({mode:'off',suspended:false,setMode(mode){this.mode=mode;},invalidateIntent(){},
  request(frame,meta){previews.push({frame,meta,mode:this.mode});if(this.mode==='raster')onStatus({mode:'raster',state:'frame',width:768,height:432,elapsedMs:1,comparison:!!meta.comparison,...meta});},
  suspend(){this.suspended=true;return Promise.resolve();},resume(){this.suspended=false;},dispose(){},snapshot(){return Promise.resolve(new Blob(['raster'],{type:'image/png'}));},
  async captureRasterFrame(frame,opts){captures.push({frame,opts});return {blob:new Blob(['fresh exact raster'],{type:'image/png'}),width:768,height:432};}
 });
 const hook=registerHooks({resolve(specifier,context,next){
  if(specifier==='./live-preview.js'&&context.parentURL?.includes('/src/gpu-player.js'))return {url:'data:text/javascript,'+encodeURIComponent('export const createLivePreview=opts=>globalThis.__publicGpuWorkerPreview(opts)'),shortCircuit:true};
  if(context.parentURL?.endsWith('/src/project-catalog.js')&&specifier.startsWith('../examples/')&&!['../examples/films.js','../examples/research-catalog.js','../examples/local-projects.js'].includes(specifier))mainImports.push(specifier);
  return next(specifier,context);
 }});
 async function installGpu(base){
  const {WebGpuRenderer}=await import(pathToFileURL(join(base,'src/webgpu-renderer.js'))),old=WebGpuRenderer.create;
  restores.push(()=>{WebGpuRenderer.create=old;});
  WebGpuRenderer.create=async(_canvas,options)=>{creates++;return {samples:0,outputSamples:0,isUsable:true,info:{adapter:{vendor:'mock'},buildMs:1,triangleCount:100,mobileMode:options.mobileMode==='balanced'?'balanced':null},
   async setFrame(frame,{width,height,reuseKey}){frames.push({frame,width,height,reuseKey,mobile:options.mobileMode});this.width=width;this.height=height;this.samples=0;this.outputSamples=0;this.info.finiteVolume=frame.environment?.volumetricFog?.profile==='finite-aabb-single-scatter-v1'&&frame.environment.volumetricFog.enabled?{profile:frame.environment.volumetricFog.profile}:undefined;this.info.pointLightCount=frame.lights?.length||0;},async sample(n){this.samples+=n;this.outputSamples=this.samples;},async present(){},async verifyFrame(){return {status:'ok',hitPixels:100,pixelCount:144,expectedHitPixels:100,maskStatus:maskGood?'match':'mismatch',maskMatches:maskGood?144:143};},async capture(){return new Blob(['render'],{type:'image/png'});},dispose(){this.isUsable=false}};};
 }
 async function launch(base,query,suffix=''){
  setup(query);const url=pathToFileURL(join(base,'src/gpu-player.js'));url.search=suffix;await import(url);await waitFor(()=>window.cineforgeGpu?.state.film,'shell');return window.cineforgeGpu;
 }
 let heartbeat=null;
 try{
  await installGpu(root);
  const g=await launch(root,'?film=arcus&module=research-arcus-active.js&t=1.48&w=426&h=240');
  assert.equal(g.state.film.id,'arcus');assert.equal(g.state.time,1.48);assert.equal(g.state.previewMode,'off');assert.equal(typeof g.state.film.frame,'undefined');assert.equal(workers.length,0);assert.equal(creates,0);assert.equal(previews.length,0);assert.deepEqual(mainImports,[]);
  el('gpu-spp-1').click();let ticks=0,maxGap=0,prior=performance.now();heartbeat=setInterval(()=>{let now=performance.now();maxGap=Math.max(maxGap,now-prior);prior=now;ticks++;},5);
  const start=performance.now();assert.equal(g.startStill(false),true);assert.equal(g.busy,true);assert.equal(el('gpu-cancel').disabled,false);assert.equal(el('gpu-film').disabled,false);
  await waitFor(()=>!g.busy,'cold public R');const elapsed=performance.now()-start;clearInterval(heartbeat);heartbeat=null;
  assert.ok(g.state.hasFrame,g.state.error||el('gpu-status').textContent);assert.equal(frames.length,1);assert.equal(frames[0].frame.time,1.48);assert.deepEqual([frames[0].width,frames[0].height],[426,240]);assert.equal(creates,1);assert.equal(previews.length,0);assert.equal(captures.length,0);assert.equal(requests.filter(r=>r.kind==='load').length,1);assert.equal(requests.filter(r=>r.kind==='frame').length,0);assert.equal(g.state.framePreparation.source,'worker');assert.deepEqual(mainImports,[]);assert.ok(ticks>5);
  const authored=frames[0].frame,sha=digest(authored);console.log(JSON.stringify({query:location.search,selectedLoadMs:elapsed,heartbeatTicks:ticks,longestHeartbeatGapMs:maxGap,workerTimings:g.state.framePreparation.timings,triangles:authored.objects.reduce((n,o)=>n+o.mesh.indices.length/3,0),frameDigest:sha,scope:'public actual worker + mocked GPU; not hardware'}));
  assert.equal(g.setPreviewMode('raster'),true);await waitFor(()=>callbacks.size===1,'first explicit P module ready');paint();await waitFor(()=>previews.length===1,'same raw P');assert.equal(previews[0].frame,authored);assert.equal(previews[0].meta.preparation.cached,true);assert.equal(requests.length,1);assert.equal(creates,1);
  const before=previews.length;el('gpu-time').value='2.1';el('gpu-time').events.input();el('gpu-time').value='2.4';el('gpu-time').events.input();assert.equal(callbacks.size,1);paint();await waitFor(()=>previews.length===before+1,'latest time');assert.equal(previews.at(-1).frame.time,2.4);assert.deepEqual(requests.filter(r=>r.kind==='frame').map(r=>r.time),[2.4]);
  assert.equal(g.startStill(false),true);await waitFor(()=>!g.busy,'same current R');assert.equal(g.state.hasFrame,true,g.state.error);assert.equal(digest(frames.at(-1).frame),digest(previews.at(-1).frame));assert.equal(g.state.framePreparation.cached,true);
  // Cancel pending known public cold load without any stale renderer action.
  g.setPreviewMode('off');const originalWorker=workers.at(-1);assert.equal(originalWorker.terminated,true);
  g.changeScene('arcus',5);const coldBefore=frames.length,gpuBefore=creates;assert.equal(g.startStill(false),true);await waitFor(()=>requests.some(r=>r.worker===workers.length-1&&r.kind==='load'&&r.query.includes('t=5')),'cold R module');const cold=workers.at(-1);g.cancel();assert.equal(cold.terminated,true);assert.equal(g.busy,false);assert.equal(frames.length,coldBefore);assert.equal(creates,gpuBefore);
  // Explicit registered public finite chart; scope of final admission and
  // selected compatible mode unchanged by Worker transport. A one-probe
  // mismatch is refused even when the fake backend reports status ok.
  await g.registerProjectModule('c65-finite-dry-chart.js');g.changeScene('c65-fog-combined-on-default',2);maskGood=false;assert.equal(g.startStill(false),true);await waitFor(()=>!g.busy,'finite mismatch');
  assert.equal(g.state.film.hasVolumetricFog,true);assert.equal(frames.at(-1).mobile,'balanced');assert.equal(frames.at(-1).frame.environment.volumetricFog.enabled,true);assert.equal(frames.at(-1).frame.environment.bloom.kernel,'gaussian');assert.equal(g.state.hasFrame,false);assert.equal(el('gpu-download').disabled,true);assert.equal(el('gpu-readback-view').hidden,true);assert.equal(el('gpu-frame-check').dataset.valid,'false');assert.equal(g.state.frameVerification.maskStatus,'mismatch');assert.match(el('gpu-frame-check').textContent,/Máscara CPU\/GPU 143\/144 concordantes \(no concordante\)/);
  const requestsBefore=requests.length;maskGood=true;assert.equal(g.startStill(false),true);await waitFor(()=>!g.busy,'finite match retry');assert.equal(g.state.hasFrame,true,g.state.error);assert.equal(el('gpu-download').disabled,false);assert.equal(g.state.frameVerification.maskMatches,144);assert.match(el('gpu-frame-check').textContent,/Máscara CPU\/GPU 144\/144 concordantes/);assert.equal(requests.length,requestsBefore);
  assert.equal(g.startDiagnostic(),false);assert.equal(g.runExport(),false);assert.equal(g.setPhysicalCompareMode(true),false);assert.equal(requests.length,requestsBefore);
  winEvents.pagehide();assert.equal(workers.at(-1).terminated,true);
  const arc=(await import('../examples/research-arcus-active.js')).film;assert.equal(sha,digest(arc.frame(1.48)),'actual public full authored frame digest');
  // Isolated generated registry fixture (not a shipped local project). The
  // Worker must choose the prior working local and preserve its own cursor if
  // the newest registered module is missing, exactly like the old catalogue.
  const dir=await fs.mkdtemp(join(tmpdir(),'cineforge-gpu-worker-public-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  await fs.cp(join(root,'src'),join(dir,'src'),{recursive:true});await fs.mkdir(join(dir,'examples'));await fs.copyFile(join(root,'package.json'),join(dir,'package.json'));
  const body=(id,shaft=false)=>`import{box}from'../src/geometry.js';const m=box();export const film={id:${JSON.stringify(id)},title:${JSON.stringify(id)},duration:8,fps:24,frame:time=>({time,objects:[{mesh:m,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true,material:{kind:'default',color:[.4,.4,.4],roughness:.7,metallic:0,grain:0}}],camera:{eye:[0,0,3],target:[0,0,0],fov:48},sun:{direction:[0,1,0],color:[1,1,1],intensity:1},environment:{skyTop:[0,0,0],skyHorizon:[0,0,0],fogColor:[0,0,0],fogDensity:0,ambient:.2,volumetricFog:${shaft}},lights:[]})};`;
  await fs.writeFile(join(dir,'examples/films.js'),body('alta')+'\nexport const films=[film];');await fs.writeFile(join(dir,'examples/research-catalog.js'),'export const researchEntries=[];');
  const localRecords=[{id:'working',time:3.75},{id:'missing',time:5.5}].map(r=>({...r,title:r.id,moduleName:r.id+'.js',duration:8,fps:24,status:'draft'}));
  await fs.writeFile(join(dir,'examples/local-projects.js'),'export const localProjects='+JSON.stringify(localRecords)+';');await fs.writeFile(join(dir,'examples/working.js'),body('working',true));await fs.writeFile(join(dir,'examples/custom.js'),body('custom'));
  await installGpu(dir);
  const local=await launch(dir,'?w=426&h=240','local-default');assert.equal(local.state.film.id,'missing');assert.equal(local.state.time,5.5);const localReq=requests.length,localImports=mainImports.length;
  el('gpu-spp-1').click();assert.equal(local.startStill(false),true);await waitFor(()=>!local.busy,'local fallback R');assert.equal(local.state.film.id,'working');assert.equal(local.state.time,3.75);assert.equal(local.state.hasFrame,true,local.state.error);assert.equal(frames.at(-1).frame.environment.volumetricFog,true);assert.deepEqual([frames.at(-1).width,frames.at(-1).height],[426,240]);assert.match(el('gpu-catalog-info').textContent,/borrador local/);assert.equal(mainImports.length,localImports);assert.equal(requests.length,localReq+1);assert.ok(!new URLSearchParams(requests.at(-1).query).has('t'));winEvents.pagehide();
  const changed=await launch(dir,'?w=426&h=240','local-changed');el('gpu-time').value='2.25';el('gpu-time').events.input();el('gpu-spp-1').click();assert.equal(changed.startStill(false),true);await waitFor(()=>!changed.busy,'changed local cursor');assert.equal(changed.state.film.id,'working');assert.equal(changed.state.time,2.25);assert.equal(frames.at(-1).frame.time,2.25);assert.equal(new URLSearchParams(requests.at(-1).query).get('t'),'2.25');winEvents.pagehide();
  // Explicit broken known local cannot silently substitute another project.
  const broken=await launch(dir,'?film=missing&module=missing.js&t=1','local-broken');const badBefore=frames.length;assert.equal(broken.startStill(false),true);await waitFor(()=>!broken.busy,'broken explicit');assert.equal(broken.state.film.id,'missing');assert.equal(frames.length,badBefore);assert.match(el('gpu-status').textContent,/No se pudo cargar/);winEvents.pagehide();
  // Unregistered explicit module remains the old exact local import route.
  const unknown=await launch(dir,'?film=custom&module=custom.js&t=2.125','unknown');const beforeUnknown=workers.length;el('gpu-spp-1').click();assert.equal(unknown.startStill(false),true);await waitFor(()=>!unknown.busy,'unknown explicit local');assert.equal(unknown.state.film.id,'custom');assert.equal(unknown.state.time,2.125);assert.equal(frames.at(-1).frame.time,2.125);assert.equal(workers.length,beforeUnknown);winEvents.pagehide();
  // Explicit compatibility capture route with Worker installed still uses the
  // same executable film and starts a P only because the query requested it.
  const count=workers.length;const legacy=await launch(root,'?film=kinema&t=2&ui=0','legacy');await waitFor(()=>previews.at(-1)?.frame.time===2,'legacy P');assert.equal(workers.length,count);assert.equal(typeof legacy.state.film.frame,'function');winEvents.pagehide();
 }finally{if(heartbeat)clearInterval(heartbeat);hook.deregister();for(const restore of restores)restore();for(const w of workers)if(!w.terminated)await w.terminate();if(oldWorker===undefined)delete globalThis.Worker;else globalThis.Worker=oldWorker;delete globalThis.__publicGpuWorkerPreview;}
});
