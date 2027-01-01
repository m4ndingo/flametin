import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {Worker as NodeWorker} from 'node:worker_threads';
import {spawnSync} from 'node:child_process';
import {registerHooks} from 'node:module';
import {rectMetadata,validLocalProject,serializeLocalProjects} from '../src/local-projects.js';
import {Renderer} from '../src/renderer.js';
import {createLivePreview} from '../src/live-preview.js';
import {prepareGpuAnimation} from '../src/gpu-animation.js';
import {exportGpuClip} from '../src/gpu-export.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {box} from '../src/geometry.js';

const root=fileURLToPath(new URL('../',import.meta.url));
const id='rect-local-fixture',moduleName='rect-local-fixture.js';
const meta={id,title:'Rect local generic fixture',moduleName,duration:1,fps:4,time:.5,status:'draft',hasAreaLights:true};
const query=new URLSearchParams({film:id,module:moduleName,t:'.5',w:'160',h:'90'});
const rect={id:'emitter',kind:'rect',center:[0,2,0],axisU:[1,0,0],axisV:[0,0,1],width:1,height:.8,color:[1,.9,.8],radiance:2};
const base={objects:[{id:'floor',mesh:box(2,.1,2),material:{kind:'default',color:[.4,.4,.4],roughness:.5,metallic:0,grain:0},position:[0,0,0],castShadow:true}],camera:{eye:[0,1.5,4],target:[0,0,0],fov:36},sun:{direction:[0,1,0],color:[1,1,1],intensity:0},environment:{fogDensity:0,exposure:1},lights:[]};
const frames=[{...base,areaLights:[]},{...base,areaLights:[rect]},{...base,areaLights:[{...rect,center:[.4,2,0]}]},{...base,areaLights:[]}];
const fixture=`
import {box} from '../src/geometry.js';
globalThis.__rectFixtureLoads=(globalThis.__rectFixtureLoads??0)+1;
const floor={id:'floor',mesh:box(3,.1,3),position:[0,-.05,0],material:{kind:'default',color:[.4,.4,.4],roughness:.6,grain:0,metallic:0},castShadow:true};
const panel={id:'emitter',kind:'rect',center:[0,2,0],axisU:[1,0,0],axisV:[0,0,1],width:1,height:.8,color:[1,.9,.8],radiance:2};
export const film={id:${JSON.stringify(id)},title:${JSON.stringify(meta.title)},duration:1,fps:4,hasAreaLights:true,frame(time){globalThis.__rectFixtureFrames=(globalThis.__rectFixtureFrames??0)+1;return {time,objects:[floor],camera:{eye:[0,1.5,4],target:[0,0,0],fov:36},sun:{direction:[0,1,0],color:[1,1,1],intensity:0},environment:{fogDensity:0,exposure:1},lights:[],areaLights:[structuredClone(panel)]};}};
`;
test('local registry strict own metadata and generic rectangle P/Worker pack-independent animation/aborted export guards',async()=>{
 assert(validLocalProject(meta));assert.equal(rectMetadata(meta),true);
 let reads=0;const bad=Object.defineProperty({...meta},'hasAreaLights',{enumerable:true,get(){reads++;return true;}});
 for(const m of [{...meta,hasAreaLights:false},{...meta,hasAreaLights:1},Object.assign(Object.create({hasAreaLights:true}),Object.fromEntries(Object.entries(meta).filter(([k])=>k!=='hasAreaLights'))),bad])assert.equal(validLocalProject(m),false);
 assert.equal(reads,0);
 for(const f of [frames[1],{...frames[1],areaLights:null},Object.create(frames[1])]){
  assert.throws(()=>Renderer.prototype.render.call({},f),/rectangular|Rectangle R/);
  let prep=0;await assert.rejects(Renderer.prototype.prepareFrameAsync.call({_prepareBaseProgramsAsync(){prep++}},f),/rectangular|Rectangle R/);assert.equal(prep,0);
 }
 let creates=0,requests=0;const statuses=[];
 const ctl=createLivePreview({rasterCanvas:{},physicalCanvas:{},requestFrame(){requests++;return 1},createRaster(){creates++},createPhysical(){creates++},onStatus:e=>statuses.push(e)});
 for(const m of ['raster','physical']){ctl.setMode(m);assert.equal(ctl.request(frames[1]),false);assert.match(statuses.at(-1).message,/rectangular/);}
 assert.deepEqual([creates,requests],[0,0]);await ctl.dispose();
 const plan=prepareGpuAnimation(frames);assert.equal(plan.optimized,false);assert.deepEqual(frames.map((_,i)=>plan.update(i).triangleCount),[12,14,14,12]);
 const slot={...frames[0],objects:[...frames[0].objects,{...base.objects[0],id:'second'}]};
 assert.throws(()=>prepareGpuAnimation([frames[0],slot,{...base,areaLights:null}]),/Rectangle R/);
 let gpu=0;await assert.rejects(exportGpuClip({film:{id,title:id,hasAreaLights:true,duration:1,fps:4,frame:t=>frames[Math.floor(t*4)]},renderer:{canvas:{},setFrame(){gpu++},sample(){gpu++}},width:32,height:24}),/exportación y animación/);assert.equal(gpu,0);
});
class WorkerAdapter{
 constructor(url){const code=`import {parentPort,workerData} from 'node:worker_threads';globalThis.addEventListener=(name,fn)=>{if(name==='message')parentPort.on('message',data=>fn({data}));};globalThis.postMessage=(data,transfer)=>parentPort.postMessage(data,transfer);await import(workerData);`;this.w=new NodeWorker(new URL('data:text/javascript,'+encodeURIComponent(code)),{workerData:String(url)});}
 addEventListener(name,fn){this.w.on(name,name==='message'?data=>fn({data}):error=>fn({message:error.message,preventDefault(){}}));}
 postMessage(data){this.w.postMessage(data)}terminate(){this.w.terminate();}
}
class Elem{
 constructor(id){this.id=id;this.tagName=id;this.children=[];this.attrs={};this.events={};this.value='';this.hidden=false;this.checked=false;this.dataset={};this.textContent='';this.style={setProperty(){}};this.classList={add(){},toggle(){}};this.width=300;this.height=150;this.queries=new Map();}
 append(...nodes){for(const e of nodes){e.parentElement=this;this.children.push(e)}}
 replaceChildren(...nodes){this.children=[];this.append(...nodes)}
 get firstChild(){return this.children[0]}
 addEventListener(n,f){this.events[n]=f}
 fire(n){return this.events[n]?.({target:this})}
 click(){if(!this.disabled)return this.fire('click')}
 removeEventListener(){} setAttribute(k,v){this.attrs[k]=String(v)} getAttribute(k){return this.attrs[k]}removeAttribute(k){delete this.attrs[k]}
 querySelector(q){if(!this.queries.has(q))this.queries.set(q,new Elem(q));return this.queries.get(q)}
 pause(){} load(){} getContext(){return null} focus(){}async decode(){}
 getBoundingClientRect(){return {left:0,width:160,height:90}}
 find(fn){if(fn(this))return this;for(const e of this.children){const found=e.find?.(fn);if(found)return found}}
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(f,label){for(let i=0;i<500;i++){if(f())return;await sleep(5);}throw Error('timeout '+label);}
const storage=()=>{const map=new Map();return {getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};};
test('real public registry/catalog/player and local generic module: exact R-only metadata, no eager GL/GPU/Worker, stale edits, CLI fail closed (host mock)',async t=>{
 const dir=await fs.mkdtemp(join(tmpdir(),'cineforge-rect-entry-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 await fs.cp(join(root,'src'),join(dir,'src'),{recursive:true});await fs.mkdir(join(dir,'examples'));await fs.mkdir(join(dir,'scripts'));
 for(const f of ['package.json','gpu.html','index.html','scripts/register_project.mjs','scripts/local_server.mjs','scripts/export_scene.js','scripts/cycles_export_scene.js','scripts/gpu_native_smoke.py'])await fs.copyFile(join(root,f),join(dir,f));
 await fs.writeFile(join(dir,'examples/films.js'),`export const films=[{id:'legacy',title:'Legacy',duration:1,fps:4,frame(time){return {time,objects:[],camera:{eye:[0,1,4],target:[0,0,0],fov:36},sun:{direction:[0,1,0],color:[1,1,1],intensity:0},environment:{}};}}];`);
 await fs.writeFile(join(dir,'examples/research-catalog.js'),'export const researchEntries=[];\n');
 await fs.writeFile(join(dir,'examples',moduleName),fixture);
 // Actual local registration script (metadata/structural frame/atomic write).
 // Mock only loopback server adapter; no claim that HTTP bytes were served.
 const serverPath=join(dir,'scripts/local_server.mjs'),realServer=await fs.readFile(serverPath,'utf8');
 await fs.writeFile(serverPath,`export function ensureLocalServer(){return {url:'http://127.0.0.1:8000/',port:8000,reused:true,pid:null};}export async function verifyLocalFiles(server,files){return files.map(f=>({path:f.path,url:f.url??f.path,mock:true}));}`);
 await fs.writeFile(join(dir,'examples/local-projects.js'),serializeLocalProjects([]));
 const positive=spawnSync(process.execPath,['scripts/register_project.mjs','--module',moduleName,'--time','.5','--json'],{cwd:dir,encoding:'utf8'});assert.equal(positive.status,0,positive.stderr);
 const receipt=JSON.parse(positive.stdout);assert.equal(receipt.entries[0].hasAreaLights,true);assert.equal(receipt.visualApproval,false);assert(receipt.checks.every(c=>c.mock));
 const registered=await fs.readFile(join(dir,'examples/local-projects.js'),'utf8');assert.equal(registered,serializeLocalProjects([meta]));
 await fs.writeFile(join(dir,'examples','bad-local.js'),fixture.replace(JSON.stringify(id),JSON.stringify('bad-local')).replace('hasAreaLights:true,','hasAreaLights:false,'));
 const bad=spawnSync(process.execPath,['scripts/register_project.mjs','--module','bad-local.js','--json'],{cwd:dir,encoding:'utf8'});assert.notEqual(bad.status,0);assert.match(bad.stderr,/hasAreaLights/);assert.equal(await fs.readFile(join(dir,'examples/local-projects.js'),'utf8'),registered);
 await fs.writeFile(serverPath,realServer);

 const url=p=>pathToFileURL(join(dir,p)).href;
 const {createProjectCatalog}=await import(url('src/project-catalog.js'));
 const cat=createProjectCatalog(),shell=cat.describeQuery(query);
 assert(shell.film.hasAreaLights);assert(shell.film.lazy);assert.equal(cat.studies.length,0);assert.equal(globalThis.__rectFixtureLoads,undefined);
 assert.throws(()=>cat.describeQuery(new URLSearchParams(query+'&film=legacy')),/selección de módulo\/film no exacta/); // duplicates rejected for the protected selection
 assert.throws(()=>cat.describeQuery(new URLSearchParams(query+'&module=any.js')),/selección/);
 await assert.rejects(cat.fromQuery(new URLSearchParams({film:id,module:'different.js'})),/selección/);
 const workerMod=await import(url('src/frame-preparation.js')),worker=workerMod.createFramePreparation({WorkerClass:WorkerAdapter});
 try{await assert.rejects(worker.load(query,{prepareFrame:false}),/Worker route unavailable/);}finally{worker.dispose();}
 for(const [cmd,args] of [['scripts/register_project.mjs',['--module',moduleName,'--preview','not-an-image.png']],['scripts/export_scene.js',['--module',moduleName,id]],['scripts/cycles_export_scene.js',[id,'0','1','4','examples/'+moduleName]]]){
  const run=spawnSync(process.execPath,[cmd,...args],{cwd:dir,encoding:'utf8'});assert.notEqual(run.status,0,cmd);assert.match(run.stderr,/RectLight R/);
 }
 const native=String(await fs.readFile(join(dir,'scripts/gpu_native_smoke.py'))).split("code=r'''")[1].split("'''")[0];
 const nativeRun=spawnSync(process.execPath,['--input-type=module','-e',native,dir,id,'.5','32','24','full',moduleName,'','fast','no'],{cwd:dir,encoding:'utf8'});assert.notEqual(nativeRun.status,0);assert.match(nativeRun.stderr,/RectLight R/);
 assert.equal(globalThis.__rectFixtureLoads,undefined);
 let el,winEvents,serial=0,pCreates=0,rCreates=0,workerCreates=0,previewImports=0,prepared=0,presents=0,last=null,rectCancellations=0,stageGate=null;const callbacks=new Map();
 globalThis.localStorage=storage();globalThis.sessionStorage=storage();globalThis.Worker=class{constructor(){workerCreates++;throw Error('Unexpected worker')}};
 globalThis.ResizeObserver=class{observe(){}};globalThis.Image=class{set src(s){this._src=s;}get src(){return this._src;}};
 globalThis.BroadcastChannel=class{addEventListener(){}};globalThis.fetch=async()=>({ok:false});
 globalThis.cancelAnimationFrame=i=>callbacks.delete(i);globalThis.requestAnimationFrame=f=>{callbacks.set(++serial,f);return serial;};
 Object.defineProperty(globalThis,'navigator',{value:{gpu:{}},configurable:true});
 globalThis.__rectPublicMockP=class{static async createAsync(){pCreates++;throw Error('Unexpected P')}constructor(){pCreates++}};
 const {WebGpuRenderer}=await import(url('src/webgpu-renderer.js'));const {resolveRectLightRoute}=await import(url('src/rect-light-route.js'));const {buildGpuScene:packScene}=await import(url('src/gpu-scene.js'));
 const original=WebGpuRenderer.create;
 WebGpuRenderer.create=async()=>{rCreates++;return{samples:0,outputSamples:0,isUsable:true,info:{},
  async setFrame(f,opts){if(stageGate)await stageGate;assert(resolveRectLightRoute(f));assert.equal(opts.reuseKey,null);const s=packScene(f);assert.equal(s.triangleCount,14);assert.equal(Array.from({length:14},(_,i)=>s.triangles[i*24+7]).filter(v=>v===1).length,2);prepared++;last=f;this.width=opts.width;this.height=opts.height;this.samples=0;this.outputSamples=0;this.info={experimentalRectLight:true,rectUniformBytes:512,mobileMode:'safe',triangleCount:14};},
  async sample(n,o){assert.equal(o.present,false);this.samples+=n;this.outputSamples=this.samples;},async verifyFrame(){return {status:'ok',expectedHitPixels:144,hitPixels:144,pixelCount:144,maskStatus:'match',maskMatches:144};},async present(){presents++;},async capture(){return new Blob(['mock retained'],{type:'image/png'});},cancelFinitePreparation(){rectCancellations++;},dispose(){this.isUsable=false;}
 };};
 const hook=registerHooks({resolve(specifier,ctx,next){if(ctx.parentURL?.includes(dir+'/src/player.js')&&specifier==='./renderer.js')return{url:'data:text/javascript,export const Renderer=globalThis.__rectPublicMockP',shortCircuit:true};if(ctx.parentURL?.includes(dir+'/src/gpu-player.js')&&specifier==='./live-preview.js')previewImports++;return next(specifier,ctx);}});
 async function setup(page,q){
  const html=await fs.readFile(join(dir,page+'.html'),'utf8'),elements=new Map();el=id=>elements.get(id);
  for(const m of html.matchAll(/\bid="([^"]+)"/g))elements.set(m[1],new Elem(m[1]));
  for(const m of html.matchAll(/<select\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){const v=m[2].match(/<option\b[^>]*value="([^"]+)"[^>]*selected/)||m[2].match(/<option\b[^>]*value="([^"]+)"/);if(v)el(m[1]).value=v[1];}
  winEvents={};globalThis.location={search:'?'+q,href:'https://example.test/'+page+'.html?'+q};globalThis.document={body:new Elem(),baseURI:location.href,getElementById:id=>{const x=el(id);assert.ok(x,'missing HTML id '+id);return x},querySelector:()=>new Elem(),addEventListener(){},createElement:t=>new Elem(t)};
  globalThis.window={addEventListener(k,f){winEvents[k]=f;},devicePixelRatio:1};callbacks.clear();
 }
 try{
  await setup('index',query+'&play=1&view=free');await import(url('src/player.js')+'?rectpublicP');const p=window.cineforge;await wait(()=>p.state.film,'P shell');assert.equal(p.state.mode,'rect-unavailable');assert.equal(await p.loadPreview(),false);assert.match(el('static-details').textContent,/rectangular no implementada en P/);
  const target=new URL(el('project-gpu-link').getAttribute('href'),location.href);assert.equal(target.searchParams.get('film'),id);assert.equal(target.searchParams.has('view'),false);assert.equal(globalThis.__rectFixtureLoads,undefined);assert.deepEqual([pCreates,workerCreates,rCreates],[0,0,0]);winEvents.pagehide?.();
  await setup('gpu',target.search.slice(1)+'&preview=raster&rpack=worker');await import(url('src/gpu-player.js')+'?rectpublicR');const g=window.cineforgeGpu;await wait(()=>g.parameterPanel,'R shell');assert.equal(g.state.previewMode,'off');assert.match(el('gpu-live-status').textContent,/Worker R no disponible/);assert.equal(el('gpu-explore-link').hidden,true);assert.equal(el('gpu-explore-link').getAttribute('href')==null,true);assert.equal(globalThis.__rectFixtureLoads,undefined);assert.deepEqual([pCreates,workerCreates,rCreates,previewImports],[0,0,0,0]);
  assert.equal(g.setPreviewMode('raster'),false);assert.equal(g.setPreviewMode('physical'),false);assert.equal(g.runExport(),false);assert.equal(g.startDiagnostic(),false);
  el('gpu-samples').value='1';assert.equal(g.startStill(false),true);await wait(()=>!g.busy,'R done');assert.equal(g.state.hasFrame,true,g.state.error||el('gpu-status').textContent);assert.match(el('gpu-badge').textContent,/RECTÁNGULO R EXPERIMENTAL.*FINAL 1\/1/);assert.deepEqual([rCreates,workerCreates,prepared,presents,globalThis.__rectFixtureFrames],[1,0,1,1,1]);
  const exposure=el('parameter-panel').find(e=>e.id==='parameter-panel-exposure');exposure.value='1.25';exposure.fire('input');assert.match(el('gpu-badge').textContent,/VISTA ANTERIOR/);assert.equal(el('gpu-download').disabled,true);await sleep(250);assert.equal(prepared,1);
  assert.equal(g.startStill(false),true);await wait(()=>!g.busy,'R exposure');assert.equal(g.state.hasFrame,true);assert.equal(last.environment.exposure,1.25);assert.equal(prepared,2);assert.equal(workerCreates,0);
  // The actual public B rectangle stages share cancelFinitePreparation's
  // generation; an edit must abort that pending transaction, not just UI.
  let releaseStage;stageGate=new Promise(r=>releaseStage=r);
  assert.equal(g.startStill(false),true);await sleep(80);
  el('gpu-time').value='.75';el('gpu-time').fire('input');
  assert.equal(rectCancellations,1);releaseStage();await wait(()=>!g.busy,'cancel pending');assert.equal(presents,2);

  winEvents.pagehide?.();
 }finally{hook.deregister();WebGpuRenderer.create=original;}
});
