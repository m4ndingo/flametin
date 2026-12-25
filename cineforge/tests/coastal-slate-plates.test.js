import test from 'node:test';
import assert from 'node:assert/strict';
import {createCoastalSlate} from '../src/coastal-slate-geometry.js';
import {createCoastalSlatePlates} from '../src/coastal-slate-plates.js';
const opts={seed:810,bounds:{min:[1,-4,-18],max:[14,2.4,25]},lighthouse:{center:[5,2,-5],radius:1.7}};
test('planar plate top only, all side faces, lighthouse platform and waterline preserved',()=>{
 const a=createCoastalSlate(opts)[0],b=createCoastalSlatePlates(opts)[0],p=a.mesh.positions,q=b.mesh.positions;assert.deepEqual(a.mesh.indices,b.mesh.indices);assert.deepEqual(a.material,b.material);assert.notDeepEqual(p,q);assert.ok(b.mesh.normals.every(Number.isFinite));
 let moved=0;for(let i=0;i<p.length;i+=3){assert.equal(p[i],q[i]);assert.equal(p[i+2],q[i+2]);if(i/3>=49*85)assert.equal(p[i+1],q[i+1]);if(p[i+1]!==q[i+1])moved++;}
 const ix=a.mesh.indices;let shore=0,platform=0;
 for(let k=0;k<ix.length;k+=3){const ids=[ix[k]*3,ix[k+1]*3,ix[k+2]*3],ys=ids.map(i=>p[i+1]);
  if(Math.min(...ys)<=0&&Math.max(...ys)>=0){shore++;for(const j of ids)assert.deepEqual(p.subarray(j,j+3),q.subarray(j,j+3));}
  if(ids.some(j=>Math.hypot(p[j]-5,p[j+2]+5)<1.7&&p[j+1]>1.8)){platform++;for(const j of ids)assert.deepEqual(p.subarray(j,j+3),q.subarray(j,j+3));}
  const [A,B,C]=ids.map(i=>q.slice(i,i+3)),u=B.map((v,k)=>v-A[k]),v=C.map((n,k)=>n-A[k]);assert.ok(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])>1e-8);
 }
 assert.ok(shore>0&&platform>0&&moved>0);console.log({moved,shore,platform});
});
