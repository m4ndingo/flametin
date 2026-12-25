import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildGpuScene,MATERIAL_KIND} from '../src/gpu-scene.js';
import {prepareGpuAnimation} from '../src/gpu-animation.js';
import {rasterMaterialKind} from '../src/renderer.js';
import {film as original} from '../examples/research-nautilus.js';
import {film as candidate} from '../examples/research-nautilus-material.js';
const phases=new Float32Array([1.2,2.4,4.8]);
const mesh={positions:new Float32Array([0,0,0,1,0,0,0,1,0]),normals:new Float32Array([0,0,1,0,0,1,0,0,1]),indices:new Uint32Array([0,1,2]),surfacePhase:phases};
const material={kind:'shell-nacre',color:[1,1,1]},object={mesh,material};
const phase=t=>[15,19,23].map(i=>t[i]);
test('generic surface phase survives original ABI, mirror, animation and non-shell material',()=>{
 const expected=Array.from(phases),pack=o=>buildGpuScene({objects:[o]});
 assert.equal(MATERIAL_KIND['shell-nacre'],20);assert.equal(rasterMaterialKind('shell-nacre'),20);assert.equal(rasterMaterialKind('shell-nacre-interior'),21);
 let result=pack(object);assert.equal(result.triangles.length,24);assert.deepEqual(phase(result.triangles),expected);
 result=pack({...object,scale:[-1,1,1]});assert.deepEqual(phase(result.triangles),[expected[0],expected[2],expected[1]]);
 assert.deepEqual(phase(pack({...object,material:{color:[1,1,1]}}).triangles),expected);
 assert.deepEqual(phase(pack({...object,material:{kind:'stone'},mesh:{...mesh,surfacePhase:undefined}}).triangles),[0,0,0]);
 assert.deepEqual(phase(pack({...object,mesh:{...mesh,surfacePhase:undefined,growth:phases}}).triangles),expected);
 assert.throws(()=>pack({...object,mesh:{...mesh,surfacePhase:undefined}}),/growth phase/);
 assert.throws(()=>pack({...object,mesh:{...mesh,surfacePhase:new Float32Array([1,NaN,2])}}),/surface phase/i);
 const frames=[0,1].map(x=>({objects:[object,{...object,position:[2+x,0,0]}]}));
 const plan=prepareGpuAnimation(frames);assert.ok(plan.optimized);
 assert.deepEqual(phase(plan.initialScene.triangles),expected);
 const writes=plan.update(1).writes.filter(w=>w.buffer==='triangles');assert.equal(writes.length,1);assert.deepEqual(phase(writes[0].data),expected);
});
test('NAUTILUS material-only candidate aliases all geometric arrays and has continuous values across duplicated vertices',()=>{
 const a=original.frame(4),b=candidate.frame(4);assert.deepEqual(a.camera,b.camera);assert.deepEqual(a.sun,b.sun);assert.deepEqual(a.environment,b.environment);
 const points=new Map();let count=0;
 for(let i=0;i<a.objects.length;i++){const x=a.objects[i],y=b.objects[i];assert.equal(x.id,y.id);assert.equal(x.mesh.positions,y.mesh.positions);assert.equal(x.mesh.normals,y.mesh.normals);assert.equal(x.mesh.indices,y.mesh.indices);assert.deepEqual(x.position,y.position);assert.deepEqual(x.rotation,y.rotation);assert.deepEqual(x.scale,y.scale);
 if(x.groupId!=='shell'){assert.equal(x,y);continue;}for(let v=0;v<y.mesh.surfacePhase.length;v++){const key=Array.from(y.mesh.positions.subarray(v*3,v*3+3)).join(',');const value=y.mesh.surfacePhase[v];if(points.has(key)){assert.equal(points.get(key),value);count++;}else points.set(key,value);}}
 assert.ok(count>1000);let legacy=buildGpuScene({...b,objects:b.objects.map(o=>o.mesh.surfacePhase?{...o,mesh:{...o.mesh,growth:o.mesh.surfacePhase,surfacePhase:undefined}}:o)});let canon=buildGpuScene(b);assert.deepEqual(canon.triangles,legacy.triangles);assert.equal(canon.triangleCount??canon.triangles.length/24,158792);
});

import {withSurfacePhase} from '../src/surface-phase.js';
test('public surface phase helper is material and geometry agnostic, preserves mesh arrays',()=>{const input={...mesh,surfacePhase:undefined};const result=withSurfacePhase(input,([x,y,z])=>x+2*y+z);assert.deepEqual(Array.from(result.surfacePhase),[0,1,2]);assert.equal(result.positions,input.positions);assert.equal(result.normals,input.normals);assert.equal(result.indices,input.indices);assert.equal(input.surfacePhase,undefined);assert.throws(()=>withSurfacePhase(input,[1,2]),/one value/);assert.throws(()=>withSurfacePhase(input,()=>NaN),/finite/);});
