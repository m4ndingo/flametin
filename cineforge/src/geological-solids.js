/** Closed procedural geological solids; no primitive meshes or texture tricks.
 * Chunks are cut from intersecting fracture planes, tessellated and eroded.
 * Drifts use a continuous field of overlapping, wind-shaped snow lobes.
 * Both are supported at y=0 with local x/z centred for scene placement. */
import {mesh} from './geometry.js';
const TAU=Math.PI*2;
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>{const l=Math.hypot(...a);return a.map(v=>v/l);};
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const mul=(a,s)=>a.map(v=>v*s);
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
function check(size,seed,detail){
 if(!Array.isArray(size)||size.length!==3||size.some(s=>!Number.isFinite(s)||s<=0||s>1e4))throw new RangeError('Invalid solid size');
 if(!Number.isSafeInteger(seed)||!Number.isInteger(detail)||detail<1||detail>5)throw new RangeError('Invalid solid seed/detail (1–5)');
}
function seeded(seed){
 let x=seed|0;return ()=>{x=(x+0x6d2b79f5)|0;let t=x;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
}
function hash(x,y,z,seed){
 let h=Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(z,83492791)^Math.imul(seed,69069);
 h=Math.imul(h^(h>>>16),0x45d9f3b);h=Math.imul(h^(h>>>16),0x45d9f3b);return ((h^(h>>>16))>>>0)/4294967295;
}
function noise(x,y,z,seed){
 const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z);
 const f=t=>t*t*t*(t*(t*6-15)+10),u=f(x-ix),v=f(y-iy),w=f(z-iz);
 let s=0;for(let k=0;k<2;k++)for(let j=0;j<2;j++)for(let i=0;i<2;i++)s+=hash(ix+i,iy+j,iz+k,seed)*(i?u:1-u)*(j?v:1-v)*(k?w:1-w);
 return s*2-1;
}
function fit(p,size){
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
 for(const v of p)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],v[k]);hi[k]=Math.max(hi[k],v[k]);}
 return p.map(v=>v.map((x,k)=>size[k]*((x-lo[k])/(hi[k]-lo[k])-(k===1?0:.5))));
}
// Angle-weighted smoothing on continuous surface patches. Hard creases
// and support rims duplicate only *normal* vertices, with identical positions;
// positional welding therefore retains the closed solid topology.
function surfaceMesh(p,idx,creaseCos){
 const incidents=Array.from({length:p.length},()=>[]),faces=[];
 for(let i=0;i<idx.length;i+=3){
  const tri=idx.slice(i,i+3),v=tri.map(k=>p[k]),n=norm(cross(sub(v[1],v[0]),sub(v[2],v[0])));
  faces.push({tri,n});
  for(let j=0;j<3;j++){
   const a=norm(sub(v[(j+1)%3],v[j])),b=norm(sub(v[(j+2)%3],v[j]));
   const weight=Math.acos(Math.max(-1,Math.min(1,dot(a,b))));
   incidents[tri[j]].push({n,weight,face:i/3});
  }
 }
 const positions=[],indices=[],normals=[],mapped=new Map();
 for(const {tri,n} of faces)for(const id of tri){
  const normal=norm(incidents[id].filter(f=>dot(f.n,n)>=creaseCos).reduce((a,f)=>add(a,mul(f.n,f.weight)),[0,0,0]));
  const key=id+':'+normal.map(v=>Math.round(v*1e6)).join(',');
  if(!mapped.has(key)){mapped.set(key,positions.length);positions.push(p[id]);normals.push(normal);}
  indices.push(mapped.get(key));
 }
 return mesh(positions,indices,normals);
}
function triangulatePlanes(planes){
 const verts=[],eps=1e-8;
 for(let a=0;a<planes.length;a++)for(let b=a+1;b<planes.length;b++)for(let c=b+1;c<planes.length;c++){
  const A=planes[a],B=planes[b],C=planes[c],bc=cross(B.n,C.n),ca=cross(C.n,A.n),ab=cross(A.n,B.n),det=dot(A.n,bc);
  if(Math.abs(det)<eps)continue;
  const p=mul(add(add(mul(bc,A.d),mul(ca,B.d)),mul(ab,C.d)),1/det);
  if(planes.some(o=>dot(o.n,p)>o.d+eps))continue;
  if(!verts.some(v=>Math.hypot(...sub(v,p))<eps))verts.push(p);
 }
 const faces=[];
 for(const face of planes){
  const vs=verts.filter(v=>Math.abs(dot(face.n,v)-face.d)<eps*5);
  if(vs.length<3)continue;
  const center=mul(vs.reduce(add,[0,0,0]),1/vs.length);
  const a=norm(cross(Math.abs(face.n[1])<.9?[0,1,0]:[1,0,0],face.n)),b=cross(face.n,a);
  vs.sort((v,w)=>Math.atan2(dot(sub(v,center),b),dot(sub(v,center),a))-Math.atan2(dot(sub(w,center),b),dot(sub(w,center),a)));
  for(let i=0;i<vs.length;i++)faces.push([center,vs[i],vs[(i+1)%vs.length]]);
 }
 return faces;
}
/** Fractured, eroded chunk: random oblique cutting planes form explicit facets;
 * fine welded tessellation carries concave local spalls and multiscale wear.
 * Fractional roughness controls actual displacement, not shading. */
