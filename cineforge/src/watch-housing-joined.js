/** Optional single upper train bridge, shaped from a far circular contour and
 * concave wheel apertures. Six original bores and three mounting feet; no
 * changes to the gears, jewels, base, columns, screws or balance assembly.
 * The concave plate needs real polygon-with-holes triangulation, not radial
 * fans that can invert on concave cells. All profile vertices are math-only.
 */
import {mesh} from './geometry.js';
import {createWatchHousing,WATCH_BRIDGES} from './watch-housing.js';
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
 for(const h of holes)if(h.some(p=>!inside(p,outer))||h.some((p,i)=>outer.some((q,j)=>intersects(p,h[(i+1)%h.length],q,outer[(j+1)%outer.length]))))throw Error('bore intersects outer contour');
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
function ring(radius,n,center=[0,0],cw=false){return Array.from({length:n},(_,i)=>{const t=TAU*(cw?-i:i)/n;return[center[0]+radius*Math.cos(t),center[1]+radius*Math.sin(t)];});}
function offsetCCW(poly,bevel){return poly.map((p,i)=>{const a=poly[(i+poly.length-1)%poly.length],b=poly[(i+1)%poly.length],u=[p[0]-a[0],p[1]-a[1]],v=[b[0]-p[0],b[1]-p[1]],du=Math.hypot(...u),dv=Math.hypot(...v),n=[-u[1]/du,u[0]/du],m=[-v[1]/dv,v[0]/dv],d=1+n[0]*m[0]+n[1]*m[1],k=bevel/Math.max(.35,d);return[p[0]+k*(n[0]+m[0]),p[1]+k*(n[1]+m[1])];});}
/** Closed non-star-shaped mechanical plate: triangulate full contour and
 * explicit circular bore rings, not visual dark holes. Outer-edge and bore
 * chamfers loft to original sidewall ring. */
export function contouredMechanicalPlate({outline,bores,y0=1.05,y1=1.28,bevel=.025,segments=40}={}){
 if(!Array.isArray(outline)||outline.length<3||!Array.isArray(bores)||!bores.length||!(y1>y0)||!(bevel>=0&&bevel<(y1-y0)/2)||!Number.isInteger(segments)||segments<12)throw Error('invalid contoured plate');
 const face=bevel?offsetCCW(outline,bevel):outline,H=bores.map(b=>ring(b.radius+Math.min(bevel,b.radius*.2),segments,b.center,true)),hole=bores.map(b=>ring(b.radius,segments,b.center,true)),tri=triangulate(face,H);
 const p=[],indices=[],ids=new Map(),vertex=(q,y)=>{const k=[q[0],y,q[1]].map(v=>Math.round(v*1e7)).join(':');let i=ids.get(k);if(i===undefined){i=p.length/3;ids.set(k,i);p.push(q[0],y,q[1]);}return i;},quad=(a,b,c,d)=>indices.push(a,b,c,a,c,d);
 for(const [a,b,c] of tri){indices.push(vertex(a,y1),vertex(c,y1),vertex(b,y1));indices.push(vertex(a,y0),vertex(b,y0),vertex(c,y0));}
 // Outer ring CCW; hole rings CW, so one outward winding works for both.
 const wall=(outer,side,bevel)=>{const top=outer.map(x=>vertex(x,y1)),btm=outer.map(x=>vertex(x,y0)),hi=side.map(x=>vertex(x,y1-bevel)),lo=side.map(x=>vertex(x,y0+bevel));for(let i=0;i<outer.length;i++){const j=(i+1)%outer.length;if(bevel)quad(btm[i],lo[i],lo[j],btm[j]);quad(lo[i],hi[i],hi[j],lo[j]);if(bevel)quad(hi[i],top[i],top[j],hi[j]);}};
 wall(face,outline,bevel);for(let i=0;i<H.length;i++)wall(H[i],hole[i],Math.min(bevel,bores[i].radius*.2));
 return mesh(p,indices);
}
// Deliberate scallops along the inner face of the far semicircular plate.
// This fixed movement layout surrounds the three exposed gears from behind;
// the generic plate generator above is independently reusable.
const rimR=Math.hypot(3.95,.90),inner=[[-3.95,-.90],[-3.77,-.32],[-3.45,-.08],[-3.15,-.03],[-2.90,-.20],[-2.65,-.79],[-2.34,-1.16],[-2.10,-1.26],[-1.95,-.36],[-1.88,.27],[-1.60,.53],[-1.34,.40],[-1.25,-.14],[-1.10,-1.01],[-.81,-.95],[-.58,-.52],[-.28,-.35],[-.14,.28],[.245,.53],[.58,.27],[.71,-.51],[.95,-.91],[1.23,-.81],[1.48,-.52],[1.60,-.36],[1.66,.15],[1.70,.43],[1.955,.55],[2.20,.43],[2.25,.15],[2.30,-.32],[2.49,-.55],[2.67,-.51],[2.92,-.35],[3.3,-.03],[3.68,-.10],[3.95,-.90]];
function joinedOutline(){const a=Math.atan2(-.9,-3.95),b=Math.atan2(-.9,3.95),out=[];for(let i=0;i<=96;i++){const t=a+(b-a)*i/96;out.push([rimR*Math.cos(t),rimR*Math.sin(t)]);}for(let k=inner.length-1;k>0;k--){const a=inner[k],b=inner[k-1],n=3;for(let i=0;i<n;i++)if(k!==inner.length-1||i>0){const t=i/n,s=t*t*(3-2*t);out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*s]);}}return out;}
let cache;
export function createJoinedWatchHousing({revision='refined',...options}={}){
 const a=createWatchHousing({revision,...options});const bores=WATCH_BRIDGES.flatMap(b=>[{center:b.pivot,radius:.20},{center:b.foot,radius:.108}]);const geometry=cache??(cache=contouredMechanicalPlate({outline:joinedOutline(),bores,bevel:.025,segments:48}));
 let joined=false;return a.flatMap(o=>{if(o.part!=='perforated-bridge')return[o];if(joined)return[];joined=true;return[{...o,id:'horologium-bridge-upper-joined-plate',groupId:'horologium-bridge-upper',category:'bridge-upper',part:'six-bore-scalloped-plate',mesh:geometry}];});
}
