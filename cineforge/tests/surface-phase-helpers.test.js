import test from 'node:test';
import assert from 'node:assert/strict';
import {box} from '../src/geometry.js';
import {withMachiningPhase} from '../src/machining-phase.js';
import {withSurfacePhase,ensureSurfacePhase,PHASE_REQUIRED_MATERIAL_KINDS,validateMaterialPhaseRequirements} from '../src/surface-phase.js';
import {buildGpuScene,MATERIAL_KIND,GPU_MATERIAL_FLOATS,GPU_TRIANGLE_FLOATS} from '../src/gpu-scene.js';
const names=['shell-nacre','shell-nacre-interior','phase-pigment-worn','phase-laminate-worn','machined-metal','brushed-metal'];
const ids=[20,21,22,23,37,38];
const phaseKeys=[15,19,23];
const mesh=(positions=[0,0,0,1,0,0,0,1,0],indices=[0,1,2])=>({positions:new Float32Array(positions),normals:new Float32Array(Array.from({length:positions.length/3},()=>[0,0,1]).flat()),indices:new Uint32Array(indices)});
const frame=(mesh,spec={},extra={})=>({objects:[{mesh,material:{color:[.4,.5,.6],...spec},...extra}]});
const values=(packed)=>phaseKeys.map(k=>packed.triangles[k]);
const exactGeometry=(a,b)=>{for(const k of ['positions','normals','indices'])assert.equal(a[k],b[k],k);};
const snapshot=m=>Object.fromEntries(['positions','normals','indices'].map(k=>[k,Array.from(m[k])]));
const errorFor=name=>new RegExp(name+'[\\s\\S]*(growth|surface) phase','i');

