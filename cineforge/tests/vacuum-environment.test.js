import test from 'node:test';
import assert from 'node:assert/strict';
import {vacuumUniforms} from '../src/vacuum.js';
import {packGpuParams} from '../src/webgpu-renderer.js';
import {films} from '../examples/orbital-vacuum-coupon.js';
test('explicit vacuum default black with solar radius, no implicit floor',()=>{
 assert.deepEqual(vacuumUniforms().rgba,[0,0,0,0]);
 assert.deepEqual(vacuumUniforms({vacuum:{}}).rgba,[0,0,0,1]);
 assert.equal(vacuumUniforms({vacuum:{}},{}).angularRadius,.00465);
 assert.equal(vacuumUniforms({vacuum:{}},{angularRadius:0}).angularRadius,0);
 assert.throws(()=>vacuumUniforms({vacuum:{radiance:[1,NaN,0]}}),/radiance/);
});
test('GPU ABI unchanged; no fog or ambient floor when opt-in; all point light values remain intact',()=>{
 let f=films[1].frame(0);
 f={...f,environment:{...f.environment,vacuum:{radiance:[.1,.2,.3]},fogDensity:1,ambient:0},lights:Array.from({length:8},(_,i)=>({position:[i,0,1],color:[1,1,1],intensity:3}))};
 let a=packGpuParams(f,640,360,7);
 assert.equal(a.f32.byteLength,448);
 assert.equal(a.f32[35],0);assert.equal(a.f32[40],0);assert.equal(a.u32[44],8);assert.equal(a.f32[87],1);
 for(let i=0;i<8;i++){assert.equal(a.f32[48+i*8],i);assert.equal(a.f32[51+i*8],3);assert.equal(a.f32[52+i*8],1)}
 for(let i=0;i<3;i++)assert.ok(Math.abs(a.f32[95+8*i]-(i+1)*.1)<1e-6);
 let legacy=packGpuParams(films[0].frame(0),640,360,7);
 for(const i of [87,95,103,111])assert.equal(legacy.f32[i],0);
});
