import test from 'node:test';
import assert from 'node:assert/strict';
import {createMacroFrustumGarden} from '../src/macro-frustum-garden.js';
import {film as current} from '../examples/research-papilio-refine05-raised-combined.js';
import {film as dense,applyPapilioFrustumGarden} from '../examples/research-papilio-refine06-background.js';
import {film as subdued,applyPapilioFrustumGardenSubdued} from '../examples/research-papilio-refine06-background-subdued.js';
import {cross,dot,sub,normalize,mat4TRS,mat4TransformPoint} from '../src/math.js';
const base=current.frame(4),camera=base.camera;
const variants=['dense','subdued'].map(layout=>createMacroFrustumGarden({camera,layout}));
const tris=o=>o.reduce((sum,o)=>sum+o.mesh.indices.length/3,0);
const hero=base.objects.filter(o=>o.groupId!=='papilio-distant-garden');
const fwd=normalize(sub(camera.target,camera.eye));
const depth=p=>dot(sub(p,camera.eye),fwd);
function vertices(m){const p=m.positions;return Array.from({length:p.length/3},(_,k)=>p.subarray(k*3,k*3+3));}
test('seeded layouts deterministic, bounded and three real planting depth layers',()=>{
 for(const [j,g] of variants.entries()){
  const layout=j?'subdued':'dense';assert.deepEqual(g,createMacroFrustumGarden({camera,layout}));
  assert.ok(g.counts.every(n=>n>0));assert.equal(g.counts.reduce((a,b)=>a+b),g.plants.length);
  assert.equal(new Set(g.objects.map(o=>o.id)).size,g.objects.length);
  assert.ok(tris(g.objects)<43000);
  assert.ok(g.objects.length<=8);
  assert.ok(g.plants.every(p=>p.center[1]>p.base[1]+.65));
  assert.ok(g.objects.every(o=>o.castShadow===false&&o.position.every(x=>x===0)));
 }
 assert.ok(tris(variants[1].objects)<.4*tris(variants[0].objects));
 assert.notDeepEqual(variants[0].objects[2].mesh,createMacroFrustumGarden({camera,seed:999}).objects[2].mesh);
});
test('closed nondegenerate blade meshes, finite normals, outward winding',()=>{
 for(const {objects} of variants)for(const o of objects){
  const m=o.mesh,pts=vertices(m);assert.ok(m.positions.every(Number.isFinite));assert.ok(m.normals.every(Number.isFinite));
  let edges=new Map(),vol=0;
  for(let k=0;k<m.indices.length;k+=3){
   let a=m.indices[k],b=m.indices[k+1],c=m.indices[k+2],x=pts[a],y=pts[b],z=pts[c];
   assert.ok(Math.hypot(...cross(sub(y,x),sub(z,x)))>1e-8,`${o.id}: degenerate triangle`);
   vol+=dot(x,cross(y,z))/6;
   if(o.part==='garden-closed-leaf-batch')for(const [u,v] of [[a,b],[b,c],[c,a]]){let key=`${Math.min(u,v)}:${Math.max(u,v)}`,a=edges.get(key)??[0,0];a[0]++;a[1]+=Math.sign(v-u);edges.set(key,a);}
  }
  if(o.part==='garden-closed-leaf-batch'){assert.ok([...edges.values()].every(([n,d])=>n===2&&d===0));assert.ok(vol>0);}
 }
});
test('new planting and soil cannot overlap hero or occlude primary subject rays',()=>{
 let maxDepth=-Infinity,minY=Infinity;
 for(const o of hero){let tr=mat4TRS(o.position??[0,0,0],o.rotation??[0,0,0],o.scale??[1,1,1]);for(const p of vertices(o.mesh)){const v=mat4TransformPoint(tr,p);maxDepth=Math.max(maxDepth,depth(v));minY=Math.min(minY,v[1]);}}
 for(const {objects} of variants)for(const o of objects){
  for(const p of vertices(o.mesh)){
   if(o.part==='garden-ground')assert.ok(p[1]<minY-5);
   else assert.ok(depth(p)>maxDepth+1,`${o.id}: near planting may occlude subject`);
  }
 }
});
test('backdrop-only adapter preserves foreground object identity, all frame settings and frozen camera',()=>{
 for(const apply of [applyPapilioFrustumGarden,applyPapilioFrustumGardenSubdued]){
  const out=apply(base);const xs=out.objects.filter(o=>o.groupId!=='macro-frustum-garden');
  assert.equal(xs.length,hero.length);xs.forEach((o,i)=>assert.equal(o,hero[i]));
  for(const k in base)if(k!=='objects')assert.equal(out[k],base[k]);
 }
 for(const film of [dense,subdued]){const a=film.frame(4),b=film.frame(7);const bg=f=>f.objects.filter(o=>o.groupId==='macro-frustum-garden');assert.deepEqual(bg(a),bg(b));bg(a).forEach((o,i)=>assert.equal(o,bg(b)[i]));assert.deepEqual(a.camera,base.camera);assert.deepEqual(a.sun,base.sun);}
});
test('invalid planting parameters fail closed',()=>{
 for(const options of [{layout:'fake'},{seed:.5},{aspect:0},{depths:[20,18,40]},{groundY:100}])assert.throws(()=>createMacroFrustumGarden({camera,...options}),RangeError);
});
