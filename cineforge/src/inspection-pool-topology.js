/** Source-only conservative free-camera contact-hole medium witness.
 * No object names/IDs or nominal height classification. Actual pool boundary,
 * real opaque solid spans the hole, real bottom beneath eye, and two distinct
 * unobstructed upward rays to actual pool triangles are all required.
 * Uncertified or dry/solid positions remain inactive. */
import {mat4TRS,mat4TransformPoint} from './math.js';
const sub=(a,b)=>a.map((v,i)=>v-b[i]),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=a=>{const n=Math.hypot(...a);return n>1e-12?a.map(v=>v/n):[0,0,0];},at=(a,d,t)=>a.map((v,i)=>v+d[i]*t);
function boundaryLoops(p,idx){
 const edges=new Map();
 for(let i=0;i<idx.length;i+=3){
  const tri=[idx[i],idx[i+1],idx[i+2]];
  if(!tri.every(x=>Number.isInteger(x)&&x>=0&&x*3+2<p.length)||new Set(tri).size!==3)return null;
  for(let k=0;k<3;k++){
   const a=Math.min(tri[k],tri[(k+1)%3]),b=Math.max(tri[k],tri[(k+1)%3]),key=a+':'+b,x=edges.get(key);
   if(x)x.n++;else edges.set(key,{a,b,n:1});
  }
 }
 const adjacent=new Map(),add=(a,b)=>{if(!adjacent.has(a))adjacent.set(a,[]);adjacent.get(a).push(b);};
 for(const {a,b,n} of edges.values()){if(n>2)return null;if(n===1){add(a,b);add(b,a);}}
 if(!adjacent.size||[...adjacent.values()].some(v=>v.length!==2))return null;
 const visited=new Set(),loops=[];
 for(const start of adjacent.keys()){
  if(visited.has(start))continue;const loop=[];let last=-1,cur=start;
  while(!visited.has(cur)){visited.add(cur);loop.push(cur);const [a,b]=adjacent.get(cur);const next=a===last?b:a;last=cur;cur=next;}
  if(cur!==start||loop.length<3)return null;
  let area=0,minY=Infinity,maxY=-Infinity;
  for(let i=0;i<loop.length;i++){const a=3*loop[i],b=3*loop[(i+1)%loop.length];area+=p[a]*p[b+2]-p[b]*p[a+2];minY=Math.min(minY,p[a+1]);maxY=Math.max(maxY,p[a+1]);}
  if(Math.abs(area)<1e-9)return null;loops.push({loop,area:Math.abs(area)*.5,minY,maxY});
 }
 loops.sort((a,b)=>b.area-a.area);return loops;
}
function inside(p,loop,q){
 let hit=false;
 for(let i=0;i<loop.length;i++){const a=3*loop[i],b=3*loop[(i+1)%loop.length],ax=p[a],az=p[a+2],bx=p[b],bz=p[b+2];if((az>q[2])!==(bz>q[2])&&q[0]<ax+(bx-ax)*(q[2]-az)/(bz-az))hit=!hit;}
 return hit;
}
function rayMesh(p,idx,o,d,maxT,minT){
 // Scalar Moller-Trumbore, actual indexed triangles, no bounding-object
 // proxy as a receiver. Preserve original triangle orientation in witness.
 let best=maxT,found=-1;
 for(let k=0;k<idx.length;k+=3){
  const a=3*idx[k],b=3*idx[k+1],c=3*idx[k+2],ax=p[a],ay=p[a+1],az=p[a+2];
  const e1x=p[b]-ax,e1y=p[b+1]-ay,e1z=p[b+2]-az,e2x=p[c]-ax,e2y=p[c+1]-ay,e2z=p[c+2]-az;
  const px=d[1]*e2z-d[2]*e2y,py=d[2]*e2x-d[0]*e2z,pz=d[0]*e2y-d[1]*e2x,det=e1x*px+e1y*py+e1z*pz;if(Math.abs(det)<1e-12)continue;
  const di=1/det,x=o[0]-ax,y=o[1]-ay,z=o[2]-az,u=(x*px+y*py+z*pz)*di;if(u< -1e-9||u>1+1e-9)continue;
  const qx=y*e1z-z*e1y,qy=z*e1x-x*e1z,qz=x*e1y-y*e1x,v=(d[0]*qx+d[1]*qy+d[2]*qz)*di;if(v< -1e-9||u+v>1+1e-9)continue;
  const t=(e2x*qx+e2y*qy+e2z*qz)*di;if(t>minT&&t<best){best=t;found=k;}
 }
 if(found<0)return null;
 const a=3*idx[found],b=3*idx[found+1],c=3*idx[found+2],gn=norm(cross(sub(p.subarray(b,b+3),p.subarray(a,a+3)),sub(p.subarray(c,c+3),p.subarray(a,a+3))));
 return {t:best,point:at(o,d,best),normal:gn,front:dot(gn,d)<0,triangle:found/3};
}
function boxHit(o,d,lo,hi,maxT){
 let near=0,far=maxT;
 for(let k=0;k<3;k++){if(Math.abs(d[k])<1e-12){if(o[k]<lo[k]||o[k]>hi[k])return false;}else{const a=(lo[k]-o[k])/d[k],b=(hi[k]-o[k])/d[k];near=Math.max(near,Math.min(a,b));far=Math.min(far,Math.max(a,b));if(near>far)return false;}}
 return true;
}
function opaqueScene(frame){
 // Cache transformed geometry only within this proof call. No stale moving
 // meshes across frames; no external BVH or scene IDs.
 const entries=[];
 for(const o of frame.objects??[]){
  if(o?.visible===false||!o?.mesh?.positions?.length||!o.mesh.indices?.length||(o.material?.opacity??1)<.999||
    ['water-clear-pool','water-clear-droplet','water','water-surface-parity','orbital-clouds','atmosphere-shell'].includes(o.material?.kind))continue;
  const scale=typeof o.scale==='number'?Array(3).fill(o.scale):o.scale??[1,1,1];
  if(!scale.every(v=>Number.isFinite(v)&&Math.abs(v)>1e-8))continue;
  const M=mat4TRS(o.position??[0,0,0],o.rotation??[0,0,0],scale),p=o.mesh.positions,lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  // World bounds conservative by actual transformed vertices, lazily
  // materialize full world positions only if a witness intersects bounds.
  const l=[Infinity,Infinity,Infinity],h=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<p.length;i++){const k=i%3;l[k]=Math.min(l[k],p[i]);h[k]=Math.max(h[k],p[i]);}
  for(let mask=0;mask<8;mask++){const q=mat4TransformPoint(M,l.map((v,k)=>(mask&(1<<k))?h[k]:v));for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],q[k]);hi[k]=Math.max(hi[k],q[k]);}}
  entries.push({M,p,idx:o.mesh.indices,lo,hi,world:null});
 }
 return (eye,d,maxT,minT)=>{
  let best=maxT,hit=null;
  for(const entry of entries){
   if(!boxHit(eye,d,entry.lo,entry.hi,best))continue;
   if(!entry.world){entry.world=new Float64Array(entry.p.length);for(let k=0;k<entry.p.length;k+=3)entry.world.set(mat4TransformPoint(entry.M,entry.p.subarray(k,k+3)),k);}
   const h=rayMesh(entry.world,entry.idx,eye,d,best,minT);if(h){best=h.t;hit=h;}
  }
  return hit;
 };
}
// Reusable only inside a geometry snapshot whose actual buffers/transforms
// have been validated by the inspection medium cache. Ordinary callers keep
// the prior fresh exact proof path.
export const prepareFreePoolBoundaryTopology=(poolWorld,poolIndices)=>boundaryLoops(poolWorld,poolIndices);
export function contactHoleAtEye(poolWorld,loops,eye,eps){
 if(!loops||loops.length<2||!inside(poolWorld,loops[0].loop,eye))return null;
 const hole=loops.slice(1).filter(x=>inside(poolWorld,x.loop,eye)).sort((a,b)=>a.area-b.area)[0];
 return hole&&eye[1]<hole.minY-eps?hole:null;
}
export const prepareFreePoolOpaqueWitness=frame=>opaqueScene(frame);
export function freePoolContactWitness(frame,poolWorld,poolIndices,eye,eps,prepared=null){
 const loops=prepared?prepared.loops:boundaryLoops(poolWorld,poolIndices);
 // Real enclosed hole, not merely a missing numeric triangle intersection.
 const hole=contactHoleAtEye(poolWorld,loops,eye,eps);
 if(!hole)return null;
 const rayOpaque=prepared?.rayOpaque??opaqueScene(frame),span=Math.max(2,Math.hypot(...eye)+Math.sqrt(loops[0].area)*3);
 // Real contact solid spans the hole at the actual rim height.
 const up=[0,1,0],down=[0,-1,0],enter=rayOpaque(eye,up,span,eps);
 if(!enter||!enter.front||enter.point[1]>hole.maxY+eps)return null;
 const exit=rayOpaque(at(enter.point,up,eps*4),up,span,eps);
 if(!exit||exit.front||exit.point[1]<hole.minY-eps)return null;
 // Actual front-facing bottom supports a liquid volume (not under the basin).
 const bottom=rayOpaque(eye,down,span,eps);
 if(!bottom||!bottom.front||bottom.normal[1]<=0)return null;
 const rays=[];
 // Deterministic upward directions, not an object/ball-specific ray. Require
 // two separate actual underside water receivers with no opaque obstruction.
 for(const degrees of [35,20,50,65,80,10]){
  const el=degrees*Math.PI/180;
  for(let j=0;j<24;j++){
   const az=2*Math.PI*j/24,d=[Math.cos(el)*Math.cos(az),Math.sin(el),Math.cos(el)*Math.sin(az)];
   if(rays.length&&dot(rays[0].direction,d)>.94)continue;
   const hit=rayMesh(poolWorld,poolIndices,eye,d,span,eps);
   if(!hit||hit.point[1]<=eye[1]+eps)continue;
   const n=hit.normal[1]<0?hit.normal.map(x=>-x):hit.normal;
   if(dot(n,d)<=0)continue;
   if(rayOpaque(eye,d,Math.max(eps,hit.t-eps*4),eps))continue;
   rays.push({direction:d,t:hit.t,point:hit.point,normal:n,triangle:hit.triangle});
   if(rays.length===2)return {surfaceY:Math.min(...rays.map(x=>x.point[1])),normal:rays[0].normal,contactHole:true,waterline:false,
      witness:{exteriorArea:loops[0].area,holeArea:hole.area,holeRim:[hole.minY,hole.maxY],eye:[...eye],solidEnter:enter.point,solidExit:exit.point,bottom:bottom.point,rays}};
  }
 }
 return null;
}
