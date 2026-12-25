import test from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../src/harbor-props.js';
import {mat4TRS,mat4TransformPoint} from '../src/math.js';
import {buildGpuScene} from '../src/gpu-scene.js';
function bounds(objects){const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(const o of objects){const m=mat4TRS(o.position,o.rotation,o.scale);for(let i=0;i<o.mesh.positions.length;i+=3){const q=mat4TransformPoint(m,o.mesh.positions.subarray(i,i+3));for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],q[k]);hi[k]=Math.max(hi[k],q[k]);}}}return{lo,hi};}
const cases=[['bench',p.createHarborBench,{width:2.1,armrests:true}],['rail',p.createHarborRailing,{length:9,spacing:1.75}],['bollard',p.createMooringBollard,{}],['bin',p.createHarborBin,{}],['bin-round',p.createHarborBin,{rectangular:false}],['standing',p.createHarborPerson,{pose:'standing',hood:false}],['walking',p.createHarborPerson,{pose:'walking',cap:true}],['seated',p.createHarborPerson,{pose:'seated',seatHeight:.45}],['fishing',p.createHarborPerson,{pose:'fishing'}],['rod',p.createFishingRod,{line:true}],['gull',p.createHarborGull,{}],['fly',p.createHarborGull,{pose:'flying'}],['buoy',p.createHarborBuoy,{}],['ring',p.createLifebuoyStand,{}]];
test('all harbor prop instances are original finite local meshes and stable grouped ids',()=>{
 for(const [id,f,params] of cases){const a=f({id,seed:42,...params}),b=f({id,seed:42,...params});assert(a.length>0);assert(a.every(o=>o.groupId===id&&o.id.startsWith(id+':')&&o.mesh.positions.length===o.mesh.normals.length));assert.equal(new Set(a.map(o=>o.id)).size,a.length);assert.deepEqual(a.map(o=>o.mesh.positions),b.map(o=>o.mesh.positions));for(const o of a){assert(o.mesh.positions.every(Number.isFinite));assert(o.mesh.normals.every(Number.isFinite));assert(o.mesh.indices.every(j=>j<o.mesh.positions.length/3));}}
});
test('bench, rail, bollard, standing and seated silhouettes are metres and floor anchored',()=>{
 const bench=p.createHarborBench({width:1.8}),bb=bounds(bench),seat=bounds(bench.filter(o=>o.part==='seat-slats'));assert(Math.abs(bb.lo[1])<.009);assert(Math.abs(seat.hi[0]-seat.lo[0]-1.8)<1e-5);assert(seat.lo[1]>.40&&seat.hi[1]<.50,JSON.stringify(seat));
 const rail=bounds(p.createHarborRailing({length:8,height:1.05}));assert(rail.hi[0]-rail.lo[0]>8&&rail.hi[0]-rail.lo[0]<8.20);assert(Math.abs(rail.lo[1])<.009&&rail.hi[1]>1.05);
 const standing=bounds(p.createHarborPerson({pose:'standing',height:1.75})),sitting=bounds(p.createHarborPerson({pose:'seated',height:1.75,seatHeight:.45}));assert(standing.lo[1]>=0&&standing.lo[1]<.009&&standing.hi[1]>1.60&&standing.hi[1]<1.83);assert(sitting.lo[1]>=0&&sitting.lo[1]<.009&&sitting.hi[1]>1.2&&sitting.hi[1]<1.48);
 assert(Math.abs(bounds(p.createMooringBollard()).lo[1])<1e-6);
});
test('yaw, scale and position are reusable and preserve local prop mesh',()=>{
 const base=p.createHarborBench({id:'b',width:1.8}),moved=p.createHarborBench({id:'b',width:1.8,position:[2,3,5],yaw:Math.PI/2,scale:2});assert.deepEqual(base.map(o=>o.mesh.positions),moved.map(o=>o.mesh.positions));for(const o of moved){assert.deepEqual(o.position,[2,3,5]);assert.deepEqual(o.scale,[2,2,2]);assert.equal(o.rotation[1],Math.PI/2);}const bb=bounds(base),mb=bounds(moved);assert(Math.abs((mb.hi[2]-mb.lo[2])-2*(bb.hi[0]-bb.lo[0]))<1e-5);
 const a=p.createHarborPerson({id:'person',seed:123,pose:'walking'}),c=p.createHarborPerson({id:'person',seed:124,pose:'walking'});assert.notDeepEqual(a[0].mesh.positions,c[0].mesh.positions);
});
test('all variants fit actual GPU packing path without degenerate discards',()=>{
 const objects=cases.flatMap(([id,f,params],i)=>f({id,seed:42,...params,position:[i*2,0,0]}));const count=objects.reduce((n,o)=>n+o.mesh.indices.length/3,0);assert(count<30000);const packed=buildGpuScene({objects});assert.equal(packed.triangleCount,count);
});
