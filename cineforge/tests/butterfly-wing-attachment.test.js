import test from 'node:test';
import assert from 'node:assert/strict';
import {film as current} from '../examples/research-papilio-refine05-raised-combined.js';
import {film as candidate} from '../examples/research-papilio-refine06-attachment.js';
import {attachButterflyWingRoots,membraneRootVertices,thoraxLateralBounds} from '../src/butterfly-wing-attachment.js';
import {butterflyWingOverlapReport} from '../src/butterfly-wings.js';
const eps=1e-8,base=current.frame(4),attached=attachButterflyWingRoots(base,{clearance:.009,maxShift:.035});
const sameGroup=o=>o.groupId?.endsWith('-hind')&&o.id.startsWith('papilio-wing-');
const thorax=base.objects.find(o=>o.part==='thorax');
const report=attached.wingAttachment.reports;
test('only two hind wing assemblies translate; all mesh/material identities and unrelated objects unchanged',()=>{
 assert.equal(attached.objects.length,base.objects.length);let altered=0;
 for(let i=0;i<base.objects.length;i++){
  const a=base.objects[i],b=attached.objects[i];assert.equal(a.mesh,b.mesh);assert.equal(a.material,b.material);
  if(!sameGroup(a)){assert.equal(a,b);continue;}
  altered++;const shift=report.find(r=>r.group===a.groupId).shift;
  assert.notEqual(a,b);assert.equal(a.id,b.id);assert.equal(b.position[0],a.position[0]+shift);assert.equal(a.position[1],b.position[1]);assert.equal(a.position[2],b.position[2]);assert.equal(a.rotation,b.rotation);assert.equal(a.scale,b.scale);
 }
 assert.equal(altered,38); // two matched-palette membrane groups of 19 objects
 for(const key of ['camera','sun','environment','lights','shadowTarget','shadowRadius'])assert.equal(base[key],attached[key]);
});
test('four hind root vertices inside actual two-hit thorax sections, fore roots unchanged positive',()=>{
 for(const r of report){assert.ok(r.before.every(p=>p.signedClearance<0));assert.ok(r.after.every(p=>p.signedClearance>=.009-eps));assert.ok(Math.abs(r.shift)>=.017&&Math.abs(r.shift)<.021);}
 for(const o of attached.objects.filter(o=>o.part==='wing-membrane')){
  for(const [x,y,z] of membraneRootVertices(o)){
   const [lo,hi]=thoraxLateralBounds(thorax,y,z);
   assert.ok(x>lo&&x<hi,o.id);
  }
 }
});
test('same attachment is idempotent and smallest permitted shift, impossible limit fails closed',()=>{
 const again=attachButterflyWingRoots(attached,{clearance:.009,maxShift:.035});
 for(const r of again.wingAttachment.reports)assert.ok(Math.abs(r.shift)<eps);
 for(const r of report)assert.ok(Math.abs(Math.min(...r.after.map(p=>p.signedClearance))-.009)<eps);
 assert.throws(()=>attachButterflyWingRoots(base,{clearance:.009,maxShift:.015}),/no bounded/);
 assert.throws(()=>attachButterflyWingRoots(base,{groups:['missing']}),/expected one membrane/);
 assert.throws(()=>attachButterflyWingRoots({...base,objects:base.objects.filter(o=>o!==thorax)}),/one selected thorax/);
});
test('translation equivariance for shared local butterfly origin offsets',()=>{
 const shift=[3,-7,4.2];
 const os=base.objects.map(o=>o.part==='thorax'||sameGroup(o)?{...o,position:o.position.map((x,j)=>x+shift[j])}:o);
 const a=attachButterflyWingRoots({...base,objects:os},{clearance:.009,maxShift:.035});
 for(let j=0;j<report.length;j++){assert.ok(Math.abs(a.wingAttachment.reports[j].shift-report[j].shift)<eps);}
});
test('projected fore/hind intersections absent at same pose after root translation',()=>{
 const q=butterflyWingOverlapReport(attached.objects,{step:.025});
 for(const v of Object.values(q.sides)){assert.equal(v.interpenetrationSamples,0);assert.ok(v.overlapSamples>400);assert.ok(v.minSampleClearance>.18);}
});
test('immutable geometry across time in candidate and attachment transform exact; renderer receives same camera and light',()=>{
 const a=candidate.frame(4),b=candidate.frame(5);
 const bm=new Map(b.objects.map(o=>[o.id,o]));assert.deepEqual(a.camera,base.camera);assert.deepEqual(a.sun,base.sun);assert.deepEqual(a.environment,base.environment);
 for(const o of a.objects.filter(sameGroup)){assert.equal(o.mesh,bm.get(o.id).mesh);assert.deepEqual(o.position,bm.get(o.id).position);}
});
