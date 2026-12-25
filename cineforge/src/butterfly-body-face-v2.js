// Isolated facial proportions experiment for an already posed butterfly.
// Neither the body, appendage contacts, material properties nor wing
// landmarks are affected; head cuticle and its existing setae are transformed
// together. Art direction, not a claim of species-exact eye optics.
import {mesh} from './geometry.js';
const TAU=Math.PI*2;
const vadd=(a,b)=>a.map((x,i)=>x+b[i]),vsub=(a,b)=>a.map((x,i)=>x-b[i]),mul=(a,s)=>a.map(x=>x*s),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>mul(a,1/Math.max(1e-14,Math.hypot(...a)));
const mix=(a,b,t)=>a+(b-a)*t,lerp=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t));
function transform(m,center,scale,shift=[0,0,0]){
 const p=Array.from(m.positions,(x,i)=>center[i%3]+(x-center[i%3])*scale[i%3]+shift[i%3]);
 return mesh(p,m.indices,m.normals);
}
function random(seed){let n=seed>>>0;return ()=>{n=(n+0x6d2b79f5)>>>0;let t=n;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};}
// Scatter actual short tapered hairs on existing head triangles in a seeded
// area-aware manner. Select forehead/front-facing shell between the eyes;
// roots are embedded and vectors turn away from the face. The real geometry
// supplies the local normals, no fabricated image-derived position map.
function foreheadFibres(head,count=200){
 const p=[],indices=[],n=head.normals,q=head.positions,ix=head.indices,sel=[],cdf=[];let total=0;
 for(let j=0;j<ix.length;j+=3){
  const [a,b,c]=ix.subarray(j,j+3),x=Array.from(q.subarray(a*3,a*3+3)),y=Array.from(q.subarray(b*3,b*3+3)),z=Array.from(q.subarray(c*3,c*3+3));
  const mid=mul(vadd(vadd(x,y),z),1/3);
  if(mid[2]>-.53||Math.abs(mid[0])>.084||mid[1]<.04)continue;
  const no=cross(vsub(y,x),vsub(z,x)),area=Math.hypot(...no)/2;
  if(area<=1e-12||norm(no)[2]>.5)continue;
  total+=area;cdf.push(total);sel.push([a,b,c]);
 }
 if(!total)throw Error('empty facial patch');
 const rng=random(0xe628cae);
 for(let k=0;k<count;k++){
  const t=rng()*total;let lo=0,hi=cdf.length-1;while(lo<hi){const j=(lo+hi)>>1;if(cdf[j]<t)lo=j+1;else hi=j;}
  const abc=sel[lo],u=1-Math.sqrt(rng()),v=(1-u)*rng(),w=1-u-v,bary=[u,v,w];
  const pt=[0,0,0],nor=[0,0,0];for(let j=0;j<3;j++)for(let d=0;d<3;d++){pt[d]+=q[abc[j]*3+d]*bary[j];nor[d]+=n[abc[j]*3+d]*bary[j];}
  const out=norm(nor);
  const tangent=norm(vsub([0,1,0],mul(out,out[1])));
  const dir=norm(vadd(mul(out,.77),mul(tangent,.42+(rng()-.5)*.24)));
  const len=.022+.035*rng(),root=vadd(pt,mul(out,-.0028)),tip=vadd(root,mul(dir,len)),rad=.0016+.0016*rng();
  const b1=norm(cross(Math.abs(dir[1])<.9?[0,1,0]:[1,0,0],dir)),b2=cross(dir,b1),rows=[],sides=5;
  for(let j=0;j<5;j++){
   const pos=lerp(root,tip,[0,.20,.45,.73,1][j]),r=rad*[0,1,.65,.31,0][j];
   if(r===0){const id=p.length/3;p.push(...pos);rows.push(Array(sides).fill(id));continue;}
   rows.push(Array.from({length:sides},(_,i)=>{const a=TAU*i/sides,id=p.length/3;p.push(...vadd(pos,vadd(mul(b1,r*Math.cos(a)),mul(b2,r*Math.sin(a)))));return id;}));
  }
  for(let j=0;j<rows.length-1;j++)for(let k=0;k<sides;k++){
   const next=(k+1)%sides,a=rows[j][k],b=rows[j][next],c=rows[j+1][k],d=rows[j+1][next];
   if(a!==b)indices.push(a,b,d);if(d!==c)indices.push(a,d,c);
  }
 }
 return mesh(p,indices);
}
const cache=new WeakMap();
export function applyButterflyFaceRefinement(body){
 if(cache.has(body))return cache.get(body);
 if(!body?.objects)throw Error('expected procedural butterfly body');
 const objects=body.objects.map(o=>{
  if(o.part==='head'||o.part.startsWith('head-'))return {...o,mesh:transform(o.mesh,[0,.13,-.45],[.91,.91,.91])};
  if(o.part==='eye-left'||o.part==='eye-right'){const side=o.part.endsWith('left')?-1:1;
   return {...o,mesh:transform(o.mesh,[side*.16,.128,-.535],[.86,.86,.86],[-side*.011,.002,.001])};}
  return o;
 });
 const head=objects.find(o=>o.part==='head'),h=objects.find(o=>o.part==='head-guard-hairs');
 objects.push({...h,id:head.id+'-forehead-setae',part:'head-forehead-setae',mesh:foreheadFibres(head.mesh),strandCount:200});
 const result={...body,objects,faceRevision:'inset-eyes-furry-forehead'};
 cache.set(body,result);return result;
}
