import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MATERIAL_KIND,buildGpuScene} from '../src/gpu-scene.js';
import {rasterMaterialKind} from '../src/renderer.js';
import {traceWGSL,traceCompatibilityWGSL,traceDirectionalCompatibilityWGSL} from '../src/webgpu-shaders.js';
import {box} from '../src/geometry.js';
test('weathered masonry is explicit generic material, aliases share kind24, no geometry/phase ABI change',()=>{
 const mesh=box(2,1,.4),material={kind:'masonry',color:[.4,.42,.41],roughness:.88,grain:.8};
 const pack=kind=>buildGpuScene({objects:[{mesh,material:{...material,kind}}]});
 const a=pack('masonry'),b=pack('weathered-masonry'),c=pack('stained-masonry');
 assert.equal(MATERIAL_KIND.masonry,16);assert.equal(MATERIAL_KIND['aged-plaster'],17);assert.equal(MATERIAL_KIND['weathered-masonry'],24);assert.equal(MATERIAL_KIND['stained-masonry'],24);
 assert.equal(rasterMaterialKind('weathered-masonry'),24);assert.equal(rasterMaterialKind('stained-masonry'),24);assert.equal(rasterMaterialKind('masonry'),0);
 assert.deepEqual(a.triangles,b.triangles);assert.deepEqual(new Uint8Array(a.nodes),new Uint8Array(b.nodes));assert.deepEqual(a.materials.slice(0,7),b.materials.slice(0,7));assert.equal(b.materials[7],24);assert.deepEqual(c.materials,b.materials);
});
test('all traversal variants share gravity-aligned weathered masonry function with footprint and neutral grain',()=>{
 const slice=source=>source.slice(source.indexOf('fn weatheredMasonrySurface('),source.indexOf('fn organicSurface('));const s=slice(traceWGSL);assert.ok(s.length>100);
 assert.equal(slice(traceCompatibilityWGSL),s);assert.equal(slice(traceDirectionalCompatibilityWGSL),s);
 assert.match(s,/grain<=0\.0/);assert.match(s,/abs\(gn\.y\)/);assert.match(s,/band\(55\.0,footprint\)/);assert.match(s,/if\(pb>0\.0\)/);
});
test('rain stained masonry is a separate generic runoff preset sharing the exact same mesh and material values',()=>{
 const mesh=box(2,1,.4),material={color:[.6,.62,.61],roughness:.88,grain:.8};
 const a=buildGpuScene({objects:[{mesh,material:{...material,kind:'weathered-masonry'}}]}),b=buildGpuScene({objects:[{mesh,material:{...material,kind:'rain-stained-masonry'}}]});
 assert.equal(MATERIAL_KIND['rain-stained-masonry'],25);assert.equal(rasterMaterialKind('rain-stained-masonry'),25);
 assert.deepEqual(a.triangles,b.triangles);assert.deepEqual(new Uint8Array(a.nodes),new Uint8Array(b.nodes));assert.deepEqual(a.materials.slice(0,7),b.materials.slice(0,7));assert.equal(a.materials[7],24);assert.equal(b.materials[7],25);
});
