import test from 'node:test';
import assert from 'node:assert/strict';
import {createSplashSystem,signedMeshVolume} from '../src/fluid-splash.js';
const s=createSplashSystem(), i=s.impactTime;
const close=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
const closed=o=>{
 const {positions:p,normals:n,indices:idx}=o.mesh;assert.equal(p.length,n.length);
 assert.ok(p.every(Number.isFinite)&&n.every(Number.isFinite)&&idx.every(j=>j<p.length/3));
 const edges=new Map();
 for(let k=0;k<idx.length;k+=3)for(let j=0;j<3;j++){
  const a=idx[k+j],b=idx[k+(j+1)%3];assert.notEqual(a,b);
  const key=[Math.min(a,b),Math.max(a,b)].join(':');const e=edges.get(key)??[0,0];e[0]++;e[1]+=a<b?1:-1;edges.set(key,e)
 }
 for(const e of edges.values())assert.deepEqual(e,[2,0]);
 assert.ok(signedMeshVolume(o.mesh)>0,'outward oriented closed dielectric');
};
test('no geometry or drop landing before impact',()=>{
 for(const t of [0,i-.2,i])assert.equal(s.sample(t).objects.length,0);
 assert.ok(s.landingEvents.every(e=>e.time>i));
});
test('cohesive volume is closed and later fractures into independently closed sheets',()=>{
 const first=s.sample(i+.115),breakup=s.sample(i+.195);
 assert.equal(first.stats.sheetFragments,1);assert.equal(breakup.stats.sheetFragments,12);
 for(const frame of [first,breakup,s.sample(i+.28)])closed(frame.objects.find(o=>o.id==='impact-splash-crown'));
 assert.ok(first.stats.sheetVolume>.00005);assert.ok(breakup.stats.sheetVolume>0);
 assert.ok(first.stats.crownTriangles<10000);assert.ok(breakup.stats.crownTriangles<10000);
 assert.equal(s.sample(i+.51).stats.sheetFragments,0);
});
test('every droplet is small, closed, and uses the opted-in nonopaque material',()=>{
 const frame=s.sample(i+.29),drops=frame.objects.filter(o=>o.id.startsWith('splash-droplet-'));
 assert.ok(drops.length>80);
 for(const d of drops){
  assert.equal(d.material.kind,'water-clear-droplet');closed(d);
  assert.ok(d.scale.every(v=>Number.isFinite(v)&&v>0&&v<.04));
  assert.ok(d.position[1]>0);
 }
});
test('aligned flat-level events track descending ballistics, do not linger underwater',()=>{
 for(const e of s.landingEvents){
  assert.ok(e.vy<0&&e.volume>0&&e.energy>0&&e.amplitude>0);
  assert.ok([e.time,e.x,e.z,e.radius].every(Number.isFinite));
  const before=s.sample(e.time-.001).objects.find(o=>o.id===e.id);
  if(before){assert.ok(before.position[1]>0);assert.ok(Math.hypot(before.position[0]-e.x,before.position[2]-e.z)<.01)}
  assert.ok(!s.sample(e.time+.001).objects.find(o=>o.id===e.id))
 }
 assert.ok(s.landingEvents.every((e,j,a)=>j===0||e.time>=a[j-1].time))
});
test('actual raised surface suppresses wholly submerged droplets and foam tracks surface',()=>{
 const raised=.24,t=i+.35,surfaceAt=(time,x,z)=>raised+.01*Math.sin(x*3+z);
 const frame=s.sample(t,surfaceAt);
 for(const o of frame.objects.filter(o=>o.id.startsWith('splash-droplet-')))assert.ok(o.position[1]>=surfaceAt(t,o.position[0],o.position[2]));
 const f=frame.objects.find(o=>o.id==='entrained-foam');assert.ok(f);
 for(let j=0;j<f.mesh.positions.length;j+=3){const [x,y,z]=f.mesh.positions.subarray(j,j+3);assert.ok(y>surfaceAt(t,x,z)&&y-surfaceAt(t,x,z)<.006)}
});
test('ejected water budget and incident energy bound approximated geometry and events',()=>{
 close(s.landingEvents.reduce((sum,e)=>sum+e.volume,0),s.dropVolume,1e-12);
 assert.ok(s.dropVolume<.4*s.ejectedBudget);
 assert.ok(s.landingEvents.reduce((sum,e)=>sum+e.energy,0)<s.impactEnergy);
 for(let t=i+.01;t<i+.85;t+=.011){
  const {stats:q}=s.sample(t);
  assert.ok(q.activeVolume+q.sheetVolume <= s.ejectedBudget*1.04,`${t}: ${q.activeVolume+q.sheetVolume}`);
  assert.ok(q.maxHeight<1.6*s.ballRadius+0.12);
 }
});
test('foam is agitation-linked and decays; same seed gives identical events and mesh',()=>{
 assert.equal(s.sample(i+.05).stats.foamBubbles,0);
 const patch=s.sample(i+.50);assert.ok(patch.stats.foamArea>.002);
 const foam=patch.objects.find(o=>o.id==='entrained-foam').mesh;
 const seen=new Set(),edges=new Map();
 for(let j=0;j<foam.indices.length;j+=3)for(let k=0;k<3;k++){
  const a=foam.indices[j+k],b=foam.indices[j+(k+1)%3];seen.add(a);
  const key=[Math.min(a,b),Math.max(a,b)].join(':');edges.set(key,(edges.get(key)??0)+1);
 }
 assert.ok([...edges.values()].some(n=>n===2),'threshold-patch triangles share edges');
 assert.ok(foam.positions.length/3<foam.indices.length/2,'merged mesh, not a series of independent outlines');
 assert.ok(s.sample(i+.95).stats.foamBubbles>0);
 assert.equal(s.sample(i+3).objects.length,0);
 const t=i+.39,b=createSplashSystem();
 assert.deepEqual(s.landingEvents,b.landingEvents);
 assert.deepEqual(s.sample(t),b.sample(t));
 assert.notDeepEqual(s.landingEvents,createSplashSystem({seed:11}).landingEvents);
});
test('sphere exclusion and scaled parameters',()=>{
 const time=i+.29,ballY=.07;
 const f=s.sample(time,undefined,()=>({y:ballY}));
 for(const d of f.objects.filter(o=>o.id.startsWith('splash-droplet-')))assert.ok(Math.hypot(d.position[0]-s.centerX,d.position[1]-ballY,d.position[2]-s.centerZ)>s.ballRadius);
 // Displaced surface may raise the intersection radius during entry.
 const lifted=(time,x,z)=>.075*Math.exp(-((x-s.centerX)**2+(z-s.centerZ)**2)/.14);
 const entry=s.sample(i+.028,lifted,()=>({y:.22}));
 const crown=entry.objects.find(o=>o.id==='impact-splash-crown');assert.ok(crown);
 for(let k=0;k<crown.mesh.positions.length;k+=3){
  const [x,y,z]=crown.mesh.positions.subarray(k,k+3);
  assert.ok(Math.hypot(x-s.centerX,y-.22,z-s.centerZ)>s.ballRadius);
  assert.ok(y>lifted(i+.028,x,z));
 }
 const small=createSplashSystem({ballRadius:.17,impactSpeed:2.4,dropCount:64});
 assert.equal(small.landingEvents.length,64);assert.ok(small.dropVolume<s.dropVolume);
 assert.throws(()=>createSplashSystem({dropCount:-1}));
});
