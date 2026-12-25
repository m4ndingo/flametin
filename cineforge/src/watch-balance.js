// Original procedural balance, bearings and hairspring. Y-up dimensions in
// study units; HOROLOGIUM uses 1 unit ~ 5 mm. No textures or premade assets.
// The spring is a closed rectangular-section spiral, not a wire decal. Static
// pose only: no claim of an escapement simulation, elasticity or ruby optics.
import {mesh} from './geometry.js';
const TAU=Math.PI*2;
const material=(kind,color,roughness,metallic,grain=0)=>Object.freeze({kind,color,roughness,metallic,grain});
export const watchBalanceMaterials=Object.freeze({
 balance:material('brass',[.64,.42,.18],.29,.87,.10),
 steel:material('steel',[.62,.65,.68],.27,.92,.07),
 cockpit:material('steel',[.67,.67,.64],.32,.90,.08),
 spring:material('steel',[.12,.23,.40],.25,.84,.025),
 ruby:material('default',[.43,.018,.12],.16,.06,.02),
 seat:material('steel',[.72,.72,.69],.25,.94,.06),
 bushing:material('brass',[.48,.35,.19],.34,.83,.07)
});
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const wrapAngle=a=>Math.atan2(Math.sin(a),Math.cos(a));
const finite=(n,name)=>{if(!Number.isFinite(n))throw RangeError(name);return n};
const pos=(v,name)=>{if(!Array.isArray(v)||v.length!==2||!v.every(Number.isFinite))throw RangeError(name);return v};
const positive=(v,name)=>{if(!Number.isFinite(v)||v<=0)throw RangeError(name);return v};
const addQuad=(i,a,b,c,d,flip=false)=>flip?i.push(a,c,b,a,d,c):i.push(a,b,c,a,c,d);
// Shared indexed polar cells generate one manifold solid with actual holes.
// Every occupied cell has top and bottom; walls only where its neighbor is
// empty. Varying angle at radial vertices permits curved tapered spokes.
function polarSolid(radii,n,occupancy,pointAngle,low,high){
 const p=[],i=[],lookup=new Map(),cells=[];
 for(let j=0;j<radii.length-1;j++){
  const row=[];for(let k=0;k<n;k++)row.push(!!occupancy(j,k));
  cells.push(row);
 }
 const on=(j,k)=>j>=0&&j<cells.length&&cells[j][(k%n+n)%n];
 const vertex=(j,k,top)=>{
  k=(k%n+n)%n;const key=j+':'+k+':'+Number(top);
  let id=lookup.get(key);if(id!=null)return id;
  const r=radii[j],a=pointAngle(j,k);
  id=p.length/3;lookup.set(key,id);p.push(r*Math.cos(a),(top?high:low)(j,k),r*Math.sin(a));return id;
 };
 const plane=(j,k,top)=>[vertex(j,k,top),vertex(j+1,k,top),vertex(j+1,k+1,top),vertex(j,k+1,top)];
 const side=(a,b,A,B)=>addQuad(i,b,a,A,B);
 for(let j=0;j<cells.length;j++)for(let k=0;k<n;k++){
  if(!on(j,k))continue;
  const [a,b,c,d]=plane(j,k,true),[A,B,C,D]=plane(j,k,false);
  addQuad(i,a,d,c,b);addQuad(i,A,B,C,D);
  if(!on(j-1,k))side(a,d,A,D);
  if(!on(j+1,k))side(c,b,C,B);
  if(!on(j,k-1))side(b,a,B,A);
  if(!on(j,k+1))side(d,c,D,C);
 }
 return mesh(p,i);
}
// Shared indexed profile of revolution; closed ring or solid with welded poles.
function revolve(profile,n,closed=true){
 const p=[],i=[],rows=[];
 for(const [r,y] of profile){
  if(r===0){const id=p.length/3;p.push(0,y,0);rows.push(Array(n).fill(id));continue;}
  const row=[];for(let k=0;k<n;k++){let a=-TAU*k/n;row.push(p.length/3);p.push(r*Math.cos(a),y,r*Math.sin(a));}rows.push(row);
 }
 for(let j=0;j<rows.length-(closed?0:1);j++)for(let k=0;k<n;k++){
  const a=rows[j][k],b=rows[j][(k+1)%n],c=rows[(j+1)%rows.length][k],d=rows[(j+1)%rows.length][(k+1)%n];
  if(a!==b)i.push(a,b,d);if(c!==d)i.push(a,d,c);
 }
 return mesh(p,i);
}
function ringProfile(ri,ro,lo,hi,bevel,n){
 const b=Math.min(bevel,(ro-ri)*.29,(hi-lo)*.28);
 return revolve([[ri,lo+b],[ri+b,lo],[ro-b,lo],[ro,lo+b],[ro,hi-b],[ro-b,hi],[ri+b,hi],[ri,hi-b]],n);
}
function pinProfile(r,lo,hi,bevel,n){
 const b=Math.min(bevel,r*.35,(hi-lo)*.28);
 return revolve([[0,lo],[r-b,lo],[r,lo+b],[r,hi-b],[r-b,hi],[0,hi]],n,false);
}
/** Three-spoke balance wheel with connected pierced rim and hub. Refined
 * profile has gently swept spokes and radial edge bevels, not extra sprites.
 * radius = largest rim radius, thickness = wheel's complete Y envelope. */
