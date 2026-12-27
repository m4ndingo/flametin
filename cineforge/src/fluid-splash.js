/**
 * Deterministic water-entry crown, rim breakup, ballistic spray & aeration.
 * Units: metres, seconds, cubic metres, kg. Asset-free; NOT a coupled CFD solver.
 * Parameterized thin volume shell, approximate flat-level ballistic impacts.
 * Integration: bake ball once -> createSplashSystem -> feed landingEvents to
 * heightfield -> sample(t, surfaceAt, ballAt) every render frame.
 */
import {mat4TRS,mat4TransformPoint,vec3Add,vec3Sub,vec3Scale,vec3Cross,vec3Dot,vec3Normalize,vec3Lerp} from './math.js';
const TAU=2*Math.PI, G=9.81;
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a),0,1);return u*u*(3-2*u)};
const lerp=(a,b,t)=>a+(b-a)*t;
const hash=(n,s)=>{let x=(n^s)>>>0;x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);return ((x^(x>>>16))>>>0)/4294967296};
const finite=x=>Number.isFinite(x);
const volume=r=>4*Math.PI*r**3/3;
const material=(depth=.012)=>({kind:'water-clear-droplet',color:[.85,.94,.98],roughness:.035,grain:0,metallic:0,depth,absorption:[.16,.045,.02]});
const foamMat={kind:'default',color:[.65,.76,.73],roughness:.83,grain:.39,metallic:0};
function geometry(p,i){
 const n=new Float32Array(p.length), pp=new Float32Array(p), ii=new Uint32Array(i);
 for(let k=0;k<ii.length;k+=3){const a=3*ii[k],b=3*ii[k+1],c=3*ii[k+2],x=pp[b]-pp[a],y=pp[b+1]-pp[a+1],z=pp[b+2]-pp[a+2],u=pp[c]-pp[a],v=pp[c+1]-pp[a+1],w=pp[c+2]-pp[a+2];const cx=y*w-z*v,cy=z*u-x*w,cz=x*v-y*u;
  for(const q of [a,b,c]){n[q]+=cx;n[q+1]+=cy;n[q+2]+=cz;}}
 for(let k=0;k<n.length;k+=3){const l=Math.hypot(n[k],n[k+1],n[k+2]);if(l>1e-14){n[k]/=l;n[k+1]/=l;n[k+2]/=l}else n[k+1]=1}
 return {positions:pp,indices:ii,normals:n};
}
function closedDrop(segments=12,rings=7){
 const p=[0,-1,0],idx=[];
 for(let j=1;j<rings;j++)for(let i=0;i<segments;i++){const phi=Math.PI*(j/rings-.5),a=TAU*i/segments;p.push(Math.cos(phi)*Math.cos(a),Math.sin(phi),Math.cos(phi)*Math.sin(a))}
 const bottom=0,top=p.length/3;p.push(0,1,0);
 const ri=(j,i)=>1+(j-1)*segments+((i%segments+segments)%segments);
 for(let k=0;k<segments;k++)idx.push(bottom,ri(1,k),ri(1,k+1));
 for(let j=1;j<rings-1;j++)for(let k=0;k<segments;k++){const a=ri(j,k),b=ri(j,k+1),c=ri(j+1,k),d=ri(j+1,k+1);idx.push(a,c,d,a,d,b)}
 for(let k=0;k<segments;k++)idx.push(top,ri(rings-1,k+1),ri(rings-1,k));
 return geometry(p,idx);
}
const dropMesh=closedDrop();
const object=(id,mesh,material,position=[0,0,0],scale=[1,1,1],rotation=[0,0,0],category='spray')=>({id,groupId:category,part:id,category,mesh,material,position,scale,rotation,castShadow:false});
/** Positive signed volume for outward triangle winding. */
export function signedMeshVolume(mesh){let sum=0;const p=mesh.positions,i=mesh.indices;for(let k=0;k<i.length;k+=3){const a=3*i[k],b=3*i[k+1],c=3*i[k+2];sum+=p[a]*(p[b+1]*p[c+2]-p[b+2]*p[c+1])+p[a+1]*(p[b+2]*p[c]-p[b]*p[c+2])+p[a+2]*(p[b]*p[c+1]-p[b+1]*p[c]);}return sum/6;}
export function createSplashSystem({
 impactTime=1.091667,impactSpeed=4.33,centerX=-.15,centerZ=.12,ballRadius=.34,
 waterLevel=0,seed=14329,densityRatio=.45,dropCount=104,waterDensity=1000,
 surfaceAt: initialSurfaceAt, breakup = "sector", entryCapFraction, rimPerforation = false, rimWrinkles = false
}={}){
 if(![impactTime,impactSpeed,centerX,centerZ,ballRadius,waterLevel,seed,densityRatio,dropCount,waterDensity].every(finite)||impactTime<0||ballRadius<=0||impactSpeed===0||densityRatio<=0||waterDensity<=0||dropCount<0||dropCount>800||!Number.isInteger(dropCount))throw Error('invalid splash parameters');
 if(entryCapFraction!==undefined&&(!finite(entryCapFraction)||entryCapFraction<=0||entryCapFraction>1))throw Error('invalid measured entry cap fraction');
 if(!['sector','coherent-rim','coherent-ligaments'].includes(breakup))throw Error('invalid splash breakup mode');
 if(typeof rimPerforation!=='boolean'||(rimPerforation&&breakup!=='coherent-rim'))throw Error('rim perforation requires coherent-rim breakup');
 if(typeof rimWrinkles!=='boolean'||(rimWrinkles&&breakup!=='coherent-rim'))throw Error('rim wrinkles require coherent-rim breakup');
 const speed=Math.abs(impactSpeed), R=ballRadius, ratio=speed/Math.sqrt(G*R);
 // Optional measured first-compression water cap. A light hollow sphere
 // displaces much less liquid on entry than the entire sphere volume used by
 // the older heuristic. Recover contact radius from spherical cap fraction
 // and scale the geometric spray envelope using a bounded entry velocity proxy.
 let contactScale=1,entryVelocityScale=1,entryVolumeScale=1;
 if(entryCapFraction!==undefined){
  let a=0,b=2;for(let i=0;i<32;i++){const h=(a+b)/2;if(h*h*(3-h)/4<entryCapFraction)a=h;else b=h;}
  const h=(a+b)/2;contactScale=h>=1?1:Math.max(.15,Math.sqrt(Math.max(0,h*(2-h))));
  entryVolumeScale=entryCapFraction;entryVelocityScale=Math.max(.15,Math.pow(entryCapFraction,.25));
 }
 const S=R*contactScale,scale=S/.34, tScale=Math.sqrt(scale)*Math.sqrt(entryVelocityScale), energy=.5*waterDensity*densityRatio*volume(R)*speed*speed;
 // A deliberately conservative ejected volume estimate, derived from sphere
 // size and impact Froude number; unmodeled displaced volume remains in bath.
 const ejectedBudget=volume(R)*clamp(.0043*ratio,.001,.012)*entryVolumeScale;
 const duration=.345*tScale, breakStart=.145*tScale, fragmentEnd=.325*tScale;
 const uplift=speed*clamp(.75+.04*(ratio-2),.55,.88)*entryVelocityScale;
 const N=12, phase=TAU*hash(1,seed), phase2=TAU*hash(2,seed);
 const angleOffset=phase/N;
 const crestH=e=>.82*Math.max(0,uplift*e-.5*G*e**2)*smooth(0,.026*tScale,e)*(1-smooth(.16*tScale,duration,e));
 const radialBase=e=>S*(.24+.84*(1-Math.exp(-e/(.037*tScale))))+speed*entryVelocityScale*e*.105;
 function profile(a,v,e,ballY){
  const normalT=e/tScale, f=crease(a), h=crestH(e);
  let base=radialBase(e);
  // Exclude the solid sphere at the actual waterline when sample provides center.
  if(finite(ballY)){const d=waterLevel-ballY;const contact=Math.sqrt(Math.max(0,R*R-d*d));base=Math.max(base,contact+.004*scale)}
  // Crown flares into tapered, wavy, ligament-like teeth with unequal heights.
  const taper=.025*Math.sin(a*7+normalT*18+phase2)+.018*Math.cos(a*17-normalT*21);
  const asym=.52+.43*(.5+.5*Math.sin(a+phase2))**1.5+.10*Math.sin(2*a-phase);
  const turbulence=Math.sin(Math.PI*v)*Math.sin(a*23+v*12-normalT*25)*S*.037*smooth(0,.06*tScale,e);
  const rimF=.10*Math.sin(17*a+phase)*v**4+.06*Math.sin(29*a+phase2)*v**5;
  const height=Math.max(0,h*asym*(.55+.41*f+.10*Math.sin(3*a+phase2)+rimF)*(v**.72)*(1-.11*v**5+.075*Math.sin(v*8.7+a*5+normalT*16))+turbulence);
  const rr=base+(S*.24+speed*entryVelocityScale*e*.14)*Math.sin(v*Math.PI*.56)+S*.11*Math.sin(Math.PI*v)+S*(taper+.065*f*v**3+.07*Math.sin(a*21+v*14-normalT*23)*Math.sin(Math.PI*v))*smooth(0,.08*tScale,e)*(v**.65);
  return [rr,height];
 }
 function crease(a){const tooth=.5+.5*Math.cos(N*(a-angleOffset)+.35*Math.sin(a*7+phase2)+.16*Math.sin(a*19-phase));return clamp(.24+.72*tooth**1.05+.14*Math.cos(a*5+phase2),0,1)}
 // Sample a physical sheet with finite thickness. Geometry (including end caps)
 // remains orientable and closed even when split into disconnected sectors.
 function crown(t,surfaceAt,ballY){
  const e=t-impactTime;if(e<=.002*tScale||e>=duration||crestH(e)<.0015*scale)return null;
  const frag=smooth(breakStart,fragmentEnd,e), gap=frag*.51;
  const connected=breakup!=='sector', attached=breakup==='coherent-ligaments';
  const sectors=!connected&&gap>1e-4?N:1, nr=connected?14:10, na=connected?288:sectors===1?192:16;
  // A free edge is advected continuously into unequal notches. Unlike splitting
  // the entire annulus into slabs, the lower sheet remains one connected film.
  // This is a geometric tearing proxy, not pressure/strain-solved fracture.
  function rimTop(a){
   const angular=N*(a-angleOffset)+.35*Math.sin(a*7+phase2)+.16*Math.sin(a*19-phase);
   const valley=.5-.5*Math.cos(angular);
   const onset=breakStart+tScale*.016*(.5+.5*Math.sin(a*5+phase));
   const advance=smooth(onset,.272*tScale,e);
   const depth=.82+.10*Math.sin(a*3+phase2)+.05*Math.cos(a*7-phase);
   return Math.max(.12,1-advance*depth*valley**.95);
  }
  // Geometric model of a thinning connected film opening holes, not a
  // solved membrane instability. Each bounded hole is a contiguous discrete
  // ellipse with nested angular intervals and its own deterministic onset.
  // Retain root and top rings, leave solid radial ribs between holes, then
  // stitch inner/outer exposed edges to make a closed, orientable volume.
  const holes=new Set();
  if(rimPerforation){
   const span=na/N;
   for(let s=0;s<N;s++){
    const h=k=>hash(11350+61*s+k,seed);
    if(h(0)<.1)continue;
    const onset=(.082+.052*h(1))*tScale;
    const growth=smooth(onset,onset+(.051+.025*h(2))*tScale,e);
    if(growth<.08)continue;
    const ic=Math.round(span*(s+.5)+span*.19*(h(3)-.5)),jc=8+Math.round(2*h(4));
    const rw=(4.0+4.0*h(5))*growth,rh=(2.0+1.6*h(6))*growth;
    for(let j=2;j<nr-1;j++){
     const v=(j-jc)/Math.max(rh,1e-6);if(Math.abs(v)>1)continue;
     const width=Math.floor(rw*Math.sqrt(Math.max(0,1-v*v)));
     for(let q=-width;q<=width;q++)holes.add(j*na+((ic+q+na)%na));
    }
   }
  }
  const isHole=(j,i)=>holes.has(j*na+(i%na+na)%na);
  const p=[],indices=[];
  let area=0;
  // Estimated physical volume decreases as rims thin and hand off to drops.
  const nominalFilm=ejectedBudget*.85*smooth(0,.055*tScale,e)*(1-smooth(.115*tScale,.325*tScale,e));
  // Transfer debit follows the same selected physical drop volumes: once
  // released the allocation stays debited from the film, even after landing.
  // This is a local prescribed reservoir, not a fully conservative CFD bath.
  const debit=attached?ligaments.reduce((sum,d)=>sum+d.v*ligamentGrowth(d,t),0):0;
  const target=Math.max(0,nominalFilm-debit);
  // First build shell surfaces. Use surface-integrated area estimate for thickness.
  const slices=[];
  for(let s=0;s<sectors;s++){
   const cyclic=sectors===1,arc=TAU/sectors,count=cyclic?na:na+1;
   const die=(.237+.10*hash(s+614,seed))*tScale;
   const survive=cyclic?1:1-smooth(die-.045*tScale,die,e);
   if(survive<.025)continue;
   let A=0;const points=[];
   for(let j=0;j<=nr;j++){
    const v=j/nr;
    // Tearing grows at the crest first, keeping the roots close and the
    // tear edges curved instead of cutting each sheet into straight plates.
    const gapAt=cyclic?0:1-(1-gap*(.17+.83*v**1.45)*(.85+.15*hash(s+50,seed)))*lerp(.44,1,survive);
    const twist=cyclic?0:gapAt*.22*Math.sin(s*2.7+v*5.4)*Math.sin(Math.PI*v);
    const a0=cyclic?angleOffset:angleOffset+(s-.5+gapAt*.5+twist)*arc;
    const span=arc*(1-gapAt);
    for(let i=0;i<count;i++){
     const a=a0+span*i/na;
     const fluidV=connected?v*rimTop(a):v;
     let [r,h]=profile(a,fluidV,e,ballY);
     if(connected){
      // Preserve the calculated root and actual (unnotched) crest, but let
      // the interior rise smoothly before turning outward. The old high
      // frequency mid-sheet folds read as individual flat glass petals.
      // Shared angular perturbations remain coherent through the depth.
      const [r0,h0]=profile(a,0,e,ballY),[r1,h1]=profile(a,1,e,ballY);
      const u=fluidV, blend=smooth(.064*tScale,.125*tScale,e);
      const bulge=Math.sin(Math.PI*u);
      const curveR=lerp(r0,r1,.28*u+.72*u*u)+S*.020*bulge*Math.sin(a*11+phase2+e/tScale*8);
      const curveH=lerp(h0,h1,u**.83)+S*.012*bulge*Math.sin(a*8-phase-e/tScale*10);
      r=lerp(r,curveR,blend);h=Math.max(0,lerp(h,curveH,blend));
      h*=1-.14*frag*(1-u);
      if(rimWrinkles){
       // Bounded geometric corrugations advected towards the moving rim.
       // Fade to zero at both root and top so the rim/launch envelope is
       // unchanged. Intermodulate wavelengths to avoid evenly spaced strips.
       const env=Math.sin(Math.PI*v)**1.35*smooth(.025*tScale,.09*tScale,e)*(1-.32*frag);
       const adv=e/tScale*19, warp=.59*Math.sin(a*7+phase2)+.32*Math.sin(a*17-phase);
       const x=TAU*(1.15*v+.36*v*v)-adv;
       const fold=.67*Math.sin(x*1.35+11*a+warp)+.33*Math.sin(x*2.15-19*a+phase2);
       const lace=Math.sin(x*2.55+29*a+warp);
       // No heightfield or material changes. Displacements in radial and
       // vertical directions make actual surface curvature, not normal noise.
       r+=S*.045*env*(fold+.24*lace);
       h=Math.max(0,h+S*.023*env*(Math.cos(x*1.6+11*a+warp)+.30*Math.sin(x*2.15-19*a+phase2)));
      }
     }
     if(!cyclic){const edge=smooth(0,.37,Math.min(i/na,1-i/na));h*=lerp(1,lerp(.46,1,edge),smooth(breakStart,breakStart+.055*tScale,e))*lerp(1,.77,frag)*Math.sqrt(survive);}
     const ca=Math.cos(a),sa=Math.sin(a);
     // At entry the true displaced surface may be substantially higher than
     // still level. Enforce sphere clearance at every sheet sample, not just
     // the still-water cross-section of the ball.
     let x=centerX+ca*r,z=centerZ+sa*r,surface=surfaceAt(t,x,z),sy=finite(surface)?surface:waterLevel;
     let y=sy+(h+.00135*scale)*(1-.11*frag*v);
     if(finite(ballY))for(let k=0;k<4;k++){
      const delta=y-ballY,required=R*R-delta*delta;
      if(required<=0||r>=Math.sqrt(required)+.0055*scale)break;
      r=Math.sqrt(required)+.0055*scale;
      x=centerX+ca*r;z=centerZ+sa*r;surface=surfaceAt(t,x,z);sy=finite(surface)?surface:waterLevel;
      y=sy+(h+.00135*scale)*(1-.11*frag*v);
     }
     points.push({x,y,z,a,v:fluidV,r,h,sy})
    }
   }
   const at=(j,i)=>j*count+(cyclic?i%count:i);
   for(let j=0;j<nr;j++)for(let i=0;i<na;i++){
    if(isHole(j,i))continue;
    const q0=points[at(j,i)],q1=points[at(j,i+1)],q2=points[at(j+1,i)],q3=points[at(j+1,i+1)];
    const tri=(a,b,c)=>{const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z,u=c.x-a.x,v=c.y-a.y,w=c.z-a.z;return .5*Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u)};
    A+=tri(q0,q2,q3)+tri(q0,q3,q1);
   }
   area+=A;slices.push({points,count,cyclic,at});
  }
  if(!slices.length)return null;
  const thick=clamp(target/Math.max(.001,area),.0004*scale,.006*scale);
  const quad=(a,b,c,d)=>indices.push(a,b,c,a,c,d);
  for(const {points,count,cyclic,at} of slices){
   const start=p.length/3, ns=points.length;
   for(let side of [-1,1])for(const q of points){const dt=thick*(1-.64*q.v)*(.78+.36*crease(q.a));
    const xx=q.x+side*.5*dt*Math.cos(q.a),zz=q.z+side*.5*dt*Math.sin(q.a),sy=surfaceAt(t,xx,zz);
    p.push(xx,q.y+(finite(sy)?sy-q.sy:0)-side*.05*dt,zz)}
   const inAt=(j,i)=>start+at(j,i),outAt=(j,i)=>start+ns+at(j,i);
   for(let j=0;j<nr;j++)for(let i=0;i<na;i++){
    if(isHole(j,i))continue;
    // Viewed externally, surfaces must point outside each closed water volume.
    const a=outAt(j,i),b=outAt(j,i+1),c=outAt(j+1,i),d=outAt(j+1,i+1);
    quad(a,c,d,b);
    const ai=inAt(j,i),bi=inAt(j,i+1),ci=inAt(j+1,i),di=inAt(j+1,i+1);
    quad(ai,bi,di,ci);
    if(rimPerforation){
     // Boundary winding opposes the surviving outer face; the matching
     // inner face also has opposite winding. No coincident open surfaces.
     if(isHole(j,i-1))quad(c,a,ai,ci);
     if(j+1<nr&&isHole(j+1,i))quad(d,c,ci,di);
     if(isHole(j,i+1))quad(b,d,di,bi);
     if(j>0&&isHole(j-1,i))quad(a,b,bi,ai);
    }
   }
   let attachedCount=0,attachedVolume=0;const attachedIds=[],attachments=[];
   for(let i=0;i<na;i++){
    quad(inAt(0,i),outAt(0,i),outAt(0,i+1),inAt(0,i+1));
    const root=[inAt(nr,i),inAt(nr,i+1),outAt(nr,i+1),outAt(nr,i)];
    const transfer=attached&&ligaments.find(d=>t>=d.start&&t<d.birth&&((Math.floor((d.a-angleOffset)/TAU*na)%na+na)%na)===i);
    const handoff=transfer&&appendLigament(p,indices,root,transfer,t,ballY,surfaceAt);
    if(handoff){
     attachments.push(handoff);attachedCount++;attachedIds.push('splash-droplet-'+transfer.i);attachedVolume+=transfer.v*ligamentGrowth(transfer,t);
    }else quad(...root);
   }
   if(attached){slices.attachedCount=attachedCount;slices.attachedVolume=attachedVolume;slices.attachedIds=attachedIds;slices.attachments=attachments;}

   if(!cyclic)for(let j=0;j<nr;j++){
    quad(inAt(j,0),inAt(j+1,0),outAt(j+1,0),outAt(j,0));
    quad(inAt(j,na),outAt(j,na),outAt(j+1,na),inAt(j+1,na));
   }
  }
  if(rimPerforation&&holes.size){
   // Interior vertices of removed cells are not part of the punctured shell.
   const compact=[],remap=new Map();
   for(let k=0;k<indices.length;k++){const old=indices[k];let next=remap.get(old);if(next===undefined){next=compact.length/3;remap.set(old,next);compact.push(...p.slice(old*3,old*3+3));}indices[k]=next;}
   p.length=0;for(const value of compact)p.push(value);
  }
  const m=geometry(p,indices);
  // Ensure exact global orientation for ray-medium entry / exit.
  if(signedMeshVolume(m)<0){for(let j=0;j<indices.length;j+=3)[indices[j+1],indices[j+2]]=[indices[j+2],indices[j+1]];return {mesh:geometry(p,indices),area,thickness:thick,fragments:slices.length,perforatedCells:holes.size,attachedCount:slices.attachedCount??0,attachedVolume:slices.attachedVolume??0,attachedIds:slices.attachedIds??[],attachments:slices.attachments??[]}}
  return {mesh:m,area,thickness:thick,fragments:slices.length,perforatedCells:holes.size,attachedCount:slices.attachedCount??0,attachedVolume:slices.attachedVolume??0,attachedIds:slices.attachedIds??[],attachments:slices.attachments??[]};
 }
 // Droplets emerge from the crown rim rather than from an arbitrary sphere.
 const drops=Array.from({length:dropCount},(_,i)=>{
  const h=n=>hash(100+i*13+n,seed);
  const a=angleOffset+TAU*(i%N)/N+(h(0)-.5)*.24;
  const e=(.08+.185*h(1)**.75)*tScale;
  const [r,height]=profile(a,.91+.09*h(2),e);
  const radius=scale*(.0032+.0092*h(3)**2.1);
  const x=centerX+Math.cos(a)*r,z=centerZ+Math.sin(a)*r;
  const base=initialSurfaceAt?.(impactTime+e,x,z)??waterLevel;
  const y=base+height+.004*scale;
  const radialSpeed=speed*entryVelocityScale*(.16+.30*h(4)),tangential=speed*entryVelocityScale*.10*(h(5)-.5);
  const vx=Math.cos(a)*radialSpeed-Math.sin(a)*tangential, vz=Math.sin(a)*radialSpeed+Math.cos(a)*tangential;
  const vy=clamp(uplift-G*e,0,uplift)*(.28+.55*h(6))+.12*scale+.32*entryVelocityScale*h(7);
  const flight=(vy+Math.sqrt(vy*vy+2*G*Math.max(.0005,y-waterLevel-radius)))/G;
  const land=impactTime+e+flight;
  const dy=vy-G*flight;
  return {i,a,birth:impactTime+e,x,y,z,vx,vy,vz,radius,land,landX:x+vx*flight,landZ:z+vz*flight,landVY:dy,v:volume(radius)}
 });
 const rawDropV=drops.reduce((sum,d)=>sum+d.v,0), shrink=Math.min(1,Math.cbrt(ejectedBudget*.32/Math.max(rawDropV,1e-12)));
 // Recompute flight times after volume budgeting so each event corresponds to actual landing.
 for(const d of drops){
  d.radius*=shrink;d.v=volume(d.radius);
  const flight=(d.vy+Math.sqrt(d.vy*d.vy+2*G*Math.max(.0005,d.y-waterLevel-d.radius)))/G;
  d.land=d.birth+flight;d.landX=d.x+d.vx*flight;d.landZ=d.z+d.vz*flight;d.landVY=d.vy-G*flight;
 }
 // Choose a sparse, deterministic subset of the original droplets. Actual
 // geometry is welded to a removed rim-cap quad until scheduled detach.
 // Keep masses and birth times; extend only selected launch positions.
 const selected=breakup==='coherent-ligaments'?Array.from({length:N},(_,s)=>{
  const choices=drops.filter(d=>d.i%N===s&&d.birth-impactTime>=.126*tScale&&d.birth-impactTime<=.255*tScale&&d.radius>=.0044*scale);
  choices.sort((a,b)=>b.radius-a.radius||a.i-b.i);return choices[0];
 }).filter(Boolean):[];
 // Move selected birth positions to the extended free tip. Same radius/mass
 // and velocity; recompute exactly the corresponding ballistic landings.
 // A caller must use this candidate's landingEvents in the solver bake.
 for(const d of selected){
  const reach=scale*(.056+.035*hash(1800+d.i,seed)),rise=scale*(.065+.055*hash(1900+d.i,seed));
  d.x+=reach*Math.cos(d.a);d.z+=reach*Math.sin(d.a);d.y+=rise;
  const flight=(d.vy+Math.sqrt(d.vy*d.vy+2*G*Math.max(.0005,d.y-waterLevel-d.radius)))/G;
  d.land=d.birth+flight;d.landX=d.x+d.vx*flight;d.landZ=d.z+d.vz*flight;d.landVY=d.vy-G*flight;
 }
 const ligaments=selected.map(d=>({...d,start:d.birth-(.068+.015*hash(1700+d.i,seed))*tScale}));
 const transferInfo=Object.freeze(ligaments.map(d=>Object.freeze({id:'splash-droplet-'+d.i,start:d.start,birth:d.birth,volume:d.v,position:Object.freeze([d.x,d.y,d.z])})));
 function ligamentGrowth(d,t){return smooth(d.start,d.birth-.006*tScale,t)}
 function appendLigament(p,indices,root,d,t,ballY,surfaceAt){
  const read=i=>p.slice(3*i,3*i+3),rp=root.map(read),mean=pts=>pts.reduce((a,b)=>vec3Add(a,b),[0,0,0]).map(x=>x/pts.length);
  const base=mean(rp),g=ligamentGrowth(d,t),u=clamp((t-d.start)/(d.birth-d.start),0,1);
  if(g<.006)return false;
  const target=[d.x,d.y,d.z],center=vec3Lerp(base,target,smooth(0,.90,u));
  const axis=vec3Normalize(vec3Sub(center,base)),dist=Math.hypot(...vec3Sub(center,base));
  if(dist<.0025*scale)return false;
  // Only extend through the free rim cap; an inward tube would fold across
  // the existing film. Geometric checks below preserve sphere/water clearance.
  const outward=vec3Normalize(vec3Cross(vec3Sub(rp[1],rp[0]),vec3Sub(rp[3],rp[0])));
  if(vec3Dot(axis,outward)<.03)return false;
  const vel=Math.hypot(d.vx,d.vy,d.vz),stretch=1+.64+.10*Math.min(3,vel),r=d.radius*Math.cbrt(g),cross=r/Math.sqrt(stretch);
  const yaw=Math.atan2(d.vx,d.vz),tilt=Math.atan2(Math.hypot(d.vx,d.vz),Math.max(.15,Math.abs(d.vy)));
  const mat=mat4TRS(center,[tilt*Math.cos(yaw),0,-tilt*Math.sin(yaw)],[cross,r*stretch,cross]);
  const bp=Array.from({length:dropMesh.positions.length/3},(_,i)=>mat4TransformPoint(mat,dropMesh.positions.subarray(i*3,i*3+3)));
  // Open the bead's root-facing triangle; its remaining boundary is stitched
  // to the neck, so the crown plus beads is a single closed manifold.
  let face=-1,best=Infinity;
  for(let k=0;k<dropMesh.indices.length;k+=3){const q=mean([...dropMesh.indices.subarray(k,k+3)].map(i=>bp[i]));const v=vec3Dot(vec3Sub(q,center),axis);if(v<best){best=v;face=k;}}
  const bi=[...dropMesh.indices.subarray(face,face+3)],end=mean(bi.map(i=>bp[i]));
  const span=Math.hypot(...vec3Sub(end,base));if(span<.0010*scale)return false;
  const neckDir=vec3Normalize(vec3Sub(end,base)),project=v=>vec3Sub(v,vec3Scale(neckDir,vec3Dot(v,neckDir)));
  // Preserve the removed cap's cyclic orientation. The first ring has a
  // narrow root and a continuously thinning central neck, not a separate
  // overlapping capsule. At birth the bead has exactly the old transform.
  const dirs=rp.map(q=>vec3Normalize(project(vec3Sub(q,base))));
  if(dirs.some(v=>Math.hypot(...v)<.1))return false;
  const roundDirs=dirs.flatMap((v,i)=>[v,vec3Normalize(vec3Add(v,dirs[(i+1)%4]))]);
  if(roundDirs.some(v=>Math.hypot(...v)<.1))return false;
  const rings=[],radii=[];
  const bend=vec3Normalize(vec3Cross(neckDir,[0,1,0]));
  const pinch=Math.max(.04,1-smooth(.74,.999,u));
  for(const [f,w] of [[.13,.72],[.34,.57],[.58,.65],[.82,.77]]){
   const neck=Math.max(.00016*scale,r*pinch*w);
   const shift=r*.7*Math.sin(Math.PI*f)*Math.sin(d.a*7+u*2);
   const c=vec3Add(vec3Lerp(base,end,f),vec3Scale(bend,shift));
   radii.push(neck);
   rings.push(roundDirs.map(v=>vec3Add(c,vec3Scale(v,neck))));
  }
  const proposed=[...rings.flat(),...bp];
  if(proposed.some(q=>(finite(ballY)&&Math.hypot(q[0]-centerX,q[1]-ballY,q[2]-centerZ)<R+.0015*scale)||q[1]<(surfaceAt(t,q[0],q[2])??waterLevel)+.0001*scale))return false;
  const add=points=>{const off=p.length/3;for(const q of points)p.push(...q);return points.map((_,i)=>off+i)};
  const stitch=(a,b)=>{let x=0,y=0;while(x<a.length||y<b.length){const v=a[x%a.length],w=b[y%b.length];if(y===b.length||x<a.length&&(x+1)/a.length<=(y+1)/b.length){indices.push(v,a[(x+1)%a.length],w);x++;}else{indices.push(v,b[(y+1)%b.length],w);y++;}}};
  let prev=root;
  for(const ring of rings){const next=add(ring);stitch(prev,next);prev=next;}
  const bulb=add(bp);
  for(let k=0;k<dropMesh.indices.length;k+=3)if(k!==face){indices.push(...[...dropMesh.indices.subarray(k,k+3)].map(i=>bulb[i]));}
  // Reverse the triangular face for distal ring orientation; choose cyclic
  // rotation matching the first neck vertex to minimize twist.
  let dest=[bi[0],bi[2],bi[1]],rotation=0,min=Infinity;
  for(let i=0;i<3;i++){const delta=vec3Sub(bp[dest[i]],read(prev[0])),v=vec3Dot(delta,delta);if(v<min){min=v;rotation=i;}}
  dest=dest.map((_,i)=>bulb[dest[(i+rotation)%3]]);
  stitch(prev,dest);
  return {id:'splash-droplet-'+d.i,center,nominalVolume:d.v*g,neckRadius:Math.min(...radii),scale:[cross,r*stretch,cross],birth:d.birth,beadStart:bulb[0],beadVertices:bp.length};
 }
 const landingEvents=Object.freeze(drops.map(d=>{
  const radius=clamp(5*d.radius,.026*scale,.075*scale);
  return Object.freeze({id:'splash-droplet-'+d.i,time:d.land,x:d.landX,z:d.landZ,radius,volume:d.v,amplitude:Math.min(.0045*scale,d.v/(Math.PI*radius**2)*1.8),energy:.5*waterDensity*d.v*d.landVY**2,vy:d.landVY})
 }).sort((a,b)=>a.time-b.time));
 // Low-volume foam follows a physically motivated disturbance envelope, with
 // aerated clusters from crown base and selected energetic splash landings.
 const foamSeeds=[];
 // Cluster sites along the high-agitation crown base. Small overlapping
 // microbubble fields merge into irregular continuous islands; sparse gaps
 // remain between sites. No explicit circles, outlines or toroidal rings.
 for(let s=0;s<N;s++){
  const a=angleOffset+TAU*s/N,site=hash(81+s,seed);
  if(site<.16)continue;
  const count=entryCapFraction===undefined?11+Math.floor(site*6):Math.max(3,Math.round((11+Math.floor(site*6))*entryVelocityScale));
  for(let j=0;j<count;j++){
   const h=n=>hash(5000+s*313+j*21+n,seed);
   const birth=impactTime+(.14+.17*h(0))*tScale;
   const r=radialBase(birth-impactTime)+S*.025;
   const aa=a+(h(1)-.5)*.24,rr=r+S*(h(2)-.5)*.12;
   foamSeeds.push({birth,x:centerX+rr*Math.cos(aa),z:centerZ+rr*Math.sin(aa),a:aa,v:speed*(.014+.030*h(3)),r:scale*(.007+.017*h(4)**1.4),life:(.45+1.02*h(5))*tScale,seed:s*100+j})
  }
 }
 for(const evt of landingEvents)if(evt.energy>.0018*scale**3&&hash(Math.round(evt.time*19827),seed)>.62){
  const d=drops.find(d=>'splash-droplet-'+d.i===evt.id);
  for(let j=0;j<4;j++){const h=n=>hash(8300+d.i*19+j*7+n,seed);const a=TAU*h(1);
   foamSeeds.push({birth:evt.time+.01*tScale,x:evt.x+Math.cos(a)*d.radius*.75,z:evt.z+Math.sin(a)*d.radius*.75,a,v:.018+.05*h(2),r:d.radius*(.45+.50*h(3)),life:(.35+.40*h(4))*tScale,seed:9000+d.i*4+j})
  }
 }
 function foam(t,surfaceAt){
  const p=[],idx=[],grid=new Map(),cells=new Map(),vertexMap=new Map();
  const spacing=.0055*scale;let bubbles=0,area=0;
  const key=(ix,iz)=>ix+':'+iz;
  const addCell=(ix,iz)=>{const k=key(ix,iz);if(!cells.has(k))cells.set(k,[ix,iz])};
  for(const f of foamSeeds){const age=t-f.birth;if(age<0||age>f.life)continue;
   const u=age/f.life,fade=smooth(0,.08*tScale,age)*(1-smooth(.12,1,u));if(fade<.035)continue;
   const drift=f.v*f.life*(1-Math.exp(-age/f.life)), x=f.x+Math.cos(f.a)*drift,z=f.z+Math.sin(f.a)*drift;
   const r=f.r*Math.sqrt(fade), reach=1.38*r;
   for(let ix=Math.floor((x-reach)/spacing);ix<=Math.ceil((x+reach)/spacing);ix++){
    for(let iz=Math.floor((z-reach)/spacing);iz<=Math.ceil((z+reach)/spacing);iz++){
     const d=Math.hypot(ix*spacing-x,iz*spacing-z)/r;if(d>1.38)continue;
     // Add Gaussian air coverage; neighboring bubble lobes form one patch.
     const w=Math.exp(-2.25*d*d)*(.58+.42*hash(f.seed,seed));const k=key(ix,iz);
     grid.set(k,(grid.get(k)??0)+w);
     addCell(ix,iz);addCell(ix-1,iz);addCell(ix,iz-1);addCell(ix-1,iz-1);
    }
   }
   bubbles++;
  }
  function corner(ix,iz){
   const w=grid.get(key(ix,iz))??0;
   // Fixed world-space field interference creates irregular broken foam edges
   // (not frame-random flicker), without painted source textures.
   const threshold=.43+.13*hash(Math.imul(ix,92837111)^Math.imul(iz,689287499),seed);
   return [ix*spacing,iz*spacing,w-threshold];
  }
  function clipTriangle(a,b,c){
   const q=[a,b,c],poly=[];let prev=q[2],inside=prev[2]>=0;
   for(const next of q){const now=next[2]>=0;if(now!==inside){
     const u=prev[2]/(prev[2]-next[2]);poly.push([lerp(prev[0],next[0],u),lerp(prev[1],next[1],u),0]);
    }
    if(now)poly.push(next);prev=next;inside=now;
   }
   if(poly.length<3)return;
   // Weld field boundaries: adjacent occupied cells really share vertices,
   // so merged foam islands remain connected meshes and normals continuous.
   const verts=poly.map(([x,z,f])=>{
    const key=Math.round(x/(scale*1e-8))+':'+Math.round(z/(scale*1e-8));
    let index=vertexMap.get(key);if(index===undefined){index=p.length/3;vertexMap.set(key,index);p.push(x,surfaceAt(t,x,z)+scale*(.0012+.0013*clamp(f,0,1)),z)}
    return index;
   });
   for(let i=1;i<poly.length-1;i++){
    const [a,b,c]=[poly[0],poly[i],poly[i+1]];
    const A=Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))*.5;
    if(A>1e-12&&verts[0]!==verts[i]&&verts[0]!==verts[i+1]&&verts[i]!==verts[i+1]){idx.push(verts[0],verts[i],verts[i+1]);area+=A;}
   }
  }
  for(const [ix,iz] of cells.values()){
   const a=corner(ix,iz),b=corner(ix,iz+1),c=corner(ix+1,iz+1),d=corner(ix+1,iz);
   clipTriangle(a,b,c);clipTriangle(a,c,d);
  }
  return idx.length?{mesh:geometry(p,idx),bubbles,area}:null;
 }
 const dropVolume=drops.reduce((sum,d)=>sum+d.v,0);
 function sample(t,surfaceAt=(time,x,z)=>waterLevel,ballAt){
  if(!finite(t)||typeof surfaceAt!=='function')throw Error('invalid splash sample');
  if(t<=impactTime)return {objects:[],stats:{activeDrops:0,activeVolume:0,sheetVolume:0,foamBubbles:0,foamArea:0,sheetFragments:0,crownTriangles:0,maxHeight:0}};
  const objects=[];let activeDrops=0,activeVolume=0,maxHeight=0;
  const at=typeof ballAt==='function'?ballAt(t):null, ballY=typeof at==='number'?at:at?.y;
  const sheet=crown(t,surfaceAt,ballY);
  if(sheet){objects.push(object('impact-splash-crown',sheet.mesh,material(sheet.thickness*2.0)));for(let i=1;i<sheet.mesh.positions.length;i+=3)maxHeight=Math.max(maxHeight,sheet.mesh.positions[i]-waterLevel)}
  for(const d of drops){const s=t-d.birth;if(s<0||t>=d.land)continue;
   const y=d.y+d.vy*s-.5*G*s*s,x=d.x+d.vx*s,z=d.z+d.vz*s,vy=d.vy-G*s;
   const sy=surfaceAt(t,x,z),r=d.radius;
   // Actual time-dependent water surface occludes droplets before nominal
   // flat-level event where required. Scheduled secondary pulse is approximate.
   if(y<sy+r*.45)continue;
   if(finite(ballY)&&Math.hypot(x-centerX,y-ballY,z-centerZ)<R+r*.40)continue;
   const vel=Math.hypot(d.vx,vy,d.vz),stretch=1+.64*Math.exp(-s/(.08*tScale))+.10*Math.min(3,vel);
   const cross=r/Math.sqrt(stretch);
   // Y axis aligned approximately to trajectory; volume preserved by scaling.
   const yaw=Math.atan2(d.vx,d.vz),tilt=Math.atan2(Math.hypot(d.vx,d.vz),Math.max(.15,Math.abs(vy)));
   objects.push(object('splash-droplet-'+d.i,dropMesh,material(r*1.7),[x,y,z],[cross,r*stretch,cross],[tilt*Math.cos(yaw),0,-tilt*Math.sin(yaw)]));
   activeDrops++;activeVolume+=d.v;maxHeight=Math.max(maxHeight,y+stretch*r-waterLevel)
  }
  const f=foam(t,surfaceAt);if(f)objects.push(object('entrained-foam',f.mesh,foamMat,[0,0,0],[1,1,1],[0,0,0],'foam'));
  return {objects,stats:{activeDrops,activeVolume,sheetVolume:sheet?Math.abs(signedMeshVolume(sheet.mesh)):0,foamBubbles:f?.bubbles??0,foamArea:f?.area??0,sheetFragments:sheet?.fragments??0,crownTriangles:sheet?sheet.mesh.indices.length/3:0,maxHeight,...(rimPerforation?{perforatedCells:sheet?.perforatedCells??0}:{}),...(breakup==='coherent-ligaments'?{attachedLigaments:sheet?.attachedCount??0,attachedNominalVolume:sheet?.attachedVolume??0,attachedLigamentIds:sheet?.attachedIds??[],attachments:sheet?.attachments??[],releasedNominalVolume:ligaments.filter(d=>t>=d.birth).reduce((sum,d)=>sum+d.v,0),unresolvedReservedVolume:Math.max(0,ligaments.filter(d=>t<d.birth).reduce((sum,d)=>sum+d.v*ligamentGrowth(d,t),0)-(sheet?.attachedVolume??0)),transferDebit:ligaments.reduce((sum,d)=>sum+d.v*ligamentGrowth(d,t),0),selectedTransferVolume:ligaments.reduce((sum,d)=>sum+d.v,0)}:{})}}
 }
 return Object.freeze({impactTime,impactSpeed:speed,centerX,centerZ,ballRadius:R,densityRatio,landingEvents,sample,ejectedBudget,dropVolume,impactEnergy:energy,...(entryCapFraction!==undefined?{entryCapFraction,contactScale,entryVelocityScale}:{}),...(breakup==='coherent-ligaments'?{ligamentTransfers:transferInfo}:{}),approximation:rimWrinkles?'Closed annular film with bounded advected surface corrugations (same rim envelope and ballistic landing schedule); geometric proxy, no CFD.':rimPerforation?'Closed connected annular film with progressively growing bounded apertures and stitched finite-thickness walls, deterministic ballistic drops; geometric tear proxy, no CFD.':breakup==='coherent-ligaments'?'Closed annular film with welded tapering ligament/bead transfers and rebaked selected-tip flat-level ballistic landing schedule; local prescribed volume debit, no CFD.':breakup==='coherent-rim'?'Closed annular film with progressively deepened rim notches and deterministic ballistic drops; flat-level landing schedule; no CFD.':'Closed parametric sheet and deterministic ballistic drops; flat-level landing schedule; thresholded foam advection; no CFD.'});
}
