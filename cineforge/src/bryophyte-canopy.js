import {mesh} from './geometry.js';
import {add,sub,scale as mul,dot,cross,normalize as norm,clamp} from './math.js';
// Immutable meshes are reused across timeline frames; keep a bounded per-mesh LOD/options cache.
const expandedMeshes=new WeakMap();
export function expandMossCanopy(frame,{length=1.65,width=2.0,arch=.004,maxLength=.039}={}){
 if(![length,width,arch,maxLength].every(Number.isFinite)||length<=0||width<=0||arch<0||maxLength<=0)throw RangeError('moss canopy');
 const signature=[length,width,arch,maxLength].join('|');
 return {...frame,objects:frame.objects.map(o=>{
  if(o.category!=='moss'||!o.part?.startsWith('fronds-'))return o;
  let cache=expandedMeshes.get(o.mesh);if(!cache){cache=new Map();expandedMeshes.set(o.mesh,cache);}
  if(cache.has(signature))return {...o,mesh:cache.get(signature)};
  const {positions:p,indices:i}=o.mesh,N=p.length/3,step=i.length===N/4*6&&N%4===0?4:i.length===N/5*12&&N%5===0?5:0;if(!step)throw Error('unknown frond layout '+o.id);
  const q=p.slice();const get=j=>Array.from(p.subarray(j*3,j*3+3));
  for(let j=0;j<N;j+=step){const base=get(j),left=get(j+1),tip=get(j+(step===4?2:4)),right=get(j+3),delta=sub(tip,base),len=Math.hypot(...delta),f=norm(delta),s=norm(sub(left,right)),up=norm(cross(f,s));
   if(len<1e-8||Math.hypot(...up)<.5)continue;
   const grow=Math.min(length,maxLength/len);
   for(let k=1;k<step;k++){const a=sub(get(j+k),base),x=dot(a,f),y=dot(a,s),z=dot(a,up),t=clamp(x/len,0,1),bow=arch*(.65*t+.70*Math.sin(Math.PI*t));q.set(add(add(add(base,mul(f,x*grow)),mul(s,y*width)),mul(up,z+bow)),(j+k)*3);}
  }
  const expanded=mesh(q,i);if(cache.size>=8)cache.delete(cache.keys().next().value);cache.set(signature,expanded);return {...o,mesh:expanded};
 })};
}
