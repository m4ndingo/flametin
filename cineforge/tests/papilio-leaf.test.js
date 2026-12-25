import test from 'node:test';
import assert from 'node:assert/strict';
import {createPapilioLeaf,papilioLeafHeight} from '../src/papilio-leaf.js';
import {buildGpuScene} from '../src/gpu-scene.js';
const A=createPapilioLeaf({revision:'baseline'}),B=createPapilioLeaf({revision:'refined'});
const close=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<=tol,`${a} differs from ${b}`);
function geometryAudit(m,closed){
 assert.ok(m.positions.every(Number.isFinite)&&m.normals.every(Number.isFinite));
 const edge=new Map(),vertices=new Map(),weld=[];let vol=0,minArea=Infinity;
 for(let k=0;k<m.positions.length;k+=3){let key=Array.from(m.positions.subarray(k,k+3)).map(n=>Math.round(n*1e7)).join(',');if(!vertices.has(key))vertices.set(key,vertices.size);weld.push(vertices.get(key));const v=m.normals.subarray(k,k+3);close(Math.hypot(...v),1,2e-6);}
 for(let k=0;k<m.indices.length;k+=3){
   const ids=Array.from(m.indices.subarray(k,k+3)),[a,b,c]=ids.map(i=>m.positions.subarray(i*3,i*3+3));
   const u=b.map((x,j)=>x-a[j]),v=c.map((x,j)=>x-a[j]);const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
   const l=Math.hypot(...n);minArea=Math.min(minArea,l/2);assert.ok(l>1e-9,'nondegenerate facet');
   for(const i of ids){const g=m.normals.subarray(i*3,i*3+3);assert.ok(g[0]*n[0]+g[1]*n[1]+g[2]*n[2]>=-1e-9,'forward normals');}
   vol+=(a[0]*n[0]+a[1]*n[1]+a[2]*n[2])/6;
   for(let j=0;j<3;j++){const a=weld[ids[j]],b=weld[ids[(j+1)%3]],key=[Math.min(a,b),Math.max(a,b)].join(',');let value=edge.get(key)??{n:0,s:0};value.n++;value.s+=a<b?1:-1;edge.set(key,value);}
 }
 if(closed){assert.ok([...edge.values()].every(e=>e.n===2&&e.s===0),'welded closed orientable geometry');assert.ok(vol>0,'positive signed volume');assert.equal(vertices.size-edge.size+m.indices.length/3,2,'single genus-zero shell');}
 return {minArea,volume:vol};
}
test('closed thin leaf and dew shells have finite indexed facets and smooth forward normals',()=>{
 for(const a of [A,B])for(const o of a.objects)geometryAudit(o.mesh,o.part==='leaf-blade'||o.part.startsWith('dew'));
});
test('six foot planes coincide with actual triangulated surface and no ridge intrudes into the contact footprint',()=>{
 const expected=[[-.4,-.64],[-.55,.04],[-.5,.64],[.4,-.64],[.55,.04],[.5,.64]];
 for(const f of [A,B])for(let i=0;i<expected.length;i++){
   const [x,z]=expected[i];close(f.height(x,z),-.65);close(papilioLeafHeight(x,z),-.65);close(f.height(x+.025,z-.025),-.65);
   assert.deepEqual(f.contacts[i].map((e,j)=>j===1?Math.round(e*100)/100:e),[x,-.65,z]);
   for(const o of f.objects.filter(o=>o.part.includes('vein')||o.part==='midrib'||o.part==='tertiary-branchlets'))for(let j=0;j<o.mesh.positions.length;j+=3){const p=o.mesh.positions.subarray(j,j+3);if(Math.hypot(p[0]-x,p[2]-z)<.072)assert.ok(p[1]<=-.649999,'no ridge protrudes under toe');}
 }
 assert.equal(B.height(-5,0),null);assert.equal(B.height(0,8),null);
});
test('dew is seated, each ring contacts the actual leaf or embedded ridge, placements stay fixed across revisions',()=>{
 for(let i=0;i<A.drops.length;i++){
   const d0=A.drops[i],d=B.drops[i];assert.deepEqual([d0.id,d0.x,d0.z,d0.radius,d0.aspect],[d.id,d.x,d.z,d.radius,d.aspect]);
   for(const f of [A,B]){
    const d=f.drops[i],o=f.objects.find(o=>o.id===d.id),p=o.mesh.positions;assert.equal(o.material.kind,'water-surface-parity');assert.ok(d.seatY>=d.leafY-1e-8);
    const rings=i<8?12:9,segments=i<8?24:16;
    const topPole=p[1],rimStart=1+(rings-1)*segments;
    close(topPole,d.seatY+d.radius*d.aspect*(1-Math.cos(1.685)),2e-5);
    for(let k=0;k<segments;k++){
      const idx=(rimStart+k)*3, x=p[idx],y=p[idx+1],z=p[idx+2],h=f.height(x,z);assert.notEqual(h,null);assert.ok(y>=h-.0013&&y<=h+.015,'rim lies on blade or a raised vein');
    }
    for(const [x,,z] of f.contacts)assert.ok(Math.hypot(x-d.x,z-d.z)>d.radius+.12,'dew outside leg footprint');
   }
 }
});
test('bounded refinement changes geometric relief only, deterministic IDs, materials and water kind in physical pack',()=>{
 assert.equal(A.metrics.dewCount,B.metrics.dewCount);assert.equal(A.metrics.secondaryVeins,12);assert.equal(B.metrics.secondaryVeins,20);assert.equal(B.metrics.tertiaryVeins,80);assert.ok(B.metrics.triangles<65000);
 assert.equal(B.objects.length,new Set(B.objects.map(o=>o.id)).size);for(const o of A.objects){const b=B.objects.find(x=>x.id===o.id);assert.ok(b);assert.deepEqual(b.material,o.material);}
 assert.strictEqual(B,createPapilioLeaf({revision:'refined'}));assert.notDeepEqual(B.objects[0].mesh.positions,createPapilioLeaf({seed:5301}).objects[0].mesh.positions);
 for(const f of [A,B]){const packed=buildGpuScene({objects:f.objects});assert.equal(packed.skippedDegenerate,0);assert.equal(packed.triangleCount,f.metrics.triangles);const kinds=[];for(let i=7;i<packed.materials.length;i+=8)kinds.push(packed.materials[i]);assert.ok(kinds.includes(13),'existing dielectric shader');}
});
import {applyPapilioCuticle} from '../examples/papilio-leaf-neutral-cuticle.js';
test('cuticle candidate is isolated material-kind optical coating; every numeric value and mesh is unchanged',()=>{
 const frame={objects:B.objects,time:2,camera:{},sun:{},environment:{}};const f=applyPapilioCuticle(frame);assert.strictEqual(frame.camera,f.camera);assert.strictEqual(frame.sun,f.sun);assert.strictEqual(frame.environment,f.environment);
 for(let i=0;i<frame.objects.length;i++){const a=frame.objects[i],b=f.objects[i];if(a.id==='papilio-leaf-blade'){assert.notEqual(a.material.kind,b.material.kind);assert.equal(b.material.kind,'glazed-ceramic');assert.deepEqual({...a,material:{...a.material,kind:'glazed-ceramic'}},b);assert.strictEqual(a.mesh,b.mesh);}else assert.strictEqual(a,b);}
});
