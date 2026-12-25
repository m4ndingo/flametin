import {test} from 'node:test';import assert from 'node:assert/strict';import {createProjectParameters,updateProjectParameter,applyProjectParameters,parameterMaterialKey} from '../src/project-parameters.js';import {buildGpuScene,MATERIAL_KIND} from '../src/gpu-scene.js';import {packGpuParams} from '../src/webgpu-renderer.js';import {rasterMaterialKind} from '../src/renderer.js';import {createLumenFilm} from '../examples/lumen-scene.js';
test('water preview alias has exact physical packed scene, params and neutral A/B behavior',()=>{
 const f=createLumenFilm({id:'water-test',sky:'storm'}).frame(4),state=createProjectParameters('water-test');assert.equal(applyProjectParameters(f,state),f);
 const edit=updateProjectParameter(state,'waterPreviewMode',1),alt=applyProjectParameters(f,edit);
 assert.notEqual(parameterMaterialKey(edit),'[]');assert.equal(f.camera,alt.camera);assert.equal(f.sun,alt.sun);
 for(let i=0;i<f.objects.length;i++){assert.equal(f.objects[i].mesh,alt.objects[i].mesh);if(f.objects[i].material.kind==='water')assert.equal(alt.objects[i].material.kind,'water-surface-parity');else assert.equal(f.objects[i],alt.objects[i]);}
 const a=buildGpuScene(f),b=buildGpuScene(alt);
 for(const k of ['triangles','nodes','materials'])assert.deepEqual(new Uint8Array(a[k].buffer??a[k],a[k].byteOffset??0,a[k].byteLength),new Uint8Array(b[k].buffer??b[k],b[k].byteOffset??0,b[k].byteLength));
 assert.deepEqual(packGpuParams(f,640,360,a.nodeCount).f32,packGpuParams(alt,640,360,b.nodeCount).f32);
 assert.equal(rasterMaterialKind('water'),0);assert.equal(MATERIAL_KIND.water,13);assert.equal(MATERIAL_KIND['water-surface-parity'],13);assert.equal(rasterMaterialKind('water-surface-parity'),40);
 assert.equal(applyProjectParameters(alt,updateProjectParameter(state,'waterPreviewMode',-1)).objects.find(o=>o.id==='lumen-ocean-water').material.kind,'water');
});
