import test from 'node:test';
import assert from 'node:assert/strict';
import {extrudeSimpleProfile as make,extrudeProfile,bevelMesh} from '../src/modeling.js';
import {extrudeSimpleProfile as exported} from '../src/engine.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {cpuAnyHit} from '../src/gpu-compat.js';
import {contours,profileDepth,films} from '../examples/modelkit-simple-profile.js';
import {createProjectCatalog} from '../src/project-catalog.js';
import {packGpuParams} from '../src/webgpu-renderer.js';
import {buildBvhDirectionalEscapes,probePackedScene} from '../src/gpu-compat.js';
import {readFile} from 'node:fs/promises';
const sub=(a,b)=>a.map((v,i)=>v-b[i]);const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>Math.hypot(...a);
const orient=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const star=n=>Array.from({length:n},(_,i)=>{const a=2*Math.PI*(i+.1*Math.sin(i))/n,r=i%2?.54:1;return [.54*r*Math.cos(a)+.11*r*Math.sin(a),.44*r*Math.sin(a)];});
function inside(poly,p){
 let hit=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;
}
function checked(input,depth){
 const poly=input.map(p=>p.map(Math.fround)),d=2*Math.fround(depth/2),n=poly.length,m=make(input,depth),points=[],map=[],lookup=new Map(),edges=new Map(),top=[];
 assert.equal(exported,make);assert.deepEqual(m,make(input,depth,{radius:0,segments:1}));
 assert.equal(m.indices.length/3,4*n-4);
 for(let i=0;i<m.positions.length;i+=3){let q=Array.from(m.positions.slice(i,i+3)),k=q.join(',');
  if(!lookup.has(k)){lookup.set(k,points.length);points.push(q);}map.push(lookup.get(k));assert(Math.abs(norm(Array.from(m.normals.slice(i,i+3)))-1)<1e-6);
 }
 assert.equal(points.length,2*n);
 const center=points[0],scale=Math.max(...poly.map(p=>Math.max(...p.map((x,j)=>Math.abs(x-poly[0][j])))));
 let vol=0,capArea=0;
 for(let k=0;k<m.indices.length;k+=3){const tri=Array.from(m.indices.slice(k,k+3)),ids=tri.map(i=>map[i]),pts=ids.map(i=>points[i]),[a,b,c]=pts.map(p=>sub(p,center)),v=cross(sub(b,a),sub(c,a)),l=norm(v);assert(l>0);
  for(const id of tri)assert(dot(v,Array.from(m.normals.slice(id*3,id*3+3)))/l>1-1e-6);
  vol+=dot(a,cross(b,c))/6;
  if(pts.every(p=>p[2]===d/2)){assert(v[2]>0);capArea+=v[2]/2;top.push(pts);}
  for(let i=0;i<3;i++){const u=ids[i],v=ids[(i+1)%3],k=[u,v].sort((a,b)=>a-b).join(',');const e=edges.get(k)??[];e.push([u,v]);edges.set(k,e);}
 }
 const area=.5*poly.reduce((sum,p,i)=>sum+orient(poly[0],p,poly[(i+1)%n]),0);
 assert.equal(top.length,n-2);assert(Math.abs(capArea-area)/area<1e-6);assert(vol>0);assert(Math.abs(vol-area*d)/(area*d)<1e-6);assert.equal(points.length-edges.size+m.indices.length/3,2);
 for(const l of edges.values())assert(l.length===2&&l[0][0]===l[1][1]&&l[0][1]===l[1][0]);
 const box=[0,1].map(j=>[Math.min(...poly.map(p=>p[j])),Math.max(...poly.map(p=>p[j]))]);
 let nInside=0,nOutside=0,seams=0;
 const scene=buildGpuScene({objects:[{id:'p',mesh:m,material:{kind:'steel',color:[.7,.3,.2]}}]});assert.equal(scene.skippedDegenerate,0);
 for(let y=0;y<35;y++)for(let x=0;x<37;x++){
  const p=[box[0][0]+(x+.173)/37*(box[0][1]-box[0][0]),box[1][0]+(y+.317)/35*(box[1][1]-box[1][0])];
  let cover=0,seam=false;for(const tri of top){const s=tri.map((q,i)=>orient(q,tri[(i+1)%3],p));if(s.some(a=>Math.abs(a)<1e-10*scale*scale)){seam=true;continue;}if(s.every(a=>a>0))cover++;}
  if(seam){seams++;continue;}
  const wanted=inside(poly,p);assert.equal(cover,wanted?1:0,'independent winding / triangulation sample');if(wanted)nInside++;else nOutside++;
  if(depth>.002&&scale>.02)assert.equal(cpuAnyHit(scene,[p[0],p[1],d/2+2],[0,0,-1]),wanted,'packed BVH normal ray through notch');
 }
 assert(nInside>0);return {n,nInside,nOutside,seams,volume:vol,relativeVolumeError:Math.abs(vol-area*d)/(area*d)};
}
test('exact welding, triangle count, signed volume, cap coverage and packed BVH occupancy',()=>{
 for(const poly of Object.values(contours))checked(poly,profileDepth);
 checked([[-.7,-.5],[.6,-.4],[.65,.25],[.10,.02],[-.1,.56],[-.62,.32]],profileDepth);
 for(const n of [7,12,31,64])for(const s of [.01,1,100]){const k=star(n).map(p=>p.map((a,j)=>(a+[.21,-.37][j])*s));checked(k,profileDepth*s);}
});
test('convex, old bevel stays supported; new rejects unsupported concave bevel',()=>{
 const tri=[[0,0],[1,0],[0,1]];checked(tri,.2);checked(star(3),.2);
 assert(extrudeProfile(tri,.2,{radius:.01}));assert.throws(()=>extrudeProfile(contours.l,.2));assert.throws(()=>bevelMesh(make(contours.l,.2),{radius:.01}));
});
test('fail closed malformed inputs and unsupported options with no accessor evaluation',()=>{
 const d=.2,p=contours.l;
 for(const bad of [
 [[0,0],[1,1],[0,1],[1,0]],[[0,0],[2,0],[0,2],[2,2],[1,3]],[[0,0],[2,0],[2,2],[1,0],[0,2]],
 [[0,0],[2,0],[2,2],[0,2],[2,0]],[[0,0],[1,0],[2,0],[2,1],[0,1]],p.slice().reverse(),[],[[0,0],[1,0]],
 [[0,0],[1e-8,0],[1,1],[0,1]],[[0,0],[1,0],[1,1e-10]],[[0,0],[Infinity,0],[0,1]],
 [[0,0],[1e7,0],[0,1]],[[0,0],[1e-7,0],[0,1e-7]],[p],[...p,[NaN,0]],[[0,0,0],[1,0],[0,1]],
 [{0:0,1:0},[1,0],[0,1]],new Float32Array([0,0,1,0,0,1]),star(65)
 ])assert.throws(()=>make(bad,d),Error);
 for(const depth of [0,-1,NaN,Infinity,1e-12,1e10])assert.throws(()=>make(p,depth),Error);
 for(const opts of [{radius:.01},{width:.01},{segments:2},{holes:[]},null,[],{unknown:0},{bevel:0}])assert.throws(()=>make(p,d,opts),Error);
 let calls=0;const accessor=p.map(q=>q.slice());Object.defineProperty(accessor[0],'0',{get(){calls++;return 0;}});assert.throws(()=>make(accessor,d));assert.equal(calls,0);
 const opts={get radius(){calls++;return 0;}};assert.throws(()=>make(p,d,opts));assert.equal(calls,0);
 const hidden=p.map(q=>q.slice());Object.defineProperty(hidden,'1',{get(){calls++;return p[1];},enumerable:false});assert.throws(()=>make(hidden,d));assert.equal(calls,0);
 assert.throws(()=>make(p,d,Object.create({radius:0})));
 assert.deepEqual(make(p,d,Object.assign(Object.create(null),{radius:0,width:0,segments:1,angleThreshold:0})),make(p,d));
});


