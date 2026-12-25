/** Seeded procedural fruit, basketry and stall geometry. Y-up, metres.
 * Parts carry semantic roles; callers supply materials and object IDs.
 * Baseline and refined keep physical dimensions and part names stable.
 */
import {mesh,parametric,sphere,cylinder,box,lathe,sweep,roundedBox} from './geometry.js';
import {leafMesh} from './organic-geometry.js';
const TAU=Math.PI*2, clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const seeded=seed=>{let s=seed>>>0;return ()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296)};
const validSize=(...a)=>{if(!a.every(x=>Number.isFinite(x)&&x>0))throw Error('Invalid geometry dimensions');};
const part=(part,role,mesh,position=[0,0,0],rotation=[0,0,0],scale=[1,1,1])=>({part,role,mesh,position,rotation,scale});
function merge(meshes){
 const p=[],n=[],ix=[];for(const m of meshes){let b=p.length/3;for(const v of m.positions)p.push(v);for(const v of m.normals)n.push(v);for(const i of m.indices)ix.push(i+b);}
 return mesh(p,ix,n);
}
function fit(source,w,h,d){
 const p=source.positions.slice();let ymin=Infinity,ymax=-Infinity,xmax=0,zmax=0;
 for(let i=0;i<p.length;i+=3){xmax=Math.max(xmax,Math.abs(p[i]));zmax=Math.max(zmax,Math.abs(p[i+2]));ymin=Math.min(ymin,p[i+1]);ymax=Math.max(ymax,p[i+1]);}
 for(let i=0;i<p.length;i+=3){p[i]*=w/(2*xmax);p[i+1]=(p[i+1]-ymin)*h/(ymax-ymin);p[i+2]*=d/(2*zmax);}
 return mesh(p,source.indices);
}
function bodyProfile(type,u,v,phase,refined){
 const a=-TAU*u,t=v,s=Math.max(0,Math.sin(Math.PI*t));let r,y=t,dx=0,dz=0,lobe=1;
 if(type==='apple'){
  r=Math.pow(s,refined?.62:.80)*(1+.12*Math.exp(-(((t-.72)/.25)**2)));
  if(refined){
   // Polar calyx/stem dimples and five weak lobes near the shoulders.
   y-=.10*Math.exp(-(((1-t)/.11)**2));y+=.035*Math.exp(-((t/.105)**2));
   lobe+=.036*Math.cos(5*a+phase)*(.24+.76*Math.abs(2*t-1))+.023*Math.sin(2*a+phase+t*2);
   dx=.025*Math.sin(t*5+phase)*s;dz=.018*Math.sin(t*4-phase)*s;
  }
 }else if(type==='pear'){
  r=Math.pow(s,refined?.61:.82)*(1+.52*Math.exp(-(((t-.27)/.25)**2))-.48*clamp((t-.45)/.45,0,1));
  if(refined){
   y+=.027*Math.exp(-((t/.105)**2));y-=.035*Math.exp(-(((1-t)/.095)**2));
   r*=1+.04*Math.sin(3*a+phase+t*3)+.025*Math.cos(2*a-phase);
   dx=.115*Math.pow(t,1.8)*Math.cos(phase)*s;dz=.075*Math.pow(t,1.6)*Math.sin(phase)*s;
  }
 }else{
  r=Math.pow(s,refined?.79:.90);
  if(refined){
   y-=.024*Math.exp(-(((1-t)/.09)**2));y+=.017*Math.exp(-((t/.09)**2));
   // Subtle real peel relief: small nonuniform surface variation, no bitmap.
   lobe+=.009*Math.sin(a*19+t*32+phase)*Math.sin(a*13-t*25)+.013*Math.sin(3*a+t*7+phase)*s;
  }
 }
 return [dx+Math.cos(a)*r*lobe,y,dz+Math.sin(a)*r*lobe];
}
export function createFruit({type='apple',width=.22,height=.23,depth=.22,seed=1,revision='refined'}={}){
 if(!['apple','pear','orange'].includes(type)||!['baseline','refined'].includes(revision))throw Error('Invalid fruit type/revision');
 validSize(width,height,depth);const refined=revision==='refined',rand=seeded(seed),phase=rand()*TAU;
 const seg=refined?(type==='orange'?52:44):24,rings=refined?(type==='orange'?34:30):18;
 const raw=parametric((u,v)=>bodyProfile(type,u,v,phase,refined),seg,rings,{wrapU:true,poleVStart:true,poleVEnd:true});
 const body=fit(raw,width,height,depth),parts=[part('body','skin',body)];
 const stemH=height*(type==='pear'?.14:type==='orange'?.038:.095),stemR=width*(type==='orange'?.025:.018);
 const stemBase=height*(refined?(type==='apple'?.91:type==='pear'?.967:.976):.982);
 const bend=stemH*(rand()-.5)*.8;
 const stem=refined?sweep([[0,stemBase,0],[bend*.35,stemBase+stemH*.46,.002],[bend,stemBase+stemH,.004]],stemR,7):cylinder(stemR,stemR*.87,stemH,7);
 parts.push(refined?part('stem','stem',stem):part('stem','stem',stem,[0,stemBase+stemH*.5,0]));
 // Small calyx is real five-point geometry at the stalk attachment.
 const p=[],n=[],idx=[],r=width*(type==='orange'?.065:.038),y=stemBase+height*.008;
 for(let i=0;i<5;i++){
  const a=i*TAU/5+phase,k=p.length/3;
  p.push(0,y+.004,0,r*Math.cos(a-.24),y,r*Math.sin(a-.24),r*1.35*Math.cos(a),y+.002,r*1.35*Math.sin(a),r*Math.cos(a+.24),y,r*Math.sin(a+.24));
  idx.push(k,k+1,k+2,k,k+2,k+3);
 }
 parts.push(part('calyx','calyx',mesh(p,idx)));
 // A deterministic minority of pears/apples has a surviving folded leaf.
 if(type==='pear'&&seed%3===0||type==='apple'&&seed%5===0){
  const origin=[bend*.5,stemBase+stemH*.62,.003],dir=[Math.cos(phase),.22,Math.sin(phase)],leaf=leafMesh(origin,dir,width*.34,width*.095,{segments:refined?6:3,curve:refined?.18:.08,fold:.25,serration:.09,seed});
  parts.push(part('leaf','leaf',leaf));
 }
 // Conservative cross-section envelope sampled from the actual body mesh,
 // used by authored placement, not a rigid-body dynamics claim.
 const bins=Array.from({length:32},()=>[0,0]);
 for(let i=0;i<body.positions.length;i+=3){let y=body.positions[i+1]/height*31,k=clamp(Math.round(y),0,31);bins[k][0]=Math.max(bins[k][0],Math.abs(body.positions[i]));bins[k][1]=Math.max(bins[k][1],Math.abs(body.positions[i+2]));}
 for(let k=1;k<31;k++)if(bins[k][0]===0)bins[k]=[Math.max(bins[k-1][0],bins[k+1][0]),Math.max(bins[k-1][1],bins[k+1][1])];
 const envelopeAt=y=>{if(y<0||y>height)return [0,0];let k=clamp(Math.floor(y/height*31),0,30),t=y/height*31-k;return [bins[k][0]*(1-t)+bins[k+1][0]*t,bins[k][1]*(1-t)+bins[k+1][1]*t];};
 return {parts,envelopeAt,dimensions:[width,height,depth],type};
}
function ellipseTube(rx,rz,y,thickness,{segments=144,sides=7,wave=()=>[0,0]}={}){
 return parametric((u,v)=>{const a=-TAU*u,b=TAU*v,[radial,vertical]=wave(a),r=thickness*Math.cos(b);return[(rx+radial+r)*Math.cos(a),y+vertical+thickness*Math.sin(b),(rz+radial+r)*Math.sin(a)];},segments,sides,{wrapU:true,wrapV:true});
}
export function createBasket({width=1.65,depth=1.05,height=.25,seed=1,revision='refined'}={}){
 validSize(width,depth,height);if(!['baseline','refined'].includes(revision))throw Error('Invalid basket revision');
 const refined=revision==='refined',rx=width/2,rz=depth/2,parts=[];
 const base=lathe([[0,0],[.75,0],[.80,.018],[.80,.034],[0,.034]],72);
 parts.push(part('base','base',base,[0,0,0],[0,0,0],[rx,1,rz]));
 const reeds=[],stakes=[],rim=[],n=56,course=15,pitch=(height-.045)/course,rand=seeded(seed);
 if(!refined){
  const shell=lathe([[.78,.024],[.84,height*.38],[.96,height*.84],[1,height],[.974,height],[.91,height*.82],[.80,.052]],72);
  reeds.push(mesh(shell.positions.map((x,i)=>i%3===0?x*rx:i%3===2?x*rz:x),shell.indices));
  for(let j=0;j<course;j++){
   const t=j/course,r=.79+.20*t;
   reeds.push(ellipseTube(rx*r,rz*r,.033+j*pitch,.006,{segments:80,sides:5}));
  }
 }else{
  // Alternating over-under horizontal reeds; opposite phase on successive rows.
  for(let j=0;j<course;j++){
   const y=.035+j*pitch,t=y/height,r=.78+.22*Math.sin(t*Math.PI*.5),drift=rand()*.0015;
   reeds.push(ellipseTube(rx*r,rz*r,y,.0072,{segments:n*3,sides:6,wave:a=>[.009*Math.cos(a*n/2+Math.PI*j)+.0025*Math.sin(5*a+j*.7),.0025*Math.sin(a*3+j*.9)+drift]}));
  }
  for(let j=0;j<n;j++){
   const a=j*TAU/n+rangeSmall(rand),path=[];
   for(let k=0;k<=course;k++){const t=k/course,y=.025+(height-.025)*t,r=.78+.22*Math.sin(t*Math.PI*.5),w=.008*Math.cos(k*Math.PI+j*Math.PI);path.push([(rx*r+w)*Math.cos(a),y,(rz*r+w)*Math.sin(a)]);}
   stakes.push(sweep(path,.0071,6));
  }
 }
 // Stable roles for controls and inventory. Baseline vertical stakes are
 // simpler straight reeds; refinement has alternating radial weave.
 if(!refined)for(let j=0;j<n;j++){
  const a=j*TAU/n;stakes.push(sweep([[rx*.80*Math.cos(a),.028,rz*.80*Math.sin(a)],[rx*Math.cos(a),height,rz*Math.sin(a)]],.0065,6));
 }
 for(let k=0;k<3;k++){
  const phase=k*TAU/3;
  rim.push(ellipseTube(rx-.008,rz-.008,height-.005+k*.004,.009,{segments:refined?168:96,sides:7,wave:refined?a=>[.008*Math.cos(a*28+phase),.005*Math.sin(a*28+phase)]:()=>[0,0]}));
 }
 parts.push(part('reeds','wicker',merge(reeds)),part('stakes','wicker',merge(stakes)),part('rim','rim',merge(rim)));
 return {parts,dimensions:[width,height,depth],bottomY:.035,rimY:height};
}
const rangeSmall=rand=>(rand()-.5)*.009;
export function createStall({seed=1,revision='refined'}={}){
 const refined=revision==='refined',rand=seeded(seed),parts=[];
 const plank=(name,role,pos,size,rotation=[0,0,0])=>parts.push(part(name,role,refined?roundedBox(...size,Math.min(...size)*.08,1):box(...size),pos,rotation));
 // Wooden tabletop surface y=.96, structural beams below, dark cabin behind.
 for(let i=0;i<7;i++){const z=-.69+i*.23;plank('table-plank-'+i,'wood',[0,.91,z],[2.65,.10,.225],[0,0,0]);}
 plank('table-front','wood',[0,.80,.80],[2.68,.17,.10]);plank('table-back','wood',[0,.80,-.80],[2.68,.17,.10]);
 for(const x of [-1.12,1.12]){plank('leg-'+x,'wood',[x,.38,.55],[.13,.76,.14]);plank('back-leg-'+x,'wood',[x,.38,-.55],[.13,.76,.14]);plank('post-'+x,'wood',[x,1.77,-.55],[.14,1.74,.16]);}
 for(let i=0;i<8;i++)plank('rear-board-'+i,'backwood',[-1.28+i*.365,1.72,-1.23],[.35,1.52,.07]);
 plank('rear-shelf','wood',[0,1.42,-.98],[2.45,.07,.45]);plank('crossbeam','wood',[0,2.38,-.58],[2.46,.13,.14]);
 // Crates flank the central basket, deliberately subordinate to the fruit.
 for(const side of [-1,1]){
  const x=side*1.30,z=-.14;plank('crate-base-'+side,'wood',[x,.985,z],[.56,.05,.51]);
  for(let j=0;j<3;j++){plank('crate-front-'+side+'-'+j,'wood',[x,1.04+j*.09,z+.25],[.56,.075,.035]);plank('crate-side-'+side+'-'+j,'wood',[x-side*.28,1.04+j*.09,z],[.035,.075,.51]);}
 }
 // Clamped cloth, actual draped curvature; refined cloth has long irregular folds.
 const cloth=parametric((u,v)=>{const x=-1.38+2.76*u,z=-1.25+1.27*v;
  const sag=.10*Math.sin(Math.PI*u)*(.4+.6*v),fold=refined?.030*Math.sin(u*TAU*7+v*.85)*Math.sin(Math.PI*v)+.014*Math.sin(u*TAU*13-v*.8)*v:0;
  return[x,2.43-.45*v-sag+fold,z];},refined?62:20,refined?28:12);
 parts.push(part('awning','fabric',cloth));
 const hem=Array.from({length:65},(_,i)=>{const u=i/64;return[-1.38+2.76*u,1.98-.10*Math.sin(Math.PI*u)+(refined?.014*Math.sin(u*TAU*13-.8):0),.02]});
 parts.push(part('awning-hem','fabric',sweep(hem,.009,6)));
 // A small earthenware jug in shadow on the rear shelf.
 const jug=lathe([[0,0],[.12,0],[.15,.04],[.17,.16],[.14,.28],[.07,.33],[.065,.36],[.065,.34]],32);
 parts.push(part('jug','ceramic',jug,[-.65,1.455,-.94]));
 return {parts};
}
