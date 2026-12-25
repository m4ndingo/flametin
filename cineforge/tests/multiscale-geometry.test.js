import test from 'node:test';
import assert from 'node:assert/strict';
import {createMultiscaleField,sculptNoise3,scatterSculptFeatures,sculptMesh,implicitSurface} from '../src/engine.js';
import {plane,roundedBox} from '../src/geometry.js';
import {auditMeshNormals} from '../scripts/mesh_normal_audit.js';
const only={macro:false,meso:false,micro:false,warp:false,strata:false};
test('deterministic anisotropic hierarchy, geometric LOD and directed strata',()=>{
 const p=[.37,1.12,-.83],seed=42;
 assert.equal(sculptNoise3(p,seed),sculptNoise3(p,seed));
 assert.notEqual(sculptNoise3(p,seed),sculptNoise3(p,seed+1));
 const macro={amplitude:.35,frequency:[.15,.85,.25]},meso={amplitude:.08,frequency:[.7,1.3,1]},micro={amplitude:.018,frequency:[3.5,4.2,2.7]};
 const full=createMultiscaleField({...only,seed,macro,meso,micro});
 const parts=[macro,meso,micro].map((x,i)=>createMultiscaleField({...only,seed,[['macro','meso','micro'][i]]:x}));
 assert.ok(Math.abs(full(p)-parts.reduce((s,f)=>s+f(p),0))<1e-10);
 assert.notEqual(full(p),parts[0](p));
 assert.equal(parts[2](p,2),0,'unrepresentable fine geometry suppressed');
 assert.notEqual(parts[2](p,.01),0,'resolvable micro relief retained');
 const strata=createMultiscaleField({...only,seed,strata:{amplitude:.3,frequency:1,normal:[0,1,0],warp:0}});
 assert.ok(strata([0,.25,0])>0&&strata([0,.75,0])<0);
});
test('surface-anchored local chips, ridges and elongated crevices',()=>{
 const feature={center:[0,0,0],radii:[2,.3,.2],depth:.2,axis:[1,0,0],normal:[0,1,0]};
 const pit=createMultiscaleField({...only,features:[{...feature,kind:'crevice'}]});
 const ridge=createMultiscaleField({...only,features:[{...feature,kind:'ridge'}]});
 const chip=createMultiscaleField({...only,features:[{...feature,kind:'chip'}]});
 assert.equal(pit([0,0,0]),-.2);assert.equal(ridge([0,0,0]),.2);assert.equal(chip([0,0,0]),-.2);
 assert.equal(pit([0,0,.4]),0);assert.ok(pit([.9,0,0])<0);
 assert.ok(chip([1.5,0,0])>0,'chip has a raised worn rim');
 const base=plane(4,4,12,12);
 const a=scatterSculptFeatures(base,{count:15,seed:9,select:p=>p[0]>.2}),b=scatterSculptFeatures(base,{count:15,seed:9,select:p=>p[0]>.2});
 assert.equal(a.length,15);assert.deepEqual(a,b);assert.ok(a.every(f=>f.center[0]>.2));
 assert.equal(new Set(a.map(f=>f.center.join(','))).size,15);
 assert.ok(a.every(f=>Math.abs(f.axis[1])<1e-8),'features oriented in surface tangents');
});
test('sculpting changes real vertices and geometric normals at identical tessellation, locks seams and validates face orientation',()=>{
 const base=plane(6,5,40,36),original=base.positions.slice();
 const features=scatterSculptFeatures(base,{count:12,seed:8,radiusRange:[.3,.7],depthRange:[.05,.2],aspect:[1,.8,1]});
 const field=createMultiscaleField({seed:11,macro:{amplitude:.22,frequency:[.25,.25,.16]},meso:{amplitude:.07,frequency:[.65,.6,.45]},micro:false,warp:false,features});
 const {mesh:m,stats}=sculptMesh(base,field,{maxDisplacement:.4});
 assert.deepEqual(m.indices,base.indices);assert.deepEqual(base.positions,original);
 assert.notDeepEqual(m.positions,base.positions);assert.notDeepEqual(m.normals,base.normals);
 assert.ok(stats.movedVertices>1000&&stats.rmsDisplacement>.03);
 assert.ok(stats.maxDisplacement<=.4+1e-8);
 assert.equal(stats.lockedBoundaryVertices,2*(40+36));
 for(let j=0;j<=36;j++)for(let i=0;i<=40;i++)if(i===0||i===40||j===0||j===36){
   const id=(j*41+i)*3;assert.deepEqual(m.positions.slice(id,id+3),base.positions.slice(id,id+3));
 }
 const metrics=auditMeshNormals(m);
 assert.equal(metrics.degenerateTriangles,0);assert.equal(metrics.backwardCorners,0);
 const forced=sculptMesh(base,p=>Math.sin(p[0]*15)*2,{maxDisplacement:2,minFaceDot:.85});
 assert.ok(forced.stats.backtracks>0&&forced.stats.effectiveScale<1);
 assert.throws(()=>sculptMesh(base,()=>NaN),/Non-finite displacement/);
 const solid=roundedBox(2,2,2,1,8);
 const radial=sculptMesh(solid,()=>.15,{mode:'radial',preserveBoundary:false});
 assert.ok(radial.stats.maxDisplacement>.14&&radial.stats.lockedBoundaryVertices===0);
});
function topology(m){
 const edges=new Map();
 for(let j=0;j<m.indices.length;j+=3)for(let k=0;k<3;k++){
   const a=m.indices[j+k],b=m.indices[j+(k+1)%3],key=Math.min(a,b)*m.positions.length/3+Math.max(a,b);
   const v=edges.get(key)??[0,0];v[0]++;v[1]+=a<b?1:-1;edges.set(key,v);
 }
 assert.ok([...edges.values()].every(([n,dir])=>n===2&&dir===0),'closed oriented manifold');
 return m.positions.length/3-edges.size+m.indices.length/3;
}
test('implicit solid indexed manifold, exact grid ties robust, outward normals and determinism',()=>{
 for(const [radius,resolution] of [[.7,20],[.75,16],[.5,12]]){
  const field=p=>Math.hypot(...p)-radius;
  const m=implicitSurface(field,{resolution,maxTriangles:20_000});
  assert.equal(topology(m),2,'sphere Euler characteristic');
  const metrics=auditMeshNormals(m);
  assert.equal(metrics.degenerateTriangles,0);
  assert.equal(metrics.backwardCorners,0);
  assert.equal(metrics.invalidCorners,0);
  assert.ok(m.positions.every(Number.isFinite));
  assert.deepEqual(m.positions,implicitSurface(field,{resolution,maxTriangles:20_000}).positions);
  assert.ok(m.positions.every((_,i)=>i%3||Math.abs(Math.hypot(...m.positions.slice(i,i+3))-radius)<.025));
 }
});
test('implicit CSG smooth union and subtraction creates actual multi-lobe recesses',()=>{
 const sphere=(p,c,r)=>Math.hypot(...p.map((x,i)=>x-c[i]))-r;
 const smin=(a,b,k)=>{const h=Math.max(0,Math.min(1,.5+.5*(b-a)/k));return b*(1-h)+a*h-k*h*(1-h);};
 const smax=(a,b,k)=>-smin(-a,-b,k);
 const union=p=>smin(sphere(p,[-.27,0,0],.57),sphere(p,[.36,.1,0],.48),.12);
 const carved=p=>smax(union(p),-sphere(p,[.03,.22,.52],.35),.055);
 const bounds={min:[-1,-1,-1],max:[1,1,1],resolution:[26,24,24],maxTriangles:25_000};
 const m=implicitSurface(carved,bounds),reference=implicitSurface(union,bounds);
 assert.equal(topology(m),2);
 assert.notEqual(m.indices.length,reference.indices.length);
 assert.notDeepEqual(m.positions,reference.positions);
 // Find several vertices on the inward-facing carved pocket's actual surface.
 let recessed=0;for(let i=0;i<m.positions.length;i+=3){
   const p=m.positions.subarray(i,i+3),n=m.normals.subarray(i,i+3);
   if(p[2]>.18&&p[2]<.52&&Math.abs(p[0]-.03)<.18&&Math.abs(p[1]-.22)<.18&&n[2]>.15)recessed++;
 }
 assert.ok(recessed>5,'subtractive pocket has true recessed triangles');
 const metrics=auditMeshNormals(m);
 assert.equal(metrics.degenerateTriangles,0);
 assert.equal(metrics.backwardCorners,0);
});
test('implicit budgets, boundary clipping and nonfinite fields fail explicitly',()=>{
 assert.throws(()=>implicitSurface(p=>Math.hypot(...p)-.7,{resolution:64,maxCells:1000}),/cell budget/);
 assert.throws(()=>implicitSurface(p=>Math.hypot(...p)-.7,{resolution:12,maxTriangles:10}),/triangle budget/);
 assert.throws(()=>implicitSurface(p=>Math.hypot(...p)-2,{resolution:12}),/bounds/);
 assert.throws(()=>implicitSurface(()=>NaN,{resolution:4}),/Non-finite/);
 assert.throws(()=>implicitSurface(()=>1,{resolution:4}),/no surface/);
});
