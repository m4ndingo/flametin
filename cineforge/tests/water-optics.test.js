import test from 'node:test';
import assert from 'node:assert/strict';
import {waterOpticalCoefficients,waterTransmission} from '../src/water-optics.js';
import {buildGpuScene,MATERIAL_KIND,GPU_MATERIAL_FLOATS} from '../src/gpu-scene.js';
import {rasterMaterialKind} from '../src/renderer.js';
import {plane,sphere} from '../src/geometry.js';
const rgb=[1.10,.26,.12];
const old={kind:'water-clear-pool',color:[.69,.86,.89],grain:.25,roughness:.13};
const scene=(material,mesh=plane(1,1))=>buildGpuScene({objects:[{mesh,material,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]}]});
test('explicit absorption is linear, independently controllable, preserves material ABI and legacy water',()=>{
 assert.equal(MATERIAL_KIND['water-clear-pool'],13);
 assert.equal(rasterMaterialKind('water-clear-pool'),43);
 assert.equal(GPU_MATERIAL_FLOATS,8);
 assert.deepEqual(scene(old).materials,scene({...old,kind:'water-surface-parity'}).materials);
 const explicit=scene({...old,absorption:rgb}).materials;
 assert.deepEqual([...explicit.slice(0,3)],rgb.map(Math.fround));assert.equal(explicit[7],43);
 assert.deepEqual(explicit,scene({...old,color:[.2,.9,.4],absorption:rgb}).materials);
 assert.throws(()=>scene({...old,absorption:[-.1,.2,.3]}),/absorption/);
 assert.throws(()=>waterOpticalCoefficients({...old,absorption:[1,NaN,2]}),/absorption/);
 assert.deepEqual(waterOpticalCoefficients({...old,absorption:[22,0,.03]}),[20,0,.03]);
});
test('Beer–Lambert attenuation increases with actual path length and red is lost faster',()=>{
 const shallow=waterTransmission(rgb,.24),deep=waterTransmission(rgb,1.3);
 for(let i=0;i<3;i++)assert.ok(deep[i]<shallow[i]);
 assert.ok(deep[0]/shallow[0]<deep[1]/shallow[1]&&deep[1]/shallow[1]<deep[2]/shallow[2]);
 assert.deepEqual(waterTransmission(rgb,0),[1,1,1]);
 assert.throws(()=>waterTransmission(rgb,-1),/path length/);
});
test('closed droplets have separate paths/IDs and default clear coefficient',()=>{
 const drop={kind:'water-clear-droplet',color:[.85,.94,.98],roughness:.04,depth:.03};
 assert.equal(rasterMaterialKind(drop.kind),46);assert.equal(MATERIAL_KIND[drop.kind],42);
 const packed=scene(drop,sphere(.15,20,10)).materials;
 assert.equal(packed[7],42);assert.deepEqual([...packed.slice(0,3)],[.16,.045,.02].map(Math.fround));
 const explicit=scene({...drop,absorption:rgb},sphere(.15,20,10)).materials;
 assert.equal(explicit[7],42);assert.deepEqual([...explicit.slice(0,3)],rgb.map(Math.fround));
});

test('grazing overscan retains actual camera origin/direction, gated to one explicit pool',async()=>{
 const {waterRefractionCamera}=await import('../src/water-optics.js');
 const {films}=await import('../examples/water-depth-coupon.js');
 const low=films.find(f=>f.id==='water-depth-grazing').frame(0),steep=films.find(f=>f.id==='water-depth-absorption').frame(0);
 const wider=waterRefractionCamera(low,16/9);
 assert.ok(wider&&wider.scale>1.1&&wider.camera.fov>low.camera.fov);
 assert.deepEqual(wider.camera.eye,low.camera.eye);assert.deepEqual(wider.camera.target,low.camera.target);assert.ok(wider.vp.every(Number.isFinite));
 assert.equal(waterRefractionCamera(steep,16/9),null);
 const pool=low.objects.find(o=>o.material.kind==='water-clear-pool');
 assert.equal(waterRefractionCamera({...low,objects:[...low.objects,pool]},16/9),null);
 assert.equal(waterRefractionCamera({...low,objects:low.objects.map(o=>o===pool?{...o,material:{...o.material,absorption:undefined}}:o)},16/9),null);
});
