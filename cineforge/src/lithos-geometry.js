/** Welded, seeded dry-stone ashlar. Real irregular profiles, chipped relief
 * and directional bedding; shared macro silhouette across detail settings. */
import {mesh} from './geometry.js';
import {sculptNoise3} from './multiscale-geometry.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),sig=(v)=>v<0?-1:1,lerp=(a,b,t)=>a+(b-a)*t,smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
function seeded(seed){let n=seed>>>0;return()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);}
function dot(a,b){return a.reduce((s,v,i)=>s+v*b[i],0)}
function unit(a){const l=Math.hypot(...a);return l>1e-10?a.map(v=>v/l):[0,0,1];}
export function createDryStone({size=[1,.4,.7],seed=1,revision='refined',segments=null}={}){
 if(size.length!==3||!size.every(v=>Number.isFinite(v)&&v>0)||!Number.isInteger(seed)||!['baseline','refined'].includes(revision))throw Error('invalid dry-stone options');
 if(segments!==null&&(!Number.isInteger(segments)||segments<4||segments>32))throw Error('invalid dry-stone segments');
 const refined=revision==='refined',n=segments??(refined?22:8),r=seeded(seed),h=size.map(v=>v*.5),min=Math.min(...h),bevel=min*(.25+.23*r()),inner=h.map(v=>v-bevel),skew=(r()-.5)*.24,tilt=(r()-.5)*.13,bend=(r()-.5)*.15;
 const chip=[];for(let i=0;i<5;i++)chip.push({x:(r()-.5)*1.6,y:(r()-.5)*1.35,rx:.12+.30*r(),ry:.10+.27*r(),d:.018+.045*r()});
 const beddingPhase=r()*Math.PI*2,beddingSlope=(r()-.5)*.65;
 const cutAxes=[[r()>.5?1:-1,r()>.5?1:-1,1],[r()>.5?1:-1,r()>.5?1:-1,-1]].map(unit);
 const noise=(p,f,s)=>sculptNoise3(p.map((x,i)=>x*f[i]),seed+s)*2-1;
 const positions=[],indices=[],lookup=new Map();
 function vertex(grid){
  const key=grid.join(',');if(lookup.has(key))return lookup.get(key);
  const u=grid.map(v=>v/n*2-1),q=u.map((v,k)=>v*h[k]),box=q.map((v,k)=>clamp(v,-inner[k],inner[k])),normal=unit(q.map((v,k)=>v-box[k]));
  let p=box.map((v,k)=>v+normal[k]*bevel);
  // Deliberate asymmetry with roughly rectangular supporting faces, but
  // sheared cross-sections and irregular worn edge/corner profile.
  const broad=noise(u,[1.3,1.8,1.4],31),secondary=noise(u,[3.2,2.4,2.5],64);
  const deformation=broad*.050+secondary*.018;
  p=p.map((v,k)=>v+normal[k]*deformation*(k===1?.46:k===0?.73:1));
  p[0]+=h[0]*skew*u[1]*(.58+.42*u[2])+h[0]*.032*noise(u,[1.4,2.2,1.0],75);
  p[1]+=h[1]*tilt*u[0]+h[1]*.050*noise(u,[2.1,1.0,1.6],86);
  p[2]+=h[2]*bend*u[0]*u[1]+h[2]*.08*noise(u,[1.6,1.5,1.2],92);
  for(const a of cutAxes){const excess=Math.max(0,dot(u,a)-1.0);p=p.map((v,k)=>v-a[k]*excess*min*.52);}
  if(refined){
   // Real eroded faces have coarse uneven ridges, bedding ledges and recesses;
   // fine relief fades at hanging edges so shared moss anchors stay attached.
   const faceWeight=Math.max(Math.abs(normal[0])*(1-smooth((Math.max(Math.abs(u[1]),Math.abs(u[2]))-.63)/.32)),Math.abs(normal[1])*(1-smooth((Math.max(Math.abs(u[0]),Math.abs(u[2]))-.63)/.32)),Math.abs(normal[2])*(1-smooth((Math.max(Math.abs(u[0]),Math.abs(u[1]))-.63)/.32)));
   const meso=noise(u,[5.7,4.2,5.1],124)*.020,detail=noise(u,[9.1,8.0,8.9],140)*.0055;
   const strata=(Math.sin((u[1]+beddingSlope*u[0]+.10*noise(u,[2.3,2.1,2.7],166))*12.3+beddingPhase)+.24*Math.sin(u[1]*27+beddingPhase))*.007;
   let recess=0;for(const c of chip){const d=((u[0]-c.x)/c.rx)**2+((u[1]-c.y)/c.ry)**2;if(d<1)recess+=c.d*(1-d)**2;}
   const amt=faceWeight*(meso+detail+strata-recess*.72*Math.abs(normal[2]));p=p.map((v,k)=>v+normal[k]*amt);
  }
  const id=positions.length/3;positions.push(...p);lookup.set(key,id);return id;
 }
 for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
  const u=(axis+1)%3,v=(axis+2)%3,at=(i,j)=>{let a=[0,0,0];a[axis]=sign===1?n:0;a[u]=i;a[v]=j;return vertex(a)};
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){const a=at(i,j),b=at(i+1,j),c=at(i,j+1),d=at(i+1,j+1);if(sign===1)indices.push(a,b,d,a,d,c);else indices.push(a,d,b,a,c,d);}
 }
 return mesh(positions,indices);
}
/** Surface index for actual triangular wall meshes (world-translation only).
 * Query a front (+Z) or top (+Y) ray. Interpolation returns genuine triangle
 * coordinates and smoothed normals, not a projected decal/height guess. */