test('public normal P/R module routes and exact deterministic packed data preserve the generic notches',async()=>{
 const catalog=createProjectCatalog(),studyCount=catalog.studies.length;
 assert(studyCount>0);
 for(const demo of films){
  const query=new URLSearchParams({module:'modelkit-simple-profile.js',film:demo.id,t:'1',w:'128',h:'72'});
  const pending=catalog.describeQuery(query);
  assert.equal(pending.moduleName,'modelkit-simple-profile.js');
  const selected=await catalog.fromQuery(query);
  assert.equal(selected.warning,null);assert.equal(selected.moduleName,'modelkit-simple-profile.js');
  assert.equal(selected.film.id,demo.id);assert.equal(selected.time,1);assert.deepEqual(selected.resolution,[128,72]);assert.equal(catalog.isStudy(demo.id),false);
  for(const path of ['index.html','gpu.html']){
   const link=new URL(catalog.link(path,selected.film,selected.time,selected.resolution),'http://localhost:8000/');
   assert.equal(link.pathname,'/'+path);
   for(const [k,v] of query)assert.equal(link.searchParams.get(k),v);
  }
  const frame=selected.film.frame(1),again=selected.film.frame(1);
  assert.deepEqual(frame,again);assert.equal(frame.objects.length,1);
  const n=contours[demo.id.split('-').at(-1)].length;
  const pack=f=>{const s=buildGpuScene(f),p=packGpuParams(f,128,72,s.nodeCount),probe=probePackedScene(s,p,128,72);
   assert.equal(s.skippedDegenerate,0);assert.equal(s.triangleCount,4*n-4);
   assert(probe.indices.length>0&&probe.hits.length>0);
   return [s.triangles,s.nodes,s.materials,p.f32,p.postF32,buildBvhDirectionalEscapes(s.nodes,s.nodeCount),probe.indices,probe.hits];};
  assert.deepEqual(pack(frame),pack(again));
 }
 assert.equal(catalog.studies.length,studyCount);
});

test('package export and declaration expose only the straight-prism option contract',async()=>{
 const packageEntry=await import('cineforge-procedural');assert.equal(packageEntry.extrudeSimpleProfile,make);
 const d=await readFile(new URL('../src/types.d.ts',import.meta.url),'utf8');
 assert.match(d,/export function extrudeSimpleProfile\(contour: ReadonlyArray<readonly \[number,number\]>, depth:number, opts\?:\{radius\?:0;width\?:0;segments\?:1;angleThreshold\?:0\}\):Mesh;/);
});
