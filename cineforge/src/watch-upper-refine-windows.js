/** A genuinely milled nonconvex plate with arbitrary circular and elliptical
 * through-apertures, generalized from CineForge's joined housing triangulation.
 * Each window has its own real chamfer offset along the ellipse normal. No
 * masking, textures, or disconnected plates. Local Y is extrusion direction.
 */
import {mesh} from './geometry.js';
import {WATCH_BRIDGES} from './watch-housing.js';
import {sampleMonotoneContour,JOINED_SMOOTH_CONTROL_POINTS} from './watch-housing-joined-smooth.js';
const TAU=Math.PI*2,E=1e-10;
const orient=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const length=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const same=(a,b)=>length(a,b)<1e-8;
const area=ring=>ring.reduce((s,p,i)=>{const q=ring[(i+1)%ring.length];return s+p[0]*q[1]-p[1]*q[0];},0)/2;
function inside(p,ring){let hit=false;for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;}
const on=(a,b,p)=>Math.abs(orient(a,b,p))<E&&p[0]>=Math.min(a[0],b[0])-E&&p[0]<=Math.max(a[0],b[0])+E&&p[1]>=Math.min(a[1],b[1])-E&&p[1]<=Math.max(a[1],b[1])+E;
function intersects(a,b,c,d){
 // Only true internal crossings/overlaps. Shared endpoints are legal for
 // polygon bridges or candidate ears, but a collinear overlap beyond the
 // shared endpoints is not.
 const ab0=orient(a,b,c),ab1=orient(a,b,d),cd0=orient(c,d,a),cd1=orient(c,d,b);
 if(((ab0>E&&ab1< -E)||(ab0< -E&&ab1>E))&&((cd0>E&&cd1< -E)||(cd0< -E&&cd1>E)))return true;
 if(on(a,b,c)&&!same(c,a)&&!same(c,b))return true;if(on(a,b,d)&&!same(d,a)&&!same(d,b))return true;if(on(c,d,a)&&!same(a,c)&&!same(a,d))return true;if(on(c,d,b)&&!same(b,c)&&!same(b,d))return true;
 return false;
}
function visible(a,b,rings){for(const r of rings)for(let k=0;k<r.length;k++)if(intersects(a,b,r[k],r[(k+1)%r.length]))return false;return true;}
function triangulate(outer,holes){
 // Outer CCW and holes CW. Connect each hole to a visible contour vertex
 // using a doubled zero-area bridge; ear clipping works on that weakly
 // simple contour. The bridges are internal edges, not cuts in final mesh.
 if(area(outer)<=0||holes.some(h=>area(h)>=0))throw Error('wrong contour winding');
 for(const h of holes)if(h.some(p=>!inside(p,outer))||h.some((p,i)=>outer.some((q,j)=>intersects(p,h[(i+1)%h.length],q,outer[(j+1)%outer.length]))))throw Error('bore '+holes.indexOf(h)+' intersects outer contour');
 for(let i=0;i<holes.length;i++)for(let j=i+1;j<holes.length;j++){const h=holes[i],g=holes[j];if(h.some(p=>inside(p,g))||g.some(p=>inside(p,h))||h.some((p,k)=>g.some((q,l)=>{const a=h[(k+1)%h.length],b=g[(l+1)%g.length];return intersects(p,a,q,b)||on(p,a,q)||on(p,a,b)||on(q,b,p)||on(q,b,a);})))throw Error('bore intersects another bore');}
 let poly=outer.slice();const order=holes.map(h=>({h,index:h.reduce((a,p,i)=>p[0]>h[a][0]?i:a,0)})).sort((a,b)=>b.h[b.index][0]-a.h[a.index][0]);
 for(const {h,index} of order){const p=h[index],candidates=poly.map((q,i)=>({q,i,d:length(p,q)})).sort((a,b)=>a.d-b.d);let best=null;for(const c of candidates){if(c.d<1e-7||!visible(p,c.q,[poly,...holes]))continue;const mid=[(p[0]+c.q[0])/2,(p[1]+c.q[1])/2];if(!inside(mid,outer)||holes.some(h=>inside(mid,h)))continue;best=c;break;}if(!best)throw Error('no visible hole bridge');const chain=[...h.slice(index),...h.slice(0,index),p,best.q];poly.splice(best.i+1,0,...chain);}
 const triangles=[];let cursor=0,stalled=0;
 while(poly.length>3){const n=poly.length,i=cursor%n,a=poly[(i+n-1)%n],b=poly[i],c=poly[(i+1)%n];let ear=orient(a,b,c)>E;
  if(ear){for(let j=0;j<n;j++){const p=poly[j];if(same(p,a)||same(p,b)||same(p,c))continue;const x=orient(a,b,p),y=orient(b,c,p),z=orient(c,a,p);if(x>E&&y>E&&z>E || x>E&&y>E&&Math.abs(z)<=E){ear=false;break;}}}
  if(ear){for(let j=0;j<n;j++){const p=poly[j],q=poly[(j+1)%n];if(intersects(a,c,p,q)){ear=false;break;}}}
  if(ear){triangles.push([a,b,c]);poly.splice(i,1);cursor=Math.max(0,i-1);stalled=0;}else{cursor=(i+1)%n;stalled++;if(stalled>n)throw Error('concave plate triangulation stalled '+n);}
 }
 if(poly.length!==3||orient(...poly)<=E)throw Error('degenerate last ear');triangles.push(poly);const expected=area(outer)+holes.reduce((s,h)=>s+area(h),0),a=triangles.reduce((s,t)=>s+orient(...t)/2,0);if(Math.abs(a-expected)>1e-7*Math.max(1,expected))throw Error('plate triangulation area mismatch');return triangles;
}
function offsetCCW(poly,bevel){return poly.map((p,i)=>{const a=poly[(i+poly.length-1)%poly.length],b=poly[(i+1)%poly.length],u=[p[0]-a[0],p[1]-a[1]],v=[b[0]-p[0],b[1]-p[1]],du=Math.hypot(...u),dv=Math.hypot(...v),n=[-u[1]/du,u[0]/du],m=[-v[1]/dv,v[0]/dv],d=1+n[0]*m[0]+n[1]*m[1],k=bevel/Math.max(.35,d);return[p[0]+k*(n[0]+m[0]),p[1]+k*(n[1]+m[1])];});}
/** Closed non-star-shaped mechanical plate: triangulate full contour and
 * explicit circular/elliptical bore rings, not visual dark holes. Outer-edge and bore
 * chamfers loft to original sidewall ring. */
