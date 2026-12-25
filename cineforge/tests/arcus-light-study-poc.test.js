import test from 'node:test';
import assert from 'node:assert/strict';
import {film as active} from '../examples/research-arcus-refine08-combined.js';
import {films,settings,applyArcusLighting} from '../examples/arcus-light-study-poc.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {packGpuParams} from '../src/webgpu-renderer.js';
const frame=active.frame(4);
const bytes=x=>Buffer.from(x.buffer??x,x.byteOffset??0,x.byteLength??x.length);
test('baseline identity and isolated authored sun/sky/ambient controls',()=>{
 assert.strictEqual(applyArcusLighting(frame,'baseline'),frame);
 assert.throws(()=>applyArcusLighting(frame,'invalid'));
 for(const f of films){
  const k=f.id.slice('arcus-light-'.length),changed=applyArcusLighting(frame,k);
  assert.strictEqual(changed.objects,frame.objects);
  assert.strictEqual(changed.camera,frame.camera);
  assert.equal(changed.time,frame.time);
  assert.deepEqual(changed.shadowTarget,frame.shadowTarget);
  assert.equal(changed.shadowRadius,frame.shadowRadius);
  assert.deepEqual({...changed,sun:frame.sun,environment:frame.environment},frame);
  if(k==='sun'){assert.strictEqual(changed.environment,frame.environment);assert.deepEqual(changed.sun,{...frame.sun,...settings.sunsetSun});}
  if(k==='sky'||k==='sky-deep'){assert.strictEqual(changed.sun,frame.sun);assert.deepEqual(changed.environment,{...frame.environment,...(k==='sky'?settings.clearAir:settings.clearAirDeep)});}
  if(k==='balance'){assert.strictEqual(changed.sun,frame.sun);assert.deepEqual(changed.environment,{...frame.environment,...settings.balance});}
  if(k.startsWith('sun')&&k.includes('sky')){assert.deepEqual(changed.sun,{...frame.sun,...settings.sunsetSun,...(k.endsWith('-brighter')?settings.strongerKey:{})});assert.deepEqual(changed.environment,{...frame.environment,...(k.includes('sky-deep')?settings.clearAirDeep:settings.clearAir),...(k.endsWith('-balance')?settings.balance:{})});}
 }
});
test('all variants preserve complete GPU geometry, BVH, material payload and camera uniforms',()=>{
 const a=buildGpuScene(frame),p=packGpuParams(frame,640,360,a.nodeCount);
 assert.equal(a.triangleCount,291440);assert.equal(a.materialCount,48);
 for(const f of films.slice(1)){
  const v=f.frame(4),b=buildGpuScene(v),q=packGpuParams(v,640,360,b.nodeCount);
  assert.equal(b.triangleCount,a.triangleCount);assert.equal(b.nodeCount,a.nodeCount);
  assert.equal(Buffer.compare(bytes(b.triangles),bytes(a.triangles)),0);
  assert.equal(Buffer.compare(bytes(b.nodes),bytes(a.nodes)),0);
  assert.equal(Buffer.compare(bytes(b.materials),bytes(a.materials)),0);
  // Cloud parameters use only reserved eye.w/right.w components.
  for(const i of [0,1,2,4,5,6,7,8,9,10,12,13,14,15])assert.equal(q.f32[i],p.f32[i]);
  assert.ok(q.f32.every(Number.isFinite));
 }
});
test('input frame not mutated by a sequence of preset applications',()=>{
 const oldSun=JSON.stringify(frame.sun),oldEnv=JSON.stringify(frame.environment);
 for(const f of films)applyArcusLighting(frame,f.id.slice('arcus-light-'.length));
 assert.equal(JSON.stringify(frame.sun),oldSun);assert.equal(JSON.stringify(frame.environment),oldEnv);
});
