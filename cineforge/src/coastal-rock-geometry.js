/** Seeded, closed Atlantic coastal bedrock terrain: actual load-bearing top,
 * discontinuous-looking bedding relief, joints and erosional scarps resolved
 * as a welded surface. No blocks, photographs, decals or external textures. */
import {mesh} from './geometry.js';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)), mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
function hash(a,b,c,seed){let n=Math.imul(a|0,374761393)^Math.imul(b|0,668265263)^Math.imul(c|0,1442695041)^Math.imul(seed|0,1013904223);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;}
function noise(x,z,seed){let a=Math.floor(x),b=Math.floor(z),u=smooth(x-a),v=smooth(z-b);return 2*mix(mix(hash(a,b,0,seed),hash(a+1,b,0,seed),u),mix(hash(a,b+1,0,seed),hash(a+1,b+1,0,seed),u),v)-1;}
const DEFAULT_BOUNDS={min:[1,-4,-18],max:[14,2.4,10]};
const DEFAULT_LIGHTHOUSE={center:[5,2,-5],radius:1.7};
const DEFAULT_MATERIAL={kind:'weathered-rock',color:[.31,.32,.32],roughness:.89,metallic:0,grain:.72};
function config({id='lumen-promontory',seed=810,revision='refined',bounds=DEFAULT_BOUNDS,lighthouse=DEFAULT_LIGHTHOUSE,material=DEFAULT_MATERIAL}={}){
 if(!id||!Number.isInteger(seed)||!['baseline','refined'].includes(revision)||!bounds.min?.every((v,k)=>Number.isFinite(v)&&Number.isFinite(bounds.max[k])&&bounds.max[k]>v)||bounds.min.length!==3||bounds.max.length!==3||!lighthouse.center?.every(Number.isFinite)||lighthouse.center.length!==3||!(lighthouse.radius>0))throw Error('invalid coastal rock options');
 const [x0,y0,z0]=bounds.min,[x1,y1,z1]=bounds.max,[cx,cy,cz]=lighthouse.center;
 if(cy<=y0||cy>y1||cx-lighthouse.radius<x0||cx+lighthouse.radius>x1||cz-lighthouse.radius<z0||cz+lighthouse.radius>z1)throw Error('lighthouse platform outside coastal bounds');
 return {id,seed,revision,bounds,lighthouse,material,x0,y0,z0,x1,y1,z1,cx,cy,cz,rx:x1-x0,rz:z1-z0,nu:48,nv:84};
}
function west(z,c){
 // Fixed macro coastline: deep bays, headlands and partly eroded strata.
 const t=(z-c.z0)/c.rz,n=noise(t*5.6,1.3,c.seed+42),m=noise(t*13.4,.51,c.seed+91);
 return c.x0+c.rx*(.025+.075*(.5+.5*n)+.031*(.5+.5*m));
}
function topX(u,z,c){return mix(west(z,c),c.x1,u);}
function rawHeight(x,z,c){
 const d=Math.hypot(x-c.cx,z-c.cz),guard=c.lighthouse.radius+Math.max(c.rx/c.nu,c.rz/c.nv)*1.6;
 const fade=smooth((d-guard)/1.20),n=noise(x*.30,z*.23,c.seed+3),m=noise(x*.77,z*.58,c.seed+13);
 // Exposed rock shelves dip inland and drop at the sea-facing edges.
 const edgeX=(x-west(z,c))/c.rx,edgeZ=(c.z1-z)/c.rz,land=smooth(Math.min(edgeX*8,edgeZ*7));
 const terraceCoord=edgeX*3.4+edgeZ*.38+.20*noise(x*.40,z*.19,c.seed+91);
 // Large almost-horizontal shelves broken by narrow scarps, as in exposed
 // tilted slaty beds. A low terrace near the sea is washed by waves.
 const shelf=(smooth((terraceCoord-.20)/.13)+smooth((terraceCoord-.57)/.16)+smooth((terraceCoord-.96)/.18))/3;
 const base=c.cy-1.42*(1-shelf)-.16*(1-land)+.20*n+.15*m;
 // Coherent transverse splitting and slaty chips. Keep all high frequency
 // deformation away from the support and silhouette boundary of both variants.
 const ref=c.revision==='refined',edgeFade=smooth(Math.min(edgeX*18,edgeZ*19,(c.x1-x)/c.rx*18,(z-c.z0)/c.rz*18));
 const fault=(x*.78+z*.22+.26*noise(x*.36,z*.3,c.seed+81));
 const q=fault-Math.floor(fault),groove=Math.max(0,1-Math.abs(q-.15)/.115);
 const bed=noise(x*.95,z*.45,c.seed+144),small=noise(x*3.1,z*1.7,c.seed+63);
 const erosion=(ref?.20*bed+.10*small-.18*groove:0)*edgeFade;
 const inland=smooth(((x-west(z,c))/(c.x1-west(z,c))-.89)/.11)*smooth((edgeZ-.15)/.1);
 return clamp(mix(mix(c.cy,base+erosion,fade),c.y1,inland),c.y0+.80,c.y1);
}
function surface(c,u,v){const z=mix(c.z0,c.z1,v),x=topX(u,z,c);return [x,rawHeight(x,z,c),z];}
/** Exact piecewise-planar height on emitted top mesh; null outside shore. */
export function coastalRockHeight(x,z,options={}){
 const c=config(options);if(!Number.isFinite(x)||!Number.isFinite(z)||z<c.z0||z>c.z1)return null;
 const j=clamp(Math.floor((z-c.z0)/c.rz*c.nv),0,c.nv-1),zA=mix(c.z0,c.z1,j/c.nv),zB=mix(c.z0,c.z1,(j+1)/c.nv),v=(z-zA)/(zB-zA);
 const wa=west(zA,c),wb=west(zB,c),w=mix(wa,wb,v);
 if(x<w||x>c.x1)return null;
 const k=clamp(Math.floor((x-w)/(c.x1-w)*c.nu),0,c.nu-1);
 const a=surface(c,k/c.nu,j/c.nv),b=surface(c,(k+1)/c.nu,j/c.nv),d=surface(c,(k+1)/c.nu,(j+1)/c.nv),e=surface(c,k/c.nu,(j+1)/c.nv);
 const diag=mix(a[0],d[0],v);
 if(x>=diag){let wB=(x-diag)/(b[0]-a[0]);return a[1]*(1-v-wB)+b[1]*wB+d[1]*v;}
 let wD=(x-mix(a[0],e[0],v))/(d[0]-e[0]);return a[1]*(1-v)+d[1]*wD+e[1]*(v-wD);
}
function perimeter(c){
 const ring=[];for(let k=0;k<c.nu;k++)ring.push([k,0]);for(let j=0;j<c.nv;j++)ring.push([c.nu,j]);for(let k=c.nu;k>0;k--)ring.push([k,c.nv]);for(let j=c.nv;j>0;j--)ring.push([0,j]);return ring;
}
function relief(t,x,z,c){
 // Irregular inclined sedimentary bed interfaces; sharp retreat at real
 // groove and shelf levels. Each ridge has its own thickness, not a sine.
 const slope=.11*noise(x*.16,z*.2,c.seed+909)+.12*((z-c.z0)/c.rz-.5);
 const y=t+slope;let p=0;
 for(let k=1;k<14;k++){
  const center=k/14+(hash(k,4,0,c.seed)-.5)*.032;
  const half=.014+.013*hash(k,5,0,c.seed),q=(y-center)/half;
  if(Math.abs(q)<1)p+=(-.58*(1-Math.abs(q))+.18*(q>.2?1-Math.abs((q-.2)/.8):0))*(.5+.5*hash(k,7,0,c.seed));
 }
 // Long joint discontinuities, thin fractured fins and occasional large chip.
 const a=x*.65+z*.72+.3*noise(x*.55,z*.28,c.seed+288),frac=a-Math.floor(a);
 const joint=-.25*Math.max(0,1-Math.abs(frac-.26)/.095);
 const chips=.20*noise(x*1.7+t*.71,z*1.25+t*.32,c.seed+311)+.10*noise(x*4.6,z*2.7+t*1.2,c.seed+718);
 return (p+joint+chips)*smooth(t*8)*smooth((1-t)*8);
}
/** Returns a single closed physical rock mass. `baseline` and `refined`
 * preserve the exact topology, coastline envelope, platform and material.
 * The refined variant changes only true geometric relief. */
