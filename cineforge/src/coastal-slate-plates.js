/** Optional study D: true piecewise planar slate tops on the frozen slate C
 * cliff. No new primitives or altered waterline. Most vertices inside a
 * particular joint cell lie on one actual plane, not a random rounded hump. */
import {createCoastalRock,coastalRockHeight} from './coastal-rock-geometry.js';
import {createCoastalSlate} from './coastal-slate-geometry.js';
import {mesh} from './geometry.js';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
function hash(a,b,k,s){let n=Math.imul(a|0,374761393)^Math.imul(b|0,668265263)^Math.imul(k|0,1442695041)^Math.imul(s|0,1013904223);n=Math.imul(n^(n>>>13),1274126177);return((n^(n>>>16))>>>0)/4294967295;}
function joint(x,z,seed){
 const X=(x+.20*z)/3.2,Z=(z-.20*x)/1.85,a=Math.floor(X),b=Math.floor(Z);let u=0,v=0,ix=0,iz=0,d1=Infinity,d2=Infinity;
 for(let j=b-1;j<=b+1;j++)for(let i=a-1;i<=a+1;i++){
  const px=i+.20+.60*hash(i,j,1,seed),pz=j+.20+.60*hash(i,j,2,seed),d=(px-X)**2+(pz-Z)**2;
  if(d<d1){d2=d1;d1=d;u=px;v=pz;ix=i;iz=j;}else d2=Math.min(d2,d);
 }
 const U=u*3.2,V=v*1.85;return {ix,iz,x:(U-.2*V)/1.04,z:(.2*U+V)/1.04,edge:(Math.sqrt(d2)-Math.sqrt(d1))*.92};
}
export function createCoastalSlatePlates(options={}){
 const source=createCoastalSlate(options)[0],base=createCoastalRock({...options,revision:'baseline'})[0],p=source.mesh.positions,out=new Float32Array(p),nu=48,nv=84,seed=(options.seed??810)+987;
 const [cx,cy,cz]=options.lighthouse?.center??[5,2,-5],radius=options.lighthouse?.radius??1.7;
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(let q=0;q<p.length;q++){let k=q%3;min[k]=Math.min(min[k],p[q]);max[k]=Math.max(max[k],p[q]);}
 const buf=Math.max((max[0]-min[0])/nu,(max[2]-min[2])/nv)*1.6,cache=new Map();
 for(let j=1;j<nv;j++)for(let k=1;k<nu;k++){
  const q=(j*(nu+1)+k)*3,x=p[q],y=p[q+1],z=p[q+2];
  const shore=smooth((Math.min(y,base.mesh.positions[q+1])-.38)/.35),support=smooth((Math.hypot(x-cx,z-cz)-radius-buf)/1.0),outer=smooth(Math.min(k,nu-k,j,nv-j)/2),factor=shore*support*outer;
  if(factor<=0)continue;
  const cell=joint(x,z,seed),key=cell.ix+':'+cell.iz;
  let H=cache.get(key);
  if(H===undefined){H=coastalRockHeight(cell.x,cell.z,{...options,revision:'baseline'});if(H===null)H=base.mesh.positions[q+1];cache.set(key,H);}
  const tiltX=(hash(cell.ix,cell.iz,4,seed)-.5)*.11+.045,tiltZ=(hash(cell.ix,cell.iz,5,seed)-.5)*.11;
  const displacement=(hash(cell.ix,cell.iz,6,seed)-.5)*.21;
  const cut=-.19*Math.max(0,1-cell.edge/.12)**1.6;
  const slab=clamp(H+displacement+tiltX*(x-cell.x)+tiltZ*(z-cell.z)+cut,.38,max[1]);
  out[q+1]=clamp(y+(slab-y)*factor,Math.min(y,.38),max[1]);
 }
 for(let q=0;q<p.length;q++)if(p[q]===min[q%3]||p[q]===max[q%3])out[q]=p[q];
 return [{...source,mesh:mesh(out,source.mesh.indices)}];
}
