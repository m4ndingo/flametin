import test from 'node:test';
import assert from 'node:assert/strict';
import {createCoastalRock} from '../src/coastal-rock-geometry.js';
import {createCoastalSlate} from '../src/coastal-slate-geometry.js';
import {applyCoastalSlate} from '../src/coastal-slate-geometry.js';
const opts={seed:810,bounds:{min:[1,-4,-18],max:[14,2.4,25]},lighthouse:{center:[5,2,-5],radius:1.7}};
const a=createCoastalRock({...opts,revision:'refined'})[0],b=createCoastalSlate(opts)[0];
const bounds=p=>{const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let q=0;q<p.length;q++){let k=q%3;lo[k]=Math.min(lo[k],p[q]);hi[k]=Math.max(hi[k],p[q]);}return{lo,hi};};
test('candidate changes only real geometry, exact closed topology and envelope',()=>{
 assert.equal(a.id,b.id);assert.deepEqual(a.material,b.material);assert.deepEqual(a.mesh.indices,b.mesh.indices);assert.deepEqual(bounds(a.mesh.positions),bounds(b.mesh.positions));assert.notDeepEqual(a.mesh.positions,b.mesh.positions);assert.ok(b.mesh.normals.every(Number.isFinite));
 const p=b.mesh.positions;for(let j=0;j<b.mesh.indices.length;j+=3){const [A,B,C]=[0,1,2].map(k=>p.subarray(b.mesh.indices[j+k]*3,b.mesh.indices[j+k]*3+3));const u=B.map((v,k)=>v-A[k]),v=C.map((n,k)=>n-A[k]);assert.ok(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])>1e-8);}
});
test('all triangles intersecting actual sea surface and protected lighthouse platform byte-identical',()=>{
 const p=a.mesh.positions,q=b.mesh.positions,i=a.mesh.indices;let shore=0,platform=0;
 for(let k=0;k<i.length;k+=3){const ids=[i[k]*3,i[k+1]*3,i[k+2]*3],ys=ids.map(j=>p[j+1]);
  if(Math.min(...ys)<=0&&Math.max(...ys)>=0){shore++;for(const j of ids)assert.deepEqual(p.subarray(j,j+3),q.subarray(j,j+3));}
  if(ids.some(j=>Math.hypot(p[j]-5,p[j+2]+5)<1.7&&p[j+1]>1.8)){platform++;for(const j of ids)assert.deepEqual(p.subarray(j,j+3),q.subarray(j,j+3));}
 }
 assert.ok(shore>0&&platform>0);console.log({seaIntersectedTriangles:shore,protectedPlatformTriangles:platform});
});
test('composable isolated variant leaves all unrelated object references and frame values exact',()=>{
 const other={id:'ocean'},meta={x:1},f={objects:[a,other],camera:meta,sun:meta,environment:meta,time:4},g=applyCoastalSlate(f,opts);
 assert.strictEqual(g.objects[1],other);assert.strictEqual(g.camera,meta);assert.strictEqual(g.sun,meta);assert.strictEqual(g.environment,meta);assert.equal(g.time,f.time);assert.deepEqual(g.objects[0].material,a.material);assert.notDeepEqual(g.objects[0].mesh,a.mesh);
});
