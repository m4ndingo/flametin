/** A procedural milled bridge from a connected support graph, rather than a
 * blank half-disc. The graph supplies boss locations/radii and swept ribs;
 * a smooth-union implicit contour is sampled in the local XZ plane and then
 * machined as a closed, chamfered solid with genuine through-bores.
 * This is a geometric visual design, not an engineering strength analysis.
 */
import {contouredMechanicalPlate} from './watch-housing-joined.js';
import {WATCH_BRIDGES} from './watch-housing.js';
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const area=ring=>ring.reduce((s,p,i)=>{const q=ring[(i+1)%ring.length];return s+p[0]*q[1]-p[1]*q[0];},0)/2;
function smoothUnion(a,b,k){if(!k)return Math.min(a,b);const h=Math.max(0,k-Math.abs(a-b))/k;return Math.min(a,b)-h*h*k*.25;}
function bezier(p,t){const a=lerp(p[0],p[1],t),b=lerp(p[1],p[2],t),c=lerp(p[2],p[3],t);return lerp(lerp(a,b,t),lerp(b,c,t),t);}
function pathSegments(path){const n=32,out=[];let prev=path.points[0];for(let i=1;i<=n;i++){const t=i/n,p=bezier(path.points,t),r=path.radius;out.push({a:prev,b:p,ra:r[0]+(r[1]-r[0])*(i-1)/n,rb:r[0]+(r[1]-r[0])*t});prev=p;}return out;}
function segmentField(x,z,{a,b,ra,rb}){const dx=b[0]-a[0],dz=b[1]-a[1],l2=dx*dx+dz*dz,t=l2?clamp(((x-a[0])*dx+(z-a[1])*dz)/l2,0,1):0;return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t)-(ra+(rb-ra)*t);}
function chaikin(ring){return ring.flatMap((p,i)=>{const q=ring[(i+1)%ring.length];return[lerp(p,q,.25),lerp(p,q,.75)];});}
function resampleClosed(ring,spacing){const lengths=ring.map((p,i)=>dist(p,ring[(i+1)%ring.length])),total=lengths.reduce((a,b)=>a+b,0),n=Math.ceil(total/spacing),samples=[];let k=0,base=0;for(let i=0;i<n;i++){const d=total*i/n;while(k<ring.length-1&&base+lengths[k]<d)base+=lengths[k++];samples.push(lerp(ring[k],ring[(k+1)%ring.length],(d-base)/lengths[k]));}return samples;}
/** Contour a tree-like graph of rounded bosses and cubic-Bezier tapered ribs.
 * A single external contour is required: detached solids / trapped voids
 * cause an explicit error. Circular through bores are applied afterwards;
 * holes are never just material decals. The marching-squares graph uses
 * exact grid-edge keys so adjacent cells share the same intersection.
 */
