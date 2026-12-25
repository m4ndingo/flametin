import {test} from 'node:test';import assert from 'node:assert/strict';
import {legacyTone,softShoulder,toneMapLinearRGB,toneMapUniforms,TONE_KNEE} from '../src/tone-map.js';
import {packGpuParams} from '../src/webgpu-renderer.js';
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
test('shoulder is continuous C1, monotone, no finite HDR clamp and neutral low tones remain exact',()=>{
 const k=TONE_KNEE,e=1e-5;near(softShoulder(k),legacyTone(k));near((softShoulder(k+e)-softShoulder(k))/e,(legacyTone(k)-legacyTone(k-e))/e,1e-4);
 assert.equal(legacyTone(8),1);assert.ok(softShoulder(8)<softShoulder(18));assert.ok(softShoulder(18)<1);
 assert.deepEqual(toneMapLinearRGB([.2,.3,.4],{highlights:1}),[.2,.3,.4].map(legacyTone));
 let prev=-1;for(let i=0;i<=18000;i++){const value=toneMapLinearRGB([i/1000,i/1000,i/1000],{highlights:1,shadows:1})[0];assert.ok(value>=prev);assert.ok(value<1);prev=value;}
 const hdr=[12,6,3],out=toneMapLinearRGB(hdr,{highlights:1});assert.ok(out[0]>out[1]&&out[1]>out[2]);assert.ok(out[0]<1);
});
test('toe preserves true black, hue and midtones, lifts shadows; no hardcoded black pedestal',()=>{
 assert.deepEqual(toneMapLinearRGB([0,0,0],{shadows:1}),[0,0,0]);
 const rgb=[.002,.004,.006],a=toneMapLinearRGB(rgb),b=toneMapLinearRGB(rgb,{shadows:1});assert.ok(b.every((v,i)=>v>a[i]));near(a[0]/a[1],b[0]/b[1]);near(a[1]/a[2],b[1]/b[2]);
 const mid=[.5,.6,.7];assert.deepEqual(toneMapLinearRGB(mid,{shadows:1}),toneMapLinearRGB(mid));assert.deepEqual(toneMapUniforms({}),{shadows:0,highlights:0});assert.deepEqual(toneMapUniforms({toneMap:{shadows:5,highlights:NaN}}),{shadows:1,highlights:0});
});
test('post-only uniform slots 55 and 63 preserve exact original ABI and live point-light data',()=>{
 const lights=[{position:[1,2,3],intensity:3,color:[1,.8,.6]},{position:[-1,2,0],intensity:2,color:[.4,.7,.9]}];
 const f={time:2,camera:{eye:[0,1,3],target:[0,1,0]},sun:{direction:[.2,.4,-1]},environment:{ambient:.3,clouds:{coverage:.5,scale:2,wind:[.1,-.2]}},lights};
 const a=packGpuParams(f,64,32,12),b=packGpuParams({...f,environment:{...f.environment,toneMap:{shadows:.7,highlights:.9}}},64,32,12);assert.equal(a.f32.byteLength,448);assert.equal(b.f32.byteLength,448);
 for(let i=0;i<a.u32.length;i++)if(i!==55&&i!==63)assert.equal(a.u32[i],b.u32[i]);near(b.f32[55],.7,1e-6);near(b.f32[63],.9,1e-6);assert.equal(b.u32[44],2);
 assert.deepEqual(packGpuParams({...f,environment:{...f.environment,toneMap:{shadows:0,highlights:0}}},64,32,12).u32,a.u32);
});
