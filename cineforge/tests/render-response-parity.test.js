import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {packGpuParams} from '../src/webgpu-renderer.js';
import {createProjectParameters,updateProjectParameter,applyProjectParameters,setParameterMode,commitParameterBase} from '../src/project-parameters.js';
import {presentWGSL} from '../src/webgpu-post.js';
const frame={camera:{eye:[0,1,2],target:[0,1,0]},sun:{direction:[1,1,0],color:[1,.8,.55],intensity:3},environment:{skyTop:[.14,.2,.24],skyHorizon:[.21,.26,.23],ambient:.49,exposure:1},objects:[]};
test('raster calibration is optional, A/B editable and does not change physical uniform bytes',()=>{
 const original=packGpuParams(frame,640,360,1),p=createProjectParameters('test');
 assert.strictEqual(applyProjectParameters(frame,p),frame);
 const b=setParameterMode(updateProjectParameter(p,'rasterParity',1),'B'),f=applyProjectParameters(frame,b);
 assert.equal(f.environment.rasterLightingMode,'physical-approx');assert.deepEqual(packGpuParams(f,640,360,1).f32,original.f32);
 assert.equal(applyProjectParameters(f,setParameterMode(updateProjectParameter(p,'rasterParity',-1),'B')).environment.rasterLightingMode,'legacy');
 const merged=commitParameterBase(b);assert.equal(applyProjectParameters(frame,merged).environment.rasterLightingMode,'physical-approx');
 const gl=readFileSync(new URL('../src/renderer.js',import.meta.url),'utf8');assert.match(gl,/uLightingParity==1\?uSunColor\*\(uSunIntensity\*2\.2\):sun/);assert.match(gl,/uLightingParity==1\)\{vec3 envAvg=/);
});
test('detail reconstruction is opt-in and uses one former point-light padding float only',()=>{
 const a=packGpuParams(frame,640,360,1).f32,p=createProjectParameters('test'),b=setParameterMode(updateProjectParameter(p,'reconstructionDetail',.5),'B'),f=applyProjectParameters(frame,b),next=packGpuParams(f,640,360,1).f32;
 assert.equal(a.byteLength,448);assert.equal(next.byteLength,448);assert.equal(next[71],.5);
 assert.deepEqual([...a].map((x,i)=>i===71?next[i]:x),[...next]);assert.equal(frame.environment.reconstructionDetail,undefined);assert.match(presentWGSL,/smoothstep\(4\.0,24\.0,spp\)/);
});
test('previous current-site module aliases resolve latest registered project without losing camera cursor',async()=>{
 const {createProjectCatalog}=await import('../src/project-catalog.js');
 const catalog=createProjectCatalog(),q=await catalog.fromQuery(new URLSearchParams('film=lithos&module=research-lithos-active.js&t=4&w=640&h=360'));
 assert.equal(q.warning,null);assert.equal(q.film.id,'lithos');assert.equal(q.moduleName,'research-lithos-v3-active.js');assert.equal(q.time,4);assert.deepEqual(q.resolution,[640,360]);assert.equal(q.film.frame(4).environment.rasterLightingMode,'physical-approx');
});
test('preview atmospheric and point-light calibrations never touch the physical ABI',()=>{
 const original=packGpuParams(frame,640,360,1).f32;
 const ids=['rasterSkyParity','rasterFogParity','rasterPointParity'];
 const b=ids.reduce((p,id)=>updateProjectParameter(p,id,1),createProjectParameters('test'));
 const changed=applyProjectParameters(frame,b);
 assert.deepEqual(packGpuParams(changed,640,360,1).f32,original);
 const gl=readFileSync(new URL('../src/renderer.js',import.meta.url),'utf8');
 for(const key of ['Sky','Fog','Point'])assert.match(gl,new RegExp('u'+key+'Parity==1'));
 assert.match(gl,/uSkyParity==1&&uCloudA.z<=0\./);
 assert.match(gl,/uFogParity==1\)\{fog=1\.-exp/);
 assert.match(gl,/uPointParity==1&&dot\(geomN,pl\)<=0\./);
});
test('active preview profiles preserve F and physical params; NOCTIS old link resolves canonical',async()=>{
 const {createProjectCatalog}=await import('../src/project-catalog.js');
 const catalog=createProjectCatalog();
 const q=await catalog.fromQuery(new URLSearchParams('film=noctis&module=research-noctis.js&t=4'));
 assert.equal(q.warning,null);assert.equal(q.moduleName,'research-noctis-parity-active.js');
 const {film:old}=await import('../examples/research-noctis.js');assert.deepEqual(packGpuParams(q.film.frame(4),640,360,1).f32,packGpuParams(old.frame(4),640,360,1).f32);
 const s=catalog.find('silvae').frame(5);assert.equal(s.environment.rasterFogMode,'physical-approx');assert.ok(s.objects.some(o=>o.material.kind==='leaf-thin-parity'));
});