export function fracturedChunk({size=[1,.75,.9],seed=1,kind='ice',detail=2,fractures=10,roughness=.1}={}){
 check(size,seed,detail);
 if(!['ice','rock'].includes(kind)||!Number.isInteger(fractures)||fractures<4||fractures>30||!Number.isFinite(roughness)||roughness<0||roughness>.25)throw new RangeError('Invalid chunk settings');
 const rand=seeded(seed),range=(a,b)=>a+(b-a)*rand();
 // Support plane remains horizontal; oblique support-bounding planes ensure
 // finite volume. Additional fracture planes cut substantial chips, not
 // scaled triangle primitives.
 const planes=[{n:[0,-1,0],d:.62},{n:[0,1,0],d:.68}];
 for(let i=0;i<6;i++){
  const a=TAU*(i+range(-.17,.17))/6;
  planes.push({n:norm([Math.cos(a),range(-.4,.4),Math.sin(a)]),d:range(.63,.86)});
 }
 for(let i=0;i<fractures;i++){
  const a=TAU*(i+range(-.35,.35))/fractures, y=range(-.85,.95),r=Math.sqrt(1-y*y);
  planes.push({n:[r*Math.cos(a),y,r*Math.sin(a)],d:range(.55,.79)});
 }
 const top=triangulatePlanes(planes),p=[],idx=[],lookup=new Map(),cuts=[];
 for(let i=0;i<(kind==='ice'?5:8);i++){
  const a=range(0,TAU),y=range(-.36,.9),r=Math.sqrt(1-y*y);
  cuts.push({n:[r*Math.cos(a),y,r*Math.sin(a)],width:range(.22,.40),depth:range(.10,.24)});
 }
 const divisions=2+detail*2;
 const get=v=>{
  const key=v.map(k=>Math.round(k*1e8)).join(',');
  if(lookup.has(key))return lookup.get(key);
  // Coherent radial wear avoids tearing welded face boundaries. Local
  // angular recesses carve *concave* spall pits through the surface.
  const len=Math.hypot(...v),dir=mul(v,1/len);
  let spall=0;
  for(const cut of cuts){
   const angular=Math.hypot(...sub(dir,cut.n));
   spall=Math.max(spall,cut.depth*(1-smooth(0,cut.width,angular)));
  }
  const fade=smooth(-.62,-.43,v[1]);
  const a=noise(v[0]*3,v[1]*3,v[2]*3,seed+7),b=noise(v[0]*8,v[1]*8,v[2]*8,seed+31),c=noise(v[0]*17,v[1]*17,v[2]*17,seed+59);
  const wear=roughness*(a*.57+b*.31+c*.12);
  const radius=Math.max(len*.58,len+fade*(wear-spall));
  const result=mul(dir,radius);
  // Exact planar support, smoothly attenuate erosion into the contact rim.
  if(Math.abs(v[1]+.62)<1e-7)result[1]=-.62;
  const i=p.length;lookup.set(key,i);p.push(result);return i;
 };
 for(const [a,b,c] of top){
  const grid=[];
  for(let i=0;i<=divisions;i++){
   grid[i]=[];
   for(let j=0;j<=divisions-i;j++){
    const v=add(a,add(mul(sub(b,a),i/divisions),mul(sub(c,a),j/divisions)));grid[i][j]=get(v);
   }
  }
  for(let i=0;i<divisions;i++)for(let j=0;j<divisions-i;j++){
   idx.push(grid[i][j],grid[i+1][j],grid[i][j+1]);
   if(i+j<divisions-1)idx.push(grid[i+1][j],grid[i+1][j+1],grid[i][j+1]);
  }
 }
 return surfaceMesh(fit(p,size),idx,kind==='ice'?.62:.44);
}
/** Wind-shaped snow bank, a single closed envelope of irregular overlapping
 * lobes, real scalloped silhouette, multiple crests and concave valleys.
 * Planar base is triangulated for contact and closes the mesh. */
