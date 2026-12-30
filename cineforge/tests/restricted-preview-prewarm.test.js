import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,cp,mkdir,writeFile,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {recordingGL} from './renderer-mesh-cache-harness.mjs';
import {NodeFrameWorker} from './frame-preparation-node-adapter.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(fn,label){for(let i=0;i<1000;i++){if(fn())return;await delay(5);}throw Error('timeout '+label);}
const fixture=`
import {box} from '../src/geometry.js';
import {earthAtmosphere} from '../src/physical-atmosphere.js';
const mesh=box(.6,.5,.4);
const base={kind:'default',color:[.45,.38,.32],roughness:.5,metallic:0,grain:0};
export const films=['late-coat','late-substrate','late-atmosphere','plain'].map(id=>({
 id,title:id,duration:2,fps:24,frame:time=>{
  const active=time>=.5,material={...base},environment={fogDensity:0,ambient:.2,exposure:1};
  if(id==='late-coat'&&active){material.clearcoat=.8;material.clearcoatRoughness=.15;}
  if(id==='late-substrate'&&active)material.energySubstrate='paired-fresnel';
  if(id==='late-atmosphere'&&active)environment.atmosphere=earthAtmosphere;
  return {time,objects:[{mesh,material}],camera:{eye:[0,1.2,3],target:[0,0,0],fov:48},sun:{direction:[.3,1,.4],intensity:2,color:[1,1,1],angularRadius:0},environment,lights:[]};
 }
}));`;
async function entry(t,id,{exportMode=false,worker=false,initialTime=.1}={}){
 const dir=await mkdtemp(join(tmpdir(),'cineforge-restricted-preview-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 await cp(join(root,'src'),join(dir,'src'),{recursive:true});await mkdir(join(dir,'examples'));
 await cp(join(root,'package.json'),join(dir,'package.json'));
 await writeFile(join(dir,'examples/films.js'),fixture);await writeFile(join(dir,'examples/research-catalog.js'),'export const researchEntries=[];');await writeFile(join(dir,'examples/local-projects.js'),'export const localProjects=[];');
 const mocked=recordingGL({useHashes:false}),g=mocked.g,programs=[],events=[],draws=[],calls=[],workers=[];
 let held=false,fail=false,rafId=0;const raf=new Map(),els=new Map(),winEvents={},docEvents={};
 const create=g.createProgram,query=g.getProgramParameter,shaderQuery=g.getShaderParameter,compile=g.compileShader;
 g.createProgram=()=>{const p=create();programs.push(p);return p;};
 g.getExtension=name=>name==='KHR_parallel_shader_compile'?{COMPLETION_STATUS_KHR:g.COMPLETION_STATUS_KHR}:null;
 g.compileShader=s=>{events.push(['compile']);compile(s);};
 g.getProgramParameter=(p,k)=>{
  if(k===g.COMPLETION_STATUS_KHR){events.push(['poll',p.id]);if(!held)p.complete=true;return !!p.complete;}
  if(k===g.LINK_STATUS){events.push(['link-status',p.id,!!p.complete]);return !fail;}
  return query(p,k);
 };
 g.getShaderParameter=(s,k)=>{events.push(['shader-status',k]);return shaderQuery(s,k);};
 class Elem{
  constructor(tag='DIV'){this.tagName=tag;this.value='';this.attrs={};this.children=[];this.dataset={};this.events={};this.style={setProperty(){}};this.classList={add(){},toggle(){}};this.hidden=false;this.textContent='';this.width=64;this.height=32;}
  append(...items){this.children.push(...items)}addEventListener(k,f){this.events[k]=f}setAttribute(k,v){this.attrs[k]=String(v)}getAttribute(k){return this.attrs[k]}removeAttribute(k){delete this.attrs[k]}pause(){}load(){}
  getBoundingClientRect(){return {left:0,width:64,height:32}}focus(){}querySelector(){return new Elem()}
  getContext(name){return name==='2d'?{drawImage(){}}:g;}
 }
 const el=id=>{if(!els.has(id))els.set(id,new Elem());return els.get(id);};
 for(const m of (await readFile(join(root,'index.html'),'utf8')).matchAll(/\bid="([^"]+)"/g))el(m[1]);
 el('project-study-list').replaceChildren=function(...items){this.children=items;};
 const q='?film='+id+'&t='+initialTime+'&w=64&h=32'+(exportMode?'&ui=0':'');
 globalThis.location={search:q,href:'https://e.test/'+q};globalThis.history={state:null,replaceState(_s,_t,href){location.href=href;location.search=new URL(href).search;}};
 globalThis.document={body:new Elem(),getElementById:id=>{assert.ok(els.has(id),id);return el(id)},querySelector:()=>new Elem(),addEventListener(k,f){docEvents[k]=f;},createElement:tag=>new Elem(tag)};
 globalThis.window={addEventListener(k,f){winEvents[k]=f;},devicePixelRatio:1};globalThis.cancelAnimationFrame=x=>raf.delete(x);globalThis.requestAnimationFrame=fn=>{raf.set(++rafId,fn);return rafId;};
 globalThis.ResizeObserver=class{observe(){}};globalThis.Image=class{set src(s){this._src=s;}get src(){return this._src}};
 globalThis.BroadcastChannel=class{addEventListener(){}};globalThis.fetch=async()=>({ok:false});globalThis.Worker=worker?class extends NodeFrameWorker{constructor(url){super(url);workers.push(this);}}:undefined;
 // Instrument actual Renderer.draw and KHR program polling, not a replaced
 // renderer; mock host does not claim output pixels or browser time.
 const {Renderer}=await import(pathToFileURL(join(dir,'src/renderer.js')));
 const render=Renderer.prototype.render,prepare=Renderer.prototype.prepareFrameAsync;
 Renderer.prototype.render=function(frame,options){const stats=render.call(this,frame,options);draws.push({time:frame.time,coat:!!stats.experimentalClearcoat,substrate:!!stats.experimentalSubstrateEnergy,atmosphere:!!stats.experimentalAtmosphere,width:this.canvas.width,height:this.canvas.height,eye:[...frame.camera.eye]});return stats;};
 Renderer.prototype.prepareFrameAsync=function(frame,options){calls.push(frame.time);return prepare.call(this,frame,options);};
 await import(pathToFileURL(join(dir,'src/player.js')));
 const p=window.cineforge;
 if(exportMode)await wait(()=>p.ready,'export ready');
 else{assert.equal(p.state.mode,'pending');assert.equal(programs.length,0);assert.equal(await p.loadPreview(),true);}
 t.after(()=>{winEvents.pagehide?.();p.renderer?.dispose();});
 assert.equal(draws.length,1);assert.equal(draws[0].time,initialTime);if(initialTime<.5)assert.equal(programs.length,3);
 return {p,el,programs,events,draws,calls,workers,held:v=>{held=v;},fail:v=>{fail=v;},tick:now=>{for(const [k,f] of [...raf]){raf.delete(k);f(now)}},rafCallbacks:()=>[...raf.values()],winEvents,docEvents};
}
function syncStatus(events){return events.filter(e=>e[0]==='shader-status'||e[0]==='link-status'&&!e[2]);}
const routes=[['late-coat','coat',1],['late-substrate','substrate',1],['late-atmosphere','atmosphere',2]];

if(process.env.C93_BASELINE==='1'){
 for(const [id,flag,n] of routes)test('release baseline late activation reproduces direct synchronous query: '+id,async t=>{
  const m=await entry(t,id),start=m.events.length,pre=m.calls.length;
  assert.equal(m.p.setTime(.8),true);
  assert.equal(m.draws.length,2);assert.equal(m.draws.at(-1)[flag],true);
  assert.equal(m.calls.length,pre);assert.equal(m.programs.length,3+n);
  const e=m.events.slice(start),sync=syncStatus(e);assert.equal(sync.length,n*3);assert.equal(e.filter(x=>x[0]==='poll').length,0);
  console.log(JSON.stringify({route:id,optionalPrograms:n,syncStatusQueries:sync.length,optionalPolls:0,preparationCalls:0,drawTime:m.draws.at(-1).time}));
 });
}else{
 for(const [id,flag,n] of routes)test('late restricted activation preserves old frame, async compiles once and commits latest only: '+id,async t=>{
  const m=await entry(t,id),start=m.events.length;
  m.held(true);const stale=m.p.setTime(.7);assert.equal(typeof stale?.then,'function');assert.equal(m.draws.length,1);
  await wait(()=>m.events.slice(start).some(e=>e[0]==='poll'),'KHR poll');
  assert.equal(m.programs.length,3+n);assert.equal(syncStatus(m.events.slice(start)).length,0);
  assert.match(m.el('quality-badge').textContent,/PREPARANDO SHADERS/);
  const latest=m.p.setTime(.8);assert.equal(typeof latest?.then,'function');assert.equal(m.draws.length,1);
  m.held(false);assert.deepEqual(await Promise.all([stale,latest]),[false,true]);
  assert.equal(m.draws.length,2);assert.equal(m.draws.at(-1).time,.8);assert.equal(m.draws.at(-1)[flag],true);
  assert.equal(m.programs.length,3+n);assert.equal(syncStatus(m.events.slice(start)).length,0);
  assert.equal(m.p.setTime(.2),true);assert.equal(m.p.setTime(.9),true);assert.equal(m.programs.length,3+n);
  assert.equal(m.draws.at(-1)[flag],true);assert.equal(m.draws.length,4);
 });
 test('pending first activation is superseded by warm OFF, no stale draw and no repeat warmup',async t=>{
  const m=await entry(t,'late-coat');m.held(true);const active=m.p.setTime(.8);
  await wait(()=>m.programs.length===4,'coat allocated');
  assert.equal(m.p.setTime(.3),true);assert.equal(await active,false);assert.equal(m.draws.at(-1).time,.3);
  m.held(false);await wait(()=>m.p.renderer.clearcoatProgram,'background optional group');
  assert.equal(m.draws.length,2);assert.equal(m.p.setTime(.9),true);assert.equal(m.programs.length,4);assert.equal(m.draws.at(-1).coat,true);
 });
 test('late compile failure retains valid renderer/canvas and exact error; passive repeat does not retry',async t=>{
  const m=await entry(t,'late-coat');const renderer=m.p.renderer;
  m.held(true);const result=m.p.setTime(.8);await wait(()=>m.programs.length===4,'coat allocated');
  m.fail(true);m.held(false);
  assert.equal(await result,false);assert.equal(m.draws.length,1);assert.equal(m.p.state.mode,'live');assert.equal(m.p.renderer,renderer);
  assert.match(m.p.state.error,/CineForge link \(barniz\)/);assert.match(m.p.state.error,/Se conserva la vista de 0.10 s/);assert.match(m.el('quality-badge').textContent,/ERROR DE SHADER/);
  m.docEvents.visibilitychange();m.tick(100);assert.equal(m.programs.length,4);assert.equal(m.draws.length,1);
  // New explicit scrub of the same failed cursor permits one retry.
  m.fail(false);assert.equal(await m.p.setTime(.8),true);assert.equal(m.programs.length,5);assert.equal(m.draws.length,2);
  assert.equal(m.draws.at(-1).coat,true);assert.equal(m.p.state.error,'');
 });
 test('late A/B failure leaves prior two views and does not recurse into same cold compile',async t=>{
  const m=await entry(t,'late-substrate');assert.equal(m.p.setCompareMode(true),true);assert.equal(m.draws.length,3);
  const renderer=m.p.renderer;
  m.held(true);const result=m.p.setTime(.8);await wait(()=>m.programs.length===4,'substrate allocated');
  m.fail(true);m.held(false);assert.equal(await result,false);assert.equal(m.draws.length,3);assert.equal(m.p.renderer,renderer);assert.equal(m.p.state.compareActive,true);
  assert.equal(m.programs.length,4);assert.match(m.p.state.error,/CineForge link \(sustrato\)/);
  m.docEvents.visibilitychange();m.tick(100);assert.equal(m.programs.length,4);assert.equal(m.draws.length,3);
  assert.equal(m.p.setTime(.3),true);assert.equal(m.draws.length,5);assert.equal(m.p.state.error,'');
 });
 test('project switch aborts pending request and does not commit its frame',async t=>{
  const m=await entry(t,'late-atmosphere');m.held(true);const result=m.p.setTime(.8);
  await wait(()=>m.programs.length===5,'atmosphere group');
  m.el('film-select').events.change({target:{value:'plain'}});
  assert.equal(await result,false);assert.equal(m.draws.length,1);assert.equal(m.p.state.mode,'pending');
  m.held(false);assert.equal(await m.p.loadPreview(),true);assert.equal(m.draws.length,2);
  assert.equal(m.p.state.film.id,'plain');assert.equal(m.draws.at(-1).time,0);
 });
 test('cold A/B uses one program and retains existing canvas until latest requested dimensions commit',async t=>{
  const m=await entry(t,'late-coat');assert.equal(m.p.setCompareMode(true),true);assert.equal(m.draws.length,3);
  m.held(true);const old=m.p.setTime(.8);await wait(()=>m.programs.length===4,'coat allocated');
  // No side draw and no implicit pixel erase while a program is cold.
  assert.equal(m.draws.length,3);m.p.resize(96,48);
  assert.deepEqual([m.p.getCanvas().width,m.p.getCanvas().height],[64,32]);
  m.held(false);assert.equal(await old,false);
  await wait(()=>m.draws.length===5,'both latest compare sides');
  assert.equal(m.programs.length,4);assert.deepEqual(m.draws.slice(-2).map(d=>[d.time,d.coat,d.width,d.height]),[[.8,true,96,48],[.8,true,96,48]]);
  assert.ok(m.el('ab-wipe-status').textContent.includes('0.80'));
 });
 test('actual Worker frame preparation caller resolves only after its cold program and current draw',async t=>{
  const m=await entry(t,'late-substrate',{worker:true});assert.equal(m.workers.length,1);assert.equal(m.p.state.cpuPreparation.mode,'worker');
  m.held(true);const first=m.p.setTime(.6);await wait(()=>m.programs.length===4,'Worker cold substrate');
  assert.equal(m.draws.length,1);assert.equal(m.p.state.cpuPreparation.displayedTime,.1);
  const latest=m.p.setTime(.8);
  await wait(()=>!m.p.state.cpuPreparation.pending,'latest Worker result');
  m.held(false);assert.deepEqual(await Promise.all([first,latest]),[false,true]);
  assert.equal(m.draws.length,2);assert.equal(m.draws.at(-1).time,.8);assert.equal(m.draws.at(-1).substrate,true);
  assert.equal(m.p.state.cpuPreparation.displayedTime,.8);assert.equal(m.programs.length,4);
 });
 test('playback holds cursor during cold program without accumulating compile duration or extra warmup',async t=>{
  const m=await entry(t,'late-coat');m.held(true);m.p.play();m.tick(100);m.tick(600);
  await wait(()=>m.programs.length===4,'playback coat allocated');
  assert.ok(Math.abs(m.p.state.time-.6)<1e-10);const count=m.draws.length;
  m.tick(1100);m.tick(6100);assert.ok(Math.abs(m.p.state.time-.6)<1e-10);assert.equal(m.draws.length,count);
  m.held(false);await wait(()=>m.draws.length===count+1,'playback latest');
  m.tick(6116);assert.ok(Math.abs(m.p.state.time-.6)<1e-10);assert.equal(m.draws.length,count+1);m.tick(6132);assert.ok(Math.abs(m.p.state.time-.616)<1e-10);assert.equal(m.programs.length,4);m.p.pause();
 });
 test('playback with zero RAF during link resumes without cursor jump or duplicate draw',async t=>{
  const m=await entry(t,'late-coat');m.held(true);m.p.play();m.tick(100);m.tick(600);
  await wait(()=>m.programs.length===4,'playback coat allocated');const count=m.draws.length;
  m.held(false);await wait(()=>m.draws.length===count+1,'playback latest');
  m.tick(5000);assert.ok(Math.abs(m.p.state.time-.6)<1e-10);assert.equal(m.draws.length,count+1);
  m.tick(5016);assert.ok(Math.abs(m.p.state.time-.616)<1e-10);assert.equal(m.draws.length,count+2);m.p.pause();
 });
 // The old exact-end waiter must be superseded by explicit Play rewind.
 // Main/Worker and all three restricted shader families share this boundary.
 for(const [id,flag,n] of routes)for(const worker of [false,true])test(`cold end Play rewind advances while stale shader is held: ${id} ${worker?'Worker':'main'}`,async t=>{
  const m=await entry(t,id,{worker});m.held(true);
  const old=m.p.setTime(2);await wait(()=>m.programs.length===3+n,`${id} cold end program`);
  assert.equal(m.draws.length,1);assert.equal(m.p.state.time,2);
  m.p.play();assert.equal(m.p.state.time,0);m.tick(100);
  await wait(()=>m.draws.length===2,'rewound neutral frame while obsolete shader is held');
  assert.equal(await old,false);assert.equal(m.draws.at(-1).time,0);assert.equal(m.draws.at(-1)[flag],false);
  m.tick(300);await wait(()=>m.draws.length===3,'continued timeline before old shader completes');
  assert.ok(Math.abs(m.draws.at(-1).time-.2)<1e-10);assert.equal(m.draws.at(-1)[flag],false);
  const property=flag==='coat'?'clearcoatProgram':flag==='substrate'?'energySubstrateProgram':'atmospherePrograms';
  m.held(false);await wait(()=>m.p.renderer[property],'abandoned shader group completes independently');
  assert.equal(m.draws.length,3);assert.equal(m.programs.length,3+n);assert.ok(Math.abs(m.p.state.time-.2)<1e-10);
  m.p.pause();
 });
 // The recovered frame reapplies current camera controls. A RAF queued while
 // the driver was linking already contributed its demand and must not redraw.
 for(const [id,flag,n] of routes)for(const worker of [false,true])test(`idle queued RAF should not redraw already-subsumed recovered pose: ${id} ${worker?'Worker':'main'}`,async t=>{
  const m=await entry(t,id,{worker}),before=m.draws.at(-1).eye;
  m.held(true);const old=m.p.setTime(.8);await wait(()=>m.programs.length===3+n,`${id} optional program cold`);
  assert.equal(m.draws.length,1);
  m.el('canvas').events.wheel({preventDefault(){},deltaY:30});
  assert.ok(m.p.state.orbit.zoom>1);
  const queued=m.rafCallbacks();assert.equal(queued.length,1,'camera demand queues one paused RAF');
  m.held(false);assert.equal(await old,true);assert.equal(m.draws.length,2);
  assert.equal(m.draws.at(-1).time,.8);assert.equal(m.draws.at(-1)[flag],true);
  const recovered=m.draws.at(-1).eye;assert.notDeepEqual(recovered,before,'latest camera is already consumed by recovered draw');
  m.tick(500);await delay(30);
  console.log(JSON.stringify({id,worker,drawTimes:m.draws.map(d=>d.time),eyes:m.draws.map(d=>d.eye),programs:m.programs.length,orbitZoom:m.p.state.orbit.zoom}));
  assert.equal(m.draws.length,2,'queued observer should be subsumed by latest async commit');
  assert.equal(m.rafCallbacks().length,0);
  // New genuine input must still draw. Simulate an already-dispatched stale
  // callback despite cancellation; its old epoch cannot consume the new RAF.
  m.el('canvas').events.wheel({preventDefault(){},deltaY:20});
  assert.equal(m.rafCallbacks().length,1);
  queued[0](550);
  assert.equal(m.draws.length,2,'stale captured callback must be inert');
  assert.equal(m.rafCallbacks().length,1,'new camera redraw remains queued');
  m.tick(600);await wait(()=>m.draws.length===3,'new genuine camera draw');
  assert.notDeepEqual(m.draws.at(-1).eye,recovered);assert.equal(m.draws.at(-1).time,.8);assert.equal(m.draws.at(-1)[flag],true);
  m.tick(700);assert.equal(m.draws.length,3);assert.equal(m.programs.length,3+n);
  console.log(JSON.stringify({id,worker,staleCallbackInert:true,latestEye:m.draws.at(-1).eye,drawTimes:m.draws.map(d=>d.time)}));
 });
 for(const worker of [false,true])test(`ordinary paused camera input still coalesces real edits: ${worker?'Worker':'main'}`,async t=>{
  const m=await entry(t,'plain',{worker}),before=m.draws.at(-1).eye;
  m.el('canvas').events.wheel({preventDefault(){},deltaY:12});m.el('canvas').events.wheel({preventDefault(){},deltaY:15});
  assert.equal(m.rafCallbacks().length,1);m.tick(100);await wait(()=>m.draws.length===2,'ordinary camera draw');
  assert.notDeepEqual(m.draws.at(-1).eye,before);m.tick(200);assert.equal(m.draws.length,2);assert.equal(m.programs.length,3);
 });
 test('already active initial cursor does one authored draw and prewarms exact optional programs',async t=>{
  const m=await entry(t,'late-atmosphere',{initialTime:.8});assert.equal(m.draws.length,1);
  assert.equal(m.draws[0].atmosphere,true);assert.equal(m.programs.length,5);assert.equal(syncStatus(m.events).length,0);
  assert.deepEqual(m.calls,[.8]);
 });
 test('context loss and pagehide invalidate waiting continuation without committing pose',async t=>{
  for(const kind of ['webglcontextlost','pagehide']){
    const m=await entry(t,'late-substrate');m.held(true);const result=m.p.setTime(.8);await wait(()=>m.programs.length===4,'cold substrate');
    if(kind==='pagehide')m.winEvents.pagehide();
    else m.p.getCanvas().events.webglcontextlost({preventDefault(){}});
    assert.equal(await result,false);m.held(false);await delay(60);assert.equal(m.draws.length,1);
  }
 });
 test('explicit export retains old synchronous constructor and its late-route draw',async t=>{
  const m=await entry(t,'late-coat',{exportMode:true}),start=m.events.length;
  assert.equal(m.p.setTime(.8),true);assert.equal(m.draws.at(-1).coat,true);
  assert.equal(syncStatus(m.events.slice(start)).length,3);assert.equal(m.calls.length,0);
 });
}
