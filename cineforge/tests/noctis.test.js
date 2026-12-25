import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {film,noctis} from '../examples/research-noctis.js';
import {films} from '../examples/films.js';
import {buildGpuScene} from '../src/gpu-scene.js';

function hashGeometry(objects){
 const h=createHash('sha256');
 for(const o of objects){
  for(const a of [o.mesh.positions,o.mesh.indices,o.mesh.normals])h.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength));
  h.update(JSON.stringify([o.material,o.position,o.rotation,o.scale]));
 }
 return h.digest('hex');
}
test('NOCTIS lazy descriptor specifies exact duration, actual local lights and stable scene objects',()=>{
 assert.equal(film,noctis);
 assert.equal(film.id,'noctis');assert(!films.some(f=>f.id==='noctis'),'research module must remain lazy');
 assert.equal(film.hasLocalLights,true);
 assert.equal(film.duration,10);assert.equal(film.fps,24);assert.equal(film.duration*film.fps,240);
 const base=film.frame(4);
 assert.equal(base.lights.length,7);
 for(const l of base.lights){
  assert(l.position.length===3&&l.position.every(Number.isFinite));
  assert(l.color.length===3&&l.color.every(x=>Number.isFinite(x)&&x>=0&&x<=1));
  assert(Number.isFinite(l.intensity)&&l.intensity>0);
 }
 for(let i=0;i<240;i+=11){
  const t=i/film.fps,a=film.frame(t),b=film.frame(t);
  assert.strictEqual(a.objects,base.objects);
  assert.strictEqual(a.lights,base.lights);
  assert.deepEqual(a.camera,b.camera);
  assert(a.camera.eye.every(Number.isFinite)&&a.camera.target.every(Number.isFinite));
 }
 assert.notDeepEqual(film.frame(0).camera.eye,film.frame(10).camera.eye);
});
test('NOCTIS geometry has bounded finite detail and no discarded GPU triangles',()=>{
 const a=film.frame(4);
 let tris=0;for(const o of a.objects){
  assert(o.mesh.positions.every(Number.isFinite));
  assert(o.mesh.normals.every(Number.isFinite));
  tris+=o.mesh.indices.length/3;
 }
 assert(tris>=50000&&tris<500000);
 const gpu=buildGpuScene(a);
 assert.equal(gpu.triangleCount,tris);
});
test('NOCTIS reproduces the exact scene from a fresh deterministic module instance',async()=>{
 const fresh=await import('../examples/research-noctis.js?determinism');
 const a=film.frame(4),b=fresh.film.frame(4);
 assert.equal(hashGeometry(a.objects),hashGeometry(b.objects));
 assert.deepEqual(a.camera,b.camera);assert.deepEqual(a.lights,b.lights);
});
