/** Deterministic asset-free desert floor, rooted mineral debris and stratified
 * mesas. The adaptive grid is a single continuous mesh. Wind ripples are
 * actual asymmetric height displacement, Nyquist-faded at the coarser LOD.
 * Every small stone uses the *triangulated* surface as support; no analytical
 * approximation, decals, imported textures, or camera-facing silhouettes. */
import {mesh,noise2,fbm} from './geometry.js';
const TAU=Math.PI*2;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const seeded=seed=>()=>{let x=seed=(seed+0x6d2b79f5)|0;x=Math.imul(x^x>>>15,x|1);x^=x+Math.imul(x^x>>>7,x|61);return ((x^x>>>14)>>>0)/4294967296;};
const lerp=(a,b,t)=>a+(b-a)*t;
const material=(color,kind,roughness=.93,grain=.4)=>({color,kind,roughness,metallic:0,grain});
const sand=material([.63,.405,.248],'sand',.94,.37);
const rocks=[
 material([.54,.316,.183],'sandstone',.91,.54),
 material([.49,.288,.188],'sedimentary-rock-grain',.95,.49),
 material([.65,.429,.259],'sandstone',.89,.43),
 material([.395,.248,.17],'sandstone',.94,.51)
];
function obj(id,part,m,mat){return {id,groupId:part==='wind-ripple-field'?'arcus-sand':part==='sedimentary-mesa'?'arcus-mesas':'arcus-rubble',part,category:'environment',mesh:m,material:mat,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true};}
// Piecewise monotone axes, no overlapping patches or T-junctions.
function axis(bands){const a=[bands[0][0]];for(let i=0;i<bands.length-1;i++){const [x,s]=bands[i],end=bands[i+1][0],n=Math.ceil((end-x)/s);for(let j=1;j<=n;j++)a.push(x+(end-x)*j/n);}return new Float32Array(a);}
const X=axis([[-112,3.8],[-44,1.0],[-18,.32],[-7,.13],[7,.32],[18,1.0],[44,3.8],[112,0]]);
const Z=axis([[-145,3.8],[-42,1.25],[-14,.48],[4,.20],[11,.14],[33,.35],[37,0]]);
// Only split the existing foreground intervals; all old grid coordinates
// outside the split strips survive bit-exact (including distant horizon).
function refineAxis(old,lo,hi,maximumStep){
 const a=[old[0]];
 for(let i=1;i<old.length;i++){
  const left=old[i-1],right=old[i],n=right>lo&&left<hi?Math.ceil((right-left)/maximumStep):1;
  for(let j=1;j<n;j++)a.push(left+(right-left)*j/n);
  a.push(right);
 }
 return new Float32Array(a);
}
const XC=refineAxis(X,-8.5,9.5,.080),ZC=refineAxis(Z,8,25.5,.080);
const span=(a,i)=>Math.max(i?a[i]-a[i-1]:0,i<a.length-1?a[i+1]-a[i]:0);
function terrainHeight(x,z,seed,detail,footprint){
 // Ground remains at y=0 in a continuous zone spanning both arch roots,
 // with terrain roughness fading gently away rather than a hard flat cut.
 const rootFade=smooth(2.6,6.2,Math.abs(z))*0.85+smooth(9,15,Math.abs(x))*0.85;
 const groundWeight=clamp(rootFade,0,1);
 const distant=smooth(15,80,Math.abs(x))*1.6+smooth(25,125,-z)*.9;
 const broad=(.075+.27*distant)*(2*fbm(x*.065,z*.074,4,seed+21)-1);
 const dune=.15*Math.sin(.28*x+.09*z+.52*Math.sin(z*.145))+.065*Math.sin(.14*x-.22*z+1.6);
 // Slightly changing wind direction, asymmetric ripple crest/leeward slope,
 // coherent interruption patches instead of infinite straight sine bands.
 const phi=TAU*(.86*x+1.30*z + .28*Math.sin(.55*z+.18*x) + .36*Math.sin(.3*x-.19*z)
              + .95*(noise2(x*.18,z*.13,seed+19)-.5));
 const az=smooth(.12,.79,noise2(x*.19+2,z*.20-3,seed+33));
 const amplitude=(detail==='ripples'?.037:.008)*(.31+.69*az);
 // Fade unrepresentable crests on coarse grid. Real geometry avoids texture
 // shimmer in near field. Near arches the amplitude also fades at support.
 const lod=1-smooth(.20,.36,footprint);
 const fast=(Math.sin(phi)+.23*Math.sin(2*phi+1.23)+.055*Math.sin(3*phi+.8))/1.27;
 const secondary=(detail==='ripples'?.009:.0018)*(2*noise2(x*2.7,z*2.5,seed+52)-1)*lod;
 return groundWeight*(broad+dune+(amplitude*fast+secondary)*lod-.035);
}
/** Wind ripples are a geometric height surface, not a texture/UV normal
 * field. Preserve the original dune/arch-support envelope. Two coherent,
 * continuously warped phases, slow variable strength and patch transitions
 * break the eye-catching regular stripes; crests retain a gentle asymmetry.
 * Detail fades spatially before coarse cells, not by jumping mesh LOD values,
 * so the finite-difference normal samples exactly the same smooth surface. */
