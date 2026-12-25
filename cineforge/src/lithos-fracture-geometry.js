/** Angular limestone blocks: intersections of real fracture planes, a closed
 * welded surface between polygonal facets and bounded nonperiodic weathering.
 * No sinusoidal bedding, texture offsets, displaced image or fake crevice.
 * Coordinates in metres, centered; no prebuilt mesh. */
import {mesh} from './geometry.js';
import {sculptNoise3} from './multiscale-geometry.js';
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,k)=>a.map(v=>v*k),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>mul(a,1/Math.hypot(...a));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const seeded=seed=>{let s=seed>>>0;return()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);};
function planesFor(seed){
 const r=seeded(seed),range=(a,b)=>a+(b-a)*r(),planes=[];
 const plane=(v,d)=>planes.push({n:unit(v),d});
 // The six supporting faces are slightly oblique, retaining a rectangular
 // load-bearing block envelope rather than a rounded boulder.
 for(let k=0;k<3;k++)for(const sign of [-1,1]){
  const n=[range(-.10,.10),range(-.10,.10),range(-.10,.10)];n[k]=sign;plane(n,range(.94,1.05));
 }
 // Genuine large asymmetric broken corners. These random cut depths and
 // normals make uneven block silhouettes, not a regular bevel radius.
 for(const a of [-1,1])for(const b of [-1,1])for(const c of [-1,1]){
  plane([a*range(.75,1.25),b*range(.78,1.26),c*range(.78,1.25)],range(1.05,1.47));
 }
 // A sparse selection of edge fractures. Some edges remain broad and flat;
 // others get an angular chamfer that is asymmetrically widened by erosion.
 for(let omit=0;omit<3;omit++)for(const a of [-1,1])for(const b of [-1,1])if(r()>.30){
  const n=[0,0,0];n[omit]=range(-.16,.16);n[(omit+1)%3]=a*range(.8,1.25);n[(omit+2)%3]=b*range(.8,1.25);
  plane(n,range(1.16,1.35));
 }
 // Intersecting shallow face fractures carve several broad facets on the
 // exposed front. No repeating horizontal ridges or deep periodic grooves.
 const count=3+Math.floor(r()*3);for(let i=0;i<count;i++){
  const az=i/count*Math.PI*2+range(-.4,.4),slope=range(.16,.42);
  plane([Math.cos(az)*slope,Math.sin(az)*slope,1],range(.91,1.045));
 }
 // One oblique top face and a side fracture make shoulders look chipped.
 plane([range(-.34,.34),1,range(-.23,.23)],range(.96,1.05));
 return planes;
}
function polyhedron(planes){
 const vertices=[],eps=2e-8;
 for(let i=0;i<planes.length;i++)for(let j=i+1;j<planes.length;j++)for(let k=j+1;k<planes.length;k++){
  const a=planes[i],b=planes[j],c=planes[k],bc=cross(b.n,c.n),ca=cross(c.n,a.n),ab=cross(a.n,b.n),den=dot(a.n,bc);if(Math.abs(den)<1e-8)continue;
  const p=mul(add(add(mul(bc,a.d),mul(ca,b.d)),mul(ab,c.d)),1/den);
  if(planes.some(o=>dot(o.n,p)>o.d+eps)||vertices.some(v=>Math.hypot(...sub(v,p))<eps))continue;
  vertices.push(p);
 }
 const faces=[];
 for(const f of planes){
  const vs=vertices.filter(v=>Math.abs(dot(f.n,v)-f.d)<eps*4);if(vs.length<3)continue;
  const center=mul(vs.reduce(add,[0,0,0]),1/vs.length),axis=unit(cross(Math.abs(f.n[1])<.9?[0,1,0]:[1,0,0],f.n)),ortho=cross(f.n,axis);
  vs.sort((a,b)=>Math.atan2(dot(sub(a,center),ortho),dot(sub(a,center),axis))-Math.atan2(dot(sub(b,center),ortho),dot(sub(b,center),axis)));
  for(let i=0;i<vs.length;i++){const a=vs[i],b=vs[(i+1)%vs.length];if(Math.hypot(...cross(sub(a,center),sub(b,center)))>1e-9)faces.push([center,a,b]);}
 }
 if(!faces.length)throw Error('fracture planes do not bound a stone');return faces;
}
function bounds(p){const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(const v of p)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],v[k]);hi[k]=Math.max(hi[k],v[k]);}return{min:lo,max:hi};}
export function stoneMeshBounds(m){const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let i=0;i<m.positions.length;i+=3)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],m.positions[i+k]);hi[k]=Math.max(hi[k],m.positions[i+k]);}return{min:lo,max:hi};}
/** `fitBounds` optionally preserves an older specimen's exact axis-aligned
 * envelope, helpful for a fair scene revision with same moss/support poses.
 * `detail` is a uniform number of subdivisions per polygon fan triangle;
 * positions at every shared edge are welded exactly. */
