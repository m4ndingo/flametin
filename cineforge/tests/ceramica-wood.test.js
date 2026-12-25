import test from 'node:test';
import assert from 'node:assert/strict';
import {film as current} from '../examples/research-ceramica-baseline.js';
import {film as candidate} from '../examples/research-ceramica-wood.js';
import {buildGpuScene,MATERIAL_KIND} from '../src/gpu-scene.js';
import {rasterMaterialKind} from '../src/renderer.js';
import {traceWGSL} from '../src/webgpu-shaders.js';
test('wood candidate modifies only table shader kind across all poses, no scalar or geometry change',()=>{
 for(const t of [0,4,8]){const {objects:a,...p}=current.frame(t),{objects:b,...q}=candidate.frame(t);assert.deepEqual(p,q);assert.equal(a.length,b.length);let count=0;for(let i=0;i<a.length;i++){if(a[i].id==='ceramica-table'){count++;assert.equal(a[i].mesh,b[i].mesh);assert.deepEqual(b[i],{...a[i],material:{...a[i].material,kind:'planed-wood'}});}else assert.equal(a[i],b[i]);}assert.equal(count,1);}
});
test('planed wood renderer IDs 32/35; packed triangles and BVH byte-identical while only 15→32 material kind differs',()=>{
 assert.equal(MATERIAL_KIND['planed-wood'],32);assert.equal(rasterMaterialKind('planed-wood'),35);assert(traceWGSL.includes('fn planedWoodSurface'));
 const a=buildGpuScene(current.frame(4)),b=buildGpuScene(candidate.frame(4));assert.equal(a.triangleCount,b.triangleCount);assert.equal(a.materialCount,b.materialCount);assert.equal(Buffer.compare(Buffer.from(a.nodes),Buffer.from(b.nodes)),0);assert.equal(Buffer.compare(Buffer.from(a.triangles.buffer,a.triangles.byteOffset,a.triangles.byteLength),Buffer.from(b.triangles.buffer,b.triangles.byteOffset,b.triangles.byteLength)),0);let changes=0;for(let k=0;k<a.materials.length;k++)if(a.materials[k]!==b.materials[k]){changes++;assert.equal(k%8,7);assert.equal(a.materials[k],15);assert.equal(b.materials[k],32);}assert.equal(changes,1);
});