test('exported phase material names are frozen and correspond to actual physical GPU IDs',()=>{
 assert.deepEqual(PHASE_REQUIRED_MATERIAL_KINDS,names);assert.ok(Object.isFrozen(PHASE_REQUIRED_MATERIAL_KINDS));assert.deepEqual(names.map(k=>MATERIAL_KIND[k]),ids);
 assert.equal(GPU_MATERIAL_FLOATS,8);assert.equal(GPU_TRIANGLE_FLOATS,24);
});
test('canonical ensure reuses authored phase and promotes valid growth alias without geometry mutation',()=>{
 const raw=mesh(),before=snapshot(raw),canonical=new Float32Array([3,5,8]),alias=new Float32Array([1,2,4]);
 const a=Object.freeze({...raw,surfacePhase:canonical,growth:alias,source:'A'});assert.equal(ensureSurfacePhase(a,{mode:'radial',scale:3}),a);assert.equal(a.surfacePhase,canonical);
 const b=Object.freeze({...raw,growth:alias,source:'B'}),promoted=ensureSurfacePhase(b);assert.notEqual(promoted,b);assert.equal(b.surfacePhase,undefined);assert.equal(promoted.surfacePhase,alias);assert.equal(promoted.growth,alias);assert.equal(promoted.source,'B');exactGeometry(promoted,b);assert.equal(ensureSurfacePhase(promoted),promoted);
 const c=Object.freeze({...raw,surfacePhase:undefined,growth:alias});assert.equal(ensureSurfacePhase(c).surfacePhase,alias);
 const d=Object.freeze({...raw,surfacePhase:null,growth:alias});assert.equal(ensureSurfacePhase(d).surfacePhase,alias);
 // The canonical field remains authoritative, even if an unused alias is invalid.
 const unused=Object.freeze({...raw,surfacePhase:canonical,growth:new Float32Array([NaN])});assert.equal(ensureSurfacePhase(unused),unused);
 assert.deepEqual(snapshot(raw),before);assert.deepEqual(Array.from(alias),[1,2,4]);assert.deepEqual(Array.from(canonical),[3,5,8]);
 const wrapped=withSurfacePhase(raw,[7,11,13]);exactGeometry(wrapped,raw);assert.deepEqual(Array.from(wrapped.surfacePhase),[7,11,13]);
});
test('invalid authored authoritative phase is reported, not repaired or silently replaced by the growth alias',()=>{
 const m=mesh(),good=new Float32Array([1,2,3]);
 for(const invalid of [[1,2,3],new Float64Array([1,2,3]),new Float32Array([1,2]),new Float32Array([1,NaN,3]),new Float32Array([1,Infinity,3]),false]){
  const bad={...m,surfacePhase:invalid,growth:good};assert.throws(()=>ensureSurfacePhase(bad),/Surface phase must contain one finite value per vertex/i);assert.equal(bad.surfacePhase,invalid);assert.equal(bad.growth,good);
  assert.throws(()=>validateMaterialPhaseRequirements(frame(bad,{kind:'phase-pigment-worn'})),/surface phase.*phase-pigment-worn/i);assert.throws(()=>buildGpuScene(frame(bad,{kind:'phase-pigment-worn'})),/surface phase.*phase-pigment-worn/i);
  const growthOnly={...m,growth:invalid};assert.throws(()=>ensureSurfacePhase(growthOnly),/Surface phase must contain one finite value per vertex/i);assert.equal(growthOnly.surfacePhase,undefined);
 }
});
test('deterministic planar phase is a unit projection; scale linear in local units, all arrays and metadata retained',()=>{
 const m=Object.freeze({...mesh([0,0,0,1,0,0,0,2,0]),tag:'mesh'}),before=snapshot(m);
 const a=ensureSurfacePhase(m),b=ensureSurfacePhase(m,{mode:'planar',scale:4}),c=ensureSurfacePhase(m,{mode:'planar'});
 assert.equal(m.surfacePhase,undefined);assert.notEqual(a,m);assert.equal(a.tag,'mesh');exactGeometry(a,m);exactGeometry(b,m);assert.deepEqual(snapshot(m),before);
 const k=Math.hypot(.85,1.15,.65);assert.deepEqual(Array.from(a.surfacePhase),[0,Math.fround(.85/k),Math.fround(2*1.15/k)]);assert.deepEqual(Array.from(c.surfacePhase),Array.from(a.surfacePhase));
 for(let i=0;i<3;i++)assert.ok(Math.abs(b.surfacePhase[i]-4*a.surfacePhase[i])<1e-6);assert.equal(ensureSurfacePhase(a,{mode:'radial',scale:5}),a);
});
test('radial local-Y distance is seam-free even across the negative X axis and at the axis; all terms scale',()=>{
 const eps=1e-5,m=mesh([-1,0,eps,-1,0,-eps,-2,1,0,0,8,0],[0,1,2,0,2,3]);
 const a=ensureSurfacePhase(m,{mode:'radial',scale:1}),b=ensureSurfacePhase(m,{mode:'radial',scale:3});exactGeometry(a,m);
 assert.equal(a.surfacePhase[0],a.surfacePhase[1]);assert.equal(a.surfacePhase[2],2);assert.equal(a.surfacePhase[3],0);assert.ok(Math.abs(Math.atan2(eps,-1)-Math.atan2(-eps,-1))>6);
 for(let i=0;i<4;i++){const expected=Math.fround(Math.hypot(m.positions[3*i],m.positions[3*i+2])*3);assert.equal(b.surfacePhase[i],expected);assert.ok(Number.isFinite(a.surfacePhase[i]));}
 // Across the formerly discontinuous triangle edge, interpolation is constant
 // between the two equal radii. Tessellated radius is not exact within curved faces.
 assert.equal((a.surfacePhase[0]+a.surfacePhase[1])/2,a.surfacePhase[0]);
});
test('strict helper options are validated even for existing phase; overflow is rejected and no hidden replacement',()=>{
 const m=mesh(),authored=withSurfacePhase(m,[1,2,3]);
 for(const invalid of [null,[],42,{mode:'angular'},{mode:0},{mode:null},{scale:0},{scale:-1},{scale:Infinity},{scale:-Infinity},{scale:NaN},{scale:'2'},{scale:null},{scsle:1}])for(const x of [m,authored])assert.throws(()=>ensureSurfacePhase(x,invalid),/surface phase|ensureSurfacePhase/i);
 assert.throws(()=>ensureSurfacePhase(mesh([0,0,0,1e20,0,0,0,1e20,0]),{scale:1e30}),/Surface phase must contain finite values/i);
 assert.deepEqual(Array.from(authored.surfacePhase),[1,2,3]);assert.equal(m.surfacePhase,undefined);
 // Very small positive scale follows F32 rounding, not an implicit clamp.
 assert.deepEqual(Array.from(ensureSurfacePhase(m,{scale:Number.MIN_VALUE}).surfacePhase),[0,0,0]);
});
test('new helper rejects malformed indexed mesh; degenerate geometric triangles remain unchanged and separate GPU rejection',()=>{
 const m=mesh();const invalid=[null,undefined,{}, {...m,positions:new Float32Array()}, {...m,positions:new Float32Array([0,1])}, {...m,normals:new Float32Array([0,0,1])}, {...m,normals:new Float32Array([NaN,0,1,0,0,1,0,0,1])}, {...m,positions:new Float32Array([0,Infinity,0,1,0,0,0,1,0])}, {...m,positions:[0,0,0,1,0,0,0,1,0]}, {...m,indices:new Uint32Array()}, {...m,indices:new Uint32Array([0,1])}, {...m,indices:new Uint32Array([0,1,3])}, {...m,indices:new Uint16Array([0,1,2])}];
 for(const x of invalid)assert.throws(()=>ensureSurfacePhase(x),/Mesh|triangle index/i);
 const degenerate=mesh([0,0,0,0,1,0,0,2,0]),a=ensureSurfacePhase(degenerate,{mode:'radial'});exactGeometry(a,degenerate);assert.deepEqual(Array.from(a.surfacePhase),[0,0,0]);
 const f=frame(a,{kind:'phase-pigment-worn'});assert.equal(validateMaterialPhaseRequirements(f),f);assert.throws(()=>buildGpuScene(f),/only degenerate triangles/i);
});
test('physical preflight and pack agree on the six names, numeric IDs including fractional, legacy aliases, and opacity',()=>{
 const m=mesh(),a=withSurfacePhase(m,[11,13,17]);
 for(let i=0;i<names.length;i++)for(const material of [{kind:names[i]},{materialName:names[i]},{kind:ids[i]},{kind:ids[i]+.7},{materialName:ids[i]+.2},{kind:null,materialName:names[i]}])for(const opacity of [1,.5,0]){
  const missing=frame(m,{...material,opacity}),good=frame(a,{...material,opacity});
  assert.throws(()=>validateMaterialPhaseRequirements(missing),errorFor(names[i]));assert.throws(()=>buildGpuScene(missing),errorFor(names[i]));
  assert.equal(validateMaterialPhaseRequirements(good),good);const s=buildGpuScene(good);assert.deepEqual(values(s),[11,13,17]);assert.equal(Math.floor(s.materials[7]),ids[i]);
 }
});
test('supplied phase validation follows stock precedence on optional foliage and permits hidden/meshless objects',()=>{
 const m=mesh(),phase=new Float32Array([11,13,17]),valid={...m,growth:phase};
 for(const kind of ['leaf','foliage','leaf-surface-parity','leaf-thin-parity','leaf-reflect-parity','water','steel']){
  const f=frame(m,{kind});assert.equal(validateMaterialPhaseRequirements(f),f);assert.equal(buildGpuScene(f).triangleCount,1);
  const g=frame(valid,{kind});assert.equal(validateMaterialPhaseRequirements(g),g);assert.deepEqual(values(buildGpuScene(g)),[11,13,17]);
  const bad=frame({...m,growth:new Float32Array([NaN,0,1])},{kind});assert.throws(()=>validateMaterialPhaseRequirements(bad),/Surface phase must contain one finite value per vertex/i);assert.throws(()=>buildGpuScene(bad),/Surface phase must contain one finite value per vertex/i);
 }
 const preferred=frame(m,{kind:'leaf',materialName:'shell-nacre'});assert.equal(validateMaterialPhaseRequirements(preferred),preferred);assert.equal(buildGpuScene(preferred).materials[7],12);
 const f={objects:[null,undefined,{mesh:m,material:{kind:'shell-nacre'},visible:false},{material:{kind:'phase-pigment-worn'}},{mesh:m,material:{kind:'leaf'}}]};assert.equal(validateMaterialPhaseRequirements(f),f);assert.equal(buildGpuScene(f).triangleCount,1);
 for(const invalid of [null,{},[],{objects:null},{objects:'mesh'}])assert.throws(()=>validateMaterialPhaseRequirements(invalid),/frame\.objects/i);
});
test('authored preflight rejects malformed coercible nonprimitive/nonfinite kinds, not silently missing phase',()=>{
 const m=mesh(),boxed=new String('shell-nacre');assert.throws(()=>buildGpuScene(frame(m,{kind:boxed})),/growth phase/i);
 for(const kind of [boxed,new Number(20),{toString(){return 'shell-nacre';}},Symbol('shell-nacre'),true,false,NaN,Infinity,-Infinity])for(const field of ['kind','materialName'])assert.throws(()=>validateMaterialPhaseRequirements(frame(m,{[field]:kind})),/primitive string or finite number/i);
 // Outside phase-sensitive kinds the preflight remains a phase-only check.
 const f=frame(m,{kind:'unknown-custom-kind'});assert.equal(validateMaterialPhaseRequirements(f),f);
});
test('local vertex phase is stable under positive and mirrored TRS; only GPU winding swaps for mirror',()=>{
 const m=mesh([0,0,0,1,0,0,0,2,0]),a=ensureSurfacePhase(m,{mode:'planar',scale:2}),phase=Array.from(a.surfacePhase),before=snapshot(m);
 const f=frame(a,{kind:'machined-metal'}),scaled=frame(a,{kind:'machined-metal'},{position:[9,-7,4],rotation:[.3,.7,.1],scale:[3,2,4]}),mirror=frame(a,{kind:'machined-metal'},{scale:[-2,3,4]});
 assert.deepEqual(values(buildGpuScene(f)),phase);assert.deepEqual(values(buildGpuScene(scaled)),phase);assert.deepEqual(values(buildGpuScene(mirror)),[phase[0],phase[2],phase[1]]);assert.deepEqual(snapshot(m),before);
 const machined=withMachiningPhase(m,{mode:'parallel',pitch:.1});assert.equal(ensureSurfacePhase(machined),machined);exactGeometry(machined,m);
 // Using the legacy growth alias and its canonical wrapper are byte-identical physical inputs.
 const alias={...m,growth:a.surfacePhase},b=ensureSurfacePhase(alias);const x=buildGpuScene(frame(alias,{kind:'shell-nacre'})),y=buildGpuScene(frame(b,{kind:'shell-nacre'}));assert.deepEqual(x.triangles,y.triangles);assert.deepEqual(x.nodes,y.nodes);assert.deepEqual(x.materials,y.materials);
});

// Exercise actual public geometry factory as in the original PR5 helper test,
// without importing unrelated lighting/runtime modules in this focused suite.
test('public box factory + ensure + actual physical pack replace the former late failure',()=>{
 const raw=box(),phase=ensureSurfacePhase(raw),f=frame(phase,{kind:'phase-pigment-worn'});
 assert.equal(phase.surfacePhase.length,raw.positions.length/3);assert.equal(ensureSurfacePhase(phase),phase);exactGeometry(phase,raw);
 assert.throws(()=>validateMaterialPhaseRequirements(frame(raw,{kind:'phase-pigment-worn'})),/surface phase/i);assert.equal(validateMaterialPhaseRequirements(f),f);assert.ok(buildGpuScene(f).triangleCount>0);
});
