import test from 'node:test';
import assert from 'node:assert/strict';
import {film as current} from '../examples/research-papilio-active.js';
import {film as tapered} from '../examples/research-papilio-refine05-wing.js';
import {film as taperPose} from '../examples/research-papilio-refine05-wing-hind2-probe.js';
import {film as candidate} from '../examples/research-papilio-refine05-body.js';
import {createButterflyBody} from '../src/butterfly-body.js';
import {applyButterflyFaceRefinement} from '../src/butterfly-body-face-v2.js';
import {applyButterflyAnatomyDetail} from '../src/butterfly-anatomy-v3.js';
const eps=1e-6;
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),sub=(a,b)=>a.map((x,i)=>x-b[i]),add=(a,b)=>a.map((x,i)=>x+b[i]),mul=(a,s)=>a.map(x=>x*s),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function audit(m){const {positions:p,normals:n,indices:i}=m,e=new Map();let volume=0,minArea=Infinity,back=0;
 for(let j=0;j<i.length;j+=3){const [a,b,c]=i.subarray(j,j+3),x=p.subarray(a*3,a*3+3),y=p.subarray(b*3,b*3+3),z=p.subarray(c*3,c*3+3),nn=cross(sub(y,x),sub(z,x));
  minArea=Math.min(minArea,Math.hypot(...nn)/2);volume+=dot(x,cross(y,z))/6;
  for(let k=0;k<3;k++){const a=i[j+k],b=i[j+(k+1)%3],h=Math.min(a,b)+':'+Math.max(a,b),q=e.get(h)||[0,0];q[0]++;q[1]+=a<b?1:-1;e.set(h,q);}
  for(const k of [a,b,c])if(dot(nn,n.subarray(k*3,k*3+3))< -1e-13)back++;
 }
 return {volume,minArea,back,badEdges:[...e.values()].filter(q=>q[0]!==2||q[1]!==0).length};
}
const base=current.frame(4),p=applyButterflyAnatomyDetail(base),changed=p.objects.filter((o,i)=>o!==base.objects[i]);
test('opt-in anatomy only replaces two eyes and 30 leg meshes, preserving exact material references, support contacts, transforms and scene parameters',()=>{
 assert.equal(changed.length,32);
 assert.equal(p.objects.length,base.objects.length);assert.equal(p.articulation.length,6);
 for(let i=0;i<base.objects.length;i++){const a=base.objects[i],b=p.objects[i];assert.equal(a.id,b.id);assert.equal(a.material,b.material);assert.equal(a.contact,b.contact);assert.equal(a.position,b.position);assert.equal(a.rotation,b.rotation);assert.equal(a.scale,b.scale);assert.equal(a.castShadow,b.castShadow);if(a!==b)assert.ok(a.leg||a.part==='eye-left'||a.part==='eye-right');}
 const f=candidate.frame(4);assert.deepEqual(f.camera,base.camera);assert.deepEqual(f.sun,base.sun);assert.deepEqual(f.environment,base.environment);
 assert.equal(applyButterflyAnatomyDetail(base,{eyes:false,legs:false}),base);
 assert.equal(applyButterflyAnatomyDetail(base).objects,p.objects);
 assert.equal(applyButterflyAnatomyDetail(base,{eyes:true,legs:false}).objects.filter((o,i)=>o!==base.objects[i]).length,2);
 assert.equal(applyButterflyAnatomyDetail(base,{eyes:false,legs:true}).objects.filter((o,i)=>o!==base.objects[i]).length,30);
});
test('all replacement eye/leg geometry closed, outward, nondegenerate, with no folded normal corners',()=>{
 for(const o of changed){const q=audit(o.mesh);assert.ok(q.volume>0,o.part+JSON.stringify(q));assert.ok(q.minArea>1e-13,o.part+JSON.stringify(q));assert.equal(q.badEdges,0,o.part+JSON.stringify(q));assert.equal(q.back,0,o.part+JSON.stringify(q));}
});
test('all six feet preserve exact vertex contact and no lower vertex, with distinct front knee Z advance and robust bounds',()=>{
 for(const leg of p.articulation){
  const o=p.objects.find(o=>o.leg===leg.leg&&o.part.endsWith('-foot')),old=base.objects.find(x=>x.id===o.id);
  let min=Infinity,near=false;const q=o.mesh.positions;for(let i=0;i<q.length;i+=3){min=Math.min(min,q[i+1]);if(Math.hypot(q[i]-o.contact[0],q[i+1]-o.contact[1],q[i+2]-o.contact[2])<eps)near=true;}
  assert.ok(near,leg.leg);assert.ok(min>=o.contact[1]-eps,leg.leg);assert.equal(o.contact,old.contact);
  assert.deepEqual(leg.root,Array.from(base.objects.find(a=>a.leg===leg.leg&&a.part.endsWith('-femur')).mesh.positions.subarray(0,3)));
  if(leg.leg.endsWith('front'))assert.ok(leg.knee[2]<-.70);
  assert.ok(leg.knee[1]>leg.ankle[1]&&leg.ankle[1]>leg.foot[1]);
 }
 const b=applyButterflyFaceRefinement(createButterflyBody({id:'reusable-other',revision:'refined',footHeight:(x,z)=>-.64+.035*x-.015*z})),c=applyButterflyAnatomyDetail(b);
 assert.equal(c.articulation.length,6);
 for(const o of c.objects.filter(o=>o.part.endsWith('-foot'))){const pos=o.mesh.positions;let near=false;for(let i=0;i<pos.length;i+=3){assert.ok(pos[i+1]>=o.contact[1]-eps);if(Math.hypot(pos[i]-o.contact[0],pos[i+1]-o.contact[1],pos[i+2]-o.contact[2])<eps)near=true;}assert.ok(near);}
});
// Closest point on triangle using the barycentric Voronoi regions.
// Audit conservative path envelopes against finite wing triangles in the
// local region, including all pigment/scale/vein meshes; NOT a swept motion collision test.
function pointTri2(p,a,b,c){
 const ab=sub(b,a),ac=sub(c,a),ap=sub(p,a),d1=dot(ab,ap),d2=dot(ac,ap);
 if(d1<=0&&d2<=0)return dot(ap,ap);
 const bp=sub(p,b),d3=dot(ab,bp),d4=dot(ac,bp);
 if(d3>=0&&d4<=d3)return dot(bp,bp);
 const vc=d1*d4-d3*d2;
 if(vc<=0&&d1>=0&&d3<=0){const v=d1/(d1-d3),d=sub(p,add(a,mul(ab,v)));return dot(d,d);}
 const cp=sub(p,c),d5=dot(ab,cp),d6=dot(ac,cp);
 if(d6>=0&&d5<=d6)return dot(cp,cp);
 const vb=d5*d2-d1*d6;
 if(vb<=0&&d2>=0&&d6<=0){const w=d2/(d2-d6),d=sub(p,add(a,mul(ac,w)));return dot(d,d);}
 const va=d3*d6-d5*d4;
 if(va<=0&&(d4-d3)>=0&&(d5-d6)>=0){const w=(d4-d3)/((d4-d3)+(d5-d6)),d=sub(p,add(b,mul(sub(c,b),w)));return dot(d,d);}
 const n=cross(ab,ac),q=dot(n,ap);return q*q/Math.max(1e-28,dot(n,n));
}
function auditWingClearance(frame,articulated){
 const tris=[];
 for(const o of frame.objects.filter(o=>o.id.startsWith('papilio-wing-'))){const m=o.mesh;
  for(let i=0;i<m.indices.length;i+=3){const ts=Array.from(m.indices.subarray(i,i+3),k=>Array.from(m.positions.subarray(k*3,k*3+3)));
   if([0,1,2].some(d=>Math.min(...ts.map(v=>v[d]))>[.72,.1,.86][d]||Math.max(...ts.map(v=>v[d]))<[-.72,-.8,-1][d]))continue;
   tris.push(ts);
  }
 }
 assert.ok(tris.length>0);
 let minClearance=Infinity,worst=null;
 for(const leg of articulated.articulation)for(const [part,path] of Object.entries(leg.paths))for(let i=0;i<path.length;i++){
  const pt=path[i],r=leg.radii[part][i]+(part==='foot'?.020:.028); // generous hair margin
  let d=Infinity;
  for(const ts of tris){const x=pointTri2(pt,...ts);if(x<d)d=x;}
  const clear=Math.sqrt(d)-r;if(clear<minClearance){minClearance=clear;worst=[leg.leg,part,i,pt,r];}
 }
 return {localWingTriangles:tris.length,conservativeSampleClearance:minClearance,worst};
}
function verifyClearance(frame){const q=auditWingClearance(frame,applyButterflyAnatomyDetail(frame));console.log(JSON.stringify(q));assert.ok(q.conservativeSampleClearance>.002,JSON.stringify(q));}
test('stationary leg tube and conservative setae envelopes maintain clearance against wing triangles at fixed production pose',()=>verifyClearance(base));
test('combined tapered wings and anatomical leg tube envelopes maintain positive sampled clearance at the same pose',()=>verifyClearance(tapered.frame(4)));
test('distinct static leg path envelopes avoid one another; intended femur-knee-shin contacts within a leg remain',()=>{
 let min=Infinity,pair=null;
 for(let a=0;a<p.articulation.length;a++)for(let b=a+1;b<p.articulation.length;b++){
  const A=p.articulation[a],B=p.articulation[b];
  for(const [pa,x] of Object.entries(A.paths))for(const [pb,y] of Object.entries(B.paths))
   for(let j=0;j<x.length;j++)for(let k=0;k<y.length;k++){
    const qa=A.radii[pa][j]+(pa==='foot'?.020:.028),qb=B.radii[pb][k]+(pb==='foot'?.020:.028);
    const q=Math.hypot(...sub(x[j],y[k]))-qa-qb;
    if(q<min){min=q;pair=[A.leg,B.leg,pa,pb,j,k];}
   }
 }
 console.log(JSON.stringify({interLegSampleClearance:min,pair}));assert.ok(min>.002,JSON.stringify({min,pair}));
});
test('separate fore .90/hind .12/pitch -.08 tapered pose also retains stationary anatomical leg clearance',()=>verifyClearance(taperPose.frame(4)));
test('static replacement meshes reused across fresh wrapper arrays/times without changing immutable geometry',()=>{
 const a=candidate.frame(4),b=candidate.frame(5);
 const old=new Map(a.objects.map(o=>[o.id,o]));
 for(const o of b.objects.filter(o=>o.leg||o.part==='eye-left'||o.part==='eye-right'))assert.equal(o.mesh,old.get(o.id).mesh,o.id);
});