export function sculptedBridgeOutline({bosses,ribs,grid=.026,spacing=.05,blend=.13}={}){
 if(!Array.isArray(bosses)||bosses.length<2||!Array.isArray(ribs)||!ribs.length||(![grid,spacing,blend].every(Number.isFinite)||!(grid>0&&spacing>0&&blend>=0))||bosses.some(b=>!(b.radius>0)||b.center?.length!==2||!b.center.every(Number.isFinite))||ribs.some(r=>r.points?.length!==4||!r.points.every(p=>p.length===2&&p.every(Number.isFinite))||r.radius?.length!==2||!r.radius.every(v=>Number.isFinite(v)&&v>0)))throw Error('invalid support graph');
 const segs=ribs.map(pathSegments),pts=bosses.map(b=>b.center).concat(ribs.flatMap(r=>r.points)),pad=Math.max(...bosses.map(b=>b.radius),...ribs.flatMap(r=>r.radius))+blend+grid*3;
 const x0=Math.min(...pts.map(p=>p[0]))-pad,z0=Math.min(...pts.map(p=>p[1]))-pad,xn=Math.ceil((Math.max(...pts.map(p=>p[0]))+pad-x0)/grid),zn=Math.ceil((Math.max(...pts.map(p=>p[1]))+pad-z0)/grid);
 if(xn*zn>1e6)throw Error('bridge grid exceeds budget');
 const field=(x,z)=>{let d=1e6;for(const b of bosses)d=smoothUnion(d,Math.hypot(x-b.center[0],z-b.center[1])-b.radius,blend);for(const path of segs){let q=1e6;for(const seg of path)q=Math.min(q,segmentField(x,z,seg));d=smoothUnion(d,q,blend);}return d;};
 const stride=xn+1,V=new Float64Array(stride*(zn+1));for(let j=0;j<=zn;j++)for(let i=0;i<=xn;i++)V[j*stride+i]=field(x0+i*grid,z0+j*grid);
 const verts=new Map(),edges=new Map();
 const vertex=(i,j,ei)=>{const A=[[0,0],[1,0],[0,1],[0,0]][ei],B=[[1,0],[1,1],[1,1],[0,1]][ei],u=[i+A[0],j+A[1]],v=[i+B[0],j+B[1]],k=u.join(':')+'|'+v.join(':');if(!verts.has(k)){const a=V[u[1]*stride+u[0]],b=V[v[1]*stride+v[0]],t=a/(a-b);verts.set(k,[x0+grid*(u[0]+(v[0]-u[0])*t),z0+grid*(u[1]+(v[1]-u[1])*t)]);}return k;};
 function connect(a,b){if(!edges.has(a))edges.set(a,[]);if(!edges.has(b))edges.set(b,[]);edges.get(a).push(b);edges.get(b).push(a);}
 for(let j=0;j<zn;j++)for(let i=0;i<xn;i++){
   const C=[V[j*stride+i],V[j*stride+i+1],V[(j+1)*stride+i+1],V[(j+1)*stride+i]],active=[];for(let e=0;e<4;e++)if((C[e]<=0)!==(C[(e+1)%4]<=0))active.push(e);
   if(active.length===2)connect(vertex(i,j,active[0]),vertex(i,j,active[1]));
   if(active.length===4){const center=field(x0+(i+.5)*grid,z0+(j+.5)*grid)<=0;for(let c=0;c<4;c++)if((C[c]<=0)!==center)connect(vertex(i,j,(c+3)%4),vertex(i,j,c));}
 }
 if(!edges.size||[...edges.values()].some(e=>e.length!==2))throw Error('open implicit contour');
 const start=edges.keys().next().value,used=new Set(),ring=[];let curr=start,prev=null;
 do{used.add(curr);ring.push(verts.get(curr));const next=edges.get(curr).find(x=>x!==prev);prev=curr;curr=next;}while(curr!==start&&!used.has(curr));
 if(curr!==start||used.size!==edges.size)throw Error('support graph must have one contour (no detached parts or enclosed graph voids)');
 let smooth=resampleClosed(chaikin(chaikin(ring)),spacing);if(area(smooth)<0)smooth.reverse();return smooth;
}
const boss=(center,radius)=>({center,radius});
const rib=(p0,p1,p2,p3,r0,r1=r0)=>({points:[p0,p1,p2,p3],radius:[r0,r1]});
/** Fixed movement layout, separate from generic builder above. Three bearing
 * bosses and three column seats; each boss is supported by a tapered web,
 * anchored via the same six bores and original vertically separated gears.
 * The far-side plate is now an open skeleton around the six support points.
 */
export const WATCH_UPPER_SUPPORT_GRAPH=Object.freeze({
 bosses:[boss(WATCH_BRIDGES[0].pivot,.45),boss(WATCH_BRIDGES[0].foot,.37),boss(WATCH_BRIDGES[1].pivot,.44),boss(WATCH_BRIDGES[1].foot,.42),boss(WATCH_BRIDGES[2].pivot,.43),boss(WATCH_BRIDGES[2].foot,.37)],
 ribs:[
  rib(WATCH_BRIDGES[0].foot,[-2.85,-1.02],[-2.05,-1.02],WATCH_BRIDGES[0].pivot,.29,.26),
  rib(WATCH_BRIDGES[0].pivot,[-1.42,-.85],[-.04,-.96],WATCH_BRIDGES[1].pivot,.24,.25),
  rib(WATCH_BRIDGES[1].pivot,[.52,-.72],[.27,-1.87],WATCH_BRIDGES[1].foot,.28,.30),
  rib(WATCH_BRIDGES[1].pivot,[.86,-1.02],[1.60,-.82],WATCH_BRIDGES[2].pivot,.25,.23),
  rib(WATCH_BRIDGES[2].pivot,[2.42,-.86],[2.99,-.92],WATCH_BRIDGES[2].foot,.24,.28)
 ],grid:.024,spacing:.05,blend:.14
});
let cache;
export function createSculptedUpperWatchPlate(){
 return cache??(cache=contouredMechanicalPlate({outline:sculptedBridgeOutline(WATCH_UPPER_SUPPORT_GRAPH),bores:WATCH_BRIDGES.flatMap(b=>[{center:b.pivot,radius:.20},{center:b.foot,radius:.108}]),y0:1.05,y1:1.28,bevel:.025,segments:48}));
}
