import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {createFramePreparation,requestFrameGpuPack} from '../src/frame-preparation.js';
import {createProjectParameters,updateProjectParameter,applyProjectParameters,commitParameterBase} from '../src/project-parameters.js';
import {prepareOrdinaryGpuFrame} from '../src/gpu-preparation-core.js';
import {assertGpuPackBinding,assertGpuPackReply} from '../src/gpu-preparation-binding.js';
import {films} from '../examples/films.js';
import {ObservedNodeFrameWorker,actual} from './c68-public-combined-worker-adapter.mjs';
import {baselinePrepare} from './c68-public-baseline.mjs';
import {assertPackParity,hash} from './c68-public-parity.mjs';
const opts=()=>({width:480,height:270,traversalDetail:'directional-xz-ropes'});
const make=()=>createFramePreparation({WorkerClass:ObservedNodeFrameWorker});
const close=async c=>{c.dispose();await Promise.all(actual.filter(w=>w.terminated).map(w=>w.exit));};
const edited=id=>[['exposure',1.45],['sunAzimuth',12],['ambient',.7],['fov',3],['roughness',-.15],['metallic',.1],['materialTint',[.85,.76,.93]],['cameraOffset',[.1,0,.2]],['toneHighlights',.2]].reduce((p,[id,v])=>updateProjectParameter(p,id,v),createProjectParameters(id));
const transfer=films.find(f=>f.id==='transfer');
async function loaded(c,id='transfer',moduleName='',time=.3){const q=new URLSearchParams({film:id,t:String(time)});if(moduleName)q.set('module',moduleName);return c.load(q,{prepareFrame:false});}
async function waitFor(pred,timeout=5000){let s=performance.now();while(!pred()){if(performance.now()-s>timeout)throw Error('timed out waiting for observed worker stage');await delay(5);}}

