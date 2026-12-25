/** Procedural, closed rock aprons and low detritus seated on a supplied
 * triangulated terrain. The two support sections are derived from the actual
 * low triangles of an X-spanning arch, not an approximate foot primitive.
 * No external geometry or textures; no mutation of the supplied objects.
 */
import {mesh,noise2} from './geometry.js';
import {mat4TRS,mat4TransformPoint} from './math.js';
const TAU=Math.PI*2;
const clamp=(v,l=0,h=1)=>Math.max(l,Math.min(h,v));
const smooth=t=>{t=clamp(t);return t*t*(3-2*t)};
const rng=seed=>()=>{let x=seed=(seed+0x6d2b79f5)|0;x=Math.imul(x^x>>>15,x|1);x^=x+Math.imul(x^x>>>7,x|61);return ((x^x>>>14)>>>0)/4294967296;};
const dist2=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const mul2=(p,s)=>[p[0]*s,p[1]*s];
const add2=(a,b)=>[a[0]+b[0],a[1]+b[1]];
const diff2=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const cross2=(a,b)=>a[0]*b[1]-a[1]*b[0];
function worldPoints(o){
 const t=mat4TRS(o.position??[0,0,0],o.rotation??[0,0,0],o.scale??[1,1,1]),p=o.mesh.positions,a=[];
 for(let i=0;i<p.length;i+=3)a.push(mat4TransformPoint(t,p.slice(i,i+3)));
 return a;
}
function lowTriangles(objects,lo,hi){
 const a=[];
 for(const o of objects){
  if(!o?.mesh?.positions||!o.mesh.indices)throw new TypeError('Expected indexed arch objects');
  const p=worldPoints(o),idx=o.mesh.indices;
  for(let k=0;k<idx.length;k+=3){const v=[p[idx[k]],p[idx[k+1]],p[idx[k+2]]],min=Math.min(...v.map(q=>q[1])),max=Math.max(...v.map(q=>q[1]));if(min<=hi&&max>=lo)a.push({v,min,max});}
 }
 return a;
}
function section(triangles,y){
 const cuts=[];
 for(const {v,min,max} of triangles){if(min>y||max<y)continue;
  const points=[];
  for(let j=0;j<3;j++){const a=v[j],b=v[(j+1)%3];if((a[1]<=y&&b[1]>y)||(b[1]<=y&&a[1]>y)){const t=(y-a[1])/(b[1]-a[1]);points.push([a[0]+t*(b[0]-a[0]),a[2]+t*(b[2]-a[2])]);}}
  if(points.length===2&&dist2(...points)>1e-8)cuts.push(points);
 }
 return cuts;
}
function bounds(points){return {lo:[Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1]))],hi:[Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))]};}
function footCenters(cuts){
 const all=cuts.flat().sort((a,b)=>a[0]-b[0]);
 if(all.length<8)throw new RangeError('Arch must have two grounded support cross-sections');
 let maxGap=-Infinity,k=-1;for(let i=1;i<all.length;i++){const gap=all[i][0]-all[i-1][0];if(gap>maxGap){maxGap=gap;k=i;}}
 if(k<4||all.length-k<4||maxGap<.15)throw new RangeError('Cannot separate the two supports along X');
 return [all.slice(0,k),all.slice(k)].map(pts=>{const b=bounds(pts);return {center:b.lo.map((v,i)=>(v+b.hi[i])/2),half:b.lo.map((v,i)=>(b.hi[i]-v)/2),bounds:b};});
}
function exitRadius(cuts,center,dir){
 const hits=[];
 for(const [a,b] of cuts){const e=diff2(b,a),d=diff2(a,center),den=cross2(dir,e);if(Math.abs(den)<1e-10)continue;
  const t=cross2(d,e)/den,u=cross2(d,dir)/den;
  if(t>0&&u>=-1e-8&&u<=1+1e-8)hits.push(t);
 }
 // Nearest exit, not the opposite support in the aperture. If an unusually
 // concave section crosses the same radial more than once, remain inside it.
 if(!hits.length)throw new RangeError('Support has no radial exit at requested angle');
 return Math.min(...hits);
}
function bboxXZ(o){
 const p=worldPoints(o).map(v=>[v[0],v[2]]);return bounds(p);
}
function rayBox(center,dir,box,pad=.07){
 let a=0,b=Infinity;
 for(let j=0;j<2;j++){const lo=box.lo[j]-pad,hi=box.hi[j]+pad,d=dir[j];
  if(Math.abs(d)<1e-9){if(center[j]<lo||center[j]>hi)return Infinity;continue;}
  let x=(lo-center[j])/d,y=(hi-center[j])/d;if(x>y)[x,y]=[y,x];a=Math.max(a,x);b=Math.min(b,y);if(b<a)return Infinity;
 }
 return a;
}
const nearestBox=(p,b)=>Math.hypot(...p.map((x,j)=>Math.max(b.lo[j]-x,0,x-b.hi[j])));
function mat(arch,seed,index,chip=false){
 const r=rng(seed+873*index+492),base=arch.color??[.56,.34,.215],s=chip?.83+.20*r():.95+.025*r();
 return {...arch,color:base.map((v,j)=>clamp(v*s*(j===0?1:j===1?1.012:.99))),grain:arch.grain??.72,roughness:chip?.94:arch.roughness??.86};
}
function signedVolume(p,i){let v=0;for(let k=0;k<i.length;k+=3){const a=i[k]*3,b=i[k+1]*3,c=i[k+2]*3;v+=(p[a]*(p[b+1]*p[c+2]-p[b+2]*p[c+1])+p[a+1]*(p[b+2]*p[c]-p[b]*p[c+2])+p[a+2]*(p[b]*p[c+1]-p[b+1]*p[c]))/6;}return v;}
function closed(p,i){if(signedVolume(p,i)<0)for(let k=0;k<i.length;k+=3)[i[k+1],i[k+2]]=[i[k+2],i[k+1]];return mesh(p,i);}
function segmentDistance(p,a,b){const d=diff2(b,a),q=diff2(p,a),l=d[0]**2+d[1]**2,t=l?clamp((q[0]*d[0]+q[1]*d[1])/l):0;return dist2(p,add2(a,mul2(d,t)));}
function polygonDistance(p,a){let inside=false,near=Infinity;for(let j=0;j<a.length;j++){const u=a[j],v=a[(j+1)%a.length];if((u[1]>p[1])!==(v[1]>p[1])&&p[0]<(v[0]-u[0])*(p[1]-u[1])/(v[1]-u[1])+u[0])inside=!inside;near=Math.min(near,segmentDistance(p,u,v));}return inside?0:near;}
function apron(foot,tri,cuts,height,obstacles,left,scale,seed){
 // Sweep from the inner toe toward the camera-facing and then outside wall.
 // The asymmetric taper prevents a regular collar around the cylinder.
 const sign=left?1:-1,start=-.59,end=3.36,na=60,nr=16,p=[],idx=[],rows=[],inner=[],outer=[];
 for(let k=0;k<=na;k++){
  const u=k/na,phi=start+(end-start)*u,dir=[sign*Math.cos(phi),Math.sin(phi)];
  const endFade=.12+.88*smooth(Math.min(u,1-u)*7);
  const inward=Math.max(0,Math.cos(phi)),outward=Math.max(0,-Math.cos(phi));
  const rough=.82+.17*Math.sin(4.2*phi+seed*.016)+.12*Math.cos(8.7*phi+.9)+.075*(2*noise2(u*6,2.1,seed)-1);
  const support=exitRadius(cuts,foot.center,dir),ground=height(...foot.center);
  const hStart=scale*(left?(.37+.64*inward+.14*outward):(.23+.18*inward+.08*outward))*endFade*(.90+.10*Math.sin(5.1*phi+1.6));
  const inside=exitRadius(section(tri,ground+hStart),foot.center,dir)-.065*scale;
  const extent=scale*(left?(.33+2.55*inward**2.5+.35*outward):(.27+.5*inward**2+.33*outward))*endFade*rough;
  const stop=Math.min(...obstacles.map(b=>rayBox(foot.center,dir,b,.12*scale)),Infinity);
  let outside=Math.min(support+extent,stop);
  // A minimum radial interval is required to maintain a manifold sheet; near
  // a pre-existing stone, cut its extension away rather than adding a boulder.
  if(outside<inside+.035*scale)throw new RangeError('Existing stone blocks requested apron at arch contact');
  const row=[];
  for(let j=0;j<=nr;j++){
   const v=j/nr,r=inside+(outside-inside)*v,coord=add2(foot.center,mul2(dir,r)),surface=height(...coord);
   // Asymmetrical slope and weathered thin strata, their broken edges depend
   // on world position and fade at the buried inner seam and the low toe.
   const broad=hStart*Math.pow(1-v,1.37),fade=Math.sin(Math.PI*v);
   const patch=noise2(coord[0]*1.3,coord[1]*1.8,seed+125)-.5;
   const layers=.055*scale*(Math.sin(broad/scale*TAU*3.1+.63*noise2(coord[0]*.84,coord[1]*1.44,seed+9))+.33*Math.sin(broad/scale*TAU*7.2+phi*2.7));
   const facet=(.11*scale*patch+.045*scale*Math.sin(phi*17+v*9.5+seed))*fade;
   const dy=Math.max(.012*scale,broad+fade*layers+facet);
   row.push([coord[0],surface+dy,coord[1]]);
  }
  rows.push(row);inner.push(row[0]);outer.push(row[nr]);
 }
 const top=rows.flat();for(const q of top)p.push(...q);
 const count=top.length;for(const q of top)p.push(q[0],height(q[0],q[2])-.035*scale,q[2]);
 const at=(a,b)=>a*(nr+1)+b;
 for(let a=0;a<na;a++)for(let b=0;b<nr;b++){
  const j=at(a,b),k=at(a+1,b),l=at(a,b+1),m=at(a+1,b+1);
  idx.push(j,k,l,k,m,l,j+count,l+count,k+count,k+count,l+count,m+count);
 }
 const edge=[];for(let a=0;a<=na;a++)edge.push(at(a,0));for(let b=1;b<=nr;b++)edge.push(at(na,b));for(let a=na-1;a>=0;a--)edge.push(at(a,nr));for(let b=nr-1;b>0;b--)edge.push(at(0,b));
 for(let k=0;k<edge.length;k++){const a=edge[k],b=edge[(k+1)%edge.length];idx.push(a,a+count,b,b,a+count,b+count);}
 const outline=edge.map(k=>[top[k][0],top[k][2]]);
 return {mesh:closed(p,idx),outline,inner,outer,center:foot.center};
}
function rubbleAt(x,z,rx,rz,h,seed,height){
 const random=rng(seed),n=9+Math.floor(random()*6),p=[],idx=[],angle=random()*TAU,fac=Array.from({length:n},()=>.68+.37*random());
 const profile=[[0,.64],[.13,1],[.53,.92],[.83,.56],[1,.21]],tilt=.25*(random()-.5);
 for(let j=0;j<profile.length;j++){
  const [v,s]=profile[j];for(let k=0;k<n;k++){
   const t=k*TAU/n,rr=s*fac[k]*(.94+.08*noise2(Math.cos(t)*3+j*.31,Math.sin(t)*3+j*.31,seed));
   const u=rx*rr*Math.cos(t),w=rz*rr*Math.sin(t);
   p.push(x+Math.cos(angle)*u-Math.sin(angle)*w,h*(v+tilt*v*Math.cos(t)+.10*Math.sin(3*t+angle)*Math.sin(v*Math.PI)),z+Math.sin(angle)*u+Math.cos(angle)*w);
  }
 }
 for(let j=0;j<profile.length-1;j++)for(let k=0;k<n;k++){
  const a=j*n+k,b=j*n+(k+1)%n,c=a+n,d=b+n;idx.push(a,c,b,b,c,d);
 }
 const a=p.length/3,b=a+1;p.push(x,0,z,x,h,z);
 for(let k=0;k<n;k++){const m=(k+1)%n,top=(profile.length-1)*n;idx.push(a,k,m,b,top+m,top+k);}
 let offset=-Infinity;for(let k=0;k<p.length;k+=3)offset=Math.max(offset,height(p[k],p[k+2])-p[k+1]);offset-=Math.min(.012,h*.12);
 for(let k=0;k<p.length;k+=3)p[k+1]+=offset;
 return closed(p,idx);
}
function obj(id,part,m,material){return {id,groupId:'sandstone-talus',category:'environment',part,mesh:m,material,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true};}
/**
 * Derive a pair of aprons on an X-oriented arch with supports straddling a
 * gap, plus bounded irregular chips. The terrain height must interpolate the
 * actual triangles, not an unrelated analytical noise field. `rootY` is the
 * support plane, shared by both arch feet (the default ARCUS root plane is 0).
 * Surface intersections with the arch are intentional only at the low
 * apron seam. Loose chips avoid both the apron footprint and old rubble.
 */
