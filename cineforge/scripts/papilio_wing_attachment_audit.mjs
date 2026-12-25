/** Exact ray intersection with the procedural thorax triangles at Y,Z of
 * each membrane root. This checks local attachment of the top and bottom
 * root vertices only; it is not a full body-wing collision proof. */
import {film as fixed} from '../examples/research-papilio-refine05-wing.js';
import {film as pose} from '../examples/research-papilio-refine05-wing-hind2-probe.js';
import {butterflyWingOverlapReport} from '../src/butterfly-wings.js';
function rayBoundsX(mesh,y,z){
 const P=mesh.positions,I=mesh.indices,hits=[];
 for(let k=0;k<I.length;k+=3){
  const a=I[k]*3,b=I[k+1]*3,c=I[k+2]*3,dy=P[b+1]-P[a+1],dz=P[b+2]-P[a+2],ey=P[c+1]-P[a+1],ez=P[c+2]-P[a+2],det=dy*ez-dz*ey;
  if(Math.abs(det)<1e-14)continue;
  const uy=y-P[a+1],uz=z-P[a+2],u=(uy*ez-uz*ey)/det,v=(dy*uz-dz*uy)/det;
  if(u<0||v<0||u+v>1)continue;
  hits.push(P[a]+u*(P[b]-P[a])+v*(P[c]-P[a]));
 }
 return hits.sort((a,b)=>a-b);
}
const rows=[];
for(const f of [fixed,pose]){
 const os=f.frame(4).objects,q=os.find(o=>o.id==='papilio-body-thorax').mesh,roots=[];
 for(const o of os.filter(o=>o.part==='wing-membrane')){
  for(const [which,k] of [['top',0],['bottom',1+26*59]]){
   const [x,y,z]=o.mesh.positions.slice(k*3,k*3+3),bounds=rayBoundsX(q,y,z);
   // At these convex thorax slices two intersections define a single
   // interval; if topology differs, never silently assume a convex volume.
   if(bounds.length!==2)throw new Error('thorax slice expected exactly two triangle intersections, got '+bounds.length);
   const clearance=Math.min(x-bounds[0],bounds[1]-x);
   roots.push({id:o.id,which,root:[x,y,z],thoraxBounds:bounds,rootInside:clearance>=0,signedClearance:clearance});
  }
 }
 const wing=os.filter(o=>o.id.startsWith('papilio-wing-'));
 rows.push({film:f.id,roots,overlap:butterflyWingOverlapReport(wing,{step:.025})});
}
const old=pose.frame(4).objects.filter(o=>o.id.startsWith('papilio-wing-')),insets=[.015,.02,.025].map(x=>{
 const b=old.map(o=>o.groupId.endsWith('-hind')?{...o,position:[o.id.includes('-left-')?x:-x,0,0]}:o);
 return {hypotheticalHindInsetX:x,overlap:butterflyWingOverlapReport(b,{step:.025})};
});
console.log(JSON.stringify({method:'X-directed ray intersection at top/bottom membrane root vertices only, thorax triangle mesh; signed distance to X-interval, not Euclidean distance; overlap separate projected samples',rows,hypotheticalInsetsOnlyNotRendered:insets},null,2));
