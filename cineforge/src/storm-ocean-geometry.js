/** Directional storm ocean, y-up, all dimensions in metres. Not a CFD solver.
 * Deep-water dispersive first/second harmonics; actual mesh, analytic normals,
 * joined coarse horizon, deterministic shoreline/whitecap coverage geometry.
 * shoreDistance(x,z) is signed metric, water positive and dry land negative.
 */
import {mesh} from './geometry.js';
import {createCoastalShoaling} from './coastal-shoaling.js';
const TAU=Math.PI*2,G=9.81,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a),0,1);return u*u*(3-2*u)};
const norm=(x,y,z)=>{const d=Math.hypot(x,y,z)||1;return[x/d,y/d,z/d]};
const rng=seed=>{let s=seed>>>0;return()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296)};
const validPair=a=>Array.isArray(a)&&a.length===2&&Number.isFinite(a[0])&&Number.isFinite(a[1])&&a[1]>a[0];
const DEFAULT_WATER={kind:'water',color:[.13,.23,.27],roughness:.13,metallic:0,grain:.40};
const DEFAULT_FOAM={kind:'default',color:[.78,.84,.85],roughness:.92,metallic:0,grain:.20};
function hash(ix,iz,seed){let h=(Math.imul(ix,73856093)^Math.imul(iz,19349663)^seed)>>>0;h=Math.imul(h^(h>>>16),0x7feb352d)>>>0;h=Math.imul(h^(h>>>15),0x846ca68b)>>>0;return ((h^(h>>>16))>>>0)/4294967296;}
function noise(x,z,seed){let i=Math.floor(x),j=Math.floor(z),u=x-i,v=z-j;u=u*u*(3-2*u);v=v*v*(3-2*v);let a=hash(i,j,seed),b=hash(i+1,j,seed),c=hash(i,j+1,seed),d=hash(i+1,j+1,seed);return (a+(b-a)*u)*(1-v)+(c+(d-c)*u)*v;}
function axisCoords(lo,hi,n,far){const core=Array.from({length:n+1},(_,i)=>i===n?hi:lo+(hi-lo)*i/n);if(!far)return core;const step=(hi-lo)/n,left=[],right=[];for(const [start,end,sign,out] of [[lo,far[0],-1,left],[hi,far[1],1,right]]){let x=start,s=step;while(Math.abs(end-x)>1e-8){const nx=sign<0?Math.max(end,x-s):Math.min(end,x+s);out.push(nx);x=nx;s=Math.min(450,s*(Math.abs(x-start)<28?1.27:1.75));}}return [...left.reverse(),...core,...right]}
// Coarse ocean remains one indexed grid. Keep the exact near sample values
// and diagonal parity (including shore and foam-support facets). New points
// are outside the near rectangle only.
function axisCoordsLOD(lo,hi,n,far){
 if(!far)return axisCoords(lo,hi,n,null);
 const core=axisCoords(lo,hi,n,null),legacy=axisCoords(lo,hi,n,far),step=(hi-lo)/n,left=[],right=[];
 for(const [start,end,sign,out] of [[lo,far[0],-1,left],[hi,far[1],1,right]]){let x=start,s=step;while(Math.abs(end-x)>1e-8){const nx=sign<0?Math.max(end,x-s):Math.min(end,x+s);out.push(nx);x=nx;const d=Math.abs(x-start);s=Math.min(450,s*(d<38?1.13:d<260?1.25:1.75));}}
 if(left.length&&((left.length-legacy.indexOf(lo))&1))left.unshift((lo+left[0])*.5);
 return [...left.reverse(),...core,...right];
}
// C1 spatial frequency falloff; the spacing envelope follows the grid's
// increasing LOD. Suppress unresolved directional phases before Nyquist.
function lodFilter(q,lo,hi,step,kAxis,lambda){
 const side=q<lo?-1:q>hi?1:0,d=side<0?lo-q:side>0?q-hi:0;
 const ease=(v,w)=>v<=0?[0,0]:v>=w?[v-w*.5,1]:[v*v/(2*w),v/w];
 const a=ease(d-32,12),b=ease(d-240,40),scale=1.16*Math.abs(kAxis)/lambda;
 const r=scale*(step+.13*d+.12*a[0]+.50*b[0]),dr=side*scale*(.13+.12*a[1]+.50*b[1]);
 const u=clamp((r-.18)/.21,0,1);return[1-u*u*(3-2*u),-6*u*(1-u)*dr/.21];
}
function fadeAxis(q,lo,hi,width){if(q>=lo&&q<=hi)return[1,0];const side=q<lo?-1:1,d=side<0?lo-q:q-hi,u=clamp(d/width,0,1);return[1-u*u*(3-2*u),-side*6*u*(1-u)/width];}
const areaXZ=(a,b,c)=>.5*Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]));
export function createStormOcean(options={}){
 const {id='lumen-ocean',bounds={x:[-65,20],z:[-60,28]},level=0,seed=1829,quality='high',segments,shoreDistance=null,waterMaterial=DEFAULT_WATER,foamMaterial=DEFAULT_FOAM,horizon={x:[-2200,2200],z:[-3000,160],fade:35},landMargin=.60,foamOffset=.008,whitecapThreshold=.38,coastalThreshold=.34,windDirection=.78,waveStrength=1,coastalShoaling=null}=options;
 const shoaling=coastalShoaling===null?null:createCoastalShoaling(coastalShoaling);
 if(shoaling&&shoreDistance===null)throw RangeError('coastal shoaling requires signed shoreline');
 if(typeof id!=='string'||!id||!validPair(bounds.x)||!validPair(bounds.z)||!Number.isFinite(level)||!Number.isInteger(seed)||!['low','high'].includes(quality)||shoreDistance!==null&&typeof shoreDistance!=='function'||!Number.isFinite(landMargin)||landMargin<0||!Number.isFinite(foamOffset)||foamOffset<=0||foamOffset>.05||![whitecapThreshold,coastalThreshold].every(x=>Number.isFinite(x)&&x>=0&&x<=1)||!Number.isFinite(windDirection)||!Number.isFinite(waveStrength)||waveStrength<.15||waveStrength>1.8)throw RangeError('storm ocean settings');
 const seg=segments??(quality==='high'?[152,158]:[94,98]);if(!Array.isArray(seg)||seg.length!==2||!seg.every(x=>Number.isInteger(x)&&x>=12&&x<=256))throw RangeError('storm ocean segments');
 if(horizon!==false&&(!validPair(horizon.x)||!validPair(horizon.z)||horizon.x[0]>bounds.x[0]||horizon.x[1]<bounds.x[1]||horizon.z[0]>bounds.z[0]||horizon.z[1]<bounds.z[1]||!Number.isFinite(horizon.fade??35)||(horizon.fade??35)<4||!['flat','swell-lod'].includes(horizon.profile??'flat')))throw RangeError('storm ocean horizon');
 const swellLOD=horizon!==false&&horizon.profile==='swell-lod',axis=swellLOD?axisCoordsLOD:axisCoords;
 const [x0,x1]=bounds.x,[z0,z1]=bounds.z,fade=horizon===false?0:(horizon.fade??35),xs=axis(x0,x1,seg[0],horizon===false?null:horizon.x),zs=axis(z0,z1,seg[1],horizon===false?null:horizon.z),nx=xs.length,nz=zs.length,N=nx*nz;
 const step=Math.max((x1-x0)/seg[0],(z1-z0)/seg[1]);const random=rng(seed);
 // Shared principal directional swell; refined adds shorter directional detail.
 const specs=[[16.5,.32,-.22],[10.4,.16,.30],[6.6,.095,-.64],[4.2,.065,.74],[3.0,.047,.03],[2.5,.028,-.98],[8.5,.060,1.04]];
 const waves=specs.map(([w,a,angle])=>{const wavelength=w*(.95+.10*random()),dir=windDirection+angle+(random()-.5)*.11,k=TAU/wavelength;return{lambda:wavelength,a:a*waveStrength*(1-smooth(.17,.30,step/wavelength)),k,omega:Math.sqrt(G*k),dx:Math.cos(dir),dz:Math.sin(dir),phase:random()*TAU}});
 const phase0=random()*TAU,phase1=random()*TAU;
 // Separate reproducible spectrum, never changes the near RNG or foam. The
 // longer offshore swells emerge outside the stable foreground, with metre
 // height and deep-water phase velocity, not a painted horizon texture.
 const farRandom=rng(seed^0x5ca7a91b),farSpecs=[[13.5,.075,-.48],[19,.14,.12],[29,.20,.55],[44,.25,-.28],[67,.29,.88],[102,.24,-.64],[156,.18,.28],[238,.12,-.91],[362,.08,.72]];
 const farWaves=swellLOD?farSpecs.map(([w,a,angle])=>{const lambda=w*(.94+.12*farRandom()),dir=windDirection+angle+(farRandom()-.5)*.23,k=TAU/lambda;return{lambda,a:a*waveStrength,k,omega:Math.sqrt(G*k),dx:Math.cos(dir),dz:Math.sin(dir),phase:farRandom()*TAU};}):[];
 const near=(x,z)=>x>=x0&&x<=x1&&z>=z0&&z<=z1;
 function distance(x,z){if(!shoreDistance)return Infinity;if(x<x0-4||x>x1+4||z<z0-4||z>z1+4)return Infinity;const d=shoreDistance(x,z);if(!Number.isFinite(d))throw RangeError('shoreDistance must be finite');return d;}
 function shoreScale(d){if(!Number.isFinite(d))return 1;return smooth(-.75,.65,d)*(1+.20*smooth(.20,.95,d)*(1-smooth(.5,7,d)));}
 function shoreInfo(x,z){const d=distance(x,z),s=shoreScale(d),h=.13;
  const local=shoaling&&shoaling.support(d)?{ddx:(distance(x+h,z)-distance(x-h,z))/(2*h),ddz:(distance(x,z+h)-distance(x,z-h))/(2*h)}:null;
  if(!Number.isFinite(d)||d>7.2||d< -1.0)return{d,s,dx:0,dz:0,...local};
  return{d,s,dx:(shoreScale(distance(x+h,z))-shoreScale(distance(x-h,z)))/(2*h),dz:(shoreScale(distance(x,z+h))-shoreScale(distance(x,z-h)))/(2*h),...local};
 }
 const shore=Array.from({length:N},(_,i)=>shoreInfo(xs[i%nx],zs[Math.floor(i/nx)]));
 const indices=[];
 for(let j=0;j<nz-1;j++)for(let i=0;i<nx-1;i++){const a=j*nx+i,b=a+1,c=a+nx,d=c+1;
  const add=(a,b,c)=>{if(shore[a].d< -landMargin&&shore[b].d< -landMargin&&shore[c].d< -landMargin)return;indices.push(a,b,c);};
  if((i+j)&1){add(a,c,b);add(b,c,d);}else{add(a,c,d);add(a,d,b);}
 }
 const index=new Uint32Array(indices);
 function field(x,z,t,revision,si){let h=0,hx=0,hz=0,lap=0;const len=revision==='baseline'?3:waves.length;
  for(let i=0;i<len;i++){const w=waves[i];if(w.a<=0)continue;const width=Math.min(fade||35,2.1*w.lambda),ax=fadeAxis(x,x0,x1,width),az=fadeAxis(z,z0,z1,width),outer=ax[0]*az[0];if(outer<=0)continue;
   const theta=w.k*(w.dx*x+w.dz*z)-w.omega*t+w.phase,amp=w.a,second=(revision==='baseline'?.20:.72)*w.k*amp*amp;
   const base=amp*Math.cos(theta)+second*Math.cos(2*theta),dtheta=-amp*Math.sin(theta)-2*second*Math.sin(2*theta),ddtheta=-amp*Math.cos(theta)-4*second*Math.cos(2*theta),gx=dtheta*w.k*w.dx,gz=dtheta*w.k*w.dz;
   h+=outer*base;hx+=outer*gx+base*ax[1]*az[0];hz+=outer*gz+base*ax[0]*az[1];lap+=outer*ddtheta*w.k*w.k+2*(gx*ax[1]*az[0]+gz*ax[0]*az[1]);
  }
  let env=1,ex=0,ez=0,el=0;if(revision==='refined'){const a=.115*x-.083*z-.28*t+phase0,b=-.074*x-.131*z+.23*t+phase1;env=.96+.14*Math.sin(a)+.07*Math.sin(b);ex=.14*.115*Math.cos(a)-.07*.074*Math.cos(b);ez=-.14*.083*Math.cos(a)-.07*.131*Math.cos(b);el=-.14*(.115**2+.083**2)*Math.sin(a)-.07*(.074**2+.131**2)*Math.sin(b);}
  let y=si.s*env*h,dx=si.s*(env*hx+h*ex)+si.dx*env*h,dz=si.s*(env*hz+h*ez)+si.dz*env*h;
  let curv=-(si.s*(env*lap+2*(hx*ex+hz*ez)+h*el)+2*(si.dx*(env*hx+h*ex)+si.dz*(env*hz+h*ez)));
  if(swellLOD&&!near(x,z)){
   let fh=0,fx=0,fz=0,fl=0;
   const stepx=(x1-x0)/seg[0],stepz=(z1-z0)/seg[1];
   for(const w of farWaves){
    const entry=Math.max(5,w.lambda*.27),ix=fadeAxis(x,x0,x1,entry),iz=fadeAxis(z,z0,z1,entry),on=1-ix[0]*iz[0];
    const ox=fadeAxis(x,x0,x1,w.lambda*4.2),oz=fadeAxis(z,z0,z1,w.lambda*4.2),lx=lodFilter(x,x0,x1,stepx,w.dx,w.lambda),lz=lodFilter(z,z0,z1,stepz,w.dz,w.lambda);
    const ax=ox[0]*lx[0],az=oz[0]*lz[0],weight=on*ax*az;if(weight<=0)continue;
    const axd=ox[1]*lx[0]+ox[0]*lx[1],azd=oz[1]*lz[0]+oz[0]*lz[1],wx=-ix[1]*iz[0]*ax*az+on*axd*az,wz=-ix[0]*iz[1]*ax*az+on*ax*azd;
    const theta=w.k*(w.dx*x+w.dz*z)-w.omega*t+w.phase,base=w.a*Math.cos(theta),s=-w.a*Math.sin(theta),gx=s*w.k*w.dx,gz=s*w.k*w.dz;
    fh+=weight*base;fx+=weight*gx+wx*base;fz+=weight*gz+wz*base;fl+=-weight*base*w.k*w.k+2*(wx*gx+wz*gz);
   }
   y+=si.s*fh;dx+=si.s*fx+si.dx*fh;dz+=si.s*fz+si.dz*fh;curv-=si.s*fl+2*(si.dx*fx+si.dz*fz);
  }
  // Analytic local nearshore topography; outside band no arithmetic changes.
  if(shoaling&&shoaling.support(si.d)){const v=shoaling.sample(si.d,z,t,si.ddx,si.ddz);y+=v.height;dx+=v.dx;dz+=v.dz;curv+=v.curvature;}
  return {height:level+y,normal:norm(-dx,1,-dz),slope:[dx,dz],crestCurvature:curv,shoreDistance:si.d};
 }
 function sample(x,z,t=0,{revision='refined'}={}){if(![x,z,t].every(Number.isFinite)||!['baseline','refined'].includes(revision))throw RangeError('storm sample');return field(x,z,t,revision,shoreInfo(x,z));}
 function foamScore(s,x,z,t,mode){if(mode==='none'||s.shoreDistance<-.18||!near(x,z))return -1;const h=s.height-level,steep=Math.hypot(...s.slope),front=Math.max(0,-Math.cos(windDirection)*s.slope[0]-Math.sin(windDirection)*s.slope[1]);
  const pat=.69*noise((x-1.6*t)*.56,(z-.23*t)*.77,seed^0x3aa9b1)+.31*noise((x-2.7*t)*1.61,(z+.17*t)*1.93,seed^0x698dbc);
  let open=-1,coast=-1;
  if(mode==='crests'||mode==='both')open=smooth(.08,.40,h)*smooth(.035,.21,s.crestCurvature)*(.57+.43*smooth(.025,.25,front))*smooth(.31,.67,pat)-whitecapThreshold;
  const d=s.shoreDistance;if((mode==='coastal'||mode==='both')&&Number.isFinite(d)&&d>-.18&&d<6.2){const shoreBand=smooth(-.12,.52,d)*(1-smooth(2.4,6.0,d));const wave=Math.max(smooth(-.035,.25,h),.88*smooth(.04,.27,steep));coast=shoreBand*(.30+.70*wave)*smooth(.33,.70,pat)-coastalThreshold;}
  return Math.max(open,coast);
 }
 const memo=new Map();
 function build(t=0,{revision='refined',foam='none',foamProfile='patch'}={}){if(!Number.isFinite(t)||!['baseline','refined'].includes(revision)||!['none','crests','coastal','both'].includes(foam)||!['patch','lace','wash'].includes(foamProfile))throw RangeError('storm ocean frame');const key=t+':'+revision+':'+foam+':'+foamProfile;if(memo.has(key))return memo.get(key);
  const p=new Float32Array(N*3),n=new Float32Array(N*3),scores=new Float32Array(N);let min=Infinity,max=-Infinity,sum=0,sq=0,count=0,maxSlope=0;
  for(let i=0;i<N;i++){const x=xs[i%nx],z=zs[Math.floor(i/nx)],s=field(x,z,t,revision,shore[i]);p.set([x,s.height,z],i*3);n.set(s.normal,i*3);scores[i]=foamScore(s,x,z,t,foam);if(near(x,z)&&s.shoreDistance>=0){const h=s.height-level;min=Math.min(min,h);max=Math.max(max,h);sum+=h;sq+=h*h;count++;maxSlope=Math.max(maxSlope,Math.hypot(...s.slope));}}
  const objects=[{id:id+'-water',groupId:id,category:'water',part:'directional-ocean-and-joined-horizon',mesh:mesh(p,index,n),material:waterMaterial,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:false}];
  let foamArea=0,nearArea=0,foamTris=0;
  if(foam!=='none'){
   const fp=[],fn=[],fi=[];const vertex=i=>({p:Array.from(p.subarray(i*3,i*3+3)),n:Array.from(n.subarray(i*3,i*3+3)),s:scores[i]});
   const crossing=(a,b)=>{const t=clamp(a.s/(a.s-b.s),0,1);return{p:a.p.map((x,k)=>x+(b.p[k]-x)*t),n:norm(...a.n.map((x,k)=>x+(b.n[k]-x)*t)),s:0};};
   // Lacy topology is an opt-in refinement of the *foam coverage* only.
   // Split actual triangles, interpolate parent score, then remove organic
   // holes. No lacy subvertex may exceed the original patch's linear score.
   function emitLaceTriangle(A,B,C){
    if(A.s<=0&&B.s<=0&&C.s<=0)return;
    const input=[A,B,C],poly=[];for(let j=0;j<3;j++){const a=input[j],b=input[(j+1)%3];if(a.s>0)poly.push(a);if((a.s>0)!==(b.s>0))poly.push(crossing(a,b));}
    for(let j=1;j+1<poly.length;j++){const points=[poly[0],poly[j],poly[j+1]],area=areaXZ(...points.map(v=>v.p));if(area<1e-8)continue;const k=fp.length/3;for(const v of points){fp.push(v.p[0],v.p[1]+foamOffset,v.p[2]);fn.push(...v.n);}fi.push(k,k+1,k+2);foamArea+=area;foamTris++;}
   }
   function emitLace(A,B,C,ia,ib,ic){
    const div=quality==='high'?4:3,grid=[],cw=Math.cos(windDirection),sw=Math.sin(windDirection),fineBand=1-smooth(.28,.65,step/div*3.5);
    const ds=[shore[ia].d,shore[ib].d,shore[ic].d].map(d=>Number.isFinite(d)?d:1e6);
    for(let j=0;j<=div;j++){const row=[];for(let k=0;k<=div-j;k++){
     const u=j/div,v=k/div,w=1-u-v,pp=A.p.map((x,i)=>x*w+B.p[i]*u+C.p[i]*v),nn=norm(...A.n.map((x,i)=>x*w+B.n[i]*u+C.n[i]*v)),coarse=A.s*w+B.s*u+C.s*v;
     const x=pp[0],z=pp[2],along=x*cw+z*sw,across=-x*sw+z*cw;
     const strand=noise((along-1.6*t)*2.7,(across+.22*t)*1.08,seed^0x431d9a),froth=noise((x-2.3*t)*3.5,(z+.19*t)*3.15,seed^0x7f3b2c);
     const detail=.68*strand+.32*(.5+(froth-.5)*fineBand),d=ds[0]*w+ds[1]*u+ds[2]*v,coastalWeight=1-smooth(1.0,5.5,d),cut=.42-.12*coastalWeight;
     let s=Math.min(coarse,coarse+.075*(detail-.5),.45*(detail-cut));
     // Narrow white water on the actual sea-side rock contact. This is a
     // height/slope-driven wash approximation, not fluid splash or wet land.
     if(foamProfile==='wash'&&(foam==='coastal'||foam==='both')&&d>-.09&&d<1.6){
      const surge=smooth(-.10,.28,pp[1]-level),faceSlope=Math.hypot(nn[0],nn[2])/Math.max(.15,nn[1]);
      const pressure=Math.max(surge,.68*smooth(.06,.32,faceSlope));
      const coherence=noise((x-.9*t)*.78,(z-.30*t)*.82,seed^0x127af3);
      const width=.11+.22*pressure+.10*coherence,center=.12+.21*(1-pressure)+.12*(coherence-.5);
      const ribbon=(1-smooth(.20,1,Math.abs(d-center)/width))*smooth(-.06,.08,d);
      const wash=ribbon*(.38+.62*pressure)*smooth(.28,.64,coherence)-.21;
      const perforated=Math.min(wash,.50*(detail-(.28+.07*(1-pressure))));
      s=Math.max(s,perforated);
     }
     row.push({p:pp,n:nn,s});
    }grid.push(row);}
    for(let j=0;j<div;j++)for(let k=0;k<div-j;k++){emitLaceTriangle(grid[j][k],grid[j+1][k],grid[j][k+1]);if(k<div-j-1)emitLaceTriangle(grid[j+1][k],grid[j+1][k+1],grid[j][k+1]);}
   }

   for(let i=0;i<index.length;i+=3){const ia=index[i],ib=index[i+1],ic=index[i+2];const cx=(p[ia*3]+p[ib*3]+p[ic*3])/3,cz=(p[ia*3+2]+p[ib*3+2]+p[ic*3+2])/3;if(!near(cx,cz))continue;
    const A=vertex(ia),B=vertex(ib),C=vertex(ic);nearArea+=areaXZ(A.p,B.p,C.p);
    const washCandidate=foamProfile==='wash'&&(foam==='coastal'||foam==='both')&&Math.min(shore[ia].d,shore[ib].d,shore[ic].d)<1.65&&Math.max(shore[ia].d,shore[ib].d,shore[ic].d)>-.10;
    if(A.s<=0&&B.s<=0&&C.s<=0&&!washCandidate)continue;
    if(foamProfile==='lace'||foamProfile==='wash'){emitLace(A,B,C,ia,ib,ic);continue;}
    const input=[A,B,C],poly=[];for(let j=0;j<3;j++){const a=input[j],b=input[(j+1)%3];if(a.s>0)poly.push(a);if((a.s>0)!==(b.s>0))poly.push(crossing(a,b));}
    for(let j=1;j+1<poly.length;j++){const points=[poly[0],poly[j],poly[j+1]],area=areaXZ(...points.map(v=>v.p));if(area<1e-8)continue;const k=fp.length/3;for(const v of points){fp.push(v.p[0],v.p[1]+foamOffset,v.p[2]);fn.push(...v.n);}fi.push(k,k+1,k+2);foamArea+=area;foamTris++;}
   }
   if(fi.length)objects.push({id:id+'-foam',groupId:id,category:'foam',part:foam,mesh:mesh(fp,fi,fn),material:foamMaterial,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:false});
  }
  const stats={revision,foam,foamProfile,time:t,waterTriangles:index.length/3,waterVertices:N,foamTriangles:foamTris,foamProjectedArea:foamArea,nearProjectedArea:nearArea,foamFraction:nearArea?foamArea/nearArea:0,nearMinY:count?min+level:level,nearMaxY:count?max+level:level,nearMeanY:count?sum/count+level:level,nearRms:count?Math.sqrt(sq/count):0,nearPeakToPeak:count?max-min:0,maxSlope,grid:{nx,nz,nearSegments:[...seg],bounds:{x:[xs[0],xs.at(-1)],z:[zs[0],zs.at(-1)]}}};
  const result={objects,stats};memo.set(key,result);if(memo.size>3)memo.delete(memo.keys().next().value);return result;
 }
 return {sample,build,objectsAt:(t,opt)=>build(t,opt).objects,stats:(t,opt)=>build(t,opt).stats};
}
