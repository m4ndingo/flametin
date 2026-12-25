import test from 'node:test';
import assert from 'node:assert/strict';
import {createCoastalRock,createCoastalShoreSampler} from '../src/coastal-rock-geometry.js';
import {widenCoastalForeground,createShoreSamplerFromMesh} from '../src/coastal-foreground-geometry.js';
const opts={seed:810,revision:'baseline',bounds:{min:[1,-4,-18],max:[14,2.4,25]},lighthouse:{center:[5,2,-5],radius:1.7}};
const a=createCoastalRock(opts)[0].mesh,b=widenCoastalForeground(a);
test('horizontal-only deformation preserves topology, normals finite, faro back coast exact',()=>{
 assert.deepEqual(a.indices,b.indices);assert.ok(b.normals.every(Number.isFinite));let moved=0;for(let i=0;i<a.positions.length;i+=3){assert.equal(a.positions[i+1],b.positions[i+1]);assert.equal(a.positions[i+2],b.positions[i+2]);if(a.positions[i+2]<=0)assert.equal(a.positions[i],b.positions[i]);else if(a.positions[i]!==b.positions[i])moved++;}
 assert.ok(moved>1000);
 // No degenerate new triangles, source winding preserved by monotonic x map.
 for(let i=0;i<b.indices.length;i+=3){const p=[0,1,2].map(j=>b.positions.subarray(b.indices[i+j]*3,b.indices[i+j]*3+3));const u=p[1].map((v,k)=>v-p[0][k]),v=p[2].map((n,k)=>n-p[0][k]);assert.ok(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])>1e-8);}
 console.log({movedVertices:moved});
});
test('generic sampler exact control equivalence and foreground changes actual sea boundary',()=>{
 const old=createCoastalShoreSampler(opts),A=createShoreSamplerFromMesh(a),B=createShoreSamplerFromMesh(b);
 for(let z=-15;z<=24;z+=.7)for(let x=-8;x<16;x+=.6)assert.ok(Math.abs(old(x,z)-A(x,z))<1e-12);
 assert.ok(A(0,20)>0);assert.ok(B(0,20)<0);assert.ok(A(0,-5)>0&&B(0,-5)>0);
 let lo=-8,hi=0;for(let i=0;i<32;i++){const m=(lo+hi)/2;if(B(m,20)>0)lo=m;else hi=m;}assert.ok(Math.abs(B((lo+hi)/2,20))<1e-7);console.log({seaWestEdgeZ20:(lo+hi)/2});
});
test('actual baseline entry point: only headland and shore-sensitive water changed, far waves unchanged',async()=>{
 const {film:control}=await import('../examples/research-lumen-baseline.js');
 const {applyWideCoast}=await import('../examples/research-lumen-wide-coast.js');
 const F=control.frame(4),G=applyWideCoast(F);
 for(const o of F.objects)if(o.groupId!=='lumen-ocean'&&o.id!=='lumen-promontory-bedrock')assert.strictEqual(G.objects.find(p=>p.id===o.id),o);
 for(const key of ['camera','sun','environment','lights'])assert.strictEqual(G[key],F[key]);
 const A=F.objects.find(o=>o.id==='lumen-ocean-water').mesh,B=G.objects.find(o=>o.id==='lumen-ocean-water').mesh;
 assert.equal(A.positions.length,B.positions.length);let unchanged=0;for(let i=0;i<A.positions.length;i+=3)if(A.positions[i]<-18){for(let j=0;j<3;j++){assert.equal(A.positions[i+j],B.positions[i+j]);assert.equal(A.normals[i+j],B.normals[i+j]);}unchanged++;}
 assert.ok(unchanged>10000);assert.notDeepEqual(A.indices,B.indices);console.log({farWaveVerticesByteIdentical:unchanged});
});