export function contouredWindowPlate({outline,bores,y0=1.05,y1=1.28,bevel=.025,segments=40}={}){
 if(!Array.isArray(outline)||outline.length<3||!outline.every((p,i)=>p.length===2&&p.every(Number.isFinite)&&!same(p,outline[(i+1)%outline.length]))||![y0,y1,bevel].every(Number.isFinite)||!Array.isArray(bores)||!bores.length||!(y1>y0)||!(bevel>=0&&bevel<(y1-y0)/2)||!Number.isInteger(segments)||segments<12)throw Error('invalid contoured plate');
 const local=bores.map(b=>{const radii=b.radii??[b.radius,b.radius],rx=radii[0],rz=radii[1],c=b.center,theta=b.angle??0;
 if(!(rx>0&&rz>0&&Number.isFinite(theta))||c?.length!==2||!c.every(Number.isFinite))throw Error('invalid elliptical bore');
 const bb=Math.min(bevel,Math.min(rx,rz)*.2),C=Math.cos(theta),S=Math.sin(theta),rot=(x,z)=>[c[0]+C*x-S*z,c[1]+S*x+C*z];
 const make=offset=>Array.from({length:segments},(_,i)=>{const a=-TAU*i/segments,x=Math.cos(a),z=Math.sin(a),l=Math.hypot(x/rx,z/rz);return rot(rx*x+offset*x/rx/l,rz*z+offset*z/rz/l);});
 return {body:make(0),face:make(bb),bb};
 });
 const face=bevel?offsetCCW(outline,bevel):outline,H=local.map(b=>b.face),hole=local.map(b=>b.body),tri=triangulate(face,H);
 const p=[],indices=[],ids=new Map(),vertex=(q,y)=>{const k=[q[0],y,q[1]].map(v=>Math.round(v*1e7)).join(':');let i=ids.get(k);if(i===undefined){i=p.length/3;ids.set(k,i);p.push(q[0],y,q[1]);}return i;},quad=(a,b,c,d)=>indices.push(a,b,c,a,c,d);
 for(const [a,b,c] of tri){indices.push(vertex(a,y1),vertex(c,y1),vertex(b,y1));indices.push(vertex(a,y0),vertex(b,y0),vertex(c,y0));}
 // Outer ring CCW; hole rings CW, so one outward winding works for both.
 const wall=(outer,side,bevel)=>{const top=outer.map(x=>vertex(x,y1)),btm=outer.map(x=>vertex(x,y0)),hi=side.map(x=>vertex(x,y1-bevel)),lo=side.map(x=>vertex(x,y0+bevel));for(let i=0;i<outer.length;i++){const j=(i+1)%outer.length;if(bevel)quad(btm[i],lo[i],lo[j],btm[j]);quad(lo[i],hi[i],hi[j],lo[j]);if(bevel)quad(hi[i],top[i],top[j],hi[j]);}};
 wall(face,outline,bevel);for(let i=0;i<H.length;i++)wall(H[i],hole[i],local[i].bb);
 return mesh(p,indices);
}