export function createCoastalRock(options={}){
 const c=config(options),P=[],I=[],idx=(k,j)=>j*(c.nu+1)+k,add=p=>{const i=P.length/3;P.push(...p);return i;};
 for(let j=0;j<=c.nv;j++)for(let k=0;k<=c.nu;k++)add(surface(c,k/c.nu,j/c.nv));
 for(let j=0;j<c.nv;j++)for(let k=0;k<c.nu;k++){const a=idx(k,j),b=idx(k+1,j),d=idx(k+1,j+1),e=idx(k,j+1);I.push(a,d,b,a,e,d);}
 const outline=perimeter(c),ring=outline.map(([k,j])=>idx(k,j)),levels=56,L=ring.length;
 let prev=ring;
 for(let layer=1;layer<=levels;layer++){
  const t=layer/levels,next=[];
  for(let n=0;n<L;n++){
   const [k,j]=outline[n],p=ring[n]*3,x=P[p],y=P[p+1],z=P[p+2],u=k/c.nu,v=j/c.nv;
   const pot=relief(t,x,z,c)*(c.revision==='refined'?1:.12);
   // Basal spread gives a load-bearing cliff, leaning out toward ocean.
   // Retreat behind the nominal cliff at individual bedding fractures.
   const tilt=t*.36+.17*t*t+pot*.45;
   const seaX=k===0?-1: k===c.nu?1:0, front=j===c.nv?1:j===0?-1:0;
   let xx=clamp(x+seaX*tilt,c.x0,c.x1),zz=clamp(z+front*tilt,c.z0,c.z1);
   // Outer rectangular boundaries recede inward, so erosion grooves there
   // remain visible even when the undisturbed support touches module bounds.
   if(k===c.nu)xx=c.x1-Math.max(0,-pot*.45);
   if(j===0)zz=c.z0+Math.max(0,-pot*.45);
   if(j===c.nv)zz=c.z1-Math.max(0,-pot*.45);
   next.push(add([xx,mix(y,c.y0,t),zz]));
  }
  for(let n=0;n<L;n++){const q=(n+1)%L,a=prev[n],b=prev[q],d=next[q],e=next[n];I.push(a,b,d,a,d,e);}
  prev=next;
 }
 const foot=add([(c.x0+c.x1)/2,c.y0,(c.z0+c.z1)/2]);for(let n=0;n<L;n++)I.push(prev[n],prev[(n+1)%L],foot);
 return [{id:c.id+'-bedrock',groupId:c.id,category:'coastal-rock',part:'stratified-cliff-and-platform',mesh:mesh(P,I),material:c.material,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true}];
}
/** Signed distance to the actual triangulated rock/water intersection at a
 * horizontal plane. Positive outside (sea), negative inside rock footprint.
 * Precompute once per coastal geometry, then call sampler for foam vertices. */