export function createBalanceWheelMesh({radius=1.25,thickness=.18,revision='baseline'}={}){
 positive(radius,'balance radius');positive(thickness,'balance thickness');
 if(!['baseline','refined'].includes(revision))throw RangeError('balance revision');
 const refined=revision==='refined',n=refined?180:72,rr=refined?[.070,.085,.20,.27,.39,.55,.72,.86,1.055,1.080,1.225,1.25]:[.070,.24,.58,1.07,1.25],s=radius/1.25,r=rr.map(x=>s*x);
 const step=TAU/n;
 const center=j=>.19+(refined?.42*Math.sin(clamp((rr[j]-.25)/.82,0,1)*Math.PI*.83):0);
 const angle=(j,k)=>k*step+center(j);
 const occupied=(j,k)=>{
  if(rr[j+1]<=(refined?.27:.24)+1e-8||rr[j]>=(refined?1.055:1.07)-1e-8)return true;
  const spoke=TAU/3,local=wrapAngle((k+.5)*step*3)/3,mid=(rr[j]+rr[j+1])*.5;
  const width=refined?(.105+.047*Math.sin(clamp((mid-.27)/.8,0,1)*Math.PI)):.12;
  return Math.abs(local)<Math.max(step*.75,width/mid);
 };
 const inset=j=>refined&&[0,8,11].includes(j)?thickness*.15:0;
 return polarSolid(r,n,occupied,angle,j=>inset(j),j=>thickness-inset(j));
}
/** True narrow rectangular ribbon (thickness in radial plane, height along Y)
 * following an Archimedean centerline. The outer angle is held fixed across
 * revisions; each end capped and all longitudinal seams share indices. */
