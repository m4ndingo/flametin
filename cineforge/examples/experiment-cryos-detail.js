// Experimental CRYOS · multiscale natural geometry research. Official v4 remains untouched.
import {mesh, parametric, fbm, rock, lathe} from '../src/geometry.js';
import {iceCaveShell,iceStalactite} from '../src/ice-geometry.js';
import {fracturedChunk,snowDrift} from '../src/geological-solids.js';
import {createMultiscaleField,scatterSculptFeatures,sculptMesh,implicitSurface} from '../src/multiscale-geometry.js';
const TAU=Math.PI*2, clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
let seed=0x5983ce;const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296), range=(a,b)=>a+(b-a)*rng();
const mat=(color,roughness=.55,metallic=0,grain=.5,kind='default')=>({color,roughness,metallic,grain,kind});
const instance=(mesh,material,position=[0,0,0],rotation=[0,0,0],scale=[1,1,1])=>({mesh,material,position,rotation,scale});
const ice=[
 mat([.60,.71,.72],.37,0,.53,'ice'),
 mat([.64,.75,.76],.31,0,.54,'ice'),
 mat([.70,.81,.82],.40,0,.53,'ice'),
 mat([.49,.62,.65],.41,0,.57,'ice')
];
const sediment=mat([.105,.22,.33],.35,0,.83,'ice');
const frost=mat([.90,.93,.95],.88,0,.46,'snow');
const frozen=mat([.48,.61,.65],.23,0,.62,'ice');
const floorWet=mat([.48,.57,.60],.23,0,.47,'ice');
const shale=[mat([.115,.15,.18],.79,0,.88,'weathered-rock'),mat([.20,.26,.29],.82,0,.78,'weathered-rock')];
const outside=mat([.79,.83,.86],.86,0,.49,'snow');
const objects=[];
// Effective diffuse daylight redistribution inside the opaque-ice proxy.
// These low-intensity cool fills stand in for internal scattering not resolved
// by this surface-only renderer; they are not visible lamps or volume transport.
const lights=[{position:[-.7,3.8,6.8],color:[.96,.98,1],intensity:8},
 {position:[1.0,4.0,-5.7],color:[.96,.99,1],intensity:7},
 {position:[4.8,4.1,-15.0],color:[.97,.99,1],intensity:7.5}];

