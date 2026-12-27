import test from 'node:test';
import assert from 'node:assert/strict';
import {grillePanel,grillePanelAudit} from '../src/modeling.js';
import {grillePanelAudit as exposedAudit} from '../src/engine.js';
import {grillePanel as oldPanel} from './fixtures/modeling-reference.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {buildBvhDirectionalEscapes,cpuAnyHit} from '../src/gpu-compat.js';
import {panelOptions,manualHorizontal,films} from './fixtures/modelkit-assembly.js';
const bytes=x=>Buffer.isBuffer(x)?x:x instanceof ArrayBuffer?Buffer.from(x):Buffer.from(x.buffer,x.byteOffset,x.byteLength);
const options=[
 {},
 ...[1,5,32,64].flatMap(slats=>[0,.0015].map(radius=>({width:3.2,height:.64,depth:.04,slats,frameWidth:.04,slatWidth:.018,jointGap:.002,radius}))),
 {width:.42,height:.37,depth:.025,slats:3,frameWidth:.033,slatWidth:.017,jointGap:.0007,radius:.001},
 {width:.5,height:.5,depth:.018,slats:1,frameWidth:.03,slatWidth:.03,jointGap:.001,radius:.001},
 {width:2.35,height:.191,depth:.032,slats:19,frameWidth:.023,slatWidth:.027,jointGap:.0013,radius:.0012},
 {width:.12,height:.22,depth:.009,slats:2,frameWidth:.012,slatWidth:.01,jointGap:.0005,radius:.0004}
];
function pack(panel){const g=buildGpuScene({objects:panel.parts});return {triangles:bytes(g.triangles),nodes:bytes(g.nodes),materials:bytes(g.materials),escapes:bytes(buildBvhDirectionalEscapes(g.nodes,g.nodeCount)),counts:[g.triangleCount,g.nodeCount,g.materialCount,g.skippedDegenerate]};}
function geometry(m){
 const v=[],lookup=new Map(),edges=new Map(),ids=[];let vol=0;
 for(let i=0;i<m.positions.length;i+=3){const p=Array.from(m.positions.slice(i,i+3)),k=p.join(',');if(!lookup.has(k)){lookup.set(k,v.length);v.push(p);}ids.push(lookup.get(k));assert(Math.abs(Math.hypot(...m.normals.slice(i,i+3))-1)<1e-5);}
 const sub=(a,b)=>a.map((x,i)=>x-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
 for(let i=0;i<m.indices.length;i+=3){
  const tri=Array.from(m.indices.slice(i,i+3)),t=tri.map(j=>ids[j]),[a,b,c]=t.map(j=>v[j]),n=cross(sub(b,a),sub(c,a));assert(Math.hypot(...n)>0);
  for(const z of tri)assert(dot(n,m.normals.slice(3*z,3*z+3))/Math.hypot(...n)>1-3e-5);
  vol+=dot(a,cross(b,c))/6;
  for(let j=0;j<3;j++){const a=t[j],b=t[(j+1)%3],k=Math.min(a,b)+','+Math.max(a,b);const e=edges.get(k)??[];e.push([a,b]);edges.set(k,e);}
 }
 assert(vol>0);assert.equal(v.length-edges.size+m.indices.length/3,2);
 for(const [a,b] of edges.values()){assert(a&&b&&a[0]===b[1]&&a[1]===b[0]);}
 return {volume:vol,V:v.length,F:m.indices.length/3};
}
function physical(panel){
 const g=buildGpuScene({objects:panel.parts}); assert.equal(g.skippedDegenerate,0);
 const parts=panel.parts;
 for(const p of parts){geometry(p.mesh);assert(cpuAnyHit(g,[p.position[0],p.position[1],1],[0,0,-1]));}
 for(const s of panel.openSlots){assert(s.width>0&&s.height>0);assert(!cpuAnyHit(g,[s.center[0],s.center[1],1],[0,0,-1]));}
 for(let i=0;i<parts.length;i++)for(let j=i+1;j<parts.length;j++){
  const [a,b]=[parts[i],parts[j]];
  assert([0,1].some(k=>Math.abs(a.position[k]-b.position[k])>(a.size[k]+b.size[k])/2+1e-9));
 }
 assert.equal(new Set(parts.map(p=>p.id)).size,parts.length);
}
test('13 legacy API and full GPU packed regressions exact, all generated convex components closed, rays/slots clear',()=>{
 for(const o of options){const a=oldPanel(o),b=grillePanel(o);assert.deepEqual(a,b);assert.deepEqual(pack(a),pack(b));physical(b);}
});
test('horizontal equals independently rigid-turned legacy, all world-axis geometry and GPU packs exact',()=>{
 // Explicit options because manual legacy helper receives complete dimensions.
 for(const o of [panelOptions,{...panelOptions,width:1.04,height:.79,slats:17,radius:.001}, {...panelOptions,width:.8,height:.62,slats:1,radius:0}]){
  const a=manualHorizontal(o),b=grillePanel({...o,orientation:'horizontal'});assert.deepEqual(a,b);assert.deepEqual(pack(a),pack(b));physical(b);assert.deepEqual(b.size,[o.width,o.height,o.depth]);
  // New API world-left/right and top/bottom refer to panel coordinates.
  assert.equal(b.parts.find(p=>p.id==='rail-left').position[0],-o.width/2+o.frameWidth/2);
  assert.equal(b.parts.find(p=>p.id==='rail-top').position[1],o.height/2-o.frameWidth/2);
 }
});
test('no aliased mesh, backing buffers or output arrays in either orientation, no cross-call state',()=>{
 for(const orientation of ['vertical','horizontal']){
  const opts={...panelOptions,orientation},a=grillePanel(opts),b=grillePanel(opts);
  const arrays=a.parts.flatMap(p=>Object.values(p.mesh)).concat(b.parts.flatMap(p=>Object.values(p.mesh)));
  assert.equal(new Set(arrays).size,arrays.length);assert.equal(new Set(arrays.map(x=>x.buffer)).size,arrays.length);
  const original=grillePanel(opts);a.parts[4].mesh.positions[0]=12345;a.parts[4].mesh.normals[1]=12345;a.parts[4].mesh.indices[0]=9999;a.parts[4].size[0]=9;a.parts[4].position[0]=9;
  for(let i=0;i<a.parts.length;i++)if(i!==4)assert.deepEqual(a.parts[i],original.parts[i]);
  assert.deepEqual(b,original);assert.deepEqual(grillePanel(opts),original);
 }
});
test('audit exact output and build stats, public export, no render instancing claim',()=>{
 assert.equal(exposedAudit,grillePanelAudit);
 for(const orientation of ['vertical','horizontal']){
  const opts={...panelOptions,orientation},r=grillePanelAudit(opts),p=r.panel;
  assert.deepEqual(grillePanel(opts),p);
  assert.equal(r.stats.orientation,orientation);assert.equal(r.stats.parts,10);assert.equal(r.stats.uniqueMeshBuilds,3);assert.equal(r.stats.reusedMeshBuilds,7);
  assert.equal(r.stats.triangles,440);assert.equal(r.stats.expandedMeshBytes,p.parts.reduce((n,x)=>n+Object.values(x.mesh).reduce((s,a)=>s+a.byteLength,0),0));
 }
});
test('legacy malformed fields deny, explicit orientation only vertical/horizontal',()=>{
 for(const o of [{width:0},{height:NaN},{slats:65},{slats:'5'},{radius:-1},{slatWidth:.6},{frameWidth:10},{jointGap:0},{depth:Infinity},{radius:.03}]){
  assert.throws(()=>oldPanel(o)); assert.throws(()=>grillePanel(o));
 }
 for(const orientation of [null,false,'diagonal',[],{},'Horizontal',1])assert.throws(()=>grillePanel({...panelOptions,orientation}),/orientation/);
 assert.throws(()=>grillePanel({...panelOptions,orientation:'horizontal',slatWidth:1}),/opening/);
});
test('actual authored close-up assemblage exactly same GPU geometry in each pair',()=>{
 for(const [a,b] of [[films[0],films[1]],[films[2],films[3]]]){
  const x=a.frame(1),y=b.frame(1);assert.deepEqual(x,y);const g=buildGpuScene(x),h=buildGpuScene(y);
  assert.equal(g.triangleCount,h.triangleCount);assert.equal(g.nodeCount,h.nodeCount);assert.deepEqual(bytes(g.triangles),bytes(h.triangles));assert.deepEqual(bytes(g.nodes),bytes(h.nodes));assert.deepEqual(bytes(g.materials),bytes(h.materials));
 }
});
