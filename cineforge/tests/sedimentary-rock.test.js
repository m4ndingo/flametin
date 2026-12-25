import {test} from 'node:test';import assert from 'node:assert/strict';
import {MATERIAL_KIND,buildGpuScene} from '../src/gpu-scene.js';import {rasterMaterialKind} from '../src/renderer.js';import {traceWGSL,traceCompatibilityWGSL,traceDirectionalCompatibilityWGSL} from '../src/webgpu-shaders.js';import {diagnosticTraceWGSL,diagnosticCompatibilityWGSL,diagnosticDirectionalWGSL} from '../src/webgpu-diagnostics.js';import {box} from '../src/geometry.js';
test('sedimentary stone opt-in appends ABI only, material aliases preserve geometry',()=>{
 const mesh=box(2,.8,.7),material={kind:'weathered-rock',color:[.4,.42,.41],roughness:.83,grain:.8};const pack=kind=>buildGpuScene({objects:[{mesh,material:{...material,kind}}]});const a=pack('weathered-rock'),b=pack('sedimentary-rock'),c=pack('weathered-limestone');
 assert.equal(MATERIAL_KIND['weathered-rock'],3);assert.equal(MATERIAL_KIND.masonry,16);assert.equal(MATERIAL_KIND['rain-stained-masonry'],25);assert.equal(MATERIAL_KIND['sedimentary-rock'],26);assert.equal(MATERIAL_KIND['weathered-limestone'],26);assert.equal(rasterMaterialKind('sedimentary-rock'),26);assert.equal(rasterMaterialKind('weathered-limestone'),26);
 assert.deepEqual(a.triangles,b.triangles);assert.deepEqual(new Uint8Array(a.nodes),new Uint8Array(b.nodes));assert.deepEqual(a.materials.slice(0,7),b.materials.slice(0,7));assert.equal(b.materials[7],26);assert.deepEqual(c.materials,b.materials);
});
test('all physical/diagnostic traversals share actual bounded analytic sedimentary surface',()=>{
 const slice=source=>source.slice(source.indexOf('fn sedimentaryRockSurface('),source.indexOf('fn organicSurface('));const s=slice(traceWGSL);assert.ok(s.length>100);
 for(const source of [traceCompatibilityWGSL,traceDirectionalCompatibilityWGSL,diagnosticTraceWGSL,diagnosticCompatibilityWGSL,diagnosticDirectionalWGSL])assert.equal(slice(source),s);
 assert.match(s,/grain<=0\.0/);assert.match(s,/footprint\*length\(fg\)/);assert.match(s,/if\(pb>0\.0\)/);assert.match(s,/grooveGrad\*gate\+groove\*gateGrad/);assert.match(s,/bumpNormal\(n,gn,v,grad\)/);
});
test('fine mineral profile is separate opt-in material id and preserves prior IDs',()=>{
 const mesh=box(2,.8,.7),material={kind:'sedimentary-rock',color:[.4,.42,.41],roughness:.83,grain:.8};
 const a=buildGpuScene({objects:[{mesh,material}]}),b=buildGpuScene({objects:[{mesh,material:{...material,kind:'sedimentary-rock-grain'}}]});
 assert.equal(MATERIAL_KIND['sedimentary-rock-grain'],27);assert.equal(rasterMaterialKind('sedimentary-rock-grain'),27);assert.equal(a.materials[7],26);assert.equal(b.materials[7],27);assert.deepEqual(a.materials.slice(0,7),b.materials.slice(0,7));assert.deepEqual(a.triangles,b.triangles);assert.deepEqual(new Uint8Array(a.nodes),new Uint8Array(b.nodes));
});