export function createHairspringMesh({innerRadius=.205,outerRadius=.87,turns=6.125,width=.016,height=.038,y=1.05,outerAngle=Math.PI,samplesPerTurn=96}={}){
 [innerRadius,outerRadius,turns,width,height].forEach((v,i)=>positive(v,'spring dimension '+i));finite(y,'spring y');finite(outerAngle,'spring angle');
 if(outerRadius<=innerRadius||width>=(outerRadius-innerRadius)/turns*.45||turns<1||turns>12||!Number.isInteger(samplesPerTurn)||samplesPerTurn<24||samplesPerTurn>256)throw RangeError('spring shape');
 const p=[],idx=[],count=Math.ceil(turns*samplesPerTurn),span=turns*TAU,dr=(outerRadius-innerRadius)/span,start=outerAngle-span;
 for(let j=0;j<=count;j++){
  const a=start+span*j/count,r=innerRadius+(outerRadius-innerRadius)*j/count,c=Math.cos(a),s=Math.sin(a);
  const x=r*c,z=r*s,tx=dr*c-r*s,tz=dr*s+r*c,L=Math.hypot(tx,tz),nx=tz/L,nz=-tx/L;
  // Viewed along tangent, cycle cross-section around outward normal.
  for(const [offset,h] of [[-.5,0],[.5,0],[.5,height],[-.5,height]])p.push(x+offset*width*nx,y+h,z+offset*width*nz);
 }
 for(let j=0;j<count;j++)for(let k=0;k<4;k++){
  const n=(k+1)%4,a=j*4+k,b=j*4+n,c=(j+1)*4+n,d=(j+1)*4+k;
  addQuad(idx,a,b,c,d);
 }
 addQuad(idx,3,2,1,0);const e=count*4;addQuad(idx,e,e+1,e+2,e+3);
 // Check signed volume; if orientation convention changed with a future
 // sweep frame, reverse once; never flip individual surfaces.
 let v=0;for(let k=0;k<idx.length;k+=3){const a=idx[k]*3,b=idx[k+1]*3,c=idx[k+2]*3;v+=p[a]*(p[b+1]*p[c+2]-p[b+2]*p[c+1])+p[a+1]*(p[b+2]*p[c]-p[b]*p[c+2])+p[a+2]*(p[b]*p[c+1]-p[b+1]*p[c]);}
 if(v<0)for(let k=0;k<idx.length;k+=3)[idx[k+1],idx[k+2]]=[idx[k+2],idx[k+1]];
 return mesh(p,idx);
}
// Cock with actual circular pivot aperture and one long curved arm at west.
function balanceCock(radius,refined,base){
 const n=refined?144:72,rr=[.20,.245,.31,.42,.65,.87,1.11,1.32,1.50,1.63,1.68],r=rr.map(x=>radius*x/1.25);
 const angle=(j,k)=>k*TAU/n+Math.PI+(refined?.085*Math.sin(Math.PI*clamp((rr[j]-.31)/1.37,0,1)):0);
 const occupied=(j,k)=>rr[j+1]<=.31||Math.abs(wrapAngle((k+.5)*TAU/n))<(.18+.05*Math.sin(rr[j]*2))/Math.max(.38,(rr[j]+rr[j+1])*.5);
 const lo=j=>base+((refined&&[0,10].includes(j))?.018:0),hi=j=>base+.15-((refined&&[0,10].includes(j))?.018:0);
 return polarSolid(r,n,occupied,angle,lo,hi);
}
// Opaque, faceted polished watch-jewel proxy, true through bore. The color
// comes from the material, not a claim of transmission or crystal optics.
export function createPivotJewelMesh({bore=.032,radius=.118,lo=1.29,hi=1.38,revision='baseline'}={}){
 [bore,radius].forEach((v,i)=>positive(v,'jewel radius '+i));finite(lo,'jewel lo');finite(hi,'jewel hi');
 if(radius<=bore||hi<=lo||!['baseline','refined'].includes(revision))throw RangeError('jewel options');
 const d=hi-lo,w=radius-bore,n=revision==='refined'?64:32;
 return revolve([[bore,lo+d*.1],[bore+w*.18,lo],[radius-w*.12,lo],[radius,lo+d*.38],[radius-w*.07,hi-d*.28],[radius-w*.31,hi],[bore+w*.24,hi-d*.075],[bore,hi-d*.31]],n);
}
const DEFAULT_PIVOTS=[
 {id:'a',center:[-1.6,.15],axleTop:.58},
 {id:'b',center:[.245,.15],axleTop:.88},
 {id:'c',center:[1.955,.15],axleTop:.88}
];
const cache=new Map();
function makeParts(revision,radius){
 const key=revision+':'+radius; if(cache.has(key))return cache.get(key);
 const ref=revision==='refined',n=ref?64:32,s=radius/1.25;
 const wheel=createBalanceWheelMesh({radius,thickness:.18,revision});
 const spring=createHairspringMesh({innerRadius:.205*s,outerRadius:.87*s,turns:ref?6.125:4.125,width:.016*s,height:.038,y:1.035,outerAngle:Math.PI,samplesPerTurn:ref?104:54});
 const cock=balanceCock(radius,ref,1.22);
 const bolt=pinProfile(.070*s,1.37,1.43,.013,n),
 weight=pinProfile(.045*s,.98,1.027,.007,ref?24:12),
 spindle=pinProfile(.026*s,.035,1.49,.004,24),
 collet=ringProfile(.026*s,.205*s,1.035,1.077,.010,n),
 hubSleeve=ringProfile(.026*s,.070*s,.80,1.035,.006,n),
 stud=pinProfile(.034*s,1.035,1.22,.006,24),
 post=pinProfile(.16*s,.15,1.22,.014,n),
 lowerSeat=revolve([[.036*s,.025],[.090*s,.025],[.090*s,.15],[.155*s,.15],[.18*s,.195],[.15*s,.22],[.115*s,.68],[.14*s,.73],[.036*s,.73]],n);
 const lowerJewel=createPivotJewelMesh({bore:.035*s,radius:.119*s,lo:.73,hi:.785,revision});
 const upperSeat=revolve([[.113*s,1.22],[.20*s,1.22],[.20*s,1.37],[.245*s,1.37],[.245*s,1.405],[.23*s,1.43],[.115*s,1.43],[.113*s,1.40]],n);
 const upperJewel=createPivotJewelMesh({bore:.032*s,radius:.116*s,lo:1.39,hi:1.467,revision});
 const trainSeat=revolve([[.112,1.05],[.20,1.05],[.20,1.28],[.245,1.28],[.245,1.31],[.230,1.335],[.114,1.335],[.112,1.305]],n);
 const trainJewel=createPivotJewelMesh({bore:.032,radius:.114,lo:1.305,hi:1.36,revision});
 const parts={wheel,spring,cock,bolt,weight,spindle,collet,hubSleeve,stud,post,lowerSeat,lowerJewel,upperSeat,upperJewel,trainSeat,trainJewel};cache.set(key,parts);return parts;
}
/** Reusable balance assembly. The default positions align HOROLOGIUM's train.
 * Optional pivots=[] for a standalone balance. Center is [x,z], baseY shifts
 * the complete assembly vertically; radius scales wheel and mounting widths.
 * Geometry is static at any time (no escapement / spring simulation claim).
 */
