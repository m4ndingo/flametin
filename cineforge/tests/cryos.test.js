import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {film,cryos} from '../examples/research-cryos.js';
import {films} from '../examples/films.js';
import {buildGpuScene} from '../src/gpu-scene.js';
function geometryDigest(objects){
 const h=createHash('sha256');
 for(const o of objects){
  for(const a of [o.mesh.positions,o.mesh.indices,o.mesh.normals])h.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength));
  h.update(JSON.stringify([o.material,o.position,o.rotation,o.scale]));
 }
 return h.digest('hex');
}
test('CRYOS lazy film has exact duration and reuses deterministic immutable scene geometry',()=>{
 assert.equal(film,cryos);assert.equal(film.id,'cryos');
 assert(!films.some(f=>f.id==='cryos'));
 assert.equal(film.duration*film.fps,240);
 const base=film.frame(4);
 assert.equal(film.hasLocalLights,true);
 assert.equal(base.lights.length,3);
 for(let i=0;i<240;i+=11){
  const t=i/film.fps,a=film.frame(t),b=film.frame(t);
  assert.strictEqual(a.objects,base.objects); assert.strictEqual(a.lights,base.lights);
  assert.deepEqual(a.camera,b.camera);
  assert(a.camera.eye.every(Number.isFinite)&&a.camera.target.every(Number.isFinite));
 }
 assert.notDeepEqual(film.frame(0).camera.eye,film.frame(10).camera.eye);
 for(const l of base.lights){
  assert(l.position.length===3&&l.position.every(Number.isFinite));
  assert(l.color.length===3&&l.color.every(x=>Number.isFinite(x)&&x>=0&&x<=1));
  assert(Number.isFinite(l.intensity)&&l.intensity>0);
 }
});
test('CRYOS has finite non-degenerate geometry and a mobile-conscious triangle budget',()=>{
 const f=film.frame(4);let tris=0;
 for(const o of f.objects){
  assert(o.mesh.positions.every(Number.isFinite));
  assert(o.mesh.normals.every(Number.isFinite));
  tris+=o.mesh.indices.length/3;
 }
 assert(tris>=50000&&tris<400000);
 assert.equal(buildGpuScene(f).triangleCount,tris);
 assert(f.objects.some(o=>o.material.kind==='ice')&&f.objects.some(o=>o.material.kind==='snow'));
});
test('CRYOS is reproducible across independently initialized modules',async()=>{
 const fresh=await import('../examples/research-cryos.js?determinism');
 const a=film.frame(4),b=fresh.film.frame(4);
 assert.equal(geometryDigest(a.objects),geometryDigest(b.objects));
 assert.deepEqual(a.camera,b.camera);assert.deepEqual(a.lights,b.lights);
});
