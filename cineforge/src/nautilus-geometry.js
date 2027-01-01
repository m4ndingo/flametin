/** Original mathematical seashell: an exponentially expanding, swept whorl
 * with a true hollow terminal chamber and connected wall/lip, no imported assets.
 * Scene units are arbitrary; the scene descriptor supplies physical calibration.
 */
import {mesh,fbm,noise2,rock,parametric} from './geometry.js';
const TAU=Math.PI*2;
const clamp=(v,l=0,h=1)=>Math.max(l,Math.min(h,v));
const smooth=t=>{t=clamp(t);return t*t*(3-2*t)};
const norm=v=>{const d=Math.hypot(...v);return v.map(x=>x/d)};
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const mul=(a,s)=>a.map(v=>v*s);
const mix=(a,b,t)=>a+(b-a)*t;
const lerp=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
const seeded=s=>()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296};
function compactPart(m,indices){
 // The complete shell is welded and normals are computed once. Material
 // zones use compact views retaining precisely the same normals at boundaries.
 const map=new Map(),p=[],n=[],ix=[];
 for(const a of indices){let b=map.get(a);if(b===undefined){b=p.length/3;map.set(a,b);p.push(...m.positions.subarray(a*3,a*3+3));n.push(...m.normals.subarray(a*3,a*3+3));}ix.push(b);}
 return mesh(p,ix,n);
}
function boundsOf(p){const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let i=0;i<p.length;i++){let k=i%3;lo[k]=Math.min(lo[k],p[i]);hi[k]=Math.max(hi[k],p[i]);}return{min:lo,max:hi,dimensions:hi.map((v,i)=>v-lo[i])};}
/** Surface coordinate t travels clockwise through three revolutions, with
 * r(t)=R exp(g(t−T)). φ goes around the oval section. The end of the
 * centerline curls out toward +Z so that the terminal mouth faces the viewer.
 * The innermost coil is closed; the shell wall continues into a genuine
 * receding, capped chamber. No plane/polygon is placed across the mouth.
 * Baseline/refined preserve t/phi grid, pigments and topology.
 * Experimental opt-in terminal controls: apertureScallop retracts the upper
 * lip along the sweep tangent; terminalCurl changes only its forward bend;
 * apertureFlatten shrinks the axial section toward its lower rim.
 * These are research probes, not a certified self-intersection-free range.
 * In particular scallop=.42 fails sampled wall-facing offsets; do not make
 * it an active asset. mouthCenter/mouthAxis describe the centerline, not a
 * displaced nonplanar rim; measure the returned aperture points directly. */
