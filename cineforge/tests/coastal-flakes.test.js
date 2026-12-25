import test from 'node:test';
import assert from 'node:assert/strict';
import {film as control} from '../examples/research-lumen-active.js';
import {applyCoastalFlakes} from '../examples/research-lumen-flakes.js';
import {refineCoastalFlakes} from '../src/coastal-flake-geometry.js';
const source=control.frame(4),revised=applyCoastalFlakes(source),A=source.objects.find(o=>o.id==='lumen-promontory-bedrock'),B=revised.objects.find(o=>o.id===A.id),a=A.mesh,b=B.mesh;
test('real scene entry point preserves all existing non-rock object refs, camera/light/env and rock material',()=>{
 for(const item of source.objects)if(item!==A)assert.strictEqual(revised.objects.find(o=>o.id===item.id),item);
 for(const key of ['camera','sun','environment','lights'])assert.strictEqual(revised[key],source[key]);
 assert.strictEqual(B.material,A.material);assert.equal(B.id,A.id);assert.ok(b.indices.length>a.indices.length);assert.ok(b.indices.length/3<140000);assert.strictEqual(refineCoastalFlakes(a,{strength:0}),a);
});
test('conforming mesh, all edges occur twice opposite winding, no degenerate triangles',()=>{
 const edges=new Map(),p=b.positions,ix=b.indices;let volume=0;
 for(let i=0;i<ix.length;i+=3){const ids=[ix[i],ix[i+1],ix[i+2]],q=ids.map(j=>p.subarray(3*j,3*j+3));
  for(let k=0;k<3;k++){const u=ids[k],v=ids[(k+1)%3],key=Math.min(u,v)+':'+Math.max(u,v),r=edges.get(key)??[0,0];r[0]++;r[1]+=u<v?1:-1;edges.set(key,r);}
  const u=q[1].map((v,k)=>v-q[0][k]),v=q[2].map((n,k)=>n-q[0][k]),c=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];assert.ok(Math.hypot(...c)>1e-8);volume+=(q[0][0]*c[0]+q[0][1]*c[1]+q[0][2]*c[2])/6;
 }
 for(const r of edges.values())assert.deepEqual(r,[2,0]);assert.ok(volume>0);assert.ok(b.normals.every(Number.isFinite));
 console.log({trianglesBefore:a.indices.length/3,trianglesAfter:ix.length/3,verticesAfter:p.length/3});
});
test('each original sea-crossing and platform triangle exactly unchanged, including source vertex normals',()=>{
 const original=a.positions,updated=b.positions,triangles=new Set();for(let i=0;i<b.indices.length;i+=3)triangles.add(b.indices[i]+':'+b.indices[i+1]+':'+b.indices[i+2]);let coast=0,support=0;
 for(let i=0;i<a.indices.length;i+=3){const ids=[a.indices[i],a.indices[i+1],a.indices[i+2]],ys=ids.map(j=>original[j*3+1]),sea=Math.min(...ys)<=0&&Math.max(...ys)>=0,platform=ids.some(j=>original[j*3+1]>1.8&&Math.hypot(original[j*3]-5,original[j*3+2]+5)<2.55);
  if(sea||platform){if(sea)coast++;if(platform)support++;assert.ok(triangles.has(ids.join(':')));for(const j of ids){assert.deepEqual(updated.subarray(j*3,j*3+3),original.subarray(j*3,j*3+3));assert.deepEqual(b.normals.subarray(j*3,j*3+3),a.normals.subarray(j*3,j*3+3));}}
 }
 assert.ok(coast>0&&support>0);console.log({seaCrossingTrianglesByteIdentical:coast,supportTrianglesByteIdentical:support});
});
test('general helper has no lighthouse-specific default or Z cutoff; supports a translated water plane',()=>{
 const shift=9,p=new Float32Array(a.positions);for(let i=1;i<p.length;i+=3)p[i]+=shift;
 const moved={...a,positions:p},general=refineCoastalFlakes(moved,{detail:1,waterLevel:shift,seed:1234});
 assert.ok(general.indices.length>moved.indices.length);
 const tri=new Set();for(let i=0;i<general.indices.length;i+=3)tri.add(general.indices[i]+':'+general.indices[i+1]+':'+general.indices[i+2]);let cross=0;
 for(let i=0;i<a.indices.length;i+=3){const ids=[a.indices[i],a.indices[i+1],a.indices[i+2]],ys=ids.map(j=>p[j*3+1]);if(Math.min(...ys)<=shift&&Math.max(...ys)>=shift){cross++;assert.ok(tri.has(ids.join(':')));for(let j of ids){assert.deepEqual(general.positions.subarray(j*3,j*3+3),p.subarray(j*3,j*3+3));}}}
 assert.ok(cross>0);
 assert.throws(()=>refineCoastalFlakes(a,{detailBounds:{minZ:2,maxZ:1}}),/invalid/);
 assert.throws(()=>refineCoastalFlakes(a,{support:{center:[1,2],radius:2}}),/invalid/);
 assert.throws(()=>refineCoastalFlakes(a,{waterLevel:Infinity}),/invalid/);
});
