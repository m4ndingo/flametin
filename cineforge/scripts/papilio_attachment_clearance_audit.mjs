/** Stationary geometry audit for PAPILIO roots and near-body contacts.
 * Every triangle surface in wing groups is checked against every body
 * surface through a conservative spatial hash broad phase and triangle
 * separating axes. Thorax contacts close to root are intentional; body
 * hair contacts are broken out separately. This does not detect global
 * containment of closed shapes or provide a swept animation collision test.
 */
import {film as current} from '../examples/research-papilio-refine05-raised-combined.js';
import {film as candidate} from '../examples/research-papilio-refine06-attachment.js';
import {membraneRootVertices,thoraxLateralBounds} from '../src/butterfly-wing-attachment.js';
import {butterflyWingOverlapReport} from '../src/butterfly-wings.js';
const eps=1e-8,grid=.06;
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),sub=(a,b)=>a.map((x,i)=>x-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function triangles(o){
 const p=o.mesh.positions,i=o.mesh.indices,pos=o.position??[0,0,0],out=[];
 if(o.rotation?.some(x=>x!==0)||o.scale?.some(x=>x!==1))throw new Error('audit needs translated unit scale geometry '+o.id);
 for(let k=0;k<i.length;k+=3){
  const pts=Array.from(i.subarray(k,k+3),j=>[p[3*j]+pos[0],p[3*j+1]+pos[1],p[3*j+2]+pos[2]]);
  const lo=pts[0].map((x,j)=>Math.min(x,pts[1][j],pts[2][j])),hi=pts[0].map((x,j)=>Math.max(x,pts[1][j],pts[2][j]));
  out.push({pts,lo,hi,o,k:k/3});
 }
 return out;
}
function overlaps(a,b){return a.lo.every((x,j)=>x<=b.hi[j]+eps&&a.hi[j]>=b.lo[j]-eps);}
function intersects(a,b){
 if(!overlaps(a,b))return false;
 const A=a.pts,B=b.pts,E=A.map((p,j)=>sub(A[(j+1)%3],p)),F=B.map((p,j)=>sub(B[(j+1)%3],p));
 const n=cross(E[0],E[1]),m=cross(F[0],F[1]);
 const axes=[n,m,...E.flatMap(e=>F.map(f=>cross(e,f))),...E.map(e=>cross(n,e)),...F.map(f=>cross(m,f))];
 for(const axis of axes){
  let l=Math.hypot(...axis);if(l<1e-14)continue;
  const u=A.map(p=>dot(p,axis)),v=B.map(p=>dot(p,axis));
  if(Math.max(...u)<Math.min(...v)-eps*l||Math.max(...v)<Math.min(...u)-eps*l)return false;
 }
 return true;
}
function cells(t){let result=[];
 for(let x=Math.floor((t.lo[0]-eps)/grid);x<=Math.floor((t.hi[0]+eps)/grid);x++)
 for(let y=Math.floor((t.lo[1]-eps)/grid);y<=Math.floor((t.hi[1]+eps)/grid);y++)
 for(let z=Math.floor((t.lo[2]-eps)/grid);z<=Math.floor((t.hi[2]+eps)/grid);z++)result.push(x+','+y+','+z);
 return result;
}
function audit(film){
 const f=film.frame(4),os=f.objects,body=os.filter(o=>o.id.startsWith('papilio-body-')),wings=os.filter(o=>o.id.startsWith('papilio-wing-'));
 const thorax=body.find(o=>o.part==='thorax'),roots={},contacts={};
 for(const o of wings.filter(o=>o.part==='wing-membrane')){
  const p=membraneRootVertices(o); roots[o.groupId]=p.map(root=>{const bounds=thoraxLateralBounds(thorax,root[1],root[2]);return {root,bounds,signedClearance:Math.min(root[0]-bounds[0],bounds[1]-root[0])};});
 }
 const bodyTriangles=body.flatMap(triangles),idx=new Map();
 for(let i=0;i<bodyTriangles.length;i++)for(const key of cells(bodyTriangles[i])){let bin=idx.get(key);if(!bin){bin=[];idx.set(key,bin);}bin.push(i);}
 let triPairs=0,totalIntersections=0;
 for(const o of wings)for(const t of triangles(o)){
  const nearby=new Set();for(const k of cells(t))for(const j of idx.get(k)??[])nearby.add(j);
  for(const j of nearby){
   const b=bodyTriangles[j];
   if(!overlaps(t,b))continue;triPairs++;
   if(!intersects(t,b))continue;
   totalIntersections++;
   const r=roots[o.groupId].map(x=>x.root),key=o.groupId+' vs '+b.o.part;
   let q=contacts[key];if(!q)q=contacts[key]={wingGroup:o.groupId,bodyPart:b.o.part,trianglePairs:0,maxWingTriangleVertexDistanceFromNearestRoot:0,wingParts:{}};
   q.trianglePairs++;q.wingParts[o.part]=(q.wingParts[o.part]??0)+1;
   let d=Math.max(...t.pts.map(p=>Math.min(...r.map(x=>Math.hypot(...sub(p,x))))));
   q.maxWingTriangleVertexDistanceFromNearestRoot=Math.max(d,q.maxWingTriangleVertexDistanceFromNearestRoot);
  }
 }
 // Exact surface intersection check between separate wings (including all
 // pigment, scales, vein ribbons, and membrane triangles). Ignore pairs
 // within one wing assembly, where layer proximity is by design.
 const wingTriangles=wings.flatMap(triangles),wingIdx=new Map();
 let wingPairTests=0,wingDifferentGroupContacts=0; const wingContactGroups={};
 for(let i=0;i<wingTriangles.length;i++){
  const t=wingTriangles[i],nearby=new Set();const keys=cells(t);
  for(const key of keys)for(const j of wingIdx.get(key)??[])if(wingTriangles[j].o.groupId!==t.o.groupId)nearby.add(j);
  for(const j of nearby){const b=wingTriangles[j];if(!overlaps(t,b))continue;wingPairTests++;if(intersects(t,b)){
    const pair=[t.o.groupId,b.o.groupId].sort().join(' vs ');wingDifferentGroupContacts++;wingContactGroups[pair]=(wingContactGroups[pair]??0)+1;
  }}
  for(const key of keys){let bin=wingIdx.get(key);if(!bin){bin=[];wingIdx.set(key,bin);}bin.push(i);}
 }
 return {wingSurfaceIntersections:{wingPairTests,wingDifferentGroupContacts,wingContactGroups},film:film.id,trianglePairsAfterAabb:triPairs,totalIntersections,roots,wingWingProjectedOverlap:butterflyWingOverlapReport(wings,{step:.025}),contacts:Object.values(contacts).sort((a,b)=>a.wingGroup.localeCompare(b.wingGroup)||a.bodyPart.localeCompare(b.bodyPart)),attachment:f.wingAttachment??null};
}
console.log(JSON.stringify({method:'stationary triangle-pair surface intersection (3D spatial hash grid 0.06, AABB and SAT with coplanar axes), X-section intervals at eight membrane root vertices, sampled projected wing-wing clearance;',limitations:'not swept collision proof, not closed-volume containment proof, triangle vertex distance to root is conservative upper bound for intersected triangle, not exact intersection point; thorax and its setae contact normal at proximal root',baseline:audit(current),candidate:audit(candidate)},null,2));
