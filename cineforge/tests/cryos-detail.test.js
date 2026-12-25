import test from 'node:test';
import assert from 'node:assert/strict';
import {film as original} from '../examples/research-cryos.js';
import {film,geometryEvidence} from '../examples/experiment-cryos-detail.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {auditMeshNormals} from '../scripts/mesh_normal_audit.js';
import {createHash} from 'node:crypto';

const digest=objects=>{
 const h=createHash('sha256');for(const o of objects){
  for(const a of [o.mesh.positions,o.mesh.normals,o.mesh.indices])h.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength));
  h.update(JSON.stringify([o.material,o.position,o.rotation,o.scale]));
 }return h.digest('hex');
};
test('CRYOS detail is a distinct 240-frame experiment, with original camera, light and exterior',()=>{
 assert.equal(original.id,'cryos');assert.equal(film.id,'cryos-detail');
 assert.equal(film.duration*film.fps,240);
 const base=film.frame(4),v4=original.frame(4);
 for(const t of [0,.28,4,10]){
  const a=film.frame(t),b=original.frame(t);
  assert.strictEqual(a.objects,base.objects);
  for(const k of ['camera','lights','sun','environment'])assert.deepEqual(a[k],b[k]);
 }
 // Exterior terrain and scattered exterior stone objects occupy the same indices.
 const exteriorEnd=5+36;
 assert.equal(digest(base.objects.slice(4,exteriorEnd)),digest(v4.objects.slice(4,exteriorEnd)));
});
test('CRYOS detail includes genuine bounded multiscale displacement and closed implicit geometry',()=>{
 const f=film.frame(4),a=auditMeshNormals(f.objects[0].mesh);
 assert.equal(a.backwardCorners,0);assert.equal(a.degenerateTriangles,0);assert.equal(a.invalidCorners,0);
 assert(a.triangles>=100000);
 assert(geometryEvidence.features>=50);
 assert(geometryEvidence.shell.rmsDisplacement>.05&&geometryEvidence.shell.maxDisplacement>.15);
 assert.equal(geometryEvidence.implicit.length,2);
 assert(geometryEvidence.implicit.every(x=>x.triangleCount>1000));
 const count=f.objects.reduce((n,o)=>n+o.mesh.indices.length/3,0);
 assert(count<400000);assert.equal(buildGpuScene(f).triangleCount,count);
 for(const o of f.objects){assert(o.mesh.positions.every(Number.isFinite));assert(o.mesh.normals.every(Number.isFinite));}
});
test('CRYOS detail independent import reproduces geometry exactly',async()=>{
 const fresh=await import('../examples/experiment-cryos-detail.js?determinism');
 assert.equal(digest(film.frame(4).objects),digest(fresh.film.frame(4).objects));
});