test('same scene Worker metadata then A/B exact authored+adjusted pack before raw transfer; parameter snapshot and binding',async()=>{
 const c=make();try{
  const info=await loaded(c),w=actual.at(-1),originalMetadata=structuredClone(info.film);assert(!('raw' in info));await waitFor(()=>w.replied.length===1);assert.equal(w.replied[0].payloadBytes,0);
  const B=edited('transfer'),A=commitParameterBase(B);const initial={...B,values:structuredClone(B.values)};
  const promises=[];
  for(const [parameters,mode] of [[initial,'B'],[A,'A']]){
   const snapshot=structuredClone(parameters),t=.3,base=baselinePrepare(applyProjectParameters(transfer.frame(t),snapshot),opts());
   const pending=requestFrameGpuPack(c,{time:t,parameters,...opts()});
   // Mutating caller metadata/parameter state after dispatch cannot bind a
   // different pack to the already-dispatched request.
   parameters.values.exposure=3.95;info.film.id='tampered-host-label';
   const result=await pending;assertPackParity(result.pack,base);assert.equal(result.binding.parameters.mode,mode);assert.equal(result.binding.filmId,'transfer');assert.equal(result.binding.moduleName,'');assert.equal(result.time,t);
   assert(!('raw' in result)&&!('wire' in result));assert.equal(w.dispatched.at(-1).inputTypedBytes,0);assert(w.dispatched.at(-1).jsonUtf8Bytes<10000);
   await waitFor(()=>w.replied.some(r=>r.id===w.dispatched.at(-1).id));const obs=w.replied.find(r=>r.id===w.dispatched.at(-1).id);
   assert.equal(obs.payloadBytes,result.resultBytes);assert(obs.after.every(x=>x===0));assert(!obs.keys.includes('wire'));
   assert.throws(()=>assertGpuPackReply({...result,binding:{...result.binding,time:.4}},result.binding,originalMetadata,''),/stale/);
   const altered=structuredClone(result.binding);altered.parameters.mode=mode==='A'?'B':'A';assert.throws(()=>assertGpuPackReply({...result,binding:altered},result.binding,originalMetadata,''),/stale/);
   assert.throws(()=>assertGpuPackReply({...result,resultBytes:result.resultBytes+4},result.binding,originalMetadata,''),/byte accounting/);
   const bad={...result,pack:{...result.pack,params:{...result.pack.params,u32:result.pack.params.u32.slice()}}};assert.throws(()=>assertGpuPackReply(bad,result.binding,originalMetadata,''),/parameters/);
  }
  assert.equal(actual.filter(x=>x===w).length,1);assert.equal(w.dispatched.filter(r=>r.kind==='pack-ordinary-r').length,2);
  // Mixing pack command into ordinary raw C67 stream leaves its delta cache
  // untouched: same cursor raw response reuses exact mesh objects even though
  // an intervening packed R command generated another frame.
  const r1=await c.frame(.3);const p=await requestFrameGpuPack(c,{time:.4,parameters:edited('transfer'),...opts()});assert(p.pack.scene.triangleCount>0);
  const r2=await c.frame(.3);assert.equal(r1.raw.objects.length,r2.raw.objects.length);assert.equal(r1.raw.objects[0].mesh,r2.raw.objects[0].mesh);assert(r2.timings.reusedMeshes>0);
 }finally{await close(c);}
});
test('guard rejects forged client, cross-project, bad time/route/pose and malformed parameter before dispatch',async()=>{
 const c=make();try{
  await loaded(c);const w=actual.at(-1),o={time:.3,parameters:edited('transfer'),...opts()},n=w.dispatched.length;
  await assert.rejects(requestFrameGpuPack({},o),/no autorizado/);
  await assert.rejects(requestFrameGpuPack(c,{...o,parameters:edited('kinema')}),/Incompatible project/);
  await assert.rejects(requestFrameGpuPack(c,{...o,time:-1}),/cursor mismatch/);
  await assert.rejects(requestFrameGpuPack(c,{...o,traversalDetail:'stack-near-first'}),/compatible R/);
  await assert.rejects(requestFrameGpuPack(c,{...o,pose:{eye:[0,1,1]}}),/request fields/);
  let invokes=0;const bad=edited('transfer');Object.defineProperty(bad.values,'exposure',{enumerable:true,get(){invokes++;return 1;}});
  await assert.rejects(requestFrameGpuPack(c,{...o,parameters:bad}),/accessor/);assert.equal(invokes,0);assert.equal(w.dispatched.length,n);assert.equal(c.closed,false);
 }finally{await close(c);}
});
for(const [id,moduleName,preflight] of [
 ['c65-fog-spot-open-on','c65-finite-dry-chart.js',true],['extended-local-spot-center','extended-lighting-regression.js',false],
 ['extended-local-9-on','extended-lighting-regression.js',false],['c64-lb-legacy8-gaussian','c64-light-bloom-combined.js',false]
])test('protected authored route refuses Worker packed path '+id,async()=>{
 const c=make();try{const m=await loaded(c,id,moduleName,1),w=actual.at(-1);assert.equal(m.film.id,id);const n=w.dispatched.length;
  await assert.rejects(requestFrameGpuPack(c,{time:1,parameters:createProjectParameters(id),...opts()}));
  if(preflight){assert.equal(w.dispatched.length,n);assert.equal(c.closed,false);}else{assert.equal(w.dispatched.length,n+1);assert.equal(c.closed,true);await w.exit;}
 }finally{await close(c);}
});
test('actual hard cancel after small selected Worker pack dispatch; no acceptance, fresh worker recovers', {timeout:30000},async()=>{
 const c=make();let replacement=null;
 try {
  await loaded(c,'transfer','',.3);const w=actual.at(-1),a=new AbortController();let accepted=false;
  const p=requestFrameGpuPack(c,{time:.3,parameters:edited('transfer'),...opts()},{signal:a.signal});const observed=p.then(()=>{accepted=true;return 'accepted';},e=>e.name);
  await waitFor(()=>w.dispatched.at(-1).kind==='pack-ordinary-r');a.abort();assert.equal(await observed,'AbortError');assert.equal(accepted,false);assert.equal(c.closed,true);assert(w.terminated);await w.exit;
  replacement=make();await loaded(replacement);const result=await requestFrameGpuPack(replacement,{time:.3,parameters:edited('transfer'),...opts()});assertPackParity(result.pack,baselinePrepare(applyProjectParameters(transfer.frame(.3),edited('transfer')),opts()));
 }finally{await close(c);if(replacement)await close(replacement);}
});
test('while combined pack is active, new raw request cancels generation and worker instead of returning stale packet',async()=>{
 const c=make();try{await loaded(c,'transfer','',.3);const w=actual.at(-1);
  const p=requestFrameGpuPack(c,{time:.3,parameters:edited('transfer'),...opts()});const observed=assert.rejects(p,{name:'AbortError'});await waitFor(()=>w.dispatched.at(-1).kind==='pack-ordinary-r');
  await assert.rejects(c.frame(.4),{name:'AbortError'});await observed;assert(c.closed&&w.terminated);await w.exit;
 }finally{await close(c);}
});

test('explicit C68 triangle budget refuses oversized geometry without simplification',()=>{
 const frame={objects:[{mesh:{positions:new Float32Array([0,0,0,1,0,0,0,1,0]),normals:new Float32Array([0,0,1,0,0,1,0,0,1]),indices:new Uint32Array(350001*3)}}]};
 assert.throws(()=>prepareOrdinaryGpuFrame(frame,opts()),/GPU triangle budget exceeded: 350001 > 350000/);
});

