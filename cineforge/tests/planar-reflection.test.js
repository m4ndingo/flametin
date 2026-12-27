import test from 'node:test';
import assert from 'node:assert/strict';
import {planarReflectionForFrame} from '../src/planar-reflection.js';
import {films} from '../examples/planar-water-coupon.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {packGpuParams} from '../src/webgpu-renderer.js';
test('mirror camera is opt-in and one horizontal plane only; camera below plane disables',()=>{
 const f=films[1].frame(0),v=planarReflectionForFrame(f,16/9);
 assert.equal(planarReflectionForFrame(films[0].frame(0),16/9),null);
 assert.deepEqual(v.camera.eye,[0,-1.2,3.1]);assert.deepEqual(v.camera.target,[0,-.1,0]);
 assert.ok(v.vp.every(Number.isFinite));assert.equal(planarReflectionForFrame({...f,camera:{...f.camera,eye:[0,-1,3.1]}},16/9),null);
 const water=f.objects.find(o=>o.material.planarReflection);
 assert.throws(()=>planarReflectionForFrame({...f,objects:[...f.objects,{...water,material:{...water.material,waterLevel:1}}]},16/9),/one finite/);
});
test('P-only planar option leaves actual physical material and triangle bytes unchanged',()=>{
 const a=buildGpuScene(films[0].frame(0)),b=buildGpuScene(films[1].frame(0));
 assert.deepEqual(a.materials,b.materials);assert.deepEqual(a.triangles,b.triangles);
});
test('optional wider planar reflection captures geometry beyond the original mirror crop without altering physical data',()=>{
 const f=films[1].frame(0),base=planarReflectionForFrame(f,16/9);
 const variant={...f,environment:{...f.environment,rasterPlanarOverscan:1.15}},wide=planarReflectionForFrame(variant,16/9);
 const off=planarReflectionForFrame({...f,environment:{...f.environment,rasterPlanarOverscan:1}},16/9);
 assert.deepEqual(base,off);assert.equal(base.camera.fov,f.camera.fov);
 assert.deepEqual(wide.camera.eye,base.camera.eye);assert.deepEqual(wide.camera.target,base.camera.target);assert.deepEqual(wide.forward,base.forward);
 assert.ok(wide.camera.fov>base.camera.fov);assert.ok(Math.abs(Math.tan(wide.fov/2)/Math.tan(base.fov/2)-1.15)<1e-8);
 const sa=buildGpuScene(f),sb=buildGpuScene(variant);
 for(const k of ['triangles','materials'])assert.deepEqual(sa[k],sb[k]);
 assert.deepEqual(new Uint8Array(sa.nodes),new Uint8Array(sb.nodes));
 assert.deepEqual(packGpuParams(f,640,360,sa.nodeCount).f32,packGpuParams(variant,640,360,sb.nodeCount).f32);
 const capped=planarReflectionForFrame({...f,environment:{rasterPlanarOverscan:10}},16/9);
 assert.ok(Math.abs(Math.tan(capped.fov/2)/Math.tan(base.fov/2)-1.65)<1e-8);
});
