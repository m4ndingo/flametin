import test from 'node:test';
import assert from 'node:assert/strict';
import {MATERIAL_KIND,buildGpuScene} from '../src/gpu-scene.js';
import {box} from '../src/geometry.js';
import {traceWGSL,traceCompatibilityWGSL,traceDirectionalCompatibilityWGSL} from '../src/webgpu-shaders.js';

test('explicit glacial materials append numeric ABI without changing existing ids',()=>{
 assert.equal(MATERIAL_KIND.water,13);assert.equal(MATERIAL_KIND['aged-plaster'],17);
 assert.equal(MATERIAL_KIND.ice,18);assert.equal(MATERIAL_KIND['glacial-ice'],18);assert.equal(MATERIAL_KIND.snow,19);
 const mesh=box(),objects=['ice','glacial-ice','snow','masonry'].map((kind,i)=>({mesh,position:[i*2,0,0],material:{kind,color:[.35,.64,.82],roughness:.22,metallic:0,grain:.8}}));
 const scene=buildGpuScene({objects});
 assert.deepEqual(Array.from(scene.materials).filter((_,i)=>i%8===7),[18,19,16]);
 assert.equal(scene.materialCount,3,'ice aliases deduplicate');
});
test('all GPU traversal variants share the same opt-in opaque ice/snow material functions',()=>{
 for(const shader of [traceWGSL,traceCompatibilityWGSL,traceDirectionalCompatibilityWGSL]){
  assert(shader.includes('kind==18u'));assert(shader.includes('kind==19u'));
  assert(shader.includes('vec3f(1.48,.46,.13)'));
  assert(shader.includes('fresnel(vh,vec3f(.018))'));
  assert(shader.includes('if(kind!=18u){return brdf(n,v,l,base,metal,a);}'));
 }
});