export function snowDrift({size=[1,.25,.8],seed=1,detail=2,lobes=9}={}){
 check(size,seed,detail);
 if(!Number.isInteger(lobes)||lobes<3||lobes>24)throw new RangeError('Invalid snow lobe count');
 const rand=seeded(seed),range=(a,b)=>a+(b-a)*rand(),sectors=24+detail*16,rings=4+detail*3;
 const hills=Array.from({length:lobes},()=>({x:range(-.67,.67),z:range(-.67,.67),wx:range(.13,.46),wz:range(.13,.42),h:range(.35,1.0)}));
 hills.push({x:range(-.15,.15),z:range(-.15,.15),wx:.40,wz:.38,h:.75});
 const phase=range(0,TAU),p=[],idx=[];
 const topHeight=(x,z,r)=>{
  let union=0;
  for(const h of hills){const v=h.h*Math.exp(-(((x-h.x)/h.wx)**2+((z-h.z)/h.wz)**2));union+=v**3;}
  const broad=Math.cbrt(union);
  return Math.max(.001,(broad*(.88+.12*noise(x*7,0,z*7,seed+8))+.055*noise(x*17,0,z*17,seed+28)+.11)*(1-smooth(.70,1,r)));
 };
 p.push([0,topHeight(0,0,0),0]);
 for(let j=1;j<=rings;j++)for(let k=0;k<sectors;k++){
  const a=TAU*k/sectors,r=j/rings,rad=1+.09*Math.sin(5*a+phase)+.055*Math.sin(9*a-phase)+.06*noise(Math.cos(a)*2,0,Math.sin(a)*2,seed+15);
  const x=r*rad*Math.cos(a),z=r*rad*Math.sin(a),y=j===rings?0:topHeight(x,z,r);
  p.push([x,y,z]);
 }
 for(let k=0;k<sectors;k++)idx.push(0,1+(k+1)%sectors,1+k);
 for(let j=1;j<rings;j++)for(let k=0;k<sectors;k++){
  const a=1+(j-1)*sectors+k,b=1+(j-1)*sectors+(k+1)%sectors,c=a+sectors,d=b+sectors;
  idx.push(a,b,d,a,d,c);
 }
 const center=p.length;p.push([0,0,0]);const base=1+(rings-1)*sectors;
 for(let k=0;k<sectors;k++)idx.push(center,base+k,base+(k+1)%sectors);
 return surfaceMesh(fit(p,size),idx,.42);
}