export function createCoastalShoreSampler(options={},waterY=0){
 if(!Number.isFinite(waterY))throw Error('invalid water surface elevation');
 const {positions:p,indices:i}=createCoastalRock(options)[0].mesh,segments=[];
 for(let k=0;k<i.length;k+=3){
  const vertices=[i[k]*3,i[k+1]*3,i[k+2]*3],ys=vertices.map(q=>p[q+1]-waterY);
  if(ys.every(y=>y>0)||ys.every(y=>y<0))continue;
  const pts=[];
  for(let q=0;q<3;q++){const r=(q+1)%3,a=vertices[q],b=vertices[r],ya=ys[q],yb=ys[r];
   if(ya===0){pts.push([p[a],p[a+2]]);continue;}
   if(ya*yb<0){const t=ya/(ya-yb);pts.push([mix(p[a],p[b],t),mix(p[a+2],p[b+2],t)]);}
  }
  if(pts.length<2)continue;
  const a=pts[0],b=pts.find(v=>Math.hypot(v[0]-a[0],v[1]-a[1])>1e-10);if(!b)continue;
  const dx=b[0]-a[0],dz=b[1]-a[1];segments.push([a[0],a[1],b[0],b[1],dx,dz,dx*dx+dz*dz]);
 }
 return (x,z)=>{
  if(!Number.isFinite(x)||!Number.isFinite(z))throw Error('invalid shore query');
  let nearest=Infinity,inside=false;
  for(const [ax,az,bx,bz,dx,dz,len] of segments){
   const t=clamp(((x-ax)*dx+(z-az)*dz)/len,0,1),qx=x-ax-t*dx,qz=z-az-t*dz;
   nearest=Math.min(nearest,qx*qx+qz*qz);
   if((az>z)!==(bz>z)&&x<ax+(z-az)*(bx-ax)/(bz-az))inside=!inside;
  }
  return (inside?-1:1)*Math.sqrt(nearest);
 };
}
const shoreCache=new Map();
export function coastalShoreDistance(x,z,options={},waterY=0){
 const c=config(options),key=JSON.stringify([c.seed,c.revision,c.bounds,c.lighthouse,waterY]);
 let sampler=shoreCache.get(key);
 if(!sampler){sampler=createCoastalShoreSampler(options,waterY);if(shoreCache.size>=8)shoreCache.delete(shoreCache.keys().next().value);shoreCache.set(key,sampler);}
 return sampler(x,z);
}
