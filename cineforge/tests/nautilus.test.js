import test from 'node:test';
import assert from 'node:assert/strict';
import {createNautilusShell} from '../src/nautilus-geometry.js';
import {film,baselineFilm,createNautilusDiagnostic,nautilusEvidence} from '../examples/research-nautilus.js';
import {buildGpuScene} from '../src/gpu-scene.js';
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>a.map(v=>v/Math.hypot(...a));
function rayHit(m,origin,dir,depthMax=Infinity){let near=depthMax;const p=m.positions,ix=m.indices;for(let i=0;i<ix.length;i+=3){const a=p.subarray(ix[i]*3,ix[i]*3+3),b=p.subarray(ix[i+1]*3,ix[i+1]*3+3),c=p.subarray(ix[i+2]*3,ix[i+2]*3+3),e1=sub(b,a),e2=sub(c,a),h=cross(dir,e2),det=dot(e1,h);if(Math.abs(det)<1e-10)continue;const s=sub(origin,a),u=dot(s,h)/det;if(u<0||u>1)continue;const q=cross(s,e1),v=dot(dir,q)/det;if(v<0||u+v>1)continue;const d=dot(e2,q)/det;if(d>0&&d<near)near=d;}return near;}
let first,second;
test('NAUTILUS mathematical shell is a welded closed wall, not a closed mouth',()=>{
 first=createNautilusShell({revision:'baseline',seed:821});second=createNautilusShell({revision:'refined',seed:821});
 for(const a of [first,second]){
  const p=a.mesh.positions,idx=a.mesh.indices,edges=new Map();let minArea=Infinity;
  for(let i=0;i<idx.length;i+=3){const face=[idx[i],idx[i+1],idx[i+2]];const q=face.map(k=>[...p.subarray(k*3,k*3+3)]);const area=Math.hypot(...cross(sub(q[1],q[0]),sub(q[2],q[0])));assert(area>1e-12);minArea=Math.min(minArea,area);for(let k=0;k<3;k++){const a=face[k],b=face[(k+1)%3],key=a<b?`${a}/${b}`:`${b}/${a}`;edges.set(key,(edges.get(key)??0)+1);}}
  assert([...edges.values()].every(n=>n===2),'shell edge manifold');assert(a.mesh.positions.every(Number.isFinite));assert(a.mesh.normals.every(Number.isFinite));assert.equal(a.parts.reduce((n,k)=>n+k.mesh.indices.length,0),idx.length);assert.equal(a.bounds.min[1],0);
  const outside=a.mouthCenter.map((v,i)=>v+a.mouthAxis[i]*.32),dir=a.mouthAxis.map(v=>-v),depth=rayHit(a.mesh,outside,dir);assert(Number.isFinite(depth)&&depth>.39,`genuine mouth must be open/recessed; hit at ${depth}`);
 }
 assert.equal(first.mesh.indices.length,second.mesh.indices.length);assert.notDeepEqual(first.mesh.positions,second.mesh.positions);
 assert.deepEqual(first.parts.map(p=>[p.id,p.mesh.indices.length]),second.parts.map(p=>[p.id,p.mesh.indices.length]));
 const again=createNautilusShell({revision:'refined',seed:821});assert.deepEqual(again.mesh.positions,second.mesh.positions);assert.deepEqual(again.mesh.indices,second.mesh.indices);
});
test('NAUTILUS matched A/B preserves light/materials, semantic inventory and fixed beach',()=>{
 const a=baselineFilm.frame(4),b=film.frame(4);
 assert.deepEqual(a.camera,b.camera);assert.deepEqual(a.sun,b.sun);assert.deepEqual(a.environment,b.environment);
 assert.deepEqual(a.objects.map(o=>[o.id,o.material,o.position,o.rotation,o.scale]),b.objects.map(o=>[o.id,o.material,o.position,o.rotation,o.scale]));
 assert.deepEqual(baselineFilm.inventory.map(x=>[x.id,x.type,x.objectIds]),film.inventory.map(x=>[x.id,x.type,x.objectIds]));
 const ids=new Set(film.inventory.flatMap(x=>x.objectIds));assert.equal(ids.size,b.objects.length);assert(b.objects.every(x=>ids.has(x.id)));assert(film.inventory.every(x=>x.objectIds.length));
 for(const o of a.objects.filter(o=>o.groupId!=='shell'))assert.equal(o,b.objects.find(k=>k.id===o.id));
 for(const type of ['shell','sand','shore','pebble'])assert(createNautilusDiagnostic(type).length>0);
 const count=a.objects.reduce((n,o)=>n+o.mesh.indices.length/3,0);assert.equal(count,b.objects.reduce((n,o)=>n+o.mesh.indices.length/3,0));assert(count<180000);
 for(const f of [a,b]){const packed=buildGpuScene(f);assert.equal(packed.triangleCount,count,'no silently discarded triangles');}
 assert.equal(nautilusEvidence.sceneUnitMeters,.1);
});
