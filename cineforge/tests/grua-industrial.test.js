import test from 'node:test';
import assert from 'node:assert/strict';
import {film as previous} from '../examples/research-grua-active.js';
import {film as active} from '../examples/research-grua-industrial-active.js';
import {createProjectCatalog} from '../src/project-catalog.js';
test('combined materials preserve same three cameras, whole geometry and other objects',()=>{
 for(const t of [4,9,14]){
  const {objects:A,...fa}=previous.frame(t),{objects:B,...fb}=active.frame(t);
  assert.deepEqual(fa,fb);assert.equal(A.length,B.length);let stone=0,cabin=0;
  for(let i=0;i<A.length;i++){const o=A[i],p=B[i]; if(o===p)continue;
   const {material:m,...a}=o,{material:n,...b}=p; assert.deepEqual(a,b);assert.equal(o.mesh,p.mesh);
   if(o.groupId==='crane-base'){assert.equal(n.kind,'rain-stained-masonry');stone++;}
   else{assert.equal(o.groupId,'crane-cabin');cabin++;}
  }assert.equal(stone,171);assert.equal(cabin,266);
 }
});
test('catalog resolves current scene with preserved industrial materials and metadata',async()=>{
 const catalog=createProjectCatalog();const f=await catalog.ensure('grua');assert.equal(f.id,active.id);
 const a=active.frame(4),b=f.frame(4);assert.deepEqual(a.objects.filter(o=>o.groupId==='crane-base'||o.groupId==='crane-cabin'),b.objects.filter(o=>o.groupId==='crane-base'||o.groupId==='crane-cabin'));
 assert.equal(f.duration,16);assert.equal(f.fps,24);
});
