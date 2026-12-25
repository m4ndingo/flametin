// Procedural Y-up precision spur gears. True involute flanks and real cut-out spokes; finite sampled root transition approximates (not simulates) the cutter.
import {mesh} from './geometry.js';
const TAU=Math.PI*2;
const finite=x=>Number.isFinite(x),mod=(a,b)=>((a%b)+b)%b;
const inv=x=>x-Math.atan(x),param=(r,rb)=>Math.sqrt(Math.max(0,(r/rb)**2-1));
export function involuteGearOutline({teeth=24,module=.1,pressureAngle=26,backlash=.013,flankSamples=8,tipSamples=4,rootSamples=3}={}){
 if(!Number.isInteger(teeth)||teeth<8||teeth>160||!finite(module)||module<=0||!finite(pressureAngle)||pressureAngle<14||pressureAngle>35||!finite(backlash)||backlash<0||backlash>=module*.35||![flankSamples,tipSamples,rootSamples].every(n=>Number.isInteger(n)&&n>=1&&n<=32))throw RangeError('gear profile options');
 const pitchRadius=module*teeth/2,baseRadius=pitchRadius*Math.cos(pressureAngle*Math.PI/180),rootRadius=pitchRadius-1.25*module,outerRadius=pitchRadius+module;
 const pitchAngle=TAU/teeth,halfAtPitch=(Math.PI*module/2-backlash)/(2*pitchRadius);
 const angleAt=r=>halfAtPitch+inv(param(pitchRadius,baseRadius))-inv(param(r,baseRadius));
 const flankStart=Math.max(baseRadius,rootRadius+.10*module),rootHalf=Math.min(pitchAngle*.48,angleAt(flankStart)+pitchAngle*.09);
 const tipHalf=angleAt(outerRadius),flankHalf=angleAt(flankStart);
 if(!(rootRadius>0&&rootHalf>flankHalf&&flankHalf>tipHalf&&tipHalf>0))throw RangeError('unsupported involute tooth geometry');
 const t0=param(flankStart,baseRadius),t1=param(outerRadius,baseRadius),polar=[];
 for(let tooth=0;tooth<teeth;tooth++){
  const c=tooth*pitchAngle,add=(a,r)=>polar.push([c+a,r]);
  add(-pitchAngle/2,rootRadius);add(-rootHalf,rootRadius);
  for(let k=1;k<rootSamples;k++){const u=k/rootSamples,q=u*u*(3-2*u);add(-rootHalf+(rootHalf-flankHalf)*u,rootRadius+(flankStart-rootRadius)*q);}
  for(let k=0;k<=flankSamples;k++){const t=t0+(t1-t0)*k/flankSamples,r=baseRadius*Math.sqrt(1+t*t);add(-angleAt(r),r);}
  for(let k=1;k<tipSamples;k++)add(-tipHalf+2*tipHalf*k/tipSamples,outerRadius);
  for(let k=flankSamples;k>=0;k--){const t=t0+(t1-t0)*k/flankSamples,r=baseRadius*Math.sqrt(1+t*t);add(angleAt(r),r);}
  for(let k=rootSamples-1;k>=1;k--){const u=k/rootSamples,q=u*u*(3-2*u);add(rootHalf-(rootHalf-flankHalf)*u,rootRadius+(flankStart-rootRadius)*q);}
  add(rootHalf,rootRadius);
 }
 return {teeth,module,pitchRadius,baseRadius,rootRadius,outerRadius,pitchAngle,pressureAngle,backlash,polar};
}
export function createInvoluteSpurGear({thickness=.20,boreRadius=.042,hubRadius,webOuterRadius,spokes=0,spokeHalfAngle=.13,spokePhase=0,bevel=.015,...outlineOptions}={}){
 const O=involuteGearOutline(outlineOptions),rr=O.rootRadius;hubRadius=hubRadius??rr*.34;webOuterRadius=webOuterRadius??rr*.82;
 if(![thickness,boreRadius,hubRadius,webOuterRadius,spokeHalfAngle,spokePhase,bevel].every(finite)||thickness<=0||boreRadius<=0||hubRadius<=boreRadius||webOuterRadius<=hubRadius||webOuterRadius>=rr||!Number.isInteger(spokes)||spokes<0||spokes>12||spokes===1||spokeHalfAngle<=0||spokes>0&&spokeHalfAngle>=Math.PI/spokes||bevel<0||bevel>=Math.min(thickness*.49,rr-webOuterRadius))throw RangeError('gear solid options');
 // Insert exact spoke boundaries into angular tessellation: welded radial hole sides.
 const start=O.polar[0][0],polar=O.polar.map(a=>a.slice());
 if(spokes){const pitch=TAU/spokes;
  for(let s=0;s<spokes;s++)for(const sign of [-1,1]){
   const a=start+mod(spokePhase+s*pitch+sign*spokeHalfAngle-start,TAU);let k=0;while(k+1<O.polar.length&&O.polar[k+1][0]<a)k++;
   const [a0,r0]=O.polar[k], [a1,r1]=k+1<O.polar.length?O.polar[k+1]:[start+TAU,O.polar[0][1]];
   if(a-a0>1e-8&&a1-a>1e-8)polar.push([a,r0+(r1-r0)*(a-a0)/(a1-a0)]);
  }polar.sort((a,b)=>a[0]-b[0]);
 }
 const N=polar.length,P=[],I=[],idx=(s,j)=>s*N+j,next=j=>(j+1)%N,quad=(a,b,c,d)=>I.push(a,b,c,a,c,d),y0=-thickness/2,y1=thickness/2;
 // 8 top/bottom rings; extra two full-radius rings form real bevel.
 for(let ring=0;ring<8;ring++)for(const [a,rt] of polar){const j=ring%4,r=[boreRadius,hubRadius,webOuterRadius,rt-bevel][j],y=ring<4?y0:y1;P.push(r*Math.cos(a),y,r*Math.sin(a));}
 if(bevel>0)for(const y of [y0+bevel,y1-bevel])for(const [a,r] of polar)P.push(r*Math.cos(a),y,r*Math.sin(a));
 const isSpoke=j=>{if(!spokes)return true;const a=(polar[j][0]+(j+1<N?polar[j+1][0]:start+TAU))*.5,pitch=TAU/spokes;return Math.abs(mod(a-spokePhase+pitch/2,pitch)-pitch/2)<spokeHalfAngle;};
 for(let j=0;j<N;j++){
  const k=next(j),active=[true,isSpoke(j),true];
  for(let r=0;r<3;r++)if(active[r]){quad(idx(r,j),idx(r+1,j),idx(r+1,k),idx(r,k));quad(idx(r+4,j),idx(r+4,k),idx(r+5,k),idx(r+5,j));}
  quad(idx(0,j),idx(0,k),idx(4,k),idx(4,j));
  const bands=bevel>0?[3,8,9,7]:[3,7];for(let b=0;b+1<bands.length;b++)quad(idx(bands[b],j),idx(bands[b+1],j),idx(bands[b+1],k),idx(bands[b],k));
  if(!active[1]){quad(idx(1,j),idx(5,j),idx(5,k),idx(1,k));quad(idx(2,j),idx(2,k),idx(6,k),idx(6,j));if(isSpoke((j+N-1)%N))quad(idx(1,j),idx(2,j),idx(6,j),idx(5,j));if(isSpoke(k))quad(idx(1,k),idx(5,k),idx(6,k),idx(2,k));}
 }
 return mesh(P,I);
}
// External mesh pairs separate planes and B coaxial; N_a*theta_a+N_b*theta_b constant.
export const WATCH_GEAR_LAYOUT=Object.freeze([
 {id:'a',teeth:30,center:[-1.60,.48,.15],spokes:5,hubRadius:.32,webOuterRadius:.98,spokeHalfAngle:.135},
 {id:'b-pinion',teeth:11,center:[.245,.48,.15],spokes:0,hubRadius:.12,webOuterRadius:.27,spokeHalfAngle:.135},
 {id:'b-wheel',teeth:24,center:[.245,.78,.15],spokes:4,hubRadius:.26,webOuterRadius:.72,spokeHalfAngle:.150},
 {id:'c',teeth:14,center:[1.955,.78,.15],spokes:3,hubRadius:.14,webOuterRadius:.38,spokeHalfAngle:.17}
]);
export function watchGearAngles(time=0,{revision='baseline'}={}){if(!finite(time)||!['baseline','refined'].includes(revision))throw RangeError('invalid gear time/revision');const fine=revision==='refined',a=.15*time,b=(fine?Math.PI/22:0)-a*30/11,c=Math.PI/(fine?28:14)-b*24/14;return [a,b,b,c];}
const brass={kind:'brass',color:[.69,.49,.21],roughness:.27,metallic:.92,grain:.25},steel={kind:'steel',color:[.60,.64,.65],roughness:.23,metallic:.94,grain:.20},MAT={brass,steel},cache=new Map();
export function createWatchGearTrain(time=0,{revision='baseline',materials={}}={}){
 if(!['baseline','refined'].includes(revision))throw RangeError('gear train revision');const fine=revision==='refined',angs=watchGearAngles(time,{revision}),mats={...MAT,...materials},out=[];
 const push=(id,mesh,material,position,rotation=0,part='gear')=>out.push({id:'h-gear-'+id,groupId:'h-gear-train',category:'watch-gear',part,mesh,material,position:[...position],rotation:[0,rotation,0],scale:[1,1,1],castShadow:true});
 for(const [k,g] of WATCH_GEAR_LAYOUT.entries()){
  const key=revision+g.id;if(!cache.has(key))cache.set(key,createInvoluteSpurGear({teeth:g.teeth*(fine?2:1),module:fine?.045:.09,pressureAngle:26,backlash:fine?.009:.018,thickness:.20,boreRadius:.042,hubRadius:g.hubRadius,webOuterRadius:g.webOuterRadius,spokes:fine?g.spokes:0,spokeHalfAngle:g.spokeHalfAngle,bevel:fine?.008:0,flankSamples:fine?5:2,tipSamples:fine?3:1,rootSamples:fine?2:1}));
  push(g.id,cache.get(key),g.id==='b-pinion'||g.id==='c'?mats.steel:mats.brass,g.center,angs[k]);
 }
 // Solid steel axle fits with small radial clearance in true bore.
 function axleMesh(h){const P=[],I=[],N=32;for(const y of [-h/2,h/2])for(let j=0;j<N;j++){const a=j*TAU/N;P.push(.0405*Math.cos(a),y,.0405*Math.sin(a));}P.push(0,-h/2,0,0,h/2,0);for(let j=0;j<N;j++){const k=(j+1)%N;I.push(2*N,j,k,2*N+1,N+k,N+j,j,N+j,N+k,j,N+k,k);}return mesh(P,I);}
 for(const [name,x,z,y] of [['a',-1.60,.15,.58],['b',.245,.15,.88],['c',1.955,.15,.88]]){if(!cache.has('axle'+name))cache.set('axle'+name,axleMesh(y-.16));push('axle-'+name,cache.get('axle'+name),mats.steel,[x,(.16+y)/2,z],0,'axle');}
 return out;
}
