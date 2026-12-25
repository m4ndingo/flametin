// Isolated alternative for the balance cock: a machined continuous outline
// with true central bearing aperture and small perimeter bevel. It preserves
// the existing mounting foot, stud, jewel and balance wheel axes. No external
// assets or procedural texture changes. All coordinates in study units, Y up.
import {mesh} from './geometry.js';
const TAU=Math.PI*2;
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=t=>t*t*(3-2*t);
const hermite=(a,b,da,db,t,l)=>{const t2=t*t,t3=t2*t;return (2*t3-3*t2+1)*a+(t3-2*t2+t)*da*l+(-2*t3+3*t2)*b+(t3-t2)*db*l;};
const arc=(cx,cz,r,a,b,n)=>Array.from({length:n+1},(_,i)=>{const th=lerp(a,b,i/n);return[cx+r*Math.cos(th),cz+r*Math.sin(th)];});
const bossRadius=.31,neckStart=.155,footCenter=1.53,footRadius=.18;
const neckH=Math.sqrt(bossRadius*bossRadius-neckStart*neckStart),neckSlope=-neckStart/neckH,neckEnd=.43;
function halfWidth(s){
 if(s<=neckEnd)return hermite(neckH,.186,neckSlope,0,(s-neckStart)/(neckEnd-neckStart),neckEnd-neckStart);
 if(s<=.95)return lerp(.186,.174,smooth((s-neckEnd)/(.95-neckEnd)));
 return lerp(.174,footRadius,smooth((s-.95)/(footCenter-.95)));
}
function armOffset(s){return .012*Math.sin(Math.PI*(s-neckStart)/(footCenter-neckStart))**2;}
/** Clockwise contour, C1 joins at collar and foot, smooth neck. A slight
 * camber adds machining character without moving foot or pivot. */
export function watchCockOutline({radius=1.25,maxChord=.025}={}){
 if(!Number.isFinite(radius)||radius<=0||!Number.isFinite(maxChord)||maxChord<=.003||maxChord>.12)throw RangeError('watch cock outline');
 const s=radius/1.25,theta=Math.acos(-neckStart/bossRadius);
 const resolution=Math.max(16,Math.ceil(2*theta*bossRadius*s/maxChord)),lineN=Math.max(20,Math.ceil(1.25*(footCenter-neckStart)*s/maxChord)),endN=Math.max(12,Math.ceil(Math.PI*footRadius*s/maxChord));
 const p=arc(0,0,bossRadius,theta,-theta,resolution);
 for(let i=1;i<=lineN;i++){const x=lerp(neckStart,footCenter,i/lineN);p.push([-x,armOffset(x)-halfWidth(x)]);}
 // At lower end theta=-pi/2; travel outer left semicircle to upper end.
 p.push(...arc(-footCenter,0,footRadius,-Math.PI/2,-3*Math.PI/2,endN).slice(1));
 for(let i=lineN-1;i>0;i--){const x=lerp(neckStart,footCenter,i/lineN);p.push([-x,armOffset(x)+halfWidth(x)]);}
 return p.map(([x,z])=>[x*s,z*s]);
}
function insetOutline(points,d){
 return points.map((p,i)=>{
  const a=points[(i+points.length-1)%points.length],b=points[(i+1)%points.length];
  const n=(x,y)=>{const tx=y[0]-x[0],tz=y[1]-x[1],L=Math.hypot(tx,tz);return[tz/L,-tx/L]};
  const u=n(a,p),v=n(p,b),mx=u[0]+v[0],mz=u[1]+v[1],L=Math.hypot(mx,mz),nx=mx/L,nz=mz/L,miter=1/Math.max(.7,nx*u[0]+nz*u[1]);
  return[p[0]+nx*d*miter,p[1]+nz*d*miter];
 });
}
export function createSmoothBalanceCockMesh({radius=1.25,base=1.22,thickness=.15,bevel=.016,maxChord=.025}={}){
 if(![radius,base,thickness,bevel,maxChord].every(Number.isFinite)||radius<=0||thickness<=0||bevel<=0||bevel>=thickness*.4||bevel>=.04*radius/1.25)throw RangeError('watch balance cock');
 const outer=watchCockOutline({radius,maxChord}),innerEdge=insetOutline(outer,bevel),boreRadius=.20*radius/1.25,n=outer.length;
 // Both outlines must advance in the same angular order. The top and
 // bottom annuli then share radial rays; there is no long concave fan.
 for(const row of [outer,innerEdge])for(let j=0;j<n;j++){const a=row[j],b=row[(j+1)%n];if(a[0]*b[1]-a[1]*b[0]>=-1e-12)throw Error('cock outline angular fold');}
 // The top face has true planar interior plus a narrow supporting ring.
 const inner=innerEdge.map(([x,z])=>{const r=Math.hypot(x,z);if(r<=boreRadius+bevel)throw Error('cock bore intersects exterior');return[x*boreRadius/r,z*boreRadius/r];});
 const support=innerEdge.map((p,i)=>{const a=inner[i],l=Math.hypot(p[0]-a[0],p[1]-a[1]);const f=Math.min(.3,bevel*.8/l);return[lerp(p[0],a[0],f),lerp(p[1],a[1],f)];});
 const y0=base,y1=base+thickness;
 const data=[[inner,y0],[support,y0],[innerEdge,y0],[outer,y0+bevel],[outer,y1-bevel],[innerEdge,y1],[support,y1],[inner,y1]],p=[],i=[];
 for(const [row,y] of data)for(const [x,z] of row)p.push(x,y,z);
 for(let j=0;j<data.length;j++)for(let k=0;k<n;k++){
  const a=j*n+k,b=j*n+(k+1)%n,c=((j+1)%data.length)*n+k,d=((j+1)%data.length)*n+(k+1)%n;i.push(a,b,d,a,d,c);
 }
 return mesh(p,i);
}
const cache=new Map();
export function applySmoothWatchBalanceCock(frame,{objectId='h-balance-cock',radius=1.25,base=1.22,thickness=.15,bevel=.016,maxChord=.025}={}){
 let matches=0;const key=JSON.stringify([radius,base,thickness,bevel,maxChord]);
 let m=cache.get(key);if(!m){m=createSmoothBalanceCockMesh({radius,base,thickness,bevel,maxChord});if(cache.size>=24)cache.delete(cache.keys().next().value);cache.set(key,m);}
 const objects=frame.objects.map(o=>{if(o.id!==objectId)return o;matches++;return{...o,mesh:m};});
 if(matches!==1)throw Error('balance cock identity must match exactly one object');
 return {...frame,objects};
}
