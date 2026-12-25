import test from 'node:test';
import assert from 'node:assert/strict';
import {film as original} from '../examples/research-cryos.js';
import {film,geometryEvidence} from '../examples/experiment-cryos-fragments.js';
import {buildGpuScene} from '../src/gpu-scene.js';
test('CRYOS fragments preserves the exact preferred wall, material, exterior and camera',()=>{
 assert.equal(film.id,'cryos-fragments');assert.equal(film.duration*film.fps,240);
 const base=film.frame(4),v4=original.frame(4);
 assert.strictEqual(base.objects[0].mesh,v4.objects[0].mesh);
 assert.deepEqual(base.objects[0].material,v4.objects[0].material);
 assert.equal(geometryEvidence.shell.exactPreferredWall,true);assert.equal(geometryEvidence.shell.rmsDisplacement,0);
 for(const t of [0,.28,4,10]){
  const a=film.frame(t),b=original.frame(t);
  assert.strictEqual(a.objects,base.objects);
  for(const k of ['camera','lights','sun','environment'])assert.deepEqual(a[k],b[k]);
 }
 // Exterior terrain and stone scatter unchanged, independent of the detailed floor.
 for(let i=4;i<41;i++){
  const a=base.objects[i],b=v4.objects[i];
  assert.deepEqual(a.mesh.positions,b.mesh.positions);assert.deepEqual(a.mesh.indices,b.mesh.indices);
  assert.deepEqual(a.position,b.position);assert.deepEqual(a.material,b.material);
 }
});
test('CRYOS fragments generates actual new bounded floor and implicit ice fragment geometry',()=>{
 const a=film.frame(4),v4=original.frame(4);
 assert.notDeepEqual(a.objects[1].mesh.positions,v4.objects[1].mesh.positions);
 assert.equal(geometryEvidence.implicit.length,2);
 assert(geometryEvidence.implicit.every(x=>x.triangleCount>1000));
 const count=a.objects.reduce((n,o)=>n+o.mesh.indices.length/3,0);
 assert(count<400000);assert(count>v4.objects.reduce((n,o)=>n+o.mesh.indices.length/3,0));
 assert.equal(buildGpuScene(a).triangleCount,count);
});
