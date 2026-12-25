/** A separate composition-stage transform of an existing headland silhouette.
 * Bow its sea-facing edge westward in the foreground without moving the
 * lighthouse platform or changing the camera/material/altitude/other objects.
 * Horizontal monotonic map; real transformed positions, recomputed normals. */
import {mesh} from './geometry.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
export function widenCoastalForeground(source,{startZ:begin=0,fullZ:end=20,shift=6.4,westX,eastX}={}){
 if(!source?.positions||!source?.indices||!(end>begin)||!(shift>=0&&Number.isFinite(shift)))throw Error('invalid coastal foreground deformation');
 const p=source.positions,out=new Float32Array(p);
 let lo=Infinity,hi=-Infinity;for(let q=0;q<p.length;q+=3){lo=Math.min(lo,p[q]);hi=Math.max(hi,p[q]);}
 const a=westX??lo,b=eastX??hi;if(!(b>a))throw Error('invalid coastline horizontal extent');
 for(let q=0;q<p.length;q+=3){const x=p[q],z=p[q+2],zWeight=smooth((z-begin)/(end-begin)),xWeight=clamp((b-x)/(b-a),0,1);out[q]=x-shift*zWeight*xWeight;}
 return mesh(out,source.indices);
}
/** Exact planar section of supplied transformed mesh. Signed metric >0 in
 * sea, <0 inside rock. World-space mesh expected, no origin/scale guessing. */
export function createShoreSamplerFromMesh(source,waterY=0){
 if(!source?.positions||!source?.indices||!Number.isFinite(waterY))throw Error('invalid shore section');
 const {positions:p,indices:i}=source,segments=[];
 for(let k=0;k<i.length;k+=3){const ids=[i[k]*3,i[k+1]*3,i[k+2]*3],ys=ids.map(q=>p[q+1]-waterY);if(ys.every(y=>y>0)||ys.every(y=>y<0))continue;
  const pts=[];for(let q=0;q<3;q++){let r=(q+1)%3,a=ids[q],b=ids[r],ya=ys[q],yb=ys[r];if(ya===0)pts.push([p[a],p[a+2]]);else if(ya*yb<0){const t=ya/(ya-yb);pts.push([p[a]+(p[b]-p[a])*t,p[a+2]+(p[b+2]-p[a+2])*t]);}}
  if(pts.length<2)continue;const a=pts[0],b=pts.find(v=>Math.hypot(v[0]-a[0],v[1]-a[1])>1e-10);if(!b)continue;const dx=b[0]-a[0],dz=b[1]-a[1];segments.push([a[0],a[1],b[0],b[1],dx,dz,dx*dx+dz*dz]);
 }
 if(!segments.length)throw Error('mesh does not intersect requested shore plane');
 return (x,z)=>{if(!Number.isFinite(x)||!Number.isFinite(z))throw Error('invalid shore query');let nearest=Infinity,inside=false;
  for(let n=0;n<segments.length;n++){const [ax,az,bx,bz,dx,dz,den]=segments[n];const t=clamp(((x-ax)*dx+(z-az)*dz)/den,0,1),qx=x-ax-t*dx,qz=z-az-t*dz;nearest=Math.min(nearest,qx*qx+qz*qz);if((az>z)!==(bz>z)&&x<ax+(z-az)*(bx-ax)/(bz-az))inside=!inside;}
  return (inside?-1:1)*Math.sqrt(nearest);
 };
}