export function createWatchBalance(t=0,{revision='baseline',id='h-balance',center=[-.5,2.4],radius=1.25,baseY=0,pivots=DEFAULT_PIVOTS,materials={}}={}){
 finite(t,'time');finite(baseY,'baseY');positive(radius,'radius');pos(center,'center');
 if(!['baseline','refined'].includes(revision)||typeof id!=='string'||!id||!Array.isArray(pivots))throw RangeError('balance options');
 const mt={...watchBalanceMaterials,...materials},s=radius/1.25,parts=makeParts(revision,radius),out=[];
 const put=(part,m,mat,x=center[0],z=center[1],group='balance')=>out.push({id:id+'-'+part,groupId:id+'-'+group,category:'watch-balance',part,mesh:m,material:mt[mat],position:[x,baseY,z],rotation:[0,0,0],scale:[1,1,1],castShadow:true});
 put('wheel',parts.wheel,'balance');out[out.length-1].position[1]+=.8;
 put('hairspring',parts.spring,'spring');put('collet',parts.collet,'steel');put('hub-sleeve',parts.hubSleeve,'steel');
 put('lower-bearing',parts.lowerSeat,'bushing');put('lower-jewel',parts.lowerJewel,'ruby');
 put('pivot',parts.spindle,'steel');put('cock',parts.cock,'cockpit');
 put('upper-seat',parts.upperSeat,'seat');put('upper-jewel',parts.upperJewel,'ruby');
 put('spring-anchor',parts.stud,'steel',center[0]-.87*s,center[1]);
 put('cock-support',parts.post,'steel',center[0]-1.53*s,center[1]);
 put('cock-fastener',parts.bolt,'steel',center[0]-1.53*s,center[1]);
 for(let k=0;k<8;k++){const a=TAU*(k+.28)/8;put('rim-weight-'+k,parts.weight,'steel',center[0]+1.156*s*Math.cos(a),center[1]+1.156*s*Math.sin(a));}
 const ids=new Set();
 for(const q of pivots){
  if(!q||typeof q.id!=='string'||!q.id||ids.has(q.id)||!Number.isFinite(q.axleTop)||q.axleTop<.15||q.axleTop>=1.35)throw RangeError('pivot descriptor');ids.add(q.id);const [x,z]=pos(q.center,'pivot center');
  put('train-'+q.id+'-seat',parts.trainSeat,'seat',x,z,'bearings');
  put('train-'+q.id+'-jewel',parts.trainJewel,'ruby',x,z,'bearings');
  put('train-'+q.id+'-shaft',pinProfile(.026,q.axleTop,1.355,.004,24),'steel',x,z,'bearings');
 }
 return out;
}
