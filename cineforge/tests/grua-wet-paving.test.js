import test from 'node:test';
import assert from 'node:assert/strict';
import {film as old} from '../examples/research-grua-industrial-active.js';
import {film as active} from '../examples/research-grua-pavement-active.js';
import {film as latest} from '../examples/research-grua-range-active.js';
import {film as calibrated} from '../examples/research-grua-calibrated-active.js';
import {films} from '../examples/research-grua-wet-paving.js';
import {calibrateDielectricMaterial} from '../src/engine.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {createProjectCatalog} from '../src/project-catalog.js';
test('generic dielectric calibration works with non-GRUA material, is immutable and bounded',()=>{
 const source=Object.freeze({kind:'wood',color:[.2,.3,.4],roughness:.36,metallic:.4,grain:.25});
 assert.deepEqual(calibrateDielectricMaterial(source,{offset:.68,scale:.25}),{...source,metallic:0,roughness:.68+.25*.36});
 assert.equal(calibrateDielectricMaterial(source,{offset:10}).roughness,1);
 assert.equal(calibrateDielectricMaterial(source,{offset:-10}).roughness,0);
 assert.throws(()=>calibrateDielectricMaterial(source,{scale:NaN}));
});
test('only six slab materials change at user pose and three photo cameras; charcos preserved',()=>{
 for(const t of [.677543325357117,4,9,14]){
  const {objects:A,...fa}=old.frame(t);const {objects:B,...fb}=active.frame(t);
  assert.deepEqual(fa,fb);assert.equal(A.length,B.length);let altered=0;
  for(let i=0;i<A.length;i++){
    const a=A[i],b=B[i]; if(a.groupId==='quay-slabs'){
     altered++;assert.equal(a.mesh,b.mesh);assert.deepEqual(b,{...a,material:{...a.material,roughness:.68+.25*a.material.roughness,metallic:0}});
    }else assert.deepEqual(a,b);
  }assert.equal(altered,6);
 }
 assert.deepEqual(active.frame(4),films.find(f=>f.id==='grua-slabs-rougher').frame(4));
});
test('geometry and BVH bytes remain identical after calibrated highlights',()=>{
 const a=buildGpuScene(old.frame(4)),b=buildGpuScene(active.frame(4));
 assert.equal(a.triangleCount,b.triangleCount);assert.deepEqual(a.nodes,b.nodes);assert.deepEqual(a.triangles,b.triangles);
});

test('current GPU query resolves new active module in same PC pose',async()=>{const catalog=createProjectCatalog();const q=await catalog.fromQuery(new URLSearchParams('film=grua&t=0.677543325357117&module=research-grua-range-active.js&w=1280&h=720'));assert.equal(q.warning,null);assert.equal(q.film,calibrated);assert.equal(q.moduleName,"research-grua-calibrated-active.js");assert.equal(q.film.frame(q.time).environment.rasterLightingMode,"physical-approx");assert.equal(q.time,.677543325357117);assert.deepEqual(q.resolution,[1280,720]);});
