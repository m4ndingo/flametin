/** Optional geometry-only slate fracture refinement.
 * Real conforming edge subdivisions on existing bedrock; multi-scale
 * anisotropic planes and irregular physical joints. No imported assets,
 * texture displacement, boxes, independent rock sprites or fake shadows.
 * Original triangles crossing y=0 and the protected load-bearing platform
 * remain byte-identical. The optional macro guide is the same terrain
 * topology prior to oversized plate stepping, not an external heightmap. */
import {mesh} from './geometry.js';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),mix=(a,b,t)=>a+(b-a)*t,smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
function hash(a,b,k,s){let n=Math.imul(a|0,374761393)^Math.imul(b|0,668265263)^Math.imul(k|0,1442695041)^Math.imul(s|0,1013904223);n=Math.imul(n^(n>>>13),1274126177);return((n^(n>>>16))>>>0)/4294967295;}
function triNoise(x,z,seed){const a=Math.floor(x),b=Math.floor(z),u=x-a,v=z-b,A=hash(a,b,0,seed),B=hash(a+1,b,0,seed),C=hash(a,b+1,0,seed),D=hash(a+1,b+1,0,seed);return 2*(u+v<=1?A+(B-A)*u+(C-A)*v:D+(C-D)*(1-u)+(B-D)*(1-v))-1;}
function cell(x,z,sx,sz,seed,skew=.28){
 const wx=triNoise(x*.69,z*.63,seed+21)*.12, wz=triNoise(x*.52,z*.96,seed+77)*.11;
 const X=(x+skew*z)/sx+wx,Z=(z-skew*x)/sz+wz,a=Math.floor(X),b=Math.floor(Z);
 let near=Infinity,next=Infinity,cx=0,cz=0,ix=0,iz=0;
 for(let j=b-1;j<=b+1;j++)for(let i=a-1;i<=a+1;i++){
  const px=i+.15+.70*hash(i,j,1,seed),pz=j+.15+.70*hash(i,j,2,seed),d=(px-X)**2+(pz-Z)**2;
  if(d<near){next=near;near=d;cx=px;cz=pz;ix=i;iz=j;}else next=Math.min(next,d);
 }
 const U=cx*sx,V=cz*sz,den=1+skew*skew,xx=(U-skew*V)/den,zz=(skew*U+V)/den;
 return {ix,iz,x:xx,z:zz,edge:Math.max(0,Math.sqrt(next)-Math.sqrt(near))*.5*Math.min(sx,sz),u:X-cx,v:Z-cz};
}
const edgeKey=(a,b)=>a<b?a+':'+b:b+':'+a;
function topArea(p,a,b,c){const ax=p[a*3],az=p[a*3+2],bx=p[b*3],bz=p[b*3+2],cx=p[c*3],cz=p[c*3+2];return (bz-az)*(cx-ax)-(bx-ax)*(cz-az);}
function macroSampler(mesh){
 const p=mesh.positions,ii=mesh.indices,bin=1.5,buckets=new Map();
 for(let i=0;i<ii.length;i+=3){const a=ii[i],b=ii[i+1],c=ii[i+2];if(topArea(p,a,b,c)<1e-9)continue;
  const X=[p[a*3],p[b*3],p[c*3]],Z=[p[a*3+2],p[b*3+2],p[c*3+2]];
  const ax=Math.floor(Math.min(...X)/bin),bx=Math.floor(Math.max(...X)/bin),az=Math.floor(Math.min(...Z)/bin),bz=Math.floor(Math.max(...Z)/bin);
  for(let z=az;z<=bz;z++)for(let x=ax;x<=bx;x++){const k=x+':'+z;let s=buckets.get(k);if(!s)buckets.set(k,s=[]);s.push([a,b,c]);}
 }
 return (x,z)=>{
  const candidates=buckets.get(Math.floor(x/bin)+':'+Math.floor(z/bin))??[];let best=-Infinity;
  for(const [a,b,c] of candidates){const ax=p[a*3],az=p[a*3+2],uX=p[b*3]-ax,uZ=p[b*3+2]-az,vX=p[c*3]-ax,vZ=p[c*3+2]-az,den=uX*vZ-uZ*vX;if(Math.abs(den)<1e-10)continue;
   const qx=x-ax,qz=z-az,u=(qx*vZ-qz*vX)/den,v=(uX*qz-uZ*qx)/den;if(u< -1e-7||v< -1e-7||u+v>1+1e-7)continue;best=Math.max(best,p[a*3+1]+u*(p[b*3+1]-p[a*3+1])+v*(p[c*3+1]-p[a*3+1]));
  }
  return Number.isFinite(best)?best:null;
 };
}
/** Split edges shared exclusively by selected, nonprotected top faces. Every
 * edge has one common midpoint; no T-junctions or nonmanifold seam. */
