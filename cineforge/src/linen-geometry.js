/** Procedural tabletop linen: closed thin cloth shell with compressive drape,
 * asymmetrical perimeter, folded hem and real thread stitches. Units metres.
 * This is a geometric drape approximation, not a time-stepped cloth solver.
 * No bitmaps or imported meshes. */
import {mesh} from './geometry.js';
const TAU=Math.PI*2,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)},add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,n)=>a.map(v=>v*n),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>mul(a,1/(Math.hypot(...a)||1));
function rng(seed){let n=seed>>>0;return()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);}
const DEFAULT_ZONES=[{center:[0,0],radius:.145,fade:.048}];
const material={color:[.74,.65,.51],roughness:.94,metallic:0,grain:.25,kind:'default'};
const threadMaterial={color:[.60,.53,.42],roughness:.89,metallic:0,grain:.12,kind:'default'};
const isVec2=a=>Array.isArray(a)&&a.length===2&&a.every(Number.isFinite),isVec3=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);
function validate({center,width,length,seed,flatZones,thickness,revision}){
 if(!isVec3(center)||!Number.isFinite(width)||width<.10||width>4||!Number.isFinite(length)||length<.10||length>4||!Number.isInteger(seed)||!Number.isFinite(thickness)||thickness<.0003||thickness>.004||!['baseline','refined'].includes(revision)||!Array.isArray(flatZones))throw Error('invalid linen dimensions/options');
 for(const z of flatZones){if(!isVec2(z.center)||!(Number.isFinite(z.radius)&&z.radius>0)||!(Number.isFinite(z.fade??.035)&&(z.fade??.035)>0))throw Error('invalid linen flat zone');}
}
export function linenContactHeight(tableY=0,thickness=.0009){return tableY+thickness;}
/** `flatZones` are local X/Z centres/radii in metres (not normalized UV),
 * defining stable footprint where the entire shell bottom touches table and
 * the top is precisely tableY+thickness. `fade` expands the transition. */
export function createLinenSurface(options={}){
 const o={center:[0,0,0],width:.52,length:.48,seed:418,flatZones:DEFAULT_ZONES,thickness:.0009,revision:'refined',...options};validate(o);
 const {center,width,length,seed,flatZones,thickness,revision}=o,r=rng(seed),refined=revision==='refined',amplitude=refined?.78:.43;
 const phase=Array.from({length:8},()=>r()*TAU),folds=[];
 for(let k=0;k<8;k++){
  // Sparse compressive folds emerge from different edges, angled and short,
  // not repeated periodic sine rows. Width and path curvature vary naturally.
  const side=k%4,s=(r()-.5)*.8,origin=side===0?[s*width,-length*.5]:side===1?[width*.5,s*length]:side===2?[s*width,length*.5]:[-width*.5,s*length];
  const theta=side===0?Math.PI*.5:side===1?Math.PI:side===2?-Math.PI*.5:0,ang=theta+(r()-.5)*.72;
  folds.push({origin,dir:[Math.cos(ang),Math.sin(ang)],len:.09+.105*r(),width:.008+.011*r(),rise:.009+.020*r(),bend:(r()-.5)*.050,phase:r()*TAU});
 }
 function flatWeight(x,z){let w=1;for(const f of flatZones){const d=Math.hypot(x-f.center[0],z-f.center[1]);w*=smooth((d-f.radius)/(f.fade??.035));}return w;}
 function map(u,v){
  // Edge-normal in-plane movement is bounded to millimetres. It cannot fold
  // the projected grid back over itself; the contact regions are evaluated
  // in final local metric coordinates, not nominal UV coordinates.
  const a=u*2-1,b=v*2-1,waveA=Math.sin(phase[0]+b*7)+.33*Math.sin(phase[1]+b*17),waveB=Math.sin(phase[2]+a*7)+.33*Math.sin(phase[3]+a*15);
  const x=a*width*.5+Math.pow(Math.abs(a),4)*(.0038*Math.sign(a)*waveA+.0018*Math.sin(b*13+phase[4])),z=b*length*.5+Math.pow(Math.abs(b),4)*(.004*Math.sign(b)*waveB+.0015*Math.sin(a*14+phase[5]));
  const mask=flatWeight(x,z);let value=0;
  for(const f of folds){const dx=x-f.origin[0],dz=z-f.origin[1],along=dx*f.dir[0]+dz*f.dir[1];if(along<-.030||along>f.len)continue;const t=clamp(along/f.len,0,1),bend=f.bend*(t*t),cross=-dx*f.dir[1]+dz*f.dir[0]-bend,ww=f.width*(.88+.55*t),transverse=cross/ww;
   // Asymmetric shoulder, narrow crease valley and broad lifted fold crest.
   const ridge=Math.exp(-transverse*transverse*.72),valley=Math.exp(-(((transverse+1.35)/.78)**2))*.28;
   const envelope=smooth((along+.029)/.031)*(1-smooth((t-.45)/.55));value+=f.rise*(ridge-valley)*envelope*(.88+.12*Math.sin(f.phase+t*4));}
  // Gentle broad slack at edge corners, no centric mound under tableware.
  const edge=Math.max(Math.abs(a),Math.abs(b)),corner=Math.abs(a*b),slack=(.0030+.0038*corner)*smooth((edge-.61)/.39)*(.65+.35*Math.sin(a*8+b*5+phase[6]));
  const lift=mask*Math.max(0,amplitude*(value+slack-.0010));
  const distanceToEdge=Math.min((1-Math.abs(a))*width*.5,(1-Math.abs(b))*length*.5);
  // Folded hem itself is a low raised band 4–11 mm from actual edge.
  const hem=mask*(.00125*Math.exp(-(((distanceToEdge-.0048)/.0038)**2))+.00060*Math.exp(-(((distanceToEdge-.010)/.0022)**2)));
  return {x,z,lift,hem,top:[center[0]+x,center[1]+thickness+lift+hem,center[2]+z],bottom:[center[0]+x,center[1]+lift,center[2]+z],flat:mask===0};
 }
 return {options:o,map,contactY:linenContactHeight(center[1],thickness),flatWeight};
}
function perimeterAt(t,inset){
 const side=Math.floor(t)%4,u=t-Math.floor(t);if(side===0)return[inset+(1-2*inset)*u,inset];if(side===1)return[1-inset,inset+(1-2*inset)*u];if(side===2)return[1-inset-(1-2*inset)*u,1-inset];return[inset,1-inset-(1-2*inset)*u];
}
function segmentTube(p,i,a,b,radius=.00026){
 const d=unit(sub(b,a)),u=unit(cross(Math.abs(d[1])>.9?[1,0,0]:[0,1,0],d)),v=cross(d,u),k=p.length/3;
 for(const q of [a,b])for(let n=0;n<5;n++){const th=TAU*n/5;p.push(...add(q,add(mul(u,radius*Math.cos(th)),mul(v,radius*Math.sin(th)))));}
 for(let n=0;n<5;n++){const j=(n+1)%5;i.push(k+n,k+j,k+5+j,k+n,k+5+j,k+5+n);}i.push(k,k+2,k+1,k,k+3,k+2,k,k+4,k+3,k+5,k+6,k+7,k+5,k+7,k+8,k+5,k+8,k+9);
}
/** Return ordinary SceneObjects, exact table coordinates, separate stitch
 * piece and closed fabric shell. Surface includes fabric thickness and hem. */