export function createFractureStone({size=[1,.4,.7],seed=1,detail=7,wear=.64,fitBounds=null}={}){
 if(size.length!==3||!size.every(v=>Number.isFinite(v)&&v>0)||!Number.isInteger(seed)||!Number.isInteger(detail)||detail<2||detail>14||!Number.isFinite(wear)||wear<0||wear>1)throw Error('invalid fracture-stone options');
 const fit=fitBounds??{min:size.map(v=>-v/2),max:size.map(v=>v/2)};if(!Array.isArray(fit.min)||!Array.isArray(fit.max)||fit.min.length!==3||fit.max.length!==3||!fit.min.every((v,k)=>Number.isFinite(v)&&Number.isFinite(fit.max[k])&&fit.max[k]>v))throw Error('invalid fracture-stone envelope');
 const faces=polyhedron(planesFor(seed)),ps=[],indices=[],lookup=new Map(),scale=size.map(v=>v*.5),rnd=seeded(seed+7731);
 // Local compact chip pits on several non-periodic locations. A positive
 // radial scale means no triangles can cross back over their parent ray.
 const chips=Array.from({length:5},()=>{const a=rnd()*Math.PI*2,y=(rnd()-.5)*1.6,s=Math.sqrt(1-y*y);return{dir:[Math.cos(a)*s,y,Math.sin(a)*s],width:.14+.20*rnd(),depth:.010+.019*rnd()};});
 function vertex(p){
  const key=p.map(v=>Math.round(v*1e8)).join(',');if(lookup.has(key))return lookup.get(key);
  const world=p.map((v,k)=>v*scale[k]),len=Math.hypot(...world),d=unit(p);
  // Coherent isotropic mineral wear at cm scale; no repeated sinusoidal
  // strips. Mid-frequency noise softly sharpens angular granulation. Much
  // lower amplitude than a deformed wavy face. Bound radial displacement.
  const n=(f,s)=>sculptNoise3(world.map(v=>v*f),seed+s)*2-1;
  const b=n(8.5,81),m=n(21,83),micro=n(43,87);
  const erode=Math.sign(b)*Math.abs(b)**.8*.012+m*.0065+micro*.0017;
  let chip=0;for(const c of chips){const dd=Math.hypot(...sub(d,c.dir))/c.width;if(dd<1)chip=Math.max(chip,c.depth*(1-dd*dd)**2);}
  const delta=wear*(erode-chip),radial=clamp(1+delta/len,.80,1.15),point=mul(world,radial),id=ps.length;ps.push(point);lookup.set(key,id);return id;
 }
 const N=detail;
 for(const [a,b,c] of faces){
  const grid=[];
  for(let i=0;i<=N;i++){grid[i]=[];for(let j=0;j<=N-i;j++)grid[i][j]=vertex(add(a,add(mul(sub(b,a),i/N),mul(sub(c,a),j/N))));}
  for(let i=0;i<N;i++)for(let j=0;j<N-i;j++){
   indices.push(grid[i][j],grid[i+1][j],grid[i][j+1]);if(i+j<N-1)indices.push(grid[i+1][j],grid[i+1][j+1],grid[i][j+1]);
  }
 }
 const old=bounds(ps),positions=ps.map(p=>p.map((v,k)=>fit.min[k]+(v-old.min[k])/(old.max[k]-old.min[k])*(fit.max[k]-fit.min[k])));
 // Shared vertices and fine tessellation preserve geometric edge welding;
 // normals from true triangle area never carry independent face-map noise.
 return mesh(positions,indices);
}