function subdivide(p,g,indices,eligible,pass){
 const adjacency=new Map(),select=new Uint8Array(indices.length/3);
 for(let i=0;i<indices.length;i+=3){const a=indices[i],b=indices[i+1],c=indices[i+2],ok=eligible(p,g,a,b,c,pass);if(ok)select[i/3]=1;
  for(const [u,v] of [[a,b],[b,c],[c,a]]){const key=edgeKey(u,v),r=adjacency.get(key);if(r){r.count++;if(ok)r.selected++;}else adjacency.set(key,{a:u,b:v,count:1,selected:ok?1:0,mid:-1});}
 }
 for(const r of adjacency.values()){if(r.count!==2||r.selected!==2)continue;
  const x=p[r.a*3]-p[r.b*3],z=p[r.a*3+2]-p[r.b*3+2];if(Math.hypot(x,z)<(pass===0?.12:.17))continue;
  r.mid=p.length/3;for(let k=0;k<3;k++)p.push((p[r.a*3+k]+p[r.b*3+k])*.5);g.push((g[r.a]+g[r.b])*.5);
 }
 const out=[];
 for(let i=0;i<indices.length;i+=3){
  let a=indices[i],b=indices[i+1],c=indices[i+2],ab=adjacency.get(edgeKey(a,b)).mid,bc=adjacency.get(edgeKey(b,c)).mid,ca=adjacency.get(edgeKey(c,a)).mid;
  const count=(ab>=0?1:0)+(bc>=0?1:0)+(ca>=0?1:0);
  if(!count){out.push(a,b,c);continue;}
  if(count===3){out.push(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca);continue;}
  // Rotate triangle cyclically, preserving its orientation.
  if(count===1){if(bc>=0){[a,b,c]=[b,c,a];ab=bc;}else if(ca>=0){[a,b,c]=[c,a,b];ab=ca;}out.push(a,ab,c,ab,b,c);continue;}
  if(ab<0){[a,b,c]=[b,c,a];[ab,bc,ca]=[bc,ca,ab];}else if(bc<0){[a,b,c]=[c,a,b];[ab,bc,ca]=[ca,ab,bc];}
  out.push(ab,b,bc,a,ab,c,ab,bc,c);
 }
 return out;
}
/** @param source closed rock Mesh in world coordinates
 * @param options macroMesh optional older same-topology height surface,
 * support center/radius optional horizontal protected area; detail=1 or 2.
 * detailBounds optionally limits only the second pass in world XZ. waterLevel defines the protected height plane. No scene-specific defaults. */
