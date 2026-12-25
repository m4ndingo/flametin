import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {film as current} from '../examples/research-lumen-active.js';
import {applyCoastalFlakes} from '../examples/research-lumen-flakes.js';
import {applyCoastalFlakesFeather} from '../examples/research-lumen-flakes-feather.js';
const f=current.frame(4),a=applyCoastalFlakes(f),b=applyCoastalFlakesFeather(f),rock=x=>x.objects.find(o=>o.id==='lumen-promontory-bedrock');
const A=rock(a).mesh,B=rock(b).mesh,O=rock(f).mesh;
test('historical fracture candidate byte-identical; feather is opt-in and local Y-only difference',()=>{
 const h=createHash('sha256');for(const v of [A.positions,A.normals,A.indices])h.update(Buffer.from(v.buffer,v.byteOffset,v.byteLength));
 assert.equal(h.digest('hex'),'3c5d489ea6be2a10c211df9d5c813e7593412a90647b2907f2584438a0d04b29');
 assert.deepEqual(A.indices,B.indices);let moved=0;for(let i=0;i<A.positions.length;i+=3){assert.equal(A.positions[i],B.positions[i]);assert.equal(A.positions[i+2],B.positions[i+2]);if(Math.abs(A.positions[i+1]-B.positions[i+1])>1e-6)moved++;}
 assert.ok(moved>0&&moved<.12*(A.positions.length/3));
 assert.strictEqual(rock(a).material,rock(b).material);for(const q of f.objects)if(q!==rock(f))assert.strictEqual(b.objects.find(o=>o.id===q.id),q);
 for(const key of ['camera','sun','environment','lights'])assert.strictEqual(b[key],f[key]);
 console.log({movedVertices:moved,vertexCount:B.positions.length/3});
});
test('all original sea and load-bearing triangles indices, positions, normals exact after local feather',()=>{
 const tri=new Set();for(let i=0;i<B.indices.length;i+=3)tri.add(B.indices[i]+':'+B.indices[i+1]+':'+B.indices[i+2]);let shore=0,base=0;
 for(let i=0;i<O.indices.length;i+=3){const ids=[O.indices[i],O.indices[i+1],O.indices[i+2]],ys=ids.map(j=>O.positions[j*3+1]),sea=Math.min(...ys)<=0&&Math.max(...ys)>=0,platform=ids.some(j=>O.positions[j*3+1]>1.8&&Math.hypot(O.positions[j*3]-5,O.positions[j*3+2]+5)<2.55);
  if(sea||platform){if(sea)shore++;if(platform)base++;assert.ok(tri.has(ids.join(':')));for(const j of ids){assert.deepEqual(O.positions.subarray(j*3,j*3+3),B.positions.subarray(j*3,j*3+3));assert.deepEqual(O.normals.subarray(j*3,j*3+3),B.normals.subarray(j*3,j*3+3));}}
 }
 assert.ok(shore>0&&base>0);console.log({sea:shore,platform:base});
});
