import test from 'node:test';
import assert from 'node:assert/strict';
import {createFruit,createBasket,createStall} from '../src/engine.js';
import {film,baselineFilm,placementEvidence,createFructusDiagnostic} from '../examples/research-fructus.js';
import {buildGpuScene} from '../src/gpu-scene.js';
test('FRUCTUS controlled geometry comparison preserves IDs, inventory, materials, lights and camera',()=>{
 const a=baselineFilm.frame(4),b=film.frame(4);
 assert.equal(film.duration*film.fps,240);
 assert.deepEqual(baselineFilm.inventory,film.inventory);
 assert.deepEqual(placementEvidence.counts,{apple:6,pear:4,orange:3});
 assert.equal(placementEvidence.collisionPairs.length,0);
 assert(b.objects.every((o,i)=>o.id===a.objects[i].id&&o.groupId===a.objects[i].groupId));
 assert.deepEqual(a.objects.map(o=>o.material),b.objects.map(o=>o.material));
 for(const t of [0,4,10])for(const field of ['camera','sun','environment'])assert.deepEqual(baselineFilm.frame(t)[field],film.frame(t)[field]);
 assert.equal(new Set(b.objects.map(o=>o.id)).size,b.objects.length);
 assert.equal(film.inventory.flatMap(i=>i.objectIds).length,b.objects.length);
 assert(film.inventory.filter(i=>['apple','pear','orange'].includes(i.type)).every(i=>i.dimensions[0]<.13&&i.supportIds.length));
});
test('Fruit shape generators have meaningful geometry, seeded reproducibility and finite actual meshes',()=>{
 for(const type of ['apple','pear','orange']){
  const a=createFruit({type,seed:117,revision:'baseline'}),b=createFruit({type,seed:117,revision:'refined'}),c=createFruit({type,seed:117,revision:'refined'});
  assert.deepEqual(b.parts.map(p=>p.part),a.parts.map(p=>p.part));
  assert(b.parts[0].mesh.indices.length>a.parts[0].mesh.indices.length);
  assert.deepEqual(b.parts[0].mesh.positions,c.parts[0].mesh.positions);
  if(type==='pear')assert(b.envelopeAt(.23*.27)[0]>b.envelopeAt(.23*.75)[0]);
  for(const p of b.parts){assert(p.mesh.positions.every(Number.isFinite));assert(p.mesh.normals.every(Number.isFinite));}
  assert(createFructusDiagnostic(type,{baseline:false}).some(o=>o.part==='body'));
 }
 const a=createBasket({revision:'baseline'}),b=createBasket({revision:'refined'});
 assert.deepEqual(a.parts.map(p=>p.part),b.parts.map(p=>p.part));
 assert(b.parts.find(p=>p.part==='reeds').mesh.indices.length>a.parts.find(p=>p.part==='reeds').mesh.indices.length);
 assert.equal(createStall({revision:'baseline'}).parts.length,createStall({revision:'refined'}).parts.length);
});
test('FRUCTUS exact finite BVH triangle budget and reproducible static frames',()=>{
 for(const f of [baselineFilm,film]){
  const a=f.frame(4),count=a.objects.reduce((n,o)=>n+o.mesh.indices.length/3,0);
  assert(count<350000);assert.equal(buildGpuScene(a).triangleCount,count);
  assert.strictEqual(a.objects,f.frame(0).objects);
  assert.strictEqual(a.objects,f.frame(10).objects);
 }
});
