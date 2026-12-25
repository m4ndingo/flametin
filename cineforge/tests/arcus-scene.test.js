import test from 'node:test';
import assert from 'node:assert/strict';
import {film as before} from '../examples/research-arcus-baseline.js';
import {film as after} from '../examples/research-arcus-eroded.js';
import {inspectArcus} from '../examples/arcus-scene.js';
import {buildGpuScene} from '../src/gpu-scene.js';
test('ARCUS isolates hero arch geometry with same material, transforms, terrain and all view/light settings',()=>{
 const a=before.frame(4),b=after.frame(4);
 assert.deepEqual(a.camera,b.camera);assert.deepEqual(a.sun,b.sun);assert.deepEqual(a.environment,b.environment);
 assert.equal(a.objects.length,b.objects.length);assert.equal(new Set(a.objects.map(o=>o.id)).size,a.objects.length);
 assert.equal(a.objects[0].id,b.objects[0].id);assert.deepEqual(a.objects[0].material,b.objects[0].material);
 for(const k of ['position','rotation','scale'])assert.deepEqual(a.objects[0][k],b.objects[0][k]);
 assert.notDeepEqual(a.objects[0].mesh.positions,b.objects[0].mesh.positions);
 assert.deepEqual(a.objects[0].mesh.indices,b.objects[0].mesh.indices);
 assert.ok(a.objects.slice(1).every((o,i)=>o===b.objects[i+1]));
 for(const f of [before,after])assert.equal(f.frame(0).objects,f.frame(8).objects);
});
test('ARCUS procedural inventory and real terrain height, static bounded GPU scene',()=>{
 const a=inspectArcus('eroded');
 assert.ok(a.terrain.stones.length>15);assert.ok(a.terrain.mesas.length>=4);
 assert.ok(Math.abs(a.terrain.height(-6.6,.2))<1e-8);assert.ok(Math.abs(a.terrain.height(6.9,.1))<1e-8);
 const f=after.frame(4),tri=f.objects.reduce((n,o)=>n+o.mesh.indices.length/3,0);
 assert.ok(tri<500000);
 const result=buildGpuScene(f);
 assert.equal(result.triangleCount,tri);
});
