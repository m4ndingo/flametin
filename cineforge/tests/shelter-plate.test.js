import test from 'node:test';
import assert from 'node:assert/strict';
import {film} from '../examples/shelter-materials.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {shelterFrame,shelterScene,shelterKinds} from '../src/shelter-materials.js';

test('plate varies only material kind for A/B and only the sun for lighting controls',()=>{
  const [a,b,back,sky]=[0,1,2,3].map(t=>film.frame(t));
  assert.deepEqual(b.objects.slice(0,5).map(o=>o.material.kind),Object.keys(shelterKinds));
  assert.deepEqual(a.camera,b.camera);
  assert.deepEqual(a.environment,b.environment);
  assert.deepEqual(a.sun,b.sun);
  assert(a.objects.length>5);
  for(const [i,o] of a.objects.entries()){
    const changed=b.objects[i];
    assert.equal(o.mesh,changed.mesh);
    assert.deepEqual({...o,material:{...o.material,kind:changed.material.kind}},changed);
  }
  for(const control of [back,sky]){
    assert.deepEqual(control.camera,b.camera);
    assert.deepEqual(control.objects,b.objects);
    assert.deepEqual(control.environment,b.environment);
    assert.deepEqual(control.lights,b.lights);
  }
  assert(back.sun.direction[2]<0&&back.sun.intensity>0);
  assert.deepEqual({...back.sun,intensity:0},sky.sun);
});
test('all specimens reach the packed physical renderer with the same geometry and hit layout',()=>{
  const a=film.frame(0),b=film.frame(1),old=buildGpuScene(a),current=buildGpuScene(b);
  assert(!shelterFrame(a)&&!shelterScene(old));
  assert(shelterFrame(b)&&shelterScene(current));
  assert.equal(current.skippedDegenerate,0);
  assert.deepEqual(old.triangles,current.triangles);
  assert.deepEqual(old.nodes,current.nodes);
  const ids=current.materials.filter((_,i)=>i%8===7);
  for(const id of Object.values(shelterKinds))assert(ids.includes(id));
});
