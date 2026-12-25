import test from 'node:test';
import assert from 'node:assert/strict';
import {film,baselineFilm,cloudlessFilm,gruaViews,gruaEvidence,createGruaDiagnostic} from '../examples/research-grua.js';
import {createHarborCrane} from '../src/harbor-crane.js';
import {buildGpuScene} from '../src/gpu-scene.js';
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),sub=(a,b)=>a.map((v,i)=>v-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>a.map(v=>v/Math.hypot(...a));
function project(p,camera,aspect){const d=unit(sub(camera.target,camera.eye)),r=unit(cross(d,[0,1,0])),u=cross(r,d),v=sub(p,camera.eye),z=dot(v,d),tan=Math.tan(camera.fov*Math.PI/360);return[.5+.5*dot(v,r)/(z*tan*aspect),.5-.5*dot(v,u)/(z*tan)];}
test('GRUA crane refinements are genuine independent indexed components, same landmark scale and finite packaging',()=>{
 const a=createHarborCrane({revision:'baseline',seed:821}),b=createHarborCrane({revision:'refined',seed:821});
 assert.deepEqual(a.landmarks,b.landmarks);assert.equal(a.inventory.length,7);assert.equal(b.inventory.length,7);assert(b.objects.length>a.objects.length);
 for(const c of [a,b]){let n=0;const ids=new Set(c.objects.map(o=>o.id));assert.equal(ids.size,c.objects.length);assert.equal(c.inventory.flatMap(x=>x.objectIds).length,c.objects.length);
  for(const o of c.objects){const m=o.mesh;n+=m.indices.length/3;assert.equal(m.positions.length,m.normals.length);assert(m.positions.every(Number.isFinite));assert(m.normals.every(Number.isFinite));assert(o.position.every(Number.isFinite));assert(m.indices.every(x=>x<m.positions.length/3));}
  assert.equal(buildGpuScene({objects:c.objects}).triangleCount,n,'exact packed triangles without disappearing braces');}
 assert(b.objects.some(o=>o.id.startsWith('crane-base-stone-')));assert(b.objects.some(o=>o.id.includes('gear-tooth')));assert(b.objects.some(o=>o.id.includes('corrugation')));assert(b.objects.filter(o=>o.groupId==='crane-cables').length>=6);
});
test('GRUA three proportionally calibrated cameras share a single scene geometry, cloud control isolated',()=>{
 const a=film.frame(4),b=film.frame(9),c=film.frame(14),clear=cloudlessFilm.frame(4),coarse=baselineFilm.frame(4);
 assert.equal(gruaViews.length,3);assert.deepEqual(gruaViews.map(v=>v.aspect),[[3,4],[4,3],[4,3]]);assert(new Set([a.camera.target.join(),b.camera.target.join(),c.camera.target.join()]).size===3);
 for(let i=0;i<a.objects.length;i++){assert.equal(a.objects[i],b.objects[i]);assert.equal(a.objects[i],c.objects[i]);assert.equal(a.objects[i],clear.objects[i]);}
 assert.equal(clear.environment.clouds,undefined);assert(a.environment.clouds);const env={...a.environment};delete env.clouds;assert.deepEqual(env,clear.environment);assert.deepEqual(a.camera,clear.camera);assert.deepEqual(a.sun,clear.sun);assert.deepEqual(coarse.camera,clear.camera);assert.deepEqual(coarse.environment,clear.environment);
 const ids=new Set(film.inventory.flatMap(x=>x.objectIds));assert.equal(ids.size,a.objects.length);assert(a.objects.every(o=>ids.has(o.id)));assert(film.inventory.some(x=>x.id==='east-building'));assert(film.inventory.some(x=>x.id==='bay-water'));
 assert(createGruaDiagnostic('crane').length>createGruaDiagnostic('crane',{baseline:true}).length);for(const fr of [a,coarse]){const n=fr.objects.reduce((s,o)=>s+o.mesh.indices.length/3,0);assert(n<180000);assert.equal(buildGpuScene(fr).triangleCount,n);}
});
test('GRUA primary landmarks within broad photo composition tolerance',()=>{
 // Coordinates measured manually in normalized independent references.
 const observed=[[.665,.695,.322,.270,.312,.539],[.78,.78,.52,.18,.505,.54],[.475,.75,.23,.15,.21,.53]];
 for(const [i,v] of gruaViews.entries()){const c=film.frame(v.time).camera,r=v.aspect[0]/v.aspect[1],q=[...project(gruaEvidence.landmarks.pivot,c,r),...project(gruaEvidence.landmarks.tip,c,r),...project(gruaEvidence.landmarks.hook,c,r)];for(let j=0;j<q.length;j++)assert(Math.abs(q[j]-observed[i][j])<.045,`${v.id} landmark component ${j} ${q[j]} vs reference ${observed[i][j]}`);}
});

test('GRÚA active sky preset keeps shared scene and exact photo capture poses',async()=>{
 const {film:active}=await import('../examples/research-grua-active.js');
 const {film:original}=await import('../examples/research-grua.js');
 const {researchEntries}=await import('../examples/research-catalog.js');
 const {researchStillCandidates}=await import('../src/research-still.js');
 for(const [t,w,h] of [[4,480,640],[9,640,480],[14,640,480]]){
  const a=active.frame(t),b=original.frame(t);assert.equal(a.camera,b.camera);assert.deepEqual(a.sun,b.sun);assert.equal(a.environment.exposure,b.environment.exposure);assert.ok(a.objects.every((o,i)=>o===b.objects[i]));
  const [cap]=researchStillCandidates(researchEntries,'grua',{time:t,resolution:[w,h]});assert.equal(cap.time,t);assert.equal(cap.width,w);assert.equal(cap.height,h);
 }
 assert.equal(researchStillCandidates(researchEntries,'grua',{time:13,resolution:[640,480]})[0].time,14);
});
