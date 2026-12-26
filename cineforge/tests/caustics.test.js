import test from 'node:test';
import assert from 'node:assert/strict';
import {causticUniforms,causticFocus} from '../src/caustics.js';
import {packGpuParams} from '../src/webgpu-renderer.js';
import {films} from '../examples/water-caustic-coupon.js';
test('caustic profile is opt-in and exclusive with vacuum; ABI unchanged',()=>{
 const a=packGpuParams(films[0].frame(1),640,360,7),b=packGpuParams(films[1].frame(1),640,360,7);
 assert.equal(a.f32.byteLength,448);assert.equal(b.f32.byteLength,448);assert.equal(a.f32[87],0);assert.equal(b.f32[87],-1);
 assert.ok(Math.abs(b.f32[95]-.63)<1e-6);assert.ok(Math.abs(b.f32[103]-1.25)<1e-6);assert.equal(b.f32[111],6.5);
 assert.deepEqual(causticUniforms({vacuum:{},caustics:{}}).params,[0,0,0,0]);
 assert.throws(()=>causticUniforms({caustics:{intensity:3}}));
});
test('bounded and animated field, stable mean at three times, neutral when disabled',()=>{
 for(const phase of [0,1.2,3.8]){let sum=0;for(let i=0;i<60;i++)for(let j=0;j<60;j++){const v=causticFocus(i*.025,j*.025,.7,{phase,intensity:.8});assert.ok(Number.isFinite(v)&&v>=.25&&v<3);sum+=v;}assert.ok(Math.abs(sum/3600-1)<.12);}
 assert.equal(causticFocus(.3,.4,1,{intensity:0}),1);assert.notEqual(causticFocus(.3,.4,.7,{phase:0}),causticFocus(.3,.4,.7,{phase:1.3}));
});
