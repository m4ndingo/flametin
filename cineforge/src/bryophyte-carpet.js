// Generic surface-conforming moss: actual mesh samples, no basal sheets.
import {mesh} from './geometry.js';
import {add,sub,scale as mul,dot,cross,normalize as norm,clamp,mat4TRS,mat4TransformPoint} from './math.js';
const TAU=Math.PI*2,rng=seed=>{let s=seed>>>0;return()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296)},mag=v=>Math.hypot(...v),lerp=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t),valid=v=>v?.length===3&&Array.from(v).every(Number.isFinite);
const axisBasis=n=>{const a=Math.abs(n[0])<.9?[1,0,0]:[0,0,1],u=norm(sub(a,mul(n,dot(a,n))));let v=norm(cross(n,u));if(Math.abs(n[1])>.85&&v[2]<0)v=mul(v,-1);return[u,v]};
// Triangle spatial bins; supports transformed objects and exact +Y/+Z hits.
export function makeMossSurfaceSampler(objects,axis=2,cell=.045){
 if(![1,2].includes(axis)||!Number.isFinite(cell)||cell<=0)throw RangeError('surface sampler');
 const [u,v]=axis===2?[0,1]:[0,2],bins=new Map(),key=(x,y)=>x+','+y;
 for(const o of objects){
  const m=mat4TRS(o.position??[0,0,0],o.rotation??[0,0,0],o.scale??[1,1,1]);
  const pts=Array.from({length:o.mesh.positions.length/3},(_,j)=>mat4TransformPoint(m,o.mesh.positions.subarray(j*3,j*3+3))),ix=o.mesh.indices;
  for(let i=0;i<ix.length;i+=3){const a=pts[ix[i]],b=pts[ix[i+1]],c=pts[ix[i+2]],n=norm(cross(sub(b,a),sub(c,a)));
   if(n[axis]<.08)continue;const det=(b[u]-a[u])*(c[v]-a[v])-(b[v]-a[v])*(c[u]-a[u]);if(Math.abs(det)<1e-10)continue;
   const us=[a[u],b[u],c[u]],vs=[a[v],b[v],c[v]],r={a,b,c,n,det,minU:Math.min(...us),maxU:Math.max(...us),minV:Math.min(...vs),maxV:Math.max(...vs)};
   for(let x=Math.floor(r.minU/cell);x<=Math.floor(r.maxU/cell);x++)for(let y=Math.floor(r.minV/cell);y<=Math.floor(r.maxV/cell);y++){const k=key(x,y);if(!bins.has(k))bins.set(k,[]);bins.get(k).push(r);}
  }
 }
 return (x,y)=>{let hit=null,depth=-Infinity;for(const r of bins.get(key(Math.floor(x/cell),Math.floor(y/cell)))??[]){
  if(x<r.minU-1e-7||x>r.maxU+1e-7||y<r.minV-1e-7||y>r.maxV+1e-7)continue;const{a,b,c,n,det}=r,A=((x-a[u])*(c[v]-a[v])-(y-a[v])*(c[u]-a[u]))/det,B=((b[u]-a[u])*(y-a[v])-(b[v]-a[v])*(x-a[u]))/det;
  if(A<-1e-6||B<-1e-6||A+B>1+1e-6)continue;const d=a[axis]+A*(b[axis]-a[axis])+B*(c[axis]-a[axis]);if(d<=depth)continue;const p=[0,0,0];p[u]=x;p[v]=y;p[axis]=d;depth=d;hit={position:p,normal:n};
 }return hit;};
}
function blade(b,base,d,n,length,width,high){
 const f=norm(d),side=norm(cross(n,f)),up=norm(cross(f,side));if(mag(side)<1e-9)return 0;
 const tip=add(base,mul(f,length)),c=add(add(base,mul(f,length*.50)),mul(up,length*.075)),l=add(add(c,mul(side,width)),mul(up,-width*.30)),r=add(add(c,mul(side,-width)),mul(up,-width*.30)),j=b.p.length/3;
 if(high){b.p.push(...base,...l,...c,...r,...tip);b.i.push(j,j+1,j+2,j,j+2,j+3,j+1,j+4,j+2,j+2,j+4,j+3);return 4;}
 b.p.push(...base,...l,...tip,...r);b.i.push(j,j+1,j+2,j,j+2,j+3);return 2;
}
function mat(color,humidity,kind='leaf'){return{kind,color:color.map(x=>x*(1-.12*humidity)),roughness:.89-.06*humidity,metallic:0,grain:.11};}
function stem(b,p,m,t,n){const d=norm(sub(t,p)),s=norm(cross(n,d));if(mag(s)<1e-8)return 0;const r=.00055,k=b.p.length/3;b.p.push(...add(p,mul(s,r)),...add(p,mul(s,-r)),...add(m,mul(s,r*.65)),...add(m,mul(s,-r*.65)),...t);b.i.push(k,k+1,k+3,k,k+3,k+2,k+2,k+3,k+4);return 3;}
export function createBryophyteCarpet({id='moss',center=[0,0,0],normal=[0,0,1],size=[.28,.14],seed=1,density=.9,humidity=.7,lod='medium',maxTriangles=4000,sample=null}={}){
 const[w,h]=size;if(!valid(center)||!valid(normal)||mag(normal)<1e-8||![w,h].every(x=>Number.isFinite(x)&&x>.008)||!Number.isInteger(maxTriangles)||maxTriangles<36||!['high','medium','low'].includes(lod)||!Number.isInteger(seed)||!Number.isFinite(density)||density<0||density>1||!Number.isFinite(humidity)||humidity<0||humidity>1)throw RangeError('moss carpet settings');
 if(!density)return [];
 const n=norm(normal),[u,v]=axisBasis(n),r=rng(seed),phase=Array.from({length:6},()=>TAU*r()),hi=lod==='high',leafCount=hi?5:lod==='medium'?4:3,cost=3+leafCount*(hi?4:2),limit=Math.floor(maxTriangles/cost);
 const groups=Array.from({length:4},()=>({p:[],i:[]})),mats=[mat([.105,.135,.043],humidity,'default'),mat([.22,.31,.053],humidity),mat([.31,.41,.068],humidity),mat([.37,.405,.081],humidity)],parts=['rhizoids','fronds-olive','fronds-new','fronds-ochre'];
 function q(x,y){const z=sample?sample(x,y):{position:add(add(center,mul(u,x)),mul(v,y)),normal:n};return z&&valid(z.position)&&valid(z.normal)&&dot(norm(z.normal),n)>.08?{p:Array.from(z.position),n:norm(z.normal),x,y}:null;}
 const near=(a,b)=>a&&b&&dot(a.n,b.n)>.28&&mag(sub(a.p,b.p))<Math.hypot(a.x-b.x,a.y-b.y)*2+.004;
 const radius=a=>clamp(.79+.12*Math.sin(a*3+phase[0])+.08*Math.sin(a*5+phase[1])+.05*Math.sin(a*11+phase[2]),.50,1);
 const noise=(x,y)=>.5+.22*Math.sin(13*x+7*y+phase[3])+.16*Math.cos(23*x-11*y+phase[4])+.09*Math.sin(41*x+32*y+phase[5]);
 const approximateArea=w*h*.49,spacing=Math.max(hi?.007:lod==='medium'?.010:.015,Math.sqrt(approximateArea/Math.max(1,limit*1.35*density)));
 const nx=Math.max(1,Math.ceil(w/spacing)),ny=Math.max(1,Math.ceil(h/spacing)),sites=[];
 for(let iy=0;iy<ny;iy++)for(let ix=0;ix<nx;ix++){const x=((ix+.18+.64*r())/nx-.5)*w,y=((iy+.18+.64*r())/ny-.5)*h,a=Math.atan2(y/h,x/w),rr=2*Math.hypot(x/w,y/h),field=noise(x/w,y/h);
  if(rr>radius(a)||r()>density*(.80+.20*clamp(field))*clamp((radius(a)-rr)*9,.3,1))continue;sites.push({x,y,field,rank:r()});
 }
 sites.sort((a,b)=>a.rank-b.rank);
 let used=0;
 for(const {x,y,field} of sites){if(used+cost>maxTriangles)break;
  const root=q(x,y);if(!root)continue;
  let a=r()*TAU;if(Math.abs(n[1])<.6)a=Math.atan2(Math.sin(a)-.9,Math.cos(a));const dx=Math.cos(a),dy=Math.sin(a);
  const length=clamp(spacing*(1.55+.65*r()),.014,.045);let mid,end;
  for(const s of [1,.62,.34]){mid=q(x+dx*length*s*.5,y+dy*length*s*.5);end=q(x+dx*length*s,y+dy*length*s);if(near(root,mid)&&near(mid,end))break;mid=end=null;}
  if(!mid||!end)continue;
  const p=add(root.p,mul(root.n,-.00035)),m=add(mid.p,mul(mid.n,.004+.004*r())),t=add(end.p,mul(end.n,.003+.005*r()));
  if(mag(sub(t,p))<.003)continue;
  const forward=norm(sub(t,p));if(mag(cross(mid.n,forward))<.1)continue;
  used+=stem(groups[0],p,m,t,mid.n);
  for(let j=0;j<leafCount;j++){const f=.20+.72*j/Math.max(1,leafCount-1),base=f<.5?lerp(p,m,f*2):lerp(m,t,(f-.5)*2),sn=norm(lerp(root.n,end.n,f)),side=norm(cross(sn,forward));if(mag(side)<.1)continue;
   const d=norm(add(add(mul(forward,.48+.27*r()),mul(side,(j%2?1:-1)*(.70+.30*r()))),mul(sn,.24+.25*r()))),len=clamp(spacing*(.85+.44*r())*(1-.16*f),.007,.024);
   const tone=field+(r()-.5)*.34,kind=tone<.40?1:tone>.73?3:2;
   used+=blade(groups[kind],base,d,sn,len,len*(.21+.08*r()),hi);
  }
 }
 const objects=groups.map((g,i)=>g.i.length?{id:id+':'+parts[i],groupId:id,category:'moss',part:parts[i],mesh:mesh(g.p,g.i),material:mats[i],position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true}:null).filter(Boolean);
 if(objects.reduce((s,o)=>s+o.mesh.indices.length/3,0)>maxTriangles)throw Error('moss carpet triangle cap');return objects;
}