const farControls=[[-3.95,-.90],[-3.79,-1.45],[-3.35,-1.80],[-2.75,-2.00],[-2.0,-2.15],[-1.6,-2.24],[-1.1,-2.34],[-.65,-2.58],[-.25,-2.86],[.5,-3.02],[1.0,-2.81],[1.55,-2.53],[2.25,-2.24],[2.88,-1.78],[3.55,-1.40],[3.95,-.90]];
export const WATCH_MILLED_WINDOWS=Object.freeze([
 {center:[-2.93,-1.29],radii:[.33,.33],angle:-.18},
 {center:[-.99,-1.60],radii:[.55,.37],angle:.18},
 {center:[1.28,-1.61],radii:[.59,.38],angle:-.18},
 {center:[2.78,-1.04],radii:[.39,.31],angle:.3}
]);
let cached;
/** Partial watch bridge with substantial shoulders around four real inspection
 * windows of differing sizes. All original pivot and foot bore positions and
 * the inner scalloped contour are kept, but the outer perimeter no longer
 * follows the oversized blank half-disc.
 */
export function createWindowedUpperWatchPlate(){
 const outline=sampleMonotoneContour(farControls,{maxStep:.045,maxDeviation:.001}).concat(sampleMonotoneContour(JOINED_SMOOTH_CONTROL_POINTS).slice(1,-1).reverse());
 const bores=WATCH_BRIDGES.flatMap(b=>[{center:b.pivot,radius:.20},{center:b.foot,radius:.108}]).concat(WATCH_MILLED_WINDOWS);
 return cached??(cached=contouredWindowPlate({outline,bores,bevel:.018,segments:48}));
}
const asymmetricFar=[[-3.95,-.90],[-3.72,-1.23],[-3.40,-1.50],[-3.05,-1.49],[-2.78,-1.48],[-2.51,-1.62],[-2.24,-1.68],[-2.05,-1.85],[-1.60,-2.14],[-1.10,-2.32],[-.65,-2.58],[-.25,-2.86],[.50,-3.02],[1.00,-2.81],[1.42,-2.45],[1.65,-2.12],[1.92,-1.70],[2.25,-1.48],[2.62,-1.41],[2.90,-1.39],[3.25,-1.52],[3.62,-1.30],[3.95,-.90]];
export const WATCH_ASYMMETRIC_WINDOWS=Object.freeze([
 {center:[-.99,-1.58],radii:[.60,.35],angle:.18},
 {center:[1.18,-1.63],radii:[.47,.40],angle:-.30}
]);
let asymmetricCache;
/** Asymmetric hybrid: trim the decorative outer openings, cut back the
 * shoulders to the six real anchors, keep two individually angled true
 * relief windows in the broader central web. */
export function createAsymmetricWindowedUpperWatchPlate(){
 const outline=sampleMonotoneContour(asymmetricFar,{maxStep:.045,maxDeviation:.001}).concat(sampleMonotoneContour(JOINED_SMOOTH_CONTROL_POINTS).slice(1,-1).reverse());
 const bores=WATCH_BRIDGES.flatMap(b=>[{center:b.pivot,radius:.20},{center:b.foot,radius:.108}]).concat(WATCH_ASYMMETRIC_WINDOWS);
 return asymmetricCache??(asymmetricCache=contouredWindowPlate({outline,bores,bevel:.018,segments:48}));
}
