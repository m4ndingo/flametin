import test from 'node:test';
import assert from 'node:assert/strict';
import {createWoodlandBackdrop,createWoodlandLitter} from '../src/woodland-backdrop.js';
import {buildGpuScene} from '../src/gpu-scene.js';
const tris=o=>o.reduce((n,x)=>n+x.mesh.indices.length/3,0);
const points=o=>Array.from({length:o.mesh.positions.length/3},(_,j)=>Array.from(o.mesh.positions.subarray(j*3,j*3+3)));
test('woodland deterministic, independently grouped tapered trunks, branches, twigs and leaves',()=>{
 const opts={id:'bank',position:[-2,0,-1.2],width:12,depth:5,treeCount:7,seed:492,maxTriangles:10400};
 const a=createWoodlandBackdrop(opts),b=createWoodlandBackdrop(opts),c=createWoodlandBackdrop({...opts,seed:493});
 assert.deepEqual(a,b);assert.notDeepEqual(a,c);
 assert.equal(new Set(a.map(o=>o.groupId)).size,7);assert.equal(new Set(a.map(o=>o.id)).size,a.length);
 assert(a.every(o=>o.groupId.startsWith('bank:tree-')&&o.mesh.positions.length===o.mesh.normals.length&&o.mesh.normals.every(Number.isFinite)&&o.mesh.positions.every(Number.isFinite)&&o.mesh.indices.every(j=>j<o.mesh.positions.length/3)));
 assert.equal(a.filter(o=>o.part==='trunk').length,7);
 assert.equal(a.filter(o=>o.part==='branches').length,7);
 assert.equal(a.filter(o=>o.part==='twigs').length,7);
 assert.equal(a.filter(o=>o.part==='foliage-shaded').length,7);
 assert(a.every(o=>o.castShadow===false));
 assert(tris(a)<=10400&&tris(a)>6000);
 assert.equal(buildGpuScene({objects:a}).triangleCount,tris(a));
});
test('terrain anchoring, no foreground trunks, dark materials with positive normals',()=>{
 const groundY=(x,z)=>.16+.025*x-.03*z,position=[1,0,-1.8];
 const a=createWoodlandBackdrop({position,width:14,depth:6,treeCount:8,seed:71,groundY,heightRange:[3,5],maxTriangles:13000,castShadow:true});
 for(const o of a.filter(o=>o.part==='trunk')){
    const p=points(o),ring=p.slice(0,9),root=ring.reduce((q,v)=>q.map((x,j)=>x+v[j]/9),[0,0,0]);
    assert(Math.abs(root[1]-groundY(root[0],root[2])+.025)<.015);
    assert(root[2]<position[2]-1.2);
    assert(p.at(-1)[1]-root[1]>=3&&p.at(-1)[1]-root[1]<=5);
    const n=o.mesh.normals,rad=ring[0].map((x,i)=>x-root[i]);
    assert(rad.reduce((s,x,i)=>s+x*n[i],0)>0);
 }
 assert(a.every(o=>o.castShadow));
 assert(a.filter(o=>o.part.startsWith('foliage')).every(o=>o.material.color[1]>.09&&o.material.color[1]<.25));
 // Only tips can lean slightly across the near boundary. No foreground
 // foliage position more than a fraction of a metre from it.
 assert(a.every(o=>points(o).every(v=>v[2]<=position[2]+.12)));
});
test('budgets strict through helper and GPU pack, lower canopy density reduces foliage load',()=>{
 const opts={treeCount:18,maxTriangles:26000,seed:92};
 const a=createWoodlandBackdrop(opts),b=createWoodlandBackdrop({...opts,canopyDensity:.3});
 assert(tris(a)<30000&&tris(a)<=26000);
 assert(tris(b.filter(o=>o.part.startsWith('foliage')))<tris(a.filter(o=>o.part.startsWith('foliage'))));
 assert.equal(buildGpuScene({objects:a}).triangleCount,tris(a));
 for(const maxTriangles of [800,1600,3700,10000]){
    const forest=createWoodlandBackdrop({treeCount:4,maxTriangles,seed:22});
    assert(tris(forest)<=maxTriangles&&tris(forest)>200);
 }
 assert.throws(()=>createWoodlandBackdrop({treeCount:20,maxTriangles:801}));
});
test('separable fallen leaves have plausible scale, finite ground-contact geometry and hard cap',()=>{
 const opts={center:[.5,.4,-.3],extent:[1.6,.8],seed:11,count:100,maxTriangles:500,groundY:(x,z)=>.4+.03*x+.02*z};
 const a=createWoodlandLitter(opts);
 assert.deepEqual(a,createWoodlandLitter(opts));assert(tris(a)<=500);
 for(const o of a){
   assert(o.category==='ground-litter');
   for(const [x,y,z] of points(o))assert(y-(.4+.03*x+.02*z)>-.008&&y-(.4+.03*x+.02*z)<.032);
 }
 assert.equal(buildGpuScene({objects:a}).triangleCount,tris(a));
});