export function createNautilusShell({revision='refined',seed=821,turns=3,segments=624,sectionSegments=52,radius=1,growth=.188,apertureScallop=0,terminalCurl=null,apertureFlatten=0}={}){
 if(!Number.isFinite(apertureFlatten)||apertureFlatten<0||apertureFlatten>.65||(terminalCurl!==null&&(!Number.isFinite(terminalCurl)||terminalCurl<.12||terminalCurl>.72))||!Number.isFinite(apertureScallop)||apertureScallop<0||apertureScallop>.50||!['baseline','refined'].includes(revision)||!Number.isInteger(segments)||segments<96||segments>1100||!Number.isInteger(sectionSegments)||sectionSegments<24||sectionSegments>96||!(radius>0)||!(growth>.08&&growth<.35)||!(turns>1&&turns<4))throw Error('invalid nautilus dimensions');
 const refined=revision==='refined',T=turns*TAU,angEnd=-.42,rng=seeded(seed),phase=rng()*TAU;
 const positions=[],indices=[],zones=Array.from({length:10},()=>[]);
 // Progressive forward excursion bends just the terminal chamber. Radius
 // and shell face stay coiled, so there is no detached tubular appendage.
 function path(t){const r=radius*Math.exp(growth*(t-T)),a=angEnd+T-t,q=clamp((t-(T-1.42))/1.42);const z=(terminalCurl??(refined?.54:.38))*radius*q*q*q;return {r,a,p:[r*Math.cos(a),r*Math.sin(a),z]};}
 function section(t,phi,inside=false){
  const {r,a,p}=path(t);const e=[Math.cos(a),Math.sin(a),0];
  const d=norm(add(path(Math.min(T,t+.0001)).p,mul(path(Math.max(0,t-.0001)).p,-1)));
  const radial=norm(add(e,mul(d,-dot(e,d)))),axial=cross(d,radial);
  const end=smooth((t-(T-1.25))/1.25),r0=r*(refined?.523:.50)+r*(refined?.035:.018)*end;
  const z0=r*(refined?.70:.66)+r*(refined?.10:.08)*end;
  // Subtle rounded ribbing follows the actual growth section and scales
  // down toward the apex. A finer two-scale relief is resolved by the grid.
  const f=t+ .014*Math.sin(phi*2+phase) +.007*Math.sin(phi*5+phase*.6+t*.8);
  const strengths=refined?(.005*Math.sin(f*50.5)+.0032*Math.sin(f*22.2)+.0018*Math.sin(f*78.0)):0;
  const shape=refined?1+.022*Math.sin(phi*2+phase+.22*t)+.014*Math.cos(phi*3-.3*t):1;
  const shapeZ=refined?1+.018*Math.sin(phi*3+t*.4)+.012*Math.cos(phi*6+.4*t):1;
  // Wall thickness is real. Near aperture, a continuous turned margin
  // creates nacre rim rather than a colored flat cap or fake cutout.
  const thickness=radius*(.010+.005*end);
  let rr=r0*shape*(1+strengths),zz=z0*shapeZ*(1+strengths*.65);
  // Asymmetric terminal compression retains the lower supporting lip.
  const flatten=zz*apertureFlatten*end**2; zz-=flatten;
  if(inside){rr-=thickness;zz-=thickness;}
  // Aperture edge irregularity, smoothly attenuating in the chamber.
  const lip=(refined?.020*radius*Math.sin(phi*2+.7)*end**6:0) - apertureScallop*radius*(.5+.5*Math.sin(phi))**1.35*end**3;
  return add(add(add(p,mul(radial,Math.cos(phi)*rr)),mul(axial,Math.sin(phi)*zz-flatten)),mul(d,lip));
 }
 function palette(t,phi){
  // Natural growth markings sweep round the whorl and curve across the
  // lateral face. Palette-index topology is identical across A/B variants.
  const wav=19.5*t+1.65*Math.sin(phi)+.36*Math.sin(2*phi+phase)+.40*Math.sin(t*5.2+.65*Math.sin(phi*3))+ .22*Math.sin(t*26+phi*6+phase);
  const brown=smooth((Math.sin(wav)-.05)/.60)*(1-smooth((t-(T-.8))/.8));
  const innerFade=smooth((Math.exp(growth*(t-T))-.08)/.32);
  const pat=brown*innerFade*(.88+.12*Math.sin(13*t+3*phi+phase));
  return Math.min(7,Math.max(0,Math.round(pat*7)));
 }
 function vertex(p){const k=positions.length/3;positions.push(...p);return k;}
 function tri(a,b,c,zone){indices.push(a,b,c);zones[zone].push(a,b,c);}
 function ring(t,inside=false){return Array.from({length:sectionSegments},(_,i)=>vertex(section(t,TAU*i/sectionSegments,inside)));}
 function join(a,b,getZone){for(let i=0;i<sectionSegments;i++){let k=(i+1)%sectionSegments,zone=getZone(i);tri(a[i],a[k],b[k],zone);tri(a[i],b[k],b[i],zone);}}
 const outer=[];
 for(let j=0;j<=segments;j++){
  const t=T*j/segments,rr=ring(t);outer.push(rr);
  if(j>0)join(outer[j-1],rr,k=>palette(T*(j-.5)/segments,TAU*(k+.5)/sectionSegments));
 }
 const apex=vertex(path(0).p);
 for(let i=0;i<sectionSegments;i++)tri(apex,outer[0][(i+1)%sectionSegments],outer[0][i],0);
 const innerSegments=64,inner=[];
 for(let j=0;j<=innerSegments;j++){
  const t=T-1.48*j/innerSegments,rr=ring(t,true);inner.push(rr);
  if(!j)join(outer[segments],rr,()=>8);
  else join(inner[j-1],rr,()=>9);
 }
 // Curved terminal septum lies deep in the hollow chamber. It closes the
 // solid shell wall but does not block the aperture itself.
 const chamberEnd=path(T-1.48).p,cap=vertex(chamberEnd);
 for(let i=0;i<sectionSegments;i++)tri(cap,inner[innerSegments][i],inner[innerSegments][(i+1)%sectionSegments],9);
 // A fixed 21° roll balances the heavy left whorl and the lip on the
 // same support plane; recompute anchor after the roll, in both A/B.
 const roll=.368,cr=Math.cos(roll),sr=Math.sin(roll),rotate=p=>[cr*p[0]-sr*p[1],sr*p[0]+cr*p[1],p[2]];
 for(let i=0;i<positions.length;i+=3){const p=rotate(positions.slice(i,i+3));positions[i]=p[0];positions[i+1]=p[1];positions[i+2]=p[2];}
 const raw=boundsOf(positions);for(let i=1;i<positions.length;i+=3)positions[i]-=raw.min[1];
 const complete=mesh(positions,indices),bounds=boundsOf(complete.positions);
 const parts=zones.map((ix,k)=>({id:k<8?'shell-mark-'+k:k===8?'shell-lip':'shell-chamber',role:k<8?'pigment':k===8?'lip':'chamber',zone:k,mesh:compactPart(complete,ix)}));
 const mouthCenter=rotate(path(T).p);mouthCenter[1]-=raw.min[1];
 const aperture=[...inner[0]].map(i=>Array.from(complete.positions.subarray(i*3,i*3+3)));
 const mouthAxis=rotate(norm(add(path(T).p,mul(path(T-.001).p,-1))));
 return{parts,mesh:complete,bounds,mouthCenter,mouthAxis,aperture,wallThickness:radius*.015,chamberLength:1.48,seed,revision,apertureScallop,terminalCurl,apertureFlatten};
}
/** Rounded stone with support plane at Y=0, unique seeded organic silhouette. */
export function createBeachPebble({seed=1,size=[.25,.12,.19],detail=5}={}){
 const m=rock(seed,detail),p=m.positions.slice(),a=boundsOf(p),scale=size.map((v,i)=>v/a.dimensions[i]);
 for(let i=0;i<p.length;i+=3){p[i]=(p[i]-(a.min[0]+a.max[0])*.5)*scale[0];p[i+1]=(p[i+1]-a.min[1])*scale[1];p[i+2]=(p[i+2]-(a.min[2]+a.max[2])*.5)*scale[2];}
 return mesh(p,m.indices);
}
/** Scatter low-poly, real granular mineral grains with stable seeded groups. */
export function createBeachGrains({seed=21,count=1600,region=[-2.7,2.7,-.9,3.8],heightAt=()=>0,accept=()=>true,paletteCount=4}={}){
 const rand=seeded(seed),groups=Array.from({length:paletteCount},()=>({p:[],i:[],count:0}));const [x0,x1,z0,z1]=region;
 let made=0;
 for(let k=0;k<count*5&&made<count;k++){
  const x=mix(x0,x1,rand()),z=mix(z0,z1,rand());if(!accept(x,z))continue;
  const w=.004+.012*Math.pow(rand(),2.0),d=w*(.65+.55*rand()),h=w*(.24+.32*rand()),a=rand()*TAU,c=Math.cos(a),s=Math.sin(a),y=heightAt(x,z)-h*.17;
  const g=groups[Math.floor(rand()*paletteCount)],base=g.p.length/3;
  const pp=[[-w*.5,0,0],[0,0,d*.5],[w*.5,0,0],[0,0,-d*.5],[0,h,0],[0,-h*.30,0]];
  for(const [u,v,q] of pp)g.p.push(x+c*u-s*q,y+v,z+s*u+c*q);
  g.i.push(...[0,1,4,1,2,4,2,3,4,3,0,4,0,5,1,1,5,2,2,5,3,3,5,0].map(i=>i+base));g.count++;made++;
 }
 return groups.filter(g=>g.count).map((g,k)=>({id:'sand-grains-'+k,count:g.count,mesh:mesh(g.p,g.i)}));
}
