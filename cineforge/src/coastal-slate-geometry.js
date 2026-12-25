/** Optional angular slate geometry experiment on the existing frozen headland.
 * Actual displaced triangles and broad broken plates; no texture/decal/extra
 * primitive, no change to lighthouse support or triangulated y=0 coastline.
 * Deliberately separate source from the original A/B. */
import {createCoastalRock} from './coastal-rock-geometry.js';
import {mesh} from './geometry.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;
function hash(a,b,k,s){let n=Math.imul(a|0,374761393)^Math.imul(b|0,668265263)^Math.imul(k|0,1442695041)^Math.imul(s|0,1013904223);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;}
function jointCell(x,z,seed){
 // Oblique anisotropic cells are real slab fractures, aligned broadly along
 // bedding strike rather than isotropic boulders or equally spaced stripes.
 const X=(x+.34*z)/1.70,Z=(z-.34*x)/2.70,a=Math.floor(X),b=Math.floor(Z);
 let near=Infinity,next=Infinity,cx=0,cz=0,ix=0,iz=0;
 for(let j=b-1;j<=b+1;j++)for(let i=a-1;i<=a+1;i++){
  const px=i+.20+.60*hash(i,j,1,seed),pz=j+.20+.60*hash(i,j,2,seed),d=(px-X)**2+(pz-Z)**2;
  if(d<near){next=near;near=d;cx=px;cz=pz;ix=i;iz=j;}else next=Math.min(next,d);
 }
 const edge=(Math.sqrt(next)-Math.sqrt(near))*.85;
 const slab=(hash(ix,iz,5,seed)-.53)*.56+(hash(ix,iz,6,seed)-.5)*.24*(X-cx)+(hash(ix,iz,7,seed)-.5)*.24*(Z-cz);
 const cut=-.28*Math.max(0,1-edge/.17)**1.4;
 return {slab,cut,edge};
}
// Nonperiodic lithologic beds, unequal ledges, angular but finite profile.
const levels=[0,.091,.268,.421,.595,.838,1],shape=[0,.19,-.17,.23,-.16,.11,0];
function ledge(t,z,x,seed){
 const cell=jointCell(x,z,seed+63);
 const local=t+.055*clamp((z+5)/10,-1,1)+.035*cell.slab;
 let k=0;while(k<levels.length-2&&local>levels[k+1])k++;
 const p=clamp((local-levels[k])/(levels[k+1]-levels[k]),0,1);
 // Broad bed plane, brief abrupt setback at the fractured interface.
 const t0=smooth((p-.76)/.21),cut=Math.max(0,1-Math.abs(p-.80)/.16);
 return mix(shape[k],shape[k+1],t0)-.12*cut+.32*cell.slab+.28*cell.cut;
}
export function createCoastalSlate(options={}){
 const seed=options.seed??810,base=createCoastalRock({...options,revision:'baseline'})[0],source=createCoastalRock({...options,revision:'refined'})[0];
 const p=source.mesh.positions,a=base.mesh.positions,idx=source.mesh.indices,out=new Float32Array(p),nu=48,nv=84,top=(nu+1)*(nv+1),L=2*(nu+nv),levelsN=56;
 if(p.length/3!==top+L*levelsN+1||p.length!==a.length)throw Error('unexpected frozen coastal topology');
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(let q=0;q<p.length;q++){let k=q%3;min[k]=Math.min(min[k],p[q]);max[k]=Math.max(max[k],p[q]);}
 const [cx,cy,cz]=options.lighthouse?.center??[5,2,-5],radius=options.lighthouse?.radius??1.7;
 const cellBuffer=Math.max((max[0]-min[0])/nu,(max[2]-min[2])/nv)*1.6;
 const fadeSupport=(x,z)=>smooth((Math.hypot(x-cx,z-cz)-radius-cellBuffer)/1.0);
 for(let j=1;j<nv;j++)for(let k=1;k<nu;k++){
  const q=(j*(nu+1)+k)*3,x=p[q],y=p[q+1],z=p[q+2];
  const shore=smooth((y-.38)/.35),support=fadeSupport(x,z),outer=smooth(Math.min(k,nu-k,j,nv-j)/2),cell=jointCell(x,z,seed+92);
  const local=(cell.slab+cell.cut)*.92;
  // Same real macro terraces; block-to-block offsets and crisp joint cuts.
  let yr=mix(y,a[q+1]+local,shore*support*.92*outer);
  out[q+1]=clamp(yr,Math.min(y,.38),max[1]);
 }
 const perimeter=[];for(let k=0;k<nu;k++)perimeter.push([k,0]);for(let j=0;j<nv;j++)perimeter.push([nu,j]);for(let k=nu;k>0;k--)perimeter.push([k,nv]);for(let j=nv;j>0;j--)perimeter.push([0,j]);
 for(let layer=1;layer<levelsN;layer++)for(let n=0;n<L;n++){
  const q=(top+(layer-1)*L+n)*3,[k,j]=perimeter[n],x=p[q],y=p[q+1],z=p[q+2],t=layer/levelsN;
  // Exact same intersection of any triangle straddling zero; keep a larger
  // buffer than a single ring interval so no waterline vertex can change.
  const safeSea=smooth((Math.abs(y)-.38)/.30),border=smooth(t*7)*smooth((1-t)*7);
  const relief=ledge(t,z,x,seed)*border;
  const dx=k===0?-1:k===nu?1:0,dz=j===0?-1:j===nv?1:0;
  // Replace most of the fine repetitive profile with irregular broad steps.
  const rx=mix(a[q],p[q],.10)+dx*relief,rz=mix(a[q+2],p[q+2],.10)+dz*relief;
  out[q]=clamp(mix(x,rx,safeSea),min[0],max[0]);out[q+2]=clamp(mix(z,rz,safeSea),min[2],max[2]);
 }
 // Preserve exact world envelope by locking extrema explicitly.
 for(let q=0;q<p.length;q++)if(p[q]===min[q%3]||p[q]===max[q%3])out[q]=p[q];
 return [{...source,mesh:mesh(out,idx)}];
}
/** Compose geometry-only change into a frame; preserve all other object refs. */
export function applyCoastalSlate(frame,options={}){
 const replacement=createCoastalSlate(options)[0];
 return {...frame,objects:frame.objects.map(o=>o.id===replacement.id?{...o,mesh:replacement.mesh}:o)};
}