const zFront=8,zBack=-19.5,L=zFront-zBack;
// Reusable asymmetric cavern kernel. Longitudinal shoulders narrow toward a
// bend, then open into a well-lit, offset arch. Original camera stays fixed.
const width=(z,t)=>8.1+.60*Math.sin(z*.19+1.5)+.40*Math.sin(z*.44)+1.55*t-.20*Math.exp(-(((z+10)/3)**2));
const height=(z,t)=>5.35+.56*Math.sin(z*.15-1)+.40*Math.sin(z*.39+1.1)+2.05*t;
const centerX=(z,t)=>.24*Math.sin(z*.18)+5.65*Math.max(0,t)**1.72;
const seg=216,rings=288;
const rawShell=iceCaveShell({startZ:zFront,endZ:zBack,width,height,centerX,floorY:-.24,segments:seg,rings,seed:71,roughness:.20,scallops:.15,archPower:.72,profile:'legacy'});
// Continuous broad folded strata. No triangle-material striping or seams.
const positions=rawShell.positions.slice();
for(let i=0;i<positions.length;i+=3){
 const x=positions[i],y=positions[i+1],z=positions[i+2],c=centerX(z,(zFront-z)/L);
 const phase=y*3.2+z*.23+.9*Math.sin(z*.30+x*.4);
 const fold=1+.020*Math.sin(phase)+.004*Math.sin(phase*2.08+.5);
 const t=(zFront-z)/L, r=clamp((t-.75)/.25,0,1), blend=r*r*(3-2*r)*.55;
 // Smooth the last quarter of the tunnel toward a broad, naturally irregular arch.
 const row=Math.floor((i/3)/(seg+1)), col=(i/3)%(seg+1), theta=Math.PI*col/seg;
 const rim=1+.034*Math.sin(theta*4+.6)+.018*Math.cos(theta*7-z*.17);
 const xx=c+Math.cos(theta)*width(z,t)*.5*rim, yy=-.24+Math.pow(Math.max(0,Math.sin(theta)),.78)*height(z,t)*rim;
 positions[i]=(c+(x-c)*fold)*(1-blend)+xx*blend;
 positions[i+1]=(-.24+(y+.24)*fold)*(1-blend)+yy*blend;
}
// Preserve metre-scale relief while damping sub-grid angular creases before
// adding the independent real multiscale displacement.
for(let pass=0;pass<8;pass++){
 const p=positions.slice();
 for(let j=1;j<rings;j++)for(let k=1;k<seg;k++){
  const a=(j*(seg+1)+k)*3;
  for(let n=0;n<2;n++)positions[a+n]=p[a+n]*.48+.13*(p[a-3+n]+p[a+3+n]+p[a-(seg+1)*3+n]+p[a+(seg+1)*3+n]);
 }
}
const normals=new Float32Array(positions.length);
for(let j=0;j<=rings;j++)for(let k=0;k<=seg;k++){
 const a=(j*(seg+1)+Math.max(0,k-1))*3,b=(j*(seg+1)+Math.min(seg,k+1))*3;
 const c=(Math.max(0,j-1)*(seg+1)+k)*3,d=(Math.min(rings,j+1)*(seg+1)+k)*3;
 const ux=positions[b]-positions[a],uy=positions[b+1]-positions[a+1],uz=positions[b+2]-positions[a+2];
 const vx=positions[d]-positions[c],vy=positions[d+1]-positions[c+1],vz=positions[d+2]-positions[c+2];
 const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,ln=Math.hypot(nx,ny,nz)||1,i=(j*(seg+1)+k)*3;
 normals[i]=nx/ln;normals[i+1]=ny/ln;normals[i+2]=nz/ln;
}
const coarseShell=mesh(positions,rawShell.indices,normals);
function atShell(theta,z){
 const k=clamp(Math.round(theta/Math.PI*seg),0,seg),j=clamp(Math.round((zFront-z)/L*rings),0,rings),i=(j*(seg+1)+k)*3;
 return {center:Array.from(coarseShell.positions.subarray(i,i+3)),normal:Array.from(coarseShell.normals.subarray(i,i+3))};
}
// Directed world-scale cavities near the viewer, not a repeating radial mask.
const features=[];
for(const [theta,z,kind,radii,depth] of [
 [2.78,1.1,'pit',[1.85,.70,.9],.48],[2.43,-3.3,'pit',[1.35,.86,.95],.40],
 [2.30,-7.4,'chip',[1.12,.53,.70],.30],[2.85,-5.7,'ridge',[1.52,.40,.65],.30],
 [.35,.2,'pit',[1.10,.64,.8],.36],[.66,-4.8,'chip',[1.4,.48,.75],.32],
 [1.48,-6.8,'pit',[1.5,.85,.85],.34],[2.66,-10.4,'crevice',[1.15,.20,.43],.18],
 [2.69,-1.7,'crevice',[1.2,.23,.48],.17],[.48,-2.5,'crevice',[1.1,.22,.46],.15]
]){
 const a=atShell(theta,z);features.push({...a,kind,radii,depth,axis:[0,.12,1]});
}
features.push(...scatterSculptFeatures(coarseShell,{count:38,seed:931,radiusRange:[.35,1.05],depthRange:[.08,.24],aspect:[1,.55,.68],kind:'chip',select:p=>p[2]>-13&&p[1]>.40}));
features.push(...scatterSculptFeatures(coarseShell,{count:19,seed:1121,radiusRange:[.36,.8],depthRange:[.06,.15],aspect:[1,.40,.75],kind:'crevice',select:p=>p[2]>-10&&p[1]>.6}));
const sculptureField=createMultiscaleField({seed:781,
 macro:{amplitude:.40,frequency:[.17,.23,.12]},meso:{amplitude:.13,frequency:[.55,1.06,.48]},
 micro:{amplitude:.026,frequency:[2.9,3.8,2.4]},warp:{amplitude:.32,frequency:[.22,.19,.16]},
 strata:{amplitude:.16,frequency:.47,normal:[.07,1,.05],warp:.42},features});
const fade=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
const sculpted=sculptMesh(coarseShell,(p,f)=>-sculptureField(p,f)*fade((p[1]+.24)/.78)*fade((zFront-p[2])/.85)*fade((p[2]-zBack)/1.45),{mode:'radial',center:p=>[centerX(p[2],(zFront-p[2])/L),-.24,p[2]],maxDisplacement:.60,preserveBoundary:true,minFaceDot:.18});
const shell=sculpted.mesh;
export const geometryEvidence={shell:sculpted.stats,features:features.length};