export function createSandstoneTalus({archObjects,terrain,seed=8229,rootY=0,id='arcus-talus'}={}){
 if(!Array.isArray(archObjects)||!archObjects.length||typeof terrain?.height!=='function'||!Number.isSafeInteger(seed)||!Number.isFinite(rootY)||typeof id!=='string'||!id)throw new RangeError('invalid sandstone talus inputs');
 const height=terrain.height,all=lowTriangles(archObjects,rootY-.03,rootY+5),cuts=section(all,rootY+.025),feet=footCenters(cuts);
 const scale=clamp(feet[0].half[0]/3.1,.38,2.0),original=(terrain.stones??[]).map(bboxXZ);
 // Root ground support is not moved; all new apron bottom vertices follow and
 // slightly penetrate the original triangulated terrain.
 const aprons=feet.map((f,j)=>apron(f,all,cuts,height,original,j===0,scale,seed+j*743));
 const material=archObjects[0].material??{kind:'sedimentary-rock-grain',color:[.56,.34,.215],roughness:.86,grain:.72,metallic:0};
 const out=aprons.map((a,j)=>obj(id+'-apron-'+(j?'right':'left'),'eroded-basal-rock-apron',a.mesh,mat(material,seed,j)));
 const random=rng(seed+6913),accepted=[];
 for(let side=0;side<2;side++){
  const a=aprons[side],foot=feet[side],goal=side?8:24;
  let n=0;
  for(let it=0;it<goal*18&&n<goal;it++){
   const k=Math.floor(3+random()*(a.outer.length-6)),toe=a.outer[k],dir=diff2([toe[0],toe[2]],a.center),length=Math.hypot(...dir);
   if(length<.1)continue;
   const tangent=[-dir[1]/length,dir[0]/length],outward=mul2(dir,1/length);
   const rx=scale*(.065+.30*random()**1.65),rz=rx*(.48+.65*random()),h=rx*(.28+.58*random()),radius=Math.max(rx,rz)*1.12;
   const q=add2(add2([toe[0],toe[2]],mul2(outward,radius+.035*scale+scale*.65*random()**2)),mul2(tangent,(random()-.5)*scale*.54));
   if(aprons.some(b=>polygonDistance(q,b.outline)<radius+.02*scale)||original.some(b=>nearestBox(q,b)<radius+.025*scale)||accepted.some(o=>dist2(q,o.q)<radius+o.radius+.025*scale))continue;
   // Do not block the central view corridor; rubble is attached to each
   // foot's vicinity rather than scattered arbitrarily across the opening.
   const gap=(feet[0].bounds.hi[0]+feet[1].bounds.lo[0])/2;
   if(side===0&&q[0]+radius>gap+.18*scale||side===1&&q[0]-radius<feet[1].bounds.lo[0]-.85*scale)continue;
   // Reject candidates penetrating the arch's low section even if the
   // apron doesn't cover that direction.
   const rel=diff2(q,foot.center),r=Math.hypot(...rel);if(r<exitRadius(cuts,foot.center,mul2(rel,1/r))+radius+.04*scale)continue;
   const m=rubbleAt(...q,rx,rz,h,seed+side*2017+n*73,height);
   out.push(obj(id+'-chip-'+(side?'right':'left')+'-'+String(n).padStart(2,'0'),'sandstone-detritus',m,mat(material,seed,side*100+n+2,true)));
   accepted.push({q,radius});n++;
  }
 }
 return out;
}
