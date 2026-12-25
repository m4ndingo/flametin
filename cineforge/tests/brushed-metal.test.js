import test from 'node:test';
import assert from 'node:assert/strict';
import {mesh} from '../src/geometry.js';
import {withMachiningPhase} from '../src/machining-phase.js';
import {buildGpuScene,MATERIAL_KIND,GPU_TRIANGLE_FLOATS,GPU_MATERIAL_FLOATS} from '../src/gpu-scene.js';
import {rasterMaterialKind} from '../src/renderer.js';
import {traceWGSL,traceDirectionalCompatibilityWGSL} from '../src/webgpu-shaders.js';
import {diagnosticTraceWGSL,diagnosticDirectionalWGSL} from '../src/webgpu-diagnostics.js';
import {film as current} from '../examples/research-horologium-active.js';
import {applyWatchBrush} from '../examples/research-horologium-brushed.js';
const base=mesh([0,0,0,1,0,0,1,0,1,0,0,1],[0,2,1,0,3,2],[0,1,0,0,1,0,0,1,0,0,1,0]);
const rgb={kind:'steel',color:[.69,.75,.80],metallic:.95,roughness:.27,grain:.40};
test('brushed material is opt-in and uses existing scalar phase, no triangle/material stride or topology change',()=>{
 const phase=withMachiningPhase(base,{axis:[1,0,0],pitch:.075});
 const o={mesh:phase,position:[2,1,3],rotation:[.3,.7,.1],scale:[1,1,1],material:rgb};
 const a=buildGpuScene({objects:[o]}),b=buildGpuScene({objects:[{...o,material:{...rgb,kind:'brushed-metal'}}]});
 assert.equal(GPU_TRIANGLE_FLOATS,24);assert.equal(GPU_MATERIAL_FLOATS,8);
 assert.deepEqual(a.triangles,b.triangles);assert.deepEqual(a.nodes,b.nodes);
 assert.deepEqual(a.materials.subarray(0,7),b.materials.subarray(0,7));
 assert.equal(a.materials[7],6);assert.equal(b.materials[7],38);
 assert.equal(MATERIAL_KIND['brushed-metal'],38);assert.equal(rasterMaterialKind('brushed-metal'),42);
 assert.equal(MATERIAL_KIND['machined-metal'],37);assert.equal(rasterMaterialKind('machined-metal'),41);
 assert.throws(()=>buildGpuScene({objects:[{...o,mesh:base,material:{...rgb,kind:'brushed-metal'}}]}),/phase/i);
});
test('scope of watch brush preserves geometry arrays, transform, camera, environment and all numeric material properties',()=>{
 for(const t of [0,4,8]){
  const f=current.frame(t),paint=applyWatchBrush(f),{objects:a,...p}=f,{objects:b,...q}=paint;
  assert.deepEqual(p,q);assert.equal(a.length,b.length);let hits=0;
  for(let i=0;i<a.length;i++){
   if(a[i]===b[i])continue;hits++;
   const {mesh:ma,material:m0,...x}=a[i],{mesh:mb,material:m1,...y}=b[i];
   assert.deepEqual(x,y);assert.strictEqual(ma.positions,mb.positions);assert.strictEqual(ma.normals,mb.normals);assert.strictEqual(ma.indices,mb.indices);
   assert.deepEqual({...m1,kind:m0.kind},m0);assert.equal(m1.kind,'brushed-metal');
   assert.equal(mb.surfacePhase.length,ma.positions.length/3);assert.ok(mb.surfacePhase.every(Number.isFinite));
  }
  assert.equal(hits,11);
 }
});
// CPU formula sanity mirror. Integrate D(h)*dot(n,h) over hemisphere;
// normalization and isotropic limit are necessary, not sufficient, for a
// physically credible shader. Actual GPU use is verified separately by the
// real coupon / radiance diagnostic / native compatibility captures.
test('elliptic GGX NDF has normalized projected area, isotropic limit, and 90-degree orientation symmetry',()=>{
 const D=(x,y,n,ax,ay)=>1/(Math.PI*ax*ay*((x/ax)**2+(y/ay)**2+n*n)**2);
 const iso=(n,a)=>a*a/(Math.PI*(n*n*(a*a-1)+1)**2);
 for(const a of [.05,.11,.35,.8])for(const n of [.1,.4,.7,.95,.99]){
  const x=Math.sqrt(1-n*n)*.6,y=Math.sqrt(1-n*n)*.8;
  assert.ok(Math.abs(D(x,y,n,a,a)-iso(n,a))<1e-10);
  assert.ok(Math.abs(D(x,y,n,.2,.08)-D(y,x,n,.08,.2))<1e-12);
 }
 for(const [ax,ay] of [[.11,.07],[.22,.10],[.45,.16]]){
  // Spherical polar quadrature resolves the narrow peak near theta zero.
  const nTheta=560,nPhi=360,dt=(Math.PI*.5)/nTheta,dp=2*Math.PI/nPhi;let integral=0;
  for(let i=0;i<nTheta;i++){
   const th=(i+.5)*dt,n=Math.cos(th),r=Math.sin(th),w=dt*dp*n*r;
   for(let j=0;j<nPhi;j++){const az=(j+.5)*dp;integral+=w*D(r*Math.cos(az),r*Math.sin(az),n,ax,ay);}
  }
  assert.ok(Math.abs(integral-1)<.001,`${ax},${ay}: ${integral}`);
 }
});
test('all physical shader routes share matched anisotropic evaluation, visible-normal sampling and PDF, including primary direct spec diagnostic',()=>{
 for(const source of [traceWGSL,traceDirectionalCompatibilityWGSL,diagnosticTraceWGSL,diagnosticDirectionalWGSL]){
  assert.match(source,/kind!=38u\|\|grain<=0.0/);assert.match(source,/if\(!b.enabled\)\{return materialBrdf/);
  assert.match(source,/brushD\(n,h,b\)\*brushSmith\(n,v,b\)\*brushSmith\(n,l,b\)/);
  assert.match(source,/brushVisibleHalf\(n,v,brush,bsdfU\)/);
  assert.match(source,/specChance\*brushD\(n,h,brush\)\*brushSmith\(n,v,brush\)\/\(4.0\*nv\)/);
  assert.match(source,/brushedMaterialBrdf\(n,v,l,base,metal,a,kind,brush\)\*nl/);
 }
 assert.match(diagnosticTraceWGSL,/fn brushedMaterialBrdf[\s\S]*?diagLastSpec=spec;/);
});
