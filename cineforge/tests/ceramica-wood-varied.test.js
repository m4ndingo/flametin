import test from 'node:test';
import assert from 'node:assert/strict';
import {film as current} from '../examples/research-ceramica-wood.js';
import {film as candidate} from '../examples/research-ceramica-wood-varied.js';
import {buildGpuScene,MATERIAL_KIND} from '../src/gpu-scene.js';
import {rasterMaterialKind} from '../src/renderer.js';
import {traceWGSL} from '../src/webgpu-shaders.js';
test('wood varied candidate modifies solely table shader kind across all poses',()=>{for(const t of [0,4,8]){const {objects:a,...p}=current.frame(t),{objects:b,...q}=candidate.frame(t);assert.deepEqual(p,q);assert.equal(a.length,b.length);let hits=0;for(let i=0;i<a.length;i++){if(a[i].id==='ceramica-table'){hits++;assert.equal(a[i].mesh,b[i].mesh);assert.deepEqual(b[i],{...a[i],material:{...a[i].material,kind:'planed-wood-varied'}});}else assert.equal(a[i],b[i]);}assert.equal(hits,1);}});
test('new IDs 34/37, only material class 32→34 differs in packed GPU scene',()=>{assert.equal(MATERIAL_KIND['planed-wood-varied'],34);assert.equal(rasterMaterialKind('planed-wood-varied'),37);assert(traceWGSL.includes('if(u32(m.props.w)==34u)'));const a=buildGpuScene(current.frame(4)),b=buildGpuScene(candidate.frame(4));assert.equal(a.triangleCount,b.triangleCount);assert.equal(a.materialCount,b.materialCount);assert.equal(Buffer.compare(Buffer.from(a.nodes),Buffer.from(b.nodes)),0);assert.equal(Buffer.compare(Buffer.from(a.triangles.buffer,a.triangles.byteOffset,a.triangles.byteLength),Buffer.from(b.triangles.buffer,b.triangles.byteOffset,b.triangles.byteLength)),0);let changes=0;for(let k=0;k<a.materials.length;k++)if(a.materials[k]!==b.materials[k]){changes++;assert.equal(k%8,7);assert.equal(a.materials[k],32);assert.equal(b.materials[k],34);}assert.equal(changes,1);});