export function createStoneSurfaceSampler(stones,axis=2){
 if(![1,2].includes(axis))throw Error('surface query axis must be +Y or +Z');
 const axes=axis===2?[0,1]:[0,2];
 const records=stones.map(o=>{
  const p=o.mesh.positions,n=o.mesh.normals,i=o.mesh.indices,t=o.position??[0,0,0],lo=[Infinity,Infinity],hi=[-Infinity,-Infinity],tri=[];
  for(let j=0;j<p.length;j+=3)for(let k=0;k<2;k++){const a=axes[k],v=p[j+a]+t[a];lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v);}
  for(let j=0;j<i.length;j+=3){const ids=[i[j],i[j+1],i[j+2]],q=ids.map(id=>[p[id*3]+t[0],p[id*3+1]+t[1],p[id*3+2]+t[2]]),a=q[0],b=q[1],c=q[2],u=axes[0],v=axes[1],det=(b[u]-a[u])*(c[v]-a[v])-(b[v]-a[v])*(c[u]-a[u]);if(Math.abs(det)<1e-10)continue;
   const normals=ids.map(k=>[n[k*3],n[k*3+1],n[k*3+2]]);if(normals.every(k=>k[axis]<.05))continue;
   tri.push({q,normals,det,minU:Math.min(...q.map(k=>k[u])),maxU:Math.max(...q.map(k=>k[u])),minV:Math.min(...q.map(k=>k[v])),maxV:Math.max(...q.map(k=>k[v]))});}
  return {lo,hi,tri};
 });
 return (x,y)=>{let best=null,max=-Infinity;const u=axes[0],v=axes[1];for(const r of records){if(x<r.lo[0]||x>r.hi[0]||y<r.lo[1]||y>r.hi[1])continue;
  for(const z of r.tri){if(x<z.minU||x>z.maxU||y<z.minV||y>z.maxV)continue;const [a,b,c]=z.q,A=((x-a[u])*(c[v]-a[v])-(y-a[v])*(c[u]-a[u]))/z.det,B=((b[u]-a[u])*(y-a[v])-(b[v]-a[v])*(x-a[u]))/z.det;if(A<-1e-6||B<-1e-6||A+B>1+1e-6)continue;
   const d=a[axis]+A*(b[axis]-a[axis])+B*(c[axis]-a[axis]);if(d<=max)continue;const normal=unit(z.normals[0].map((n,k)=>n*(1-A-B)+z.normals[1][k]*A+z.normals[2][k]*B));if(normal[axis]<.08)continue;const position=[0,0,0];position[u]=x;position[v]=y;position[axis]=d;best={position,normal};max=d;
  }}return best;};
}
