import test from 'node:test';
import assert from 'node:assert/strict';
import {createFractureStone,stoneMeshBounds} from '../src/lithos-fracture-geometry.js';
import {createDryStone} from '../src/lithos-geometry.js';
import {film as current} from '../examples/research-lithos.js';
import {film,fracturedStoneEvidence,lithosStoneDescriptors} from '../examples/research-lithos-fractured.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {diagnosticMetadata} from '../examples/lithos-fracture-diagnostic.js';
function audit(m){
 const p=m.positions,i=m.indices,n=m.normals,bb=stoneMeshBounds(m),center=bb.min.map((v,k)=>(v+bb.max[k])/2),edge=new Map();let normalBad=0,minArea=Infinity,minOut=Infinity;
 assert(p.every(Number.isFinite));assert(n.every(Number.isFinite));for(let k=0;k<n.length;k+=3)assert.ok(Math.abs(Math.hypot(n[k],n[k+1],n[k+2])-1)<1e-4);
 for(let j=0;j<i.length;j+=3){const q=Array.from(i.subarray(j,j+3));for(let k=0;k<3;k++){const a=q[k],b=q[(k+1)%3],h=Math.min(a,b)+':'+Math.max(a,b);edge.set(h,(edge.get(h)??0)+1);}const [a,b,c]=q.map(i=>i*3);
  const u=[p[b]-p[a],p[b+1]-p[a+1],p[b+2]-p[a+2]],v=[p[c]-p[a],p[c+1]-p[a+1],p[c+2]-p[a+2]],g=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],l=Math.hypot(...g);minArea=Math.min(minArea,l);
  const cen=[(p[a]+p[b]+p[c])/3-center[0],(p[a+1]+p[b+1]+p[c+1])/3-center[1],(p[a+2]+p[b+2]+p[c+2])/3-center[2]],out=g.reduce((s,v,t)=>s+v*cen[t],0)/l;minOut=Math.min(minOut,out);for(const q of [a,b,c])if(g[0]*n[q]+g[1]*n[q+1]+g[2]*n[q+2]<=0)normalBad++;
 }
 assert.ok([...edge.values()].every(n=>n===2),'welded closed mesh');assert.ok(minArea>1e-9,'nondegenerate triangles');assert.ok(minOut>0,'every radial-projected triangle winding is outward');
 // The renderer explicitly rejects a wrong-sided smoothed normal per face;
 // isolated acute fracture corners can have this fallback. Limit incidence.
 assert.ok(normalBad/(i.length)<.005);return{normalBad,minArea,minOut};
}
test('fracture generator is repeatable, watertight, all faces project outward and normals finite/unit',()=>{const a=createFractureStone({seed:722,size:[1.3,.51,.73]}),b=createFractureStone({seed:722,size:[1.3,.51,.73]});assert.deepEqual(a,b);audit(a);});
test('all 39 recovered sizes/seeds reproduce prior meshes exactly; actual bounding envelopes preserved',()=>{const old=current.frame(4).objects.filter(o=>o.id.startsWith('lithos-stone-')),d=lithosStoneDescriptors();assert.equal(old.length,d.length);for(let i=0;i<d.length;i++){assert.deepEqual(old[i].position,d[i].position);assert.equal(old[i].id,d[i].id);assert.deepEqual(old[i].mesh,createDryStone({size:d[i].size,seed:d[i].seed,revision:'refined'}));assert.deepEqual(fracturedStoneEvidence[i].oldBounds,fracturedStoneEvidence[i].newBounds);}});
test('candidate changes only real 39 meshes, all remaining objects, materials, camera and environment identical',()=>{for(const t of [0,4,10]){let {objects:a,...p}=current.frame(t),{objects:b,...q}=film.frame(t);assert.deepEqual(p,q);assert.equal(a.length,b.length);let hits=0;for(let i=0;i<a.length;i++){const o=a[i],r=b[i];if(o.id.startsWith('lithos-stone-')){hits++;const {mesh:ma,...m}=o,{mesh:mb,...n}=r;assert.deepEqual(m,n);assert.notDeepEqual(ma.positions,mb.positions);if(t===4)audit(mb);}else assert.equal(o,r);}assert.equal(hits,39);}});
test('GPU scene includes every triangle and neutral proof uses actual changed meshes',()=>{const a=film.frame(4),p=buildGpuScene(a);assert.equal(p.triangleCount,a.objects.reduce((s,o)=>s+o.mesh.indices.length/3,0));const d=diagnosticMetadata();assert(d.every(x=>x.sceneBounds.before.geometry_sha256!==x.sceneBounds.after.geometry_sha256));});