objects.push(instance(shell,ice[0]));
function shellPoint(theta,z){
 const fv=clamp((zFront-z)/L*rings,0,rings),fu=clamp(theta/Math.PI*seg,0,seg);
 const j=Math.min(rings-1,Math.floor(fv)),k=Math.min(seg-1,Math.floor(fu)),u=fu-k,v=fv-j,a=(j*(seg+1)+k)*3,b=a+3,c=a+(seg+1)*3,d=c+3;
 const p=shell.positions;
 return [0,1,2].map(n=>u>=v?p[a+n]*(1-u)+p[b+n]*(u-v)+p[d+n]*v:p[a+n]*(1-v)+p[d+n]*u+p[c+n]*(v-u));
}
// Closed implicit fragments with real chipped cavities. Boolean-style smooth
// unions and subtraction create overhangs/concavities in the ice pieces, not
// decorative objects attached to walls.
const smin=(a,b,k)=>{const h=clamp(.5+.5*(b-a)/k,0,1);return b*(1-h)+a*h-k*h*(1-h)};
const smax=(a,b,k)=>-smin(-a,-b,k);
function ellipsoid(p,c,r){return (Math.hypot((p[0]-c[0])/r[0],(p[1]-c[1])/r[1],(p[2]-c[2])/r[2])-1)*Math.min(...r);}
function implicitIceFragment(seed){
 const warp=createMultiscaleField({seed,macro:{amplitude:.035,frequency:[.9,.7,.5]},meso:{amplitude:.018,frequency:[2.3,1.8,1.3]},micro:false,warp:{amplitude:.08,frequency:[.6,.6,.4]},strata:false});
 const field=p=>{
  let d=ellipsoid(p,[-.10,-.10,-.08],[.68,.46,1.13]);
  d=smin(d,ellipsoid(p,[.23,.15,-.22],[.56,.30,.70]),.13);
  d=smin(d,ellipsoid(p,[-.03,.22,.53],[.58,.36,.72]),.14);
  // An erosion hollow opened toward the cave, and a chipped lateral cap.
  d=smax(d,-ellipsoid(p,[.79,.16,.17],[.30,.20,.43]),.060);
  d=smax(d,-ellipsoid(p,[.47,.45,-.46],[.24,.12,.50]),.055);
  d=smax(d,-ellipsoid(p,[.24,-.25,-1.03],[.46,.30,.30]),.055);
  return d+warp(p,.075);
 };
 return implicitSurface(field,{min:[-1.10,-.82,-1.60],max:[1.15,.85,1.60],resolution:[23,19,30],maxTriangles:12500,requireClosed:true});
}
geometryEvidence.implicit=[];
function floorV4(x,z){return -.04+.10*Math.pow(Math.abs(x-centerX(z,(zFront-z)/L))/4.3,1.5)+.125*(fbm(x*.49,z*.39,4,82)-.5)+.018*Math.sin(x*5+z*2.7);}
function floorY(x,z){
 const t=clamp((z-zBack)/2.4,0,1), weight=t*t*(3-2*t);
 const channel=fbm(x*.52,z*.41,4,918), granular=fbm(x*2.8,z*3.1,3,945)-.5;
 const strain=x*2.05+z*.36+4.4*fbm(x*.27,z*.31,4,933);
 const fissure=Math.exp(-Math.abs(Math.sin(strain))*7.5)*(.5+.5*channel);
 return floorV4(x,z)+weight*(.062*(channel-.5)+.036*granular-.030*fissure);
}
const floorX=132,floorZ=220;
const floor=parametric((u,v)=>{const x=-10+22*u,z=10+(zBack-10)*v;return[x,floorY(x,z),z]},floorX,floorZ);
objects.push(instance(floor,floorWet));
function floorSurfaceY(x,z){
 const fu=clamp((x+10)/22*floorX,0,floorX),fv=clamp((z-10)/(zBack-10)*floorZ,0,floorZ);
 const k=Math.min(floorX-1,Math.floor(fu)),j=Math.min(floorZ-1,Math.floor(fv)),u=fu-k,v=fv-j;
 const a=(j*(floorX+1)+k)*3+1,b=a+3,c=a+(floorX+1)*3,d=c+3,p=floor.positions;
 return u>=v?p[a]*(1-u)+p[b]*(u-v)+p[d]*v:p[a]*(1-v)+p[d]*u+p[c]*(v-u);
}
// Continuous snow bank with broad drift piles, scalloped lip and centimetre
// granular relief, evaluated against the actual triangulated ground surface.
for(const side of [-1,1]){
 const snowbank=parametric((u,v)=>{
  const z=zFront-L*v, root=shellPoint(side===1?0:Math.PI,z),x0=root[0]-side*.06;
  u=side===1?1-u:u;
  const w=.43+1.02*fbm(z*.27,side*3,4,114)+.21*Math.sin(z*.63+side);
  const x=x0-side*u*w,taper=1-u*u*(3-2*u);
  const drift=.14+.34*fbm(z*.38,u*1.4,4,99)+.12*Math.sin(z*.55+u*2);
  const clump=.055*(fbm(z*2.3,u*4.4,3,910)-.26)*Math.sin(Math.PI*u)**2;
  const h=taper*drift+.08*Math.sin(Math.PI*u)**2*(1+.5*Math.sin(z*1.2))+clump;
  return[x,floorSurfaceY(x,z)+h+.012,z];
 },36,250);
 objects.push(instance(snowbank,frost));
}
// A single continuous exterior heightfield, smoothly connected to the cave
// floor at the mouth. There are no hard triangle material flags or duplicate
// coplanar snow/rock sheets. Ridges are physically visible geometric relief.
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
function exteriorY(x,z){
 const distance=zBack-z, q=clamp(distance/42,0,1);
 const peak=(x0,w,h)=>h*Math.exp(-(((x-x0)/w)**2));
 const crest=peak(-12,10,14)+peak(10,8,19)+peak(25,7,17)+2.6;
 const gullies=2.2*(fbm(x*.20,z*.18,5,47)-.36)+.9*Math.sin(x*.65+z*.26);
 const climb=smooth((distance-2.0)/27);
 const near=floorV4(x,zBack);
 return near*(1-climb)+(crest+gullies)*climb+smooth(distance/6)*.18*(fbm(x*.4,z*.4,4,91)-.5);
}
const mountain=parametric((u,v)=>{const x=-10+22*u,z=zBack+( -71-zBack)*v;return [x,exteriorY(x,z),z]},122,186);
objects.push(instance(mountain,outside));
// Small actual pale-gray eroded rock outcrops on the snowy slope, no per-face
// black islands. Their lower halves are buried in the snow surface.
const mountainRock=mat([.45,.49,.52],.84,0,.73,'weathered-rock'), outcropMeshes=Array.from({length:5},(_,i)=>rock(690+i*23,3));
for(let i=0;i<36;i++){
 const z=range(-49,-26), x=range(-3,12), size=range(.19,.75);
 if(exteriorY(x,z)<.7)continue;
 objects.push(instance(outcropMeshes[i%5],mountainRock,[x,exteriorY(x,z)+size*.02,z],[range(-.28,.28),range(0,TAU),range(-.12,.12)],[size*range(1.0,1.9),size*.55,size*range(1,1.6)]));
}
// Fractured pieces actually have chipped facets/concavities; granular snow
// piles are volume geometry, not flat rock silhouettes. Mesh variants use
// deterministic seeds and density tiers so detail follows apparent size.
const lowStone=Array.from({length:6},(_,i)=>rock(301+i*37,2));
const iceChip=Array.from({length:6},(_,i)=>fracturedChunk({size:[1,.62,1],seed:301+i*37,kind:'ice',detail:1,fractures:10,roughness:.12}));
const shaleChip=Array.from({length:5},(_,i)=>fracturedChunk({size:[1,.54,1],seed:601+i*31,kind:'rock',detail:1,fractures:9,roughness:.16}));
const snowPile=Array.from({length:6},(_,i)=>snowDrift({size:[1,.25,1],seed:901+i*29,detail:1,lobes:11}));
function scatterChunk(i,x,z,s,material,rot,sx,sz){
 const close=z>-7&&s>.26, geometry=material===frost&&(z>-7&&s>.19)?snowPile[i%6]:material!==frost&&close?(material.kind==='ice'?iceChip[i%6]:shaleChip[i%5]):lowStone[i%6];
 if(geometry===lowStone[i%6])objects.push(instance(geometry,material,[x,floorSurfaceY(x,z)+s*.12,z],rot,[sx,s*.46,sz]));
 else objects.push(instance(geometry,material,[x,floorSurfaceY(x,z)-s*.025,z],[0,rot[1],0],[sx,s,sz]));
}
for(let i=0;i<132;i++){
 const z=range(zBack+.15,7), side=rng()<.5?-1:1,root=shellPoint(side===1?0:Math.PI,z);
 const x=root[0]-side*range(.28,1.5),s=range(.10,.52);
 const m=i%4===0?shale[i%2]:i%3===0?ice[i%4]:frost,rot=[range(-.17,.17),range(0,TAU),range(-.2,.2)],sx=s*range(.8,1.5),sz=s*range(.8,1.35);
 scatterChunk(i,x,z,s,m,rot,sx,sz);
}
for(let i=0;i<49;i++){
 const z=range(zBack+.15,7),x=centerX(z,(zFront-z)/L)+range(-2.8,2.8),s=range(.07,.37);
 const m=i%3===0?shale[i%2]:i%4===0?ice[2]:frost,a=range(0,TAU),stretch=range(1,1.7);
 scatterChunk(i,x,z,s,m,[0,a,0],s*stretch,s);
}
// Close broken glacial chunks with deliberate fracture topology—not spheres.
for(const [x,z,r,material,i] of [[-2.25,1.45,.65,ice[1],0],[2.65,1.7,.60,ice[0],1],[-1.85,-3.3,.29,shale[0],2],[1.82,-5.7,.34,shale[1],3]]){
 if(i<2){
  const seed=4091+i*2,chunk=implicitIceFragment(seed);
  objects.push(instance(chunk,material,[x,floorSurfaceY(x,z)+r*.26,z],[0,.74+i*.62,0],[r,r*.67,r*.72]));
  geometryEvidence.implicit.push({triangleCount:chunk.indices.length/3,seed,type:'closed smooth-union ellipsoids with subtractive chips, partially buried on floor'});
 }else{
  const chunk=fracturedChunk({size:[1,.68,.86],seed:1301+i*113,kind:'rock',detail:2,fractures:14,roughness:.13});
  objects.push(instance(chunk,material,[x,floorSurfaceY(x,z)-r*.025,z],[0,.74,0],[r,r,r]));
 }
}
// Slender hanging formations rooted on sampled shell vertices. The helper
// creates actual capped tip/root triangles and avoids oversized cone silhouettes.
for(let i=0;i<30;i++){
 const z=range(zBack+4.0,7),theta=range(.42,Math.PI-.42),root=shellPoint(theta,z),len=range(.24,.91)*(rng()<.1?1.45:1),r=range(.035,.095);
 objects.push(instance(iceStalactite({length:len,radius:r,seed:401+i,sides:10,rings:9,drift:[range(-.07,.07),range(-.04,.04)],roughness:.12,taper:.9}),ice[i%4],[root[0],root[1]+.025,root[2]]));
}
export const film={
 id:'cryos-detail',hasLocalLights:true,title:'CRYOS · Laboratorio de geometría',description:'Experimento de relieve glaciar multiescala: cavidades, estratos, fisuras geométricas, fragmentos fracturados y nieve acumulada. Misma cámara, materiales e iluminación que CRYOS v4.',duration:10,fps:24,
 frame(t){const u=clamp(t/10,0,1);return {objects,lights,camera:{eye:[-.55+.10*Math.sin(u*Math.PI),1.35,5-3*u],target:[1.1,2.4,-20],fov:67,near:.06,far:100},time:t,shadowRadius:28,
 sun:{direction:[.15,.29,-.945],color:[.96,.98,1],intensity:2.7},
 environment:{skyTop:[.42,.57,.72],skyHorizon:[.72,.80,.87],fogColor:[.38,.49,.57],fogDensity:.004,ambient:.70,exposure:1.06}};},
 cues:[{start:0,end:3.5,es:'La cavidad utiliza campos anisotrópicos multiescala y relieve geométrico real.',en:'The cave uses anisotropic multiscale fields and actual geometric relief.',formula:'P(θ,z)=(c(z)+rₓ(z)cosθ,rᵧ(z)sinθ,z)'},{start:3.5,end:7,es:'Estratos, grietas, fragmentos fracturados y nieve con volumen.',en:'Geometric strata, fissures, fractured chunks and volumetric snow shapes.',formula:'r=1+FBM(θ,z)+A sin(ωθ+φ(z))'},{start:7,end:10,es:'La salida es una abertura real que revela el paisaje de nieve.',en:'The exit is a true opening onto a snowy landscape.',formula:'z∈[−19.5,8]'}]
};
export const cryosDetail=film;
export default film;
