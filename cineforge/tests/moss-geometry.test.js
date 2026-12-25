import test from 'node:test';
import assert from 'node:assert/strict';
import {createMossPatch,createGroundHerbs} from '../src/moss-geometry.js';
import {buildGpuScene} from '../src/gpu-scene.js';
const triCount=objects=>objects.reduce((n,o)=>n+o.mesh.indices.length/3,0);
const points=o=>Array.from({length:o.mesh.positions.length/3},(_,j)=>Array.from(o.mesh.positions.subarray(j*3,j*3+3)));
const vertices=objects=>objects.flatMap(points);
const close=(a,b,tol=1e-5)=>Math.abs(a-b)<tol;
test('moss meshes deterministic, small botanical parts and stable material groups',()=>{
 const args={id:'stone-top:moss',seed:53,center:[1.2,.7,1.4],normal:[0,1,0],size:[.28,.17],maxTriangles:3400,thickness:.026};
 const a=createMossPatch(args),b=createMossPatch(args),c=createMossPatch({...args,seed:54});
 assert(a.length>=4&&a.length<=7);assert.deepEqual(a,b);assert.notDeepEqual(a,c);
 assert.equal(new Set(a.map(o=>o.id)).size,a.length);
 for(const o of a){assert.equal(o.groupId,args.id);assert(o.material.color.every(Number.isFinite));assert(o.mesh.positions.every(Number.isFinite));assert(o.mesh.normals.every(Number.isFinite));assert(o.mesh.indices.every(j=>j<o.mesh.positions.length/3));assert(o.mesh.normals.length===o.mesh.positions.length);}
 assert(a.some(o=>o.part.startsWith('carpet')));assert(a.some(o=>o.part.startsWith('tips')));assert(a.some(o=>o.part==='rhizoids'));
 const vv=vertices(a);
 assert(vv.every(([x,y,z])=>Math.abs(x-1.2)<.16&&Math.abs(z-1.4)<.105&&y>=.6994&&y<=.726));
 // Every stem's three roots are embedded just under the actual plane.
 const q=points(a.find(o=>o.part==='rhizoids'));for(let i=0;i<q.length;i+=4){assert(q.slice(i,i+3).every(v=>close(v[1],.69965)));assert(q[i+3][1]>.7005);}
 assert.equal(buildGpuScene({objects:a}).triangleCount,triCount(a));
});
test('true surface sampler adheres on a curved front wall and never creates moss roots inside a missing joint',()=>{
 const sample=(u,v)=>Math.abs(u)<.026?null:{
   position:[u+2,v+1,.5+.18*u*u+.035*v],
   normal:[-.36*u,-.035,1]
 };
 const a=createMossPatch({id:'curve',position:[2,1,.5],normal:[0,0,1],width:.35,height:.22,coverage:.9,seed:42,sample,thickness:.033,maxTriangles:2700});
 assert(a.length>=3);assert(triCount(a)>500);assert(triCount(a)<=2700);
 const roots=points(a.find(o=>o.part==='rhizoids'));
 for(let i=0;i<roots.length;i+=4){
   const center=roots.slice(i,i+3).reduce((p,v)=>p.map((w,k)=>w+v[k]/3),[0,0,0]);
   assert(Math.abs(center[0]-2)>.0255);
   const expected=.5+.18*(center[0]-2)**2+.035*(center[1]-1);
   assert(Math.abs(center[2]-expected)<.0006);
 }
 // No basal triangle straddles the clearly open 52 mm slot.
 for(const o of a.filter(o=>o.part.startsWith('carpet'))){
  for(let i=0;i<o.mesh.indices.length;i+=3){const xs=[0,1,2].map(j=>o.mesh.positions[3*o.mesh.indices[i+j]]-2);assert(xs.every(x=>x<-.024)||xs.every(x=>x>.024));}
 }
 assert.equal(buildGpuScene({objects:a}).triangleCount,triCount(a));
});
test('top surface uses positive u=X,v=Z; zero density and unsupported returns empty',()=>{
 const q=createMossPatch({id:'top',center:[1,2,3],normal:[0,1,0],size:[.2,.1],sample:(u,v)=>({position:[1+u,2,3+v],normal:[0,1,0]})});
 assert(q.length>=4);
 assert(vertices(q).every(([x,y,z])=>Math.abs(x-1)<.12&&Math.abs(z-3)<.07&&y>1.999&&y<2.04));
 assert.deepEqual(createMossPatch({sample:()=>null}),[]);
 assert.deepEqual(createMossPatch({density:0}),[]);
 assert.throws(()=>createMossPatch({normal:[0,0,0]}));
 assert.throws(()=>createMossPatch({maxTriangles:0}));
});
test('LOD monotonically reduces budget and each cap is hard; humidity changes material only',()=>{
 const args={id:'lod',seed:23,size:[.35,.17],density:1,maxTriangles:3000};
 const h=createMossPatch({...args,lod:'high'}),m=createMossPatch({...args,lod:'medium'}),l=createMossPatch({...args,lod:'low'});
 assert(triCount(h)>triCount(m)&&triCount(m)>triCount(l));
 assert(triCount(h)<=3000&&triCount(m)<=2160&&triCount(l)<=1200);
 for(const maxTriangles of [24,80,480,1000,4000])for(const lod of ['low','medium','high'])assert(triCount(createMossPatch({...args,maxTriangles,lod}))<=maxTriangles);
 const dry=createMossPatch({...args,humidity:0}),wet=createMossPatch({...args,humidity:1});
 assert.deepEqual(dry.map(o=>o.mesh),wet.map(o=>o.mesh));assert.notDeepEqual(dry.map(o=>o.material),wet.map(o=>o.material));
 let all=0;for(let i=0;i<14;i++)all+=triCount(createMossPatch({id:'m'+i,seed:i,size:[.35,.17],lod:'medium',maxTriangles:2200}));assert(all<40000);
});
test('ground herbs rooted, finite, repeatable and lightweight',()=>{
 const a=createGroundHerbs({id:'grass',position:[.5,.4,-.3],seed:11,scale:.7,maxTriangles:350});
 assert.deepEqual(a,createGroundHerbs({id:'grass',position:[.5,.4,-.3],seed:11,scale:.7,maxTriangles:350}));
 assert(triCount(a)<=350&&triCount(a)>50);
 assert(vertices(a).every(([x,y,z])=>Math.abs(x-.5)<.10&&Math.abs(z+.3)<.10&&y>.399&&y<.49));
 assert.equal(buildGpuScene({objects:a}).triangleCount,triCount(a));
});
test('opt-in bryophyte mat has uniform base, finer contact sampling and budget preserved',()=>{
 const options={id:'dense',seed:42,size:[.35,.20],maxTriangles:2600};
 const a=createMossPatch(options),b=createMossPatch({...options,profile:'bryophyte'});
 assert(triCount(b)<=2600&&triCount(b)>1200);
 assert.equal(b.filter(o=>o.part.startsWith('carpet')).length,1);
 assert(b.find(o=>o.part==='rhizoids').mesh.indices.length>a.find(o=>o.part==='rhizoids').mesh.indices.length);
 assert.equal(buildGpuScene({objects:b}).triangleCount,triCount(b));
});