export function refineCoastalFlakes(source,{macroMesh=source,seed=1337,support=null,detail=2,strength=1,edgeFeather=0,detailBounds=null,waterLevel=0}={}){
 if(!source?.positions||!source?.indices||source.positions.length!==macroMesh.positions.length||source.indices.length!==macroMesh.indices.length||![1,2].includes(detail)||!Number.isInteger(seed)||!Number.isFinite(strength)||strength<0||strength>1||!Number.isFinite(edgeFeather)||edgeFeather<0||edgeFeather>2||!Number.isFinite(waterLevel)||(support!=null&&(!Array.isArray(support.center)||support.center.length!==3||!support.center.every(Number.isFinite)||!Number.isFinite(support.radius)||!(support.radius>0)))||(detailBounds!=null&&(typeof detailBounds!=='object'||Array.isArray(detailBounds)||Object.keys(detailBounds).some(k=>!['minX','maxX','minZ','maxZ'].includes(k)||!Number.isFinite(detailBounds[k]))||(detailBounds.minX??-Infinity)>=(detailBounds.maxX??Infinity)||(detailBounds.minZ??-Infinity)>=(detailBounds.maxZ??Infinity))))throw Error('invalid slate fracture refinement');
 if(strength===0)return source;
 const p=Array.from(source.positions),g=[],oldCount=p.length/3,macroP=macroMesh.positions,macroI=macroMesh.indices;
 for(let i=0;i<source.indices.length;i++)if(source.indices[i]!==macroI[i])throw Error('macro guide topology differs');
 let maxY=-Infinity;for(let i=0;i<p.length;i+=3){const samePlan=Math.abs(p[i]-macroP[i])<=1e-4&&Math.abs(p[i+2]-macroP[i+2])<=1e-4;g.push(samePlan?macroP[i+1]:NaN);maxY=Math.max(maxY,p[i+1]);}
 const guard=.85,clearance=waterLevel+.4;
 const dist=(x,z)=>support?Math.hypot(x-support.center[0],z-support.center[2])-support.radius:Infinity;
 const inDetailBounds=(p,a,b,c)=>!detailBounds||(Math.max(p[a*3],p[b*3],p[c*3])>(detailBounds.minX??-Infinity)&&Math.min(p[a*3],p[b*3],p[c*3])<(detailBounds.maxX??Infinity)&&Math.max(p[a*3+2],p[b*3+2],p[c*3+2])>(detailBounds.minZ??-Infinity)&&Math.min(p[a*3+2],p[b*3+2],p[c*3+2])<(detailBounds.maxZ??Infinity));
 const safe=(p,g,i)=>p[i*3+1]>clearance&&g[i]>clearance&&dist(p[i*3],p[i*3+2])>guard;
 const eligible=(p,g,a,b,c,pass)=>safe(p,g,a)&&safe(p,g,b)&&safe(p,g,c)&&topArea(p,a,b,c)>(pass===0?1e-6:.015)&&(pass===0||inDetailBounds(p,a,b,c));
 let indices=Array.from(source.indices);for(let n=0;n<detail;n++)indices=subdivide(p,g,indices,eligible,n);
 // Lock any vertex belonging to a non-top or protected triangle, so the
 // original coast, support and boundary geometry stay completely untouched.
 const top=new Uint8Array(p.length/3),locked=new Uint8Array(p.length/3);
 for(let i=0;i<indices.length;i+=3){const a=indices[i],b=indices[i+1],c=indices[i+2],ok=eligible(p,g,a,b,c,0);for(const q of [a,b,c]){if(ok)top[q]=1;else locked[q]=1;}}
 // Optional narrow transition distance from locked boundary vertices. The
 // default is disabled so the original rendered candidate stays byte-exact.
 // This does not smooth the rock; it only ramps the contribution of the
 // new fractured surface near the hard original-mesh preservation seam.
 let edgeDistance=null;
 if(edgeFeather>0){
  edgeDistance=new Float64Array(p.length/3).fill(edgeFeather);
  for(let i=0;i<top.length;i++)if(top[i]&&locked[i])edgeDistance[i]=0;
  for(let pass=0;pass<8;pass++){
   let change=false;
   for(let q=0;q<indices.length;q+=3){const a=indices[q],b=indices[q+1],c=indices[q+2];for(const [u,v] of [[a,b],[b,c],[c,a]]){
    if(!top[u]||!top[v])continue;const d=Math.hypot(p[u*3]-p[v*3],p[u*3+2]-p[v*3+2]);
    if(edgeDistance[u]+d<edgeDistance[v]-1e-8){edgeDistance[v]=edgeDistance[u]+d;change=true;}
    if(edgeDistance[v]+d<edgeDistance[u]-1e-8){edgeDistance[u]=edgeDistance[v]+d;change=true;}
   }}
   if(!change)break;
  }
 }
 const sample=macroSampler(macroMesh),planes=new Map();
 for(let i=0;i<p.length/3;i++){if(!top[i]||locked[i])continue;
  const j=i*3,x=p[j],y=p[j+1],z=p[j+2],macro=g[i];
  const fade=strength*smooth((Math.min(macro,y)-clearance)/.45)*smooth((dist(x,z)-guard)/.75)*(edgeDistance?smooth(edgeDistance[i]/edgeFeather):1);
  if(fade<=0)continue;
  const f=cell(x,z,2.1,1.05,seed,.24),key=f.ix+':'+f.iz;
  let plane=planes.get(key);if(!plane){
   const H=sample(f.x,f.z)??macro,dx1=sample(f.x+.35,f.z)??H,dx0=sample(f.x-.35,f.z)??H,dz1=sample(f.x,f.z+.30)??H,dz0=sample(f.x,f.z-.30)??H;
   plane={h:H+(hash(f.ix,f.iz,3,seed)-.5)*.17,dx:clamp((dx1-dx0)/.7,-.15,.15)+(hash(f.ix,f.iz,7,seed)-.5)*.064,dz:clamp((dz1-dz0)/.6,-.13,.13)+(hash(f.ix,f.iz,8,seed)-.5)*.065};planes.set(key,plane);
  }
  const main=plane.h+plane.dx*(x-f.x)+plane.dz*(z-f.z);
  const plate=macro+clamp(main-macro,-.27,.27)*.88;
  const cut=-.105*Math.max(0,1-f.edge/(.064+.025*hash(f.ix,f.iz,10,seed)))**1.25;
  const m=cell(x,z,.83,.43,seed+901,.24),meso=(hash(m.ix,m.iz,3,seed+901)-.5)*.105+.035*m.u-.023*m.v-.040*Math.max(0,1-m.edge/.032);
  const s=cell(x,z,.32,.18,seed+932,.33),fine=(hash(s.ix,s.iz,3,seed+932)-.5)*.034-.014*Math.max(0,1-s.edge/.013);
  const facet=triNoise(x*7.8,z*10.4,seed+651)*.013;
  const target=clamp(plate+cut+meso+fine+facet,clearance,maxY);
  p[j+1]=mix(y,target,fade);
 }
 const result=mesh(p,indices);
 // Preserve original vertex normals on protected/unmodified vertices;
 // recompute all nearby active face normals through true new triangles.
 for(let i=0;i<oldCount;i++)if(!top[i]||locked[i])result.normals.set(source.normals.subarray(i*3,i*3+3),i*3);
 return result;
}