test('public old artistic shaft and >8/cone routes excluded before any repack (not a change to legacy route)',async()=>{
 const {films:fs}=await import('../examples/extended-lighting-regression.js');
 const ordinary=fs.find(f=>f.id==='extended-local-legacy8').frame(.2);
 const oldShaft={...ordinary,environment:{...ordinary.environment,volumetricFog:{density:.03,scattering:1.2,steps:12}}};
 const {packGpuParams}=await import('../src/webgpu-renderer.js');
 const p=packGpuParams(oldShaft,96,54,1);assert.deepEqual(Array.from(new Uint32Array(p.lightingF32.buffer).slice(0,4)),[8,12,3,0]);
 assert.throws(()=>prepareOrdinaryGpuFrame(oldShaft,opts()),/outside ordinary legacy/);
 for(const id of ['extended-local-9-on','extended-local-spot-center'])assert.throws(()=>prepareOrdinaryGpuFrame(fs.find(f=>f.id===id).frame(.2),opts()),/outside ordinary legacy/);
 const m=prepareOrdinaryGpuFrame(ordinary,opts());assert.equal(m.params.f32.byteLength,448);assert(!m.params.lightingF32);
});

test('public local registry valid explicitly selected project packs; fallback warning and artistic shaft reject, raw local path preserved',async t=>{
 const {mkdtemp,cp,mkdir,writeFile,rm}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const {fileURLToPath,pathToFileURL}=await import('node:url');
 const root=fileURLToPath(new URL('../',import.meta.url)),dir=await mkdtemp(join(tmpdir(),'cineforge-combined-public-local-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 await cp(join(root,'src'),join(dir,'src'),{recursive:true});await mkdir(join(dir,'examples'));await cp(join(root,'package.json'),join(dir,'package.json'));
 const moduleBody=(id,shaft=false)=>`import{box}from'../src/geometry.js';
 const mesh=box();const obj={mesh,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true,material:{kind:'default',color:[.4,.4,.4],roughness:.7,metallic:0,grain:0}};
 export const film={id:'${id}',title:'${id}',duration:8,fps:24,frame:time=>({time,objects:[obj],camera:{eye:[0,0,3],target:[0,0,0],fov:48},sun:{direction:[0,1,0],color:[1,1,1],intensity:1},environment:{skyTop:[0,0,0],skyHorizon:[0,0,0],fogColor:[0,0,0],fogDensity:0,ambient:.2,volumetricFog:${shaft}},lights:[]})};`;
 const records=[{id:'one',time:1.2},{id:'shaft',time:2.7},{id:'missing',time:4.1}].map(r=>({...r,title:r.id,moduleName:r.id+'.js',duration:8,fps:24,status:'draft'}));
 await writeFile(join(dir,'examples/films.js'),moduleBody('alta')+'\nexport const films=[film];');
 await writeFile(join(dir,'examples/research-catalog.js'),'export const researchEntries=[];');
 await writeFile(join(dir,'examples/local-projects.js'),'export const localProjects='+JSON.stringify(records)+';');
 await writeFile(join(dir,'examples/one.js'),moduleBody('one'));
 await writeFile(join(dir,'examples/shaft.js'),moduleBody('shaft',true));
 const {createFramePreparation:create,requestFrameGpuPack:request}=await import(pathToFileURL(join(dir,'src/frame-preparation.js')));
 for(const [query,id,warning,protectedRoute] of [['film=one&module=one.js','one',false,false],['','shaft',true,true],['film=shaft&module=shaft.js','shaft',false,true]]){
  const c=create({WorkerClass:ObservedNodeFrameWorker});try{
   const result=await c.load(new URLSearchParams(query),{prepareFrame:false});assert.equal(result.film.id,id);assert.equal(Boolean(result.warning),warning);
   const w=actual.at(-1),n=w.dispatched.length,requestData={time:result.time,parameters:createProjectParameters(id),...opts()};
   if(warning){await assert.rejects(request(c,requestData),/Selección Worker R no verificada/);assert.equal(w.dispatched.length,n);const raw=await c.frame(result.time);assert.equal(raw.raw.environment.volumetricFog,true);}
   else if(protectedRoute){await assert.rejects(request(c,requestData),/outside ordinary legacy/);assert(c.closed);}
   else{const packed=await request(c,requestData);const direct=(await import(pathToFileURL(join(dir,'examples/one.js')))).film.frame(result.time);assertPackParity(packed.pack,baselinePrepare(direct,opts()));assert.equal(packed.binding.moduleName,'one.js');}
  }finally{await close(c);}
 }
});

test('receiver rejects hidden alias backing and incoherent timings without recomputing BVH',async()=>{
 const {checkPreparedResult}=await import('../src/gpu-preparation-contract.js');const prepared=prepareOrdinaryGpuFrame(transfer.frame(.3),opts());assert.equal(checkPreparedResult(prepared,opts()),prepared);
 const badBacking=new Float32Array(prepared.scene.triangles.length+2);badBacking.set(prepared.scene.triangles,1);
 assert.throws(()=>checkPreparedResult({...prepared,scene:{...prepared.scene,triangles:badBacking.subarray(1,-1)}},opts()),/packed geometry/);
 assert.throws(()=>checkPreparedResult({...prepared,timings:{...prepared.timings,paramsMs:-1}},opts()),/timing/);
 assert.throws(()=>checkPreparedResult({...prepared,expected:{...prepared.expected,classification:new Uint8Array(1)}},opts()),/mask/);
});
