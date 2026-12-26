/**
 * Deterministic water-entry crown, rim breakup, ballistic spray & aeration.
 * Units: metres, seconds, cubic metres, kg. Asset-free; NOT a coupled CFD solver.
 * Parameterized thin volume shell, approximate flat-level ballistic impacts.
 * Integration: bake ball once -> createSplashSystem -> feed landingEvents to
 * heightfield -> sample(t, surfaceAt, ballAt) every render frame.
 */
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
 surfaceAt: initialSurfaceAt
}={}){
 if(![impactTime,impactSpeed,centerX,centerZ,ballRadius,waterLevel,seed,densityRatio,dropCount,waterDensity].every(finite)||impactTime<0||ballRadius<=0||impactSpeed===0||densityRatio<=0||waterDensity<=0||dropCount<0||dropCount>800||!Number.isInteger(dropCount))throw Error('invalid splash parameters');
 const speed=Math.abs(impactSpeed), R=ballRadius, ratio=speed/Math.sqrt(G*R);
 const scale=R/.34, tScale=Math.sqrt(scale), energy=.5*waterDensity*densityRatio*volume(R)*speed*speed;
 // A deliberately conservative ejected volume estimate, derived from sphere
 // size and impact Froude number; unmodeled displaced volume remains in bath.
 const ejectedBudget=volume(R)*clamp(.0043*ratio,.001,.012);
 const duration=.345*tScale, breakStart=.145*tScale, fragmentEnd=.325*tScale;
 const uplift=speed*clamp(.75+.04*(ratio-2),.55,.88);
 const N=12, phase=TAU*hash(1,seed), phase2=TAU*hash(2,seed);
 const angleOffset=phase/N;
 const crestH=e=>.82*Math.max(0,uplift*e-.5*G*e**2)*smooth(0,.026*tScale,e)*(1-smooth(.16*tScale,duration,e));
 const radialBase=e=>R*(.24+.84*(1-Math.exp(-e/(.037*tScale))))+speed*e*.105;
 function profile(a,v,e,ballY){
  const normalT=e/tScale, f=crease(a), h=crestH(e);
  let base=radialBase(e);
  // Exclude the solid sphere at the actual waterline when sample provides center.
  if(finite(ballY)){const d=waterLevel-ballY;const contact=Math.sqrt(Math.max(0,R*R-d*d));base=Math.max(base,contact+.004*scale)}
  // Crown flares into tapered, wavy, ligament-like teeth with unequal heights.
  const taper=.025*Math.sin(a*7+normalT*18+phase2)+.018*Math.cos(a*17-normalT*21);
  const asym=.52+.43*(.5+.5*Math.sin(a+phase2))**1.5+.10*Math.sin(2*a-phase);
  const turbulence=Math.sin(Math.PI*v)*Math.sin(a*23+v*12-normalT*25)*R*.037*smooth(0,.06*tScale,e);
  const rimF=.10*Math.sin(17*a+phase)*v**4+.06*Math.sin(29*a+phase2)*v**5;
  const height=Math.max(0,h*asym*(.55+.41*f+.10*Math.sin(3*a+phase2)+rimF)*(v**.72)*(1-.11*v**5+.075*Math.sin(v*8.7+a*5+normalT*16))+turbulence);
  const rr=base+(R*.24+speed*e*.14)*Math.sin(v*Math.PI*.56)+R*.11*Math.sin(Math.PI*v)+R*(taper+.065*f*v**3+.07*Math.sin(a*21+v*14-normalT*23)*Math.sin(Math.PI*v))*smooth(0,.08*tScale,e)*(v**.65);
  return [rr,height];
 }
 function crease(a){const tooth=.5+.5*Math.cos(N*(a-angleOffset)+.35*Math.sin(a*7+phase2)+.16*Math.sin(a*19-phase));return clamp(.24+.72*tooth**1.05+.14*Math.cos(a*5+phase2),0,1)}
 // Sample a physical sheet with finite thickness. Geometry (including end caps)
 // remains orientable and closed even when split into disconnected sectors.
 function crown(t,surfaceAt,ballY){
  const e=t-impactTime;if(e<=.002*tScale||e>=duration||crestH(e)<.0015*scale)return null;
  const frag=smooth(breakStart,fragmentEnd,e), gap=frag*.51;
  const sectors=gap>1e-4?N:1, nr=10, na=sectors===1?192:16;
  const p=[],indices=[];
  let area=0;
  // Estimated physical volume decreases as rims thin and hand off to drops.
  const target=ejectedBudget*.85*smooth(0,.055*tScale,e)*(1-smooth(.115*tScale,.325*tScale,e));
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
     let [r,h]=profile(a,v,e,ballY);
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
     points.push({x,y,z,a,v,r,h,sy})
    }
   }
   const at=(j,i)=>j*count+(cyclic?i%count:i);
   for(let j=0;j<nr;j++)for(let i=0;i<na;i++){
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
    // Viewed externally, surfaces must point outside each closed water volume.
    const a=outAt(j,i),b=outAt(j,i+1),c=outAt(j+1,i),d=outAt(j+1,i+1);
    quad(a,c,d,b);
    const ai=inAt(j,i),bi=inAt(j,i+1),ci=inAt(j+1,i),di=inAt(j+1,i+1);
    quad(ai,bi,di,ci);
   }
   for(let i=0;i<na;i++){
    quad(inAt(0,i),outAt(0,i),outAt(0,i+1),inAt(0,i+1));
    quad(inAt(nr,i),inAt(nr,i+1),outAt(nr,i+1),outAt(nr,i));
   }
   if(!cyclic)for(let j=0;j<nr;j++){
    quad(inAt(j,0),inAt(j+1,0),outAt(j+1,0),outAt(j,0));
    quad(inAt(j,na),outAt(j,na),outAt(j+1,na),inAt(j+1,na));
   }
  }
  const m=geometry(p,indices);
  // Ensure exact global orientation for ray-medium entry / exit.
  if(signedMeshVolume(m)<0){for(let j=0;j<indices.length;j+=3)[indices[j+1],indices[j+2]]=[indices[j+2],indices[j+1]];return {mesh:geometry(p,indices),area,thickness:thick,fragments:slices.length}}
  return {mesh:m,area,thickness:thick,fragments:slices.length};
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
  const radialSpeed=speed*(.16+.30*h(4)),tangential=speed*.10*(h(5)-.5);
  const vx=Math.cos(a)*radialSpeed-Math.sin(a)*tangential, vz=Math.sin(a)*radialSpeed+Math.cos(a)*tangential;
  const vy=clamp(uplift-G*e,0,uplift)*(.28+.55*h(6))+.12*scale+.32*h(7);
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
  const count=11+Math.floor(site*6);
  for(let j=0;j<count;j++){
   const h=n=>hash(5000+s*313+j*21+n,seed);
   const birth=impactTime+(.14+.17*h(0))*tScale;
   const r=radialBase(birth-impactTime)+R*.025;
   const aa=a+(h(1)-.5)*.24,rr=r+R*(h(2)-.5)*.12;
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
  return {objects,stats:{activeDrops,activeVolume,sheetVolume:sheet?Math.abs(signedMeshVolume(sheet.mesh)):0,foamBubbles:f?.bubbles??0,foamArea:f?.area??0,sheetFragments:sheet?.fragments??0,crownTriangles:sheet?sheet.mesh.indices.length/3:0,maxHeight}}
 }
 return Object.freeze({impactTime,impactSpeed:speed,centerX,centerZ,ballRadius:R,densityRatio,landingEvents,sample,ejectedBudget,dropVolume,impactEnergy:energy,approximation:'Closed parametric sheet and deterministic ballistic drops; flat-level landing schedule; thresholded foam advection; no CFD.'});
}
