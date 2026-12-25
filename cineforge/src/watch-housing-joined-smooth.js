/** Optional shape-preserving smooth inner contour of the joined train plate.
 * Same 37 original inner control points, circular far rim, six bores and
 * y-levels. No control-point displacement, material, camera or other mesh
 * changed except the edge chamfer .025→.022 to avoid a tight-curve offset loop. PCHIP differentiable monotone cubic geometry (not normal tricks).
 */
import {createJoinedWatchHousing,contouredMechanicalPlate} from './watch-housing-joined.js';
import {WATCH_BRIDGES} from './watch-housing.js';
const controls=[[-3.95,-.90],[-3.77,-.32],[-3.45,-.08],[-3.15,-.03],[-2.90,-.20],[-2.65,-.79],[-2.34,-1.16],[-2.10,-1.26],[-1.95,-.36],[-1.88,.27],[-1.60,.53],[-1.34,.40],[-1.25,-.14],[-1.10,-1.01],[-.81,-.95],[-.58,-.52],[-.28,-.35],[-.14,.28],[.245,.53],[.58,.27],[.71,-.51],[.95,-.91],[1.23,-.81],[1.48,-.52],[1.60,-.36],[1.66,.15],[1.70,.43],[1.955,.55],[2.20,.43],[2.25,.15],[2.30,-.32],[2.49,-.55],[2.67,-.51],[2.92,-.35],[3.3,-.03],[3.68,-.10],[3.95,-.90]];
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
/** Monotone cubic Hermite interpolation for strictly increasing X points.
 * Endpoint and harmonic-mean interior slopes preserve interval shape and
 * avoid overshooting local extrema. Returned polyline includes every input
 * point and recursively bounds segment chord length. */
export function sampleMonotoneContour(points,{maxStep=.04,maxDeviation=.0007}={}){
 if(!Array.isArray(points)||points.length<2||!points.every((p,i)=>p.length===2&&p.every(Number.isFinite)&&(!i||p[0]>points[i-1][0]))||!(maxStep>0&&maxDeviation>0))throw Error('invalid monotone contour');
 const h=points.slice(1).map((p,i)=>p[0]-points[i][0]),d=points.slice(1).map((p,i)=>(p[1]-points[i][1])/h[i]),m=new Array(points.length).fill(0);
 const edge=(h0,h1,d0,d1)=>{let v=((2*h0+h1)*d0-h0*d1)/(h0+h1);if(Math.sign(v)!==Math.sign(d0))v=0;else if(Math.sign(d0)!==Math.sign(d1)&&Math.abs(v)>3*Math.abs(d0))v=3*d0;return v;};
 if(d.length===1){m[0]=m[1]=d[0];}else{m[0]=edge(h[0],h[1],d[0],d[1]);m[m.length-1]=edge(h.at(-1),h.at(-2),d.at(-1),d.at(-2));for(let i=1;i<m.length-1;i++){if(!d[i-1]||!d[i]||Math.sign(d[i-1])!==Math.sign(d[i]))continue;const w1=2*h[i]+h[i-1],w2=h[i]+2*h[i-1];m[i]=(w1+w2)/(w1/d[i-1]+w2/d[i]);}}
 const out=[points[0]];
 for(let k=0;k<points.length-1;k++){
  const a=points[k],b=points[k+1],evalAt=t=>{if(t===0)return a;if(t===1)return b;const t2=t*t,t3=t2*t,z=(2*t3-3*t2+1)*a[1]+(t3-2*t2+t)*h[k]*m[k]+(-2*t3+3*t2)*b[1]+(t3-t2)*h[k]*m[k+1];return[a[0]+h[k]*t,z];};
  function split(t0,t1,p0,p1,depth){const t=(t0+t1)/2,c=evalAt(t),mid=[(p0[0]+p1[0])/2,(p0[1]+p1[1])/2];if(depth<16&&(distance(p0,p1)>maxStep||distance(c,mid)>maxDeviation)){split(t0,t,p0,c,depth+1);split(t,t1,c,p1,depth+1);}else out.push(p1);}
  split(0,1,a,b,0);
 }
 return out;
}
export function joinedSmoothOutline(){const rimR=Math.hypot(3.95,.90),a=Math.atan2(-.9,-3.95),b=Math.atan2(-.9,3.95),out=[];for(let i=0;i<=96;i++){const t=a+(b-a)*i/96;out.push([rimR*Math.cos(t),rimR*Math.sin(t)]);}const inner=sampleMonotoneContour(controls);return [...out,...inner.slice(1,-1).reverse()];}
let cache;
export function createJoinedWatchHousingSmooth(options={}){const base=createJoinedWatchHousing(options);const geometry=cache??(cache=contouredMechanicalPlate({outline:joinedSmoothOutline(),bores:WATCH_BRIDGES.flatMap(b=>[{center:b.pivot,radius:.20},{center:b.foot,radius:.108}]),bevel:.022,segments:48}));return base.map(o=>o.part==='six-bore-scalloped-plate'?{...o,mesh:geometry}:o);}
export const JOINED_SMOOTH_CONTROL_POINTS=Object.freeze(controls.map(p=>Object.freeze([...p])));
