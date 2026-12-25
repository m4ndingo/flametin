import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cloudUniforms} from '../src/clouds.js';
import {packGpuParams} from '../src/webgpu-renderer.js';
import {createProjectParameters,updateProjectParameter,applyProjectParameters,parameterMaterialKey,parameterSettingsKey} from '../src/project-parameters.js';
const base={time:4,objects:[],camera:{eye:[0,1,3],target:[0,1,0],fov:48},sun:{direction:[.2,.3,-1],color:[1,.8,.7],intensity:3},environment:{skyTop:[.1,.3,.68],skyHorizon:[.45,.62,.8]}};
const env={...base.environment,clouds:{coverage:.5,scale:2,elevation:1,haze:.25,wind:[.125,-.25],azimuth:90,sunDisk:2}};
test('cloud packing opt-in preserves all legacy fields, exact old ABI, time and existing lights',()=>{
 const zero=cloudUniforms(base.environment,4);assert.deepEqual(zero,{a:[0,0,0,0],b:[0,0,0,0]});
 const lights=[{position:[1,2,3],intensity:5,color:[1,.5,.5]}];
 const a=packGpuParams({...base,lights},640,360,20),b=packGpuParams({...base,environment:env,lights},640,360,20);
 assert.equal(a.f32.byteLength,448);assert.equal(b.f32.byteLength,448);
 const changed=new Set([3,11,23,27,31,45,46,47]);for(let i=0;i<a.u32.length;i++)if(!changed.has(i))assert.equal(a.u32[i],b.u32[i]);
 for(const [i,v] of [[3,1],[11,.25],[23,2],[27,.5],[31,2],[45,.5],[46,-1],[47,Math.PI/2]])assert.ok(Math.abs(b.f32[i]-v)<1e-6);
 assert.deepEqual(packGpuParams({...base,environment:{...env,clouds:{...env.clouds,enabled:false}},lights},640,360,20).u32,a.u32);
 assert.deepEqual(cloudUniforms(env,0).b.slice(0,2),[0,-0]);
});
test('cloud A/B changes only envelope uniforms; absent skies and neutral old JSON stay unchanged',()=>{
 const frame={...base,environment:env};let s=createProjectParameters('cloud-test');assert.equal(applyProjectParameters(frame,s),frame);
 s=updateProjectParameter(s,'cloudCoverage',.2);s=updateProjectParameter(s,'cloudScale',1.5);s=updateProjectParameter(s,'cloudAzimuth',30);s=updateProjectParameter(s,'cloudWindX',.025);s=updateProjectParameter(s,'cloudSunDisk',.5);
 const out=applyProjectParameters(frame,s);assert.equal(out.objects,frame.objects);assert.equal(out.camera,frame.camera);assert.equal(out.sun,frame.sun);assert.equal(out.environment.clouds.coverage,.7);assert.equal(out.environment.clouds.scale,3);assert.equal(out.environment.clouds.azimuth,120);assert.ok(Math.abs(out.environment.clouds.wind[0]-.15)<1e-9);assert.equal(out.environment.clouds.sunDisk,1);assert.equal(frame.environment.clouds.coverage,.5);assert.equal(parameterMaterialKey(s),'[]');assert.notEqual(parameterSettingsKey(s),'[]');assert.equal(applyProjectParameters(base,s),base);
});
test('storm is opt-in and changes only sign of existing elevation; controls and disabled mode preserved',()=>{
 const storm={...env,clouds:{...env.clouds,mode:'storm'}};
 const a=cloudUniforms(env,4),b=cloudUniforms(storm,4);
 assert.deepEqual(b,{a:[a.a[0],a.a[1],-a.a[2],a.a[3]],b:a.b});
 assert.deepEqual(cloudUniforms({...storm,clouds:{...storm.clouds,enabled:false}},4),cloudUniforms(base.environment,4));
 const f={...base,environment:storm},p=packGpuParams(f,640,360,20),q=packGpuParams({...base,environment:env},640,360,20);
 assert.equal(p.f32[3],-q.f32[3]);for(let i=0;i<p.u32.length;i++)if(i!==3)assert.equal(p.u32[i],q.u32[i]);
 const neutral=createProjectParameters('storm-test');assert.equal(applyProjectParameters(f,neutral),f);
 const edit=updateProjectParameter(neutral,'cloudElevation',1.5),out=applyProjectParameters(f,edit);
 assert.equal(out.environment.clouds.mode,'storm');assert.equal(cloudUniforms(out.environment).a[2],-1.5);
});
test('A/B cloud profile switch selects only directional model, neutral/legacy unchanged',()=>{
 const f={...base,environment:env},a=createProjectParameters('cloud-mode');
 assert.equal(applyProjectParameters(f,a),f);
 const b=applyProjectParameters(f,updateProjectParameter(a,'cloudProfile',1));assert.equal(b.environment.clouds.mode,'storm');assert.equal(b.objects,f.objects);
 assert.equal(cloudUniforms(b.environment,4).a[2],-cloudUniforms(f.environment,4).a[2]);
 const c=applyProjectParameters(b,updateProjectParameter(a,'cloudProfile',-1));assert.equal(c.environment.clouds.mode,'cirrus');assert.deepEqual(cloudUniforms(c.environment,4),cloudUniforms(f.environment,4));
});