export function createLinenCloth(options={}){
 const {id='linen',material:customMaterial=material,stitches=true}=options;if(typeof id!=='string'||!id)throw Error('linen ID required');
 const surface=createLinenSurface(options),{map,options:o}=surface,{revision,width,length}=o,N=revision==='refined'?112:44,M=revision==='refined'?104:40,p=[],i=[];
 const count=(N+1)*(M+1),at=(x,z)=>z*(N+1)+x;
 for(const layer of ['top','bottom'])for(let z=0;z<=M;z++)for(let x=0;x<=N;x++)p.push(...map(x/N,z/M)[layer]);
 for(let z=0;z<M;z++)for(let x=0;x<N;x++){const a=at(x,z),b=at(x+1,z),c=at(x,z+1),d=at(x+1,z+1);i.push(a,d,b,a,c,d,count+a,count+b,count+d,count+a,count+d,count+c);}
 // Trace perimeter clockwise viewed from above; connect same grid positions
 // between top/bottom without duplicate seam vertices.
 const edge=[];for(let x=0;x<=N;x++)edge.push(at(x,0));for(let z=1;z<=M;z++)edge.push(at(N,z));for(let x=N-1;x>=0;x--)edge.push(at(x,M));for(let z=M-1;z>0;z--)edge.push(at(0,z));
 for(let j=0;j<edge.length;j++){const a=edge[j],b=edge[(j+1)%edge.length];i.push(a,b,count+b,a,count+b,count+a);}
 const common={groupId:id,category:'cloth',position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true};
 const result=[{...common,id:id+'-fabric',part:'closed-woven-fabric-and-folded-hem',mesh:mesh(p,i),material:customMaterial}];
 // Stitch centers are sampled from actual triangular rendered surface, not
 // analytic cloth height alone. This preserves contact in the coarse A too.
 const sampleGridTop=(u,v)=>{const a=clamp(u,0,1)*N,b=clamp(v,0,1)*M,ix=Math.min(N-1,Math.floor(a)),iz=Math.min(M-1,Math.floor(b)),f=a-ix,g=b-iz;
  const ids=f>=g?[at(ix,iz),at(ix+1,iz),at(ix+1,iz+1)]:[at(ix,iz),at(ix,iz+1),at(ix+1,iz+1)],weights=f>=g?[1-f,f-g,g]:[1-g,g-f,f];return[0,1,2].map(k=>ids.reduce((sum,id,j)=>sum+p[id*3+k]*weights[j],0));};
 if(stitches){const sp=[],si=[],inset=.010/Math.min(width,length),r=rng(o.seed+771);for(let edge=0;edge<4;edge++){
   const sideLength=edge%2?length:width,count=Math.max(2,Math.floor(sideLength/.0043));for(let k=0;k<count;k++){
    const t=edge+(k+.12)/count,dt=(.45+.13*r())/count,[u,v]=perimeterAt(t,inset),[U,V]=perimeterAt(t+dt,inset),a=sampleGridTop(u,v),b=sampleGridTop(U,V);a[1]+=.00022;b[1]+=.00022;segmentTube(sp,si,a,b,.00023+.000055*r());
   }}if(si.length)result.push({...common,id:id+'-thread',part:'metric-hem-stitches',mesh:mesh(sp,si),material:threadMaterial});}
 return result;
}
