import test from 'node:test';
import assert from 'node:assert/strict';
import {planarReflectionForFrame} from '../src/planar-reflection.js';
import {films} from '../examples/planar-water-coupon.js';
import {buildGpuScene} from '../src/gpu-scene.js';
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
