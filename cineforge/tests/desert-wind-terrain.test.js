import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createDesertWindTerrain} from '../src/desert-wind-terrain.js';

const env=createDesertWindTerrain({seed:2401,detail:'ripples'}),base=createDesertWindTerrain({seed:2401,detail:'baseline'});
const digest=m=>createHash('sha256').update(Buffer.from(m.positions.buffer)).update(Buffer.from(m.indices.buffer)).update(Buffer.from(m.normals.buffer)).digest('hex');
test('asset-free deterministic bounded terrain with one adaptive grid and actual mesas',()=>{
 const repeat=createDesertWindTerrain({seed:2401,detail:'ripples'});
 assert.deepEqual(env.metadata,repeat.metadata);
 assert.equal(env.metadata.triangles,env.objects.reduce((s,o)=>s+o.mesh.indices.length/3,0));
 assert(env.metadata.triangles<=220000);
 assert.equal(env.mesas.length,8);
 assert(env.stones.length>=35&&env.stones.length<=80);
 assert.equal(env.objects.length,repeat.objects.length);
 assert.deepEqual(env.objects.map(o=>[o.id,digest(o.mesh)]),repeat.objects.map(o=>[o.id,digest(o.mesh)]));
 assert.notEqual(digest(createDesertWindTerrain({seed:2402}).ground.mesh),digest(env.ground.mesh));
 assert.equal(new Set(env.objects.map(o=>o.id)).size,env.objects.length);
});
test('all triangles nondegenerate, ground winding upward; closed stone/mesa volumes correctly oriented',()=>{
 let rejected=0,triangles=0;
 for(const o of env.objects){
  const {positions:p,indices:i,normals:n}=o.mesh;assert(p.every(Number.isFinite)&&n.every(Number.isFinite));const weld=new Map(),edges=new Map();let volume=0;
  let ids=[];for(let j=0;j<p.length;j+=3){const key=[p[j],p[j+1],p[j+2]].join(',');if(!weld.has(key))weld.set(key,weld.size);ids.push(weld.get(key));const length=Math.hypot(n[j],n[j+1],n[j+2]);assert(Math.abs(length-1)<1e-4);}
  for(let k=0;k<i.length;k+=3){
   const a=i[k]*3,b=i[k+1]*3,c=i[k+2]*3,dx=p[b]-p[a],dy=p[b+1]-p[a+1],dz=p[b+2]-p[a+2],ex=p[c]-p[a],ey=p[c+1]-p[a+1],ez=p[c+2]-p[a+2],nx=dy*ez-dz*ey,ny=dz*ex-dx*ez,nz=dx*ey-dy*ex,area=Math.hypot(nx,ny,nz);
   assert(area>1e-8,o.id+' degenerate triangle');if(o===env.ground)assert(ny>0,'ground reversed');
   // Narrow hard mineral creases can have competing smooth vertex normals;
   // reject systematic reversed normals across the actual rendered geometry.
   if((nx*n[a]+ny*n[a+1]+nz*n[a+2])/area<-.1)rejected++;
   triangles++;
   if(o!==env.ground){
    volume+=(p[a]*(p[b+1]*p[c+2]-p[b+2]*p[c+1])+p[a+1]*(p[b+2]*p[c]-p[b]*p[c+2])+p[a+2]*(p[b]*p[c+1]-p[b+1]*p[c]))/6;
    for(let b=0;b<3;b++){const x=ids[i[k+b]],y=ids[i[k+(b+1)%3]],key=x<y?x+':'+y:y+':'+x;let e=edges.get(key)??[0,0];e[x<y?0:1]++;edges.set(key,e);}
   }
  }
  if(o!==env.ground){
   assert(volume>0,o.id+' closed volume winding');
   for(let v of edges.values())assert.deepEqual(v,[1,1],o.id+' unwelded boundary or nonmanifold edge');
  }
 }
 assert(rejected/triangles<.002,'no systematic reversed shading normals');
});
test('exact triangle sampler, arch support plateau y=0 and all rubble physically seated in both variants',()=>{
 for(const a of [env,base]){
  for(const x of [-8,-6.6,-4,0,4,6.9,8])for(const z of [-2,-1,0,1,2])assert(Math.abs(a.height(x,z))<1e-7);
  const p=a.ground.mesh.positions,i=a.ground.mesh.indices;
  for(let k=0;k<i.length;k+=137*3){const abc=i.slice(k,k+3);const x=(p[abc[0]*3]+p[abc[1]*3]+p[abc[2]*3])/3,z=(p[abc[0]*3+2]+p[abc[1]*3+2]+p[abc[2]*3+2])/3,y=(p[abc[0]*3+1]+p[abc[1]*3+1]+p[abc[2]*3+1])/3;assert(Math.abs(y-a.height(x,z))<1e-6,'triangle sampler mismatch');}
  for(const o of a.stones){const p=o.mesh.positions;let low=Infinity,hi=-Infinity;for(let k=0;k<p.length;k+=3){const gap=p[k+1]-a.height(p[k],p[k+2]);low=Math.min(low,gap);hi=Math.max(hi,gap);}assert(low<0&&low>-.02,o.id+' unseated or overburied');assert(hi>0,o.id+' fully buried');}
 }
});
test('wind ripple detail is actual foreground z-height change, frozen topology and unchanged far mesas',()=>{
 const a=env.ground.mesh,b=base.ground.mesh;assert.deepEqual(a.indices,b.indices);
 let max=0,nearChanged=0,farChanged=0;
 for(let k=0;k<a.positions.length;k+=3){const x=a.positions[k],z=a.positions[k+2],delta=Math.abs(a.positions[k+1]-b.positions[k+1]);assert.equal(x,b.positions[k]);assert.equal(z,b.positions[k+2]);max=Math.max(max,delta);if(Math.abs(x)<4&&z>13&&z<21&&delta>.002)nearChanged++;if(z<-40&&delta!==0)farChanged++;}
 assert(max>.022&&max<.047);assert(nearChanged>1000);assert.equal(farChanged,0);
 assert.deepEqual(env.mesas.map(o=>digest(o.mesh)),base.mesas.map(o=>digest(o.mesh)));
 assert.deepEqual(env.stones.map(o=>o.id),base.stones.map(o=>o.id));
});
test('validation rejects bad presets and out-of-grid queries',()=>{
 assert.throws(()=>createDesertWindTerrain({seed:NaN}),/invalid/);
 assert.throws(()=>createDesertWindTerrain({detail:'fake'}),/invalid/);
 assert.throws(()=>env.height(500,0),/outside/);
 assert.throws(()=>env.height(0,NaN),/finite/);
});