function continuousTerrainHeight(x,z,seed){
 const rootFade=smooth(2.6,6.2,Math.abs(z))*.85+smooth(9,15,Math.abs(x))*.85;
 const groundWeight=clamp(rootFade,0,1);
 const distant=smooth(15,80,Math.abs(x))*1.6+smooth(25,125,-z)*.9;
 const broad=(.075+.27*distant)*(2*fbm(x*.065,z*.074,4,seed+21)-1);
 const dune=.15*Math.sin(.28*x+.09*z+.52*Math.sin(z*.145))+.065*Math.sin(.14*x-.22*z+1.6);
 const detailMask=(1-smooth(5.8,8.35,Math.abs(x-.5)))*smooth(8.0,11.0,z)*(1-smooth(23.0,25.5,z));
 if(detailMask===0)return groundWeight*(broad+dune-.035);
 // Local crest direction is changed by smooth long waves and spatially
 // correlated noise. Typical crest spacing ~.65–1.2m, no identical repeats.
 const p=TAU*(.63*x+1.08*z+.33*Math.sin(.39*z+.18*x)+.38*Math.sin(.25*x-.31*z)
               +.77*(noise2(x*.153,z*.125,seed+19)-.5)
               +.22*(noise2(x*.31,z*.24,seed+81)-.5));
 const q=TAU*(.43*x+.91*z+.25*Math.sin(.18*x+.21*z)+.61*(noise2(x*.17+3.1,z*.14-2.8,seed+43)-.5));
 const patch=smooth(.14,.79,noise2(x*.32+2,z*.27-3,seed+33));
 const fork=smooth(.44,.80,noise2(x*.22-7,z*.18+1,seed+78));
 const a=.040*(.31+.69*patch);
 // Slightly sharper leeward side, but avoid the third harmonic that made
 // the older sparsely sampled crests look like sawtooth triangle strips.
 const primary=(Math.sin(p)+.16*Math.sin(2*p+1.01))/1.16;
 const secondary=(Math.sin(q)+.11*Math.sin(2*q+1.8))/1.11;
 const wave=lerp(primary,secondary,.39*fork);
 const texture=.0028*(2*noise2(x*1.1,z*1.25,seed+52)-1);
 return groundWeight*(broad+dune+detailMask*(a*wave+texture)-.035);
}
function indexAt(a,x){if(x<a[0]||x>a[a.length-1])throw new RangeError('terrain query outside mesh');let lo=0,hi=a.length-1;while(hi-lo>1){let m=(lo+hi)>>1;if(x<a[m])hi=m;else lo=m;}return lo;}
function groundMesh(seed,detail){
 const continuous=detail==='ripple-continuous',xAxis=continuous?XC:X,zAxis=continuous?ZC:Z;
 const p=[],i=[];
 for(let j=0;j<zAxis.length;j++)for(let k=0;k<xAxis.length;k++){
  const x=xAxis[k],z=zAxis[j],fp=Math.max(span(xAxis,k),span(zAxis,j));
  p.push(x,continuous?continuousTerrainHeight(x,z,seed):terrainHeight(x,z,seed,detail,fp),z);
 }
 for(let j=0;j<zAxis.length-1;j++)for(let k=0;k<xAxis.length-1;k++){
  const a=j*xAxis.length+k,b=a+1,c=a+xAxis.length,d=c+1;
  i.push(a,c,b,b,c,d);
 }
 const m=mesh(p,i);
 if(continuous){
  // In the finely resolved region derive smooth surface normals from the
  // same height equation that produced the vertices (symmetric differences,
  // not a shading normal map). Blend to actual triangle-weighted normals at
  // coarse regions, where interpolated analytical fine detail would mislead.
  const eps=.002;
  for(let j=0;j<zAxis.length;j++)for(let k=0;k<xAxis.length;k++){
   const fp=Math.max(span(xAxis,k),span(zAxis,j)),w=1-smooth(.087,.22,fp);
   if(w<=0)continue;
   const x=xAxis[k],z=zAxis[j];
   const dx=(continuousTerrainHeight(x+eps,z,seed)-continuousTerrainHeight(x-eps,z,seed))/(2*eps);
   const dz=(continuousTerrainHeight(x,z+eps,seed)-continuousTerrainHeight(x,z-eps,seed))/(2*eps);
   const n=Math.hypot(dx,1,dz),v=(j*xAxis.length+k)*3;
   const nx=lerp(m.normals[v],-dx/n,w),ny=lerp(m.normals[v+1],1/n,w),nz=lerp(m.normals[v+2],-dz/n,w),l=Math.hypot(nx,ny,nz);
   m.normals[v]=nx/l;m.normals[v+1]=ny/l;m.normals[v+2]=nz/l;
  }
 }
 // Exact barycentric interpolation of the diagonal B–C used above.
 const height=(x,z)=>{if(!Number.isFinite(x)||!Number.isFinite(z))throw new RangeError('terrain query must be finite');
  const a=indexAt(xAxis,x),b=indexAt(zAxis,z),s=(x-xAxis[a])/(xAxis[a+1]-xAxis[a]),t=(z-zAxis[b])/(zAxis[b+1]-zAxis[b]),v=b*xAxis.length+a;
  const h0=m.positions[v*3+1],h1=m.positions[(v+1)*3+1],h2=m.positions[(v+xAxis.length)*3+1],h3=m.positions[(v+xAxis.length+1)*3+1];
  return s+t<=1?h0*(1-s-t)+h1*s+h2*t:h1*(1-t)+h2*(1-s)+h3*(s+t-1);
 };
 return {mesh:m,height,grid:[xAxis.length,zAxis.length]};
}
// Position-welded sharp cap rims: separate normal vertices so broad cap
// triangles cannot average a side normal toward the interior. All duplicated
// coordinates exactly coincide; only normal continuity is deliberately broken.
function closeRims(p,idx,n,rings,bottomCenter,topCenter){
 const first=p.length/3,upper=(rings-1)*n;
 for(let j=0;j<n;j++)p.push(...p.slice(j*3,j*3+3));
 const last=p.length/3;
 for(let j=0;j<n;j++)p.push(...p.slice((upper+j)*3,(upper+j)*3+3));
 const bottom=p.length/3,top=bottom+1;
 p.push(...bottomCenter,...topCenter);
 for(let k=0;k<n;k++){const next=(k+1)%n;idx.push(bottom,first+k,first+next,top,last+next,last+k);}
}
// A closed eroded fractured pebble, built as an uneven radial polygon with
// angular shelves, several y-levels and nonparallel tilted upper patches.
function chip({x,z,rx,rz,h,seed,height}){
 const r=seeded(seed),n=11+Math.floor(r()*6),p=[],idx=[],phi=r()*TAU,fac=[];
 for(let i=0;i<n;i++)fac.push(.75+.4*r());
 const profile=[[0,.61],[.16,1],[.5,.92],[.78,.74],[1,.42]];
 for(let j=0;j<profile.length;j++){
  const [v,s]=profile[j];
  for(let k=0;k<n;k++){
   let t=TAU*k/n,localR=s*fac[k]*(.94+.10*noise2(Math.cos(t)*3+j*.26,Math.sin(t)*3-j*.17,seed+31));
   const u=rx*localR*Math.cos(t),w=rz*localR*Math.sin(t);
   const wob=.09*h*Math.sin(3*t+.4*j+phi)*Math.sin(Math.PI*v)+h*.10*v*Math.cos(t+phi);
   const yy=h*v+wob; p.push(x+Math.cos(phi)*u-Math.sin(phi)*w,yy,z+Math.sin(phi)*u+Math.cos(phi)*w);
  }
 }
 for(let j=0;j<profile.length-1;j++)for(let k=0;k<n;k++){
  const a=j*n+k,b=j*n+(k+1)%n,c=a+n,d=b+n;idx.push(a,c,b,b,c,d);
 }
 closeRims(p,idx,n,profile.length,[x,0,z],[x,h*1.015,z]);
 // Translate so the lowest clearance relative to the real triangle terrain
 // is slightly buried while the upper stone remains visibly above.
 let offset=-Infinity;
 for(let q=0;q<p.length;q+=3)offset=Math.max(offset,height(p[q],p[q+2])-p[q+1]);
 let burial=Math.min(.012,h*.13);offset-=burial;
 for(let q=0;q<p.length;q+=3)p[q+1]+=offset;
 return mesh(p,idx);
}
function mesa({x,z,rx,rz,h,seed}){
 const r=seeded(seed),phi=r()*TAU,n=80,p=[],i=[];
 // Basal talus becomes a bluff and upper capstone. Successive beds have
 // shelves changing by centimetres rather than detached horizontal plates.
 const profile=[[0,1.19],[.07,1.10],[.17,.92],[.26,.78],[.32,.68],[.39,.63],[.47,.66],[.54,.61],[.61,.62],[.68,.56],[.74,.57],[.81,.53],[.87,.55],[.92,.52],[.96,.49],[1,.45],[1.015,.24]];
 const a0=r()*5;const base=-1.85;
 for(let j=0;j<profile.length;j++){
  const [y,s]=profile[j];
  for(let k=0;k<n;k++){
   const a=k*TAU/n,ca=Math.cos(a),sa=Math.sin(a);
   const contour=1+.14*Math.sin(3*a+a0)+.07*Math.sin(7*a-1.6)+.047*Math.sin(13*a+phi)+.18*(noise2(ca*5,sa*5,seed+11)-.5);
   const ledge=.016*Math.sin(y*h*3.1+1.2*noise2(ca*2.2,sa*2.2,seed+8));
   const erosion=.033*(noise2(ca*8+y*2.8,sa*8+y*1.1,seed+4)-.5);
   const radial=s*contour+ledge+erosion;
   const shift=.055*y*Math.sin(y*a0+.7);
   // Nearly flat plateau, broader and more angular than a cone.
   const by=h*(y+.017*Math.sin(3*a+a0)*smooth(.18,.48,y)+.006*Math.sin(12*a+2*y))*Math.min(1,2.4*y+.02);
   const u=rx*(ca*radial+shift),w=rz*(sa*radial-.04*y);
   p.push(x+u*Math.cos(phi)-w*Math.sin(phi),base+by,z+u*Math.sin(phi)+w*Math.cos(phi));
  }
 }
 for(let j=0;j<profile.length-1;j++)for(let k=0;k<n;k++){const a=j*n+k,b=j*n+(k+1)%n,c=a+n,d=b+n;i.push(a,c,b,b,c,d);}
 closeRims(p,i,n,profile.length,[x,base,z],[x,base+h*1.01,z]);
 return mesh(p,i);
}
export function createDesertWindTerrain({seed=2401,detail='ripples'}={}){
 if(!Number.isSafeInteger(seed)||!['baseline','ripples','ripple-continuous'].includes(detail))throw new RangeError('invalid desert terrain seed/detail');
 const g=groundMesh(seed,detail),ground=obj('arcus-ground','wind-ripple-field',g.mesh,sand),rand=seeded(seed+719),stones=[],mesas=[];
 // Large but low slabs cluster loosely to camera left; the remainder is a
 // bounded seeded scatter with occasional sparse angular pebble groups.
 const clusters=[[-3,18,3.6,3.3,25],[4.3,11,3.5,3.8,11],[-8,4,3.4,2.6,9],[7.9,4,3.0,2.1,7]];
 const sites=[[-1.85,17.1,.76,.53,.215],[-3.4,13.4,.62,.47,.165],[-4.5,16.3,.52,.45,.153],[2.65,14.4,.34,.25,.115],[-.7,11.6,.31,.23,.09]];
 for(const [cx,cz,dx,dz,count] of clusters)for(let k=0;k<count;k++){
  const x=cx+dx*(2*rand()-1),z=cz+dz*(2*rand()-1);
  const rx=.038+.21*rand()**2,rz=rx*(.47+.66*rand()),h=rx*(.28+.42*rand());
  if(sites.some(([a,b,r,s])=>Math.hypot((a-x)/(r+rx),(b-z)/(s+rz))<1.1))continue;
  // Leave the central opening and principal arch contact region empty.
  if(Math.abs(x)<4&&z<3.8||z<2.8&&Math.abs(x)>4.4)continue;
  sites.push([x,z,rx,rz,h]);
 }
 for(let k=0;k<sites.length;k++){const [x,z,rx,rz,h]=sites[k],kSeed=seed+91*k+400;stones.push(obj('arcus-chip-'+k,'sandstone-chip',chip({x,z,rx,rz,h,seed:kSeed,height:g.height}),rocks[k%rocks.length]));}
 // Each solid is separated in depth and genuine 3D geometry visible through
 // the arch. The furthest tops follow subdued horizontal plateau silhouettes.
 const layouts=[
  [-17,-42,10,9,5.6,[.57,.40,.29]],
  [9,-51,12,8.5,6.3,[.59,.43,.35]],
  [-1,-66,12,11,7.4,[.57,.44,.38]],
  [28,-69,20,10,7.0,[.57,.44,.39]],
  [-36,-74,19,12,7.9,[.57,.45,.40]],
  [1,-98,33,12,9.3,[.52,.46,.43]],
  [53,-96,25,11,8.3,[.53,.47,.44]],
  [-55,-92,25,12,8.8,[.53,.46,.42]]
 ];
 for(let k=0;k<layouts.length;k++){
  const [x,z,rx,rz,h,col]=layouts[k],seed0=seed+317+71*k;
  mesas.push(obj('arcus-mesa-'+k,'sedimentary-mesa',mesa({x,z,rx,rz,h,seed:seed0}),material(col,'sandstone',.96,.48)));
 }
 const objects=[ground,...stones,...mesas],triangles=objects.reduce((n,o)=>n+o.mesh.indices.length/3,0);
 if(triangles>(detail==='ripple-continuous'?405000:220000))throw new RangeError('terrain triangle budget surpassed');
 return {objects,height:g.height,ground,stones,mesas,metadata:{seed,detail,triangles,grid:g.grid,extents:[X[0],X[X.length-1],Z[0],Z[Z.length-1]],contact:'exact triangulated ground; buried stone bottoms; mesa bases below horizon',rippleDisplacement:detail==='ripple-continuous'?'real nonperiodic height field; foreground subdivision; continuous field-gradient normals fade to area-weighted normals on coarse grid':'real height field; detail fades on coarse grid'}};
}
