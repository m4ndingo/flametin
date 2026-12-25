import test from 'node:test';
import assert from 'node:assert/strict';
import {createCoastalRock,coastalRockHeight} from '../src/coastal-rock-geometry.js';
const options={seed:810,lighthouse:{center:[5,2,-5],radius:1.7}};
const inspect=({positions:p,indices:i,normals:n})=>{
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity],edges=new Map();let signedVolume=0;
 for(let q=0;q<p.length;q++){const k=q%3;lo[k]=Math.min(lo[k],p[q]);hi[k]=Math.max(hi[k],p[q]);}
 for(let k=0;k<i.length;k+=3){let a=i[k],b=i[k+1],c=i[k+2];for(const [f,t] of [[a,b],[b,c],[c,a]]){let x=Math.min(f,t),y=Math.max(f,t),key=x+':'+y,old=edges.get(key)??[0,0];old[0]++;old[1]+=f<t?1:-1;edges.set(key,old);}
  const A=p.slice(3*a,3*a+3),B=p.slice(3*b,3*b+3),C=p.slice(3*c,3*c+3),u=B.map((v,q)=>v-A[q]),v=C.map((v,q)=>v-A[q]),cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];assert.ok(Math.hypot(...cross)>1e-8,'nonzero triangle');
  signedVolume+=(A[0]*cross[0]+A[1]*cross[1]+A[2]*cross[2])/6;
 }
 for(const [count,orientation] of edges.values()){assert.equal(count,2,'closed topology');assert.equal(orientation,0,'consistent winding');}
 assert.ok(signedVolume>0);assert.ok(n.every(Number.isFinite));return {lo,hi,signedVolume,triangles:i.length/3,vertices:p.length/3};
};
test('real closed manifold coastline, exact equal topology and envelope',()=>{
 const [a]=createCoastalRock({...options,revision:'baseline'}),[b]=createCoastalRock(options);
 const A=inspect(a.mesh),B=inspect(b.mesh);assert.deepEqual(A.lo,B.lo);assert.deepEqual(A.hi,B.hi);assert.deepEqual(a.mesh.indices,b.mesh.indices);assert.notDeepEqual(a.mesh.positions,b.mesh.positions);assert.deepEqual(a.material,b.material);assert.equal(a.id,b.id);console.log({A,B});
});
test('lighthouse footprint exactly horizontal under full base incl triangle interpolation, both revisions',()=>{
 for(const revision of ['baseline','refined'])for(let r=0;r<=1.7+1e-8;r+=.1)for(let t=0;t<6.28;t+=.08){const y=coastalRockHeight(5+r*Math.cos(t),-5+r*Math.sin(t),{...options,revision});assert.ok(Math.abs(y-2)<1e-6,`contact y=${y}`);}
});
test('seed determinism, changed seed yields different relief; stable support',()=>{
 const [a]=createCoastalRock(options),[b]=createCoastalRock(options),[c]=createCoastalRock({...options,seed:811});
 assert.deepEqual(a.mesh.positions,b.mesh.positions);assert.notDeepEqual(a.mesh.positions,c.mesh.positions);assert.equal(coastalRockHeight(5,-5,{...options,seed:811}),2);assert.equal(coastalRockHeight(-8,-5,options),null);
});
import {createCoastalShoreSampler,coastalShoreDistance} from '../src/coastal-rock-geometry.js';
test('exact rock/sea section signed distance, continuous and stable under long shore extent',()=>{
 const opts={...options,bounds:{min:[1,-4,-18],max:[14,2.4,25]}},f=createCoastalShoreSampler(opts);
 assert.ok(f(5,-5)<-2);assert.ok(f(0,-5)>0);assert.ok(f(5,27)>0);assert.ok(f(6,23)<0);
 assert.equal(f(0,-5),coastalShoreDistance(0,-5,opts));
 let lo=0,hi=5;for(let i=0;i<32;i++){const m=(lo+hi)/2;if(f(m,-5)>0)lo=m;else hi=m;}
 assert.ok(Math.abs(f((lo+hi)/2,-5))<1e-7);
 for(let x=0;x<=5;x+=.01)assert.ok(Math.abs(f(x,-5)-f(x+.01,-5))<=.010000001);
 for(const revision of ['baseline','refined'])for(let r=0;r<=1.7;r+=.1)for(let t=0;t<6.28;t+=.2)assert.ok(Math.abs(coastalRockHeight(5+r*Math.cos(t),-5+r*Math.sin(t),{...opts,revision})-2)<1e-6);
});
