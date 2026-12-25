import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {silvae} from '../examples/silvae.js';

function hashGeometry(objects) {
 const h=createHash('sha256');
 for(const object of objects){
  for(const a of [object.mesh.positions,object.mesh.indices,object.mesh.normals])h.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength));
  h.update(JSON.stringify([object.material,object.position,object.rotation,object.scale]));
 }
 return h.digest('hex');
}
test('SÍLVAE static geometry has a bounded finite triangle budget and deterministic camera travel',()=>{
 assert.equal(silvae.duration*silvae.fps,288);
 const base=silvae.frame(0), last=silvae.frame(silvae.duration);
 let triangles=0;
 for(const o of base.objects){
  assert(o.mesh.positions.every(Number.isFinite));
  assert(o.mesh.normals.every(Number.isFinite));
  triangles+=o.mesh.indices.length/3;
 }
 assert(triangles>=50000 && triangles<=700000, 'bounded detailed forest');
 assert.notDeepEqual(base.camera.eye,last.camera.eye);
 for(let i=0;i<288;i+=7){
  const t=i/silvae.fps,a=silvae.frame(t),b=silvae.frame(t);
  assert.strictEqual(a.objects,base.objects);
  assert.deepEqual(a.camera,b.camera);
  assert(a.camera.eye.every(Number.isFinite));
  assert(a.camera.target.every(Number.isFinite));
 }
});
test('SÍLVAE is seeded deterministically across a fresh module instance',async()=>{
 const fresh=await import('../examples/silvae.js?determinism');
 assert.equal(hashGeometry(silvae.frame(0).objects),hashGeometry(fresh.silvae.frame(0).objects));
});
