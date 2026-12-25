import test from 'node:test';
import assert from 'node:assert/strict';
import {fracturedChunk,snowDrift} from '../src/geological-solids.js';
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),sub=(a,b)=>a.map((v,i)=>v-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function audit(m,size){
 const keys=[],points=new Map(),edges=new Map();
 const v=i=>Array.from(m.positions.subarray(i*3,i*3+3));
 for(let k=0;k<m.positions.length/3;k++){
  const p=v(k),key=p.map(x=>Math.round(x*1e7)).join(',');
  if(!points.has(key))points.set(key,points.size);keys.push(points.get(key));
  const n=Array.from(m.normals.subarray(k*3,k*3+3));assert(Math.abs(Math.hypot(...n)-1)<1e-5);
 }
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];let volume=0,support=0,nonConvex=0;
 for(let k=0;k<m.positions.length/3;k++){const p=v(k);for(let i=0;i<3;i++){min[i]=Math.min(min[i],p[i]);max[i]=Math.max(max[i],p[i]);}}
 assert(Math.abs(min[1])<1e-7);for(let i=0;i<3;i++)assert(Math.abs(max[i]-min[i]-size[i])<1e-5);
 for(let k=0;k<m.indices.length;k+=3){
  const [a,b,c]=m.indices.subarray(k,k+3);const A=v(a),B=v(b),C=v(c),n=cross(sub(B,A),sub(C,A)),area=Math.hypot(...n);
  assert(area>1e-10,'degenerate surface');volume+=dot(A,n)/6;
  for(const i of [a,b,c])assert(dot(Array.from(m.normals.subarray(i*3,i*3+3)),n)/area>.1,'reverse shading normal');
  for(const [i,j] of [[a,b],[b,c],[c,a]]){
   const x=keys[i],y=keys[j],key=Math.min(x,y)+','+Math.max(x,y);let e=edges.get(key)||[0,0];e[0]++;e[1]+=x<y?1:-1;edges.set(key,e);
  }
  if(Math.abs(A[1])+Math.abs(B[1])+Math.abs(C[1])<1e-7&&n[1]<0)support+=area/2;
  // A nonconvex solid has at least one outward triangle plane with
  // another vertex on its outward side. Test against a sparse deterministic set.
  if(k%33===0&&[...Array(Math.min(70,keys.length)).keys()].some(i=>dot(sub(v(Math.floor(i*keys.length/70)),A),n)>area*.012))nonConvex++;
 }
 assert([...edges.values()].every(([count,balance])=>count===2&&balance===0),'closed orientable positional topology');
 assert(volume>0&&support>0&&nonConvex>0,'positive supported volume with real concave relief');
 return {volume,support,nonConvex};
}
test('fractured chunks are deterministic closed concave solids with supported bases and clean normals',()=>{
 for(const kind of ['ice','rock'])for(const seed of [0,1,2,7,21]){
  const size=[1.2,.7,.9],opt={seed,kind,size,detail:2};const a=fracturedChunk(opt),b=fracturedChunk(opt);
  assert.deepEqual(a,b);assert(a.indices.length/3>1000&&a.indices.length/3<8000);audit(a,size);
 }
 assert.notDeepEqual(fracturedChunk({seed:1}).positions,fracturedChunk({seed:2}).positions);
});
test('snow is a continuous organic closed lobed drift with real relief and lower-budget LOD',()=>{
 const size=[2,.36,1.1];
 for(const seed of [1,2,7,21]){let a=snowDrift({seed,size,detail:2});audit(a,size);assert.deepEqual(a,snowDrift({seed,size,detail:2}));}
 assert(snowDrift({detail:3}).indices.length>snowDrift({detail:1}).indices.length);
 assert.notDeepEqual(snowDrift({seed:1}).positions,snowDrift({seed:2}).positions);
});
test('solid input budgets and types validated',()=>{
 assert.throws(()=>fracturedChunk({size:[1,0,1]}));assert.throws(()=>fracturedChunk({detail:6}));assert.throws(()=>fracturedChunk({fractures:31}));assert.throws(()=>snowDrift({lobes:2}));assert.throws(()=>snowDrift({seed:NaN}));
});
