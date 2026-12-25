import test from 'node:test';
import assert from 'node:assert/strict';
import {film as base} from '../examples/research-grua-active.js';
import {film as revision,isPedestalStone} from '../examples/research-grua-masonry.js';
import {films as close} from '../examples/research-grua-masonry-diagnostic.js';
function compare(a,b){
 const {objects:A,...fa}=a,{objects:B,...fb}=b;assert.deepEqual(fa,fb);assert.equal(A.length,B.length);
 let affected=0;
 for(let i=0;i<A.length;i++){const o=A[i],p=B[i];if(isPedestalStone(o)){affected++;assert.equal(p.mesh,o.mesh);assert.deepEqual(p,{...o,material:{...o.material,kind:'weathered-masonry'}});}else assert.equal(p,o);}
 assert.equal(affected,171);
 return affected;
}
test('pedestal shader opt-in ONLY; same geometry and other material values across all 3 reference cameras',()=>{for(const t of [4,9,14])compare(base.frame(t),revision.frame(t));});
test('close material control shows exact scene geometry and same neutral camera and light',()=>{compare(close[0].frame(4),close[1].frame(4));});
import {buildGpuScene,MATERIAL_KIND,GPU_MATERIAL_FLOATS,GPU_TRIANGLE_FLOATS} from '../src/gpu-scene.js';
test('BVH exact, triangle data exact and only pedestal shader ID changes after GPU packing',()=>{
 assert.equal(MATERIAL_KIND['weathered-masonry'],24,'renderer must support material before acceptance');
 const a=buildGpuScene(base.frame(4)),b=buildGpuScene(revision.frame(4));
 assert.equal(a.triangleCount,b.triangleCount);assert.equal(a.nodeCount,b.nodeCount);assert.equal(a.materialCount,b.materialCount);
 assert.equal(Buffer.compare(Buffer.from(a.nodes),Buffer.from(b.nodes)),0,'BVH bytes changed');
 assert.equal(Buffer.compare(Buffer.from(a.triangles.buffer,a.triangles.byteOffset,a.triangles.byteLength),Buffer.from(b.triangles.buffer,b.triangles.byteOffset,b.triangles.byteLength)),0,'triangle bytes changed');
 let changed=0;
 for(let i=0;i<a.materials.length;i++)if(a.materials[i]!==b.materials[i]){
  assert.equal(i%GPU_MATERIAL_FLOATS,7);assert.equal(a.materials[i],MATERIAL_KIND.masonry);assert.equal(b.materials[i],24);changed++;
 }
 assert.equal(changed,6,'five stone variants and one mortar variant');
});
import {film as palette,isPaletteStone,films as paletteFilms} from '../examples/research-grua-masonry-palette.js';
test('palette variant changes only RGB of dressed stone, original geometry/lighting/roughness/grain preserved',()=>{
 for(const [a,b] of [[revision.frame(4),palette.frame(4)],[revision.frame(9),palette.frame(9)],[revision.frame(14),palette.frame(14)],[close[1].frame(4),paletteFilms[1].frame(4)]]){
  const {objects:A,...fa}=a,{objects:B,...fb}=b;assert.deepEqual(fa,fb);assert.equal(A.length,B.length);let affected=0;
  for(let i=0;i<A.length;i++){const o=A[i],p=B[i];if(isPaletteStone(o)){affected++;assert.equal(o.mesh,p.mesh);const {material:m,...o0}=o,{material:n,...p0}=p;assert.deepEqual(o0,p0);const {color:c1,...m0}=m,{color:c2,...n0}=n;assert.deepEqual(m0,n0);assert.notDeepEqual(c1,c2);assert.ok(c2.every(v=>Number.isFinite(v)&&v>=.45&&v<=.80));}else assert.deepEqual(p,o);}
  assert.equal(affected,171);
 }
 const a=buildGpuScene(revision.frame(4)),b=buildGpuScene(palette.frame(4));assert.equal(Buffer.compare(Buffer.from(a.nodes),Buffer.from(b.nodes)),0);assert.equal(Buffer.compare(Buffer.from(a.triangles.buffer,a.triangles.byteOffset,a.triangles.byteLength),Buffer.from(b.triangles.buffer,b.triangles.byteOffset,b.triangles.byteLength)),0);let changed=0;for(let i=0;i<a.materials.length;i++)if(a.materials[i]!==b.materials[i]){assert.ok(i%GPU_MATERIAL_FLOATS<3);changed++;}assert.equal(changed,18);
});
import {film as rain,films as rainFilms} from '../examples/research-grua-masonry-rain.js';
test('rain contrast pass uses ID25 solely on identical calibrated stone RGB and same packed geometry',()=>{
 assert.equal(MATERIAL_KIND['rain-stained-masonry'],25);
 for(const [a,b] of [[palette.frame(4),rain.frame(4)],[palette.frame(9),rain.frame(9)],[palette.frame(14),rain.frame(14)],[paletteFilms[1].frame(4),rainFilms[1].frame(4)]]){
  const {objects:A,...fa}=a,{objects:B,...fb}=b;assert.deepEqual(fa,fb);assert.equal(A.length,B.length);let affected=0;
  for(let i=0;i<A.length;i++){const o=A[i],p=B[i];if(isPaletteStone(o)){affected++;assert.equal(o.mesh,p.mesh);assert.deepEqual(p,{...o,material:{...o.material,kind:'rain-stained-masonry'}});}else assert.deepEqual(p,o);}
  assert.equal(affected,171);
 }
 const a=buildGpuScene(palette.frame(4)),b=buildGpuScene(rain.frame(4));assert.equal(Buffer.compare(Buffer.from(a.nodes),Buffer.from(b.nodes)),0);assert.equal(Buffer.compare(Buffer.from(a.triangles.buffer,a.triangles.byteOffset,a.triangles.byteLength),Buffer.from(b.triangles.buffer,b.triangles.byteOffset,b.triangles.byteLength)),0);let changed=0;for(let i=0;i<a.materials.length;i++)if(a.materials[i]!==b.materials[i]){assert.equal(i%GPU_MATERIAL_FLOATS,7);assert.equal(a.materials[i],24);assert.equal(b.materials[i],25);changed++;}assert.equal(changed,6);
});
