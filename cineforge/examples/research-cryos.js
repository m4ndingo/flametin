// CRYOS · original procedural glacial cavern, no models, textures or imagery.
import {mesh, parametric, fbm, rock, lathe} from '../src/geometry.js';
import {iceCaveShell,iceStalactite} from '../src/ice-geometry.js';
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
const seg=156,rings=218;
const rawShell=iceCaveShell({startZ:zFront,endZ:zBack,width,height,centerX,floorY:-.24,segments:seg,rings,seed:71,roughness:.20,scallops:.15,archPower:.72});
// Continuous broad folded strata. No triangle-material striping or seams.
const positions=rawShell.positions.slice();
for(let i=0;i<positions.length;i+=3){
 const x=positions[i],y=positions[i+1],z=positions[i+2],c=centerX(z,(zFront-z)/L);
 const phase=y*4.8+z*.26+1.15*Math.sin(z*.32+x*.42);
 const fold=1+.040*Math.sin(phase)+.014*Math.sin(phase*2.08+.5);
 const t=(zFront-z)/L, r=clamp((t-.75)/.25,0,1), blend=r*r*(3-2*r)*.75;
 // Smooth the last quarter of the tunnel toward a broad, naturally irregular arch.
 const row=Math.floor((i/3)/(seg+1)), col=(i/3)%(seg+1), theta=Math.PI*col/seg;
 const rim=1+.045*Math.sin(theta*4+.6)+.026*Math.cos(theta*7-z*.17);
 const xx=c+Math.cos(theta)*width(z,t)*.5*rim, yy=-.24+Math.pow(Math.max(0,Math.sin(theta)),.72)*height(z,t)*rim;
 positions[i]=(c+(x-c)*fold)*(1-blend)+xx*blend;
 positions[i+1]=(-.24+(y+.24)*fold)*(1-blend)+yy*blend;
}
const shell=mesh(positions,rawShell.indices);

objects.push(instance(shell,ice[0]));
function shellPoint(theta,z){
 const j=clamp(Math.round((zFront-z)/L*rings),0,rings),k=clamp(Math.round(theta/Math.PI*seg),0,seg),i=(j*(seg+1)+k)*3;
 return [shell.positions[i],shell.positions[i+1],shell.positions[i+2]];
}
function floorY(x,z){return -.04+.10*Math.pow(Math.abs(x-centerX(z,(zFront-z)/L))/4.3,1.5)+.125*(fbm(x*.49,z*.39,4,82)-.5)+.018*Math.sin(x*5+z*2.7);}
const floor=parametric((u,v)=>{const x=-10+22*u,z=10+(zBack-10)*v;return[x,floorY(x,z),z]},122,202);
objects.push(instance(floor,floorWet));
// Snow banks emerge from the ice floor at a rough tapered lip, never floating.
for(const side of [-1,1]){
 const snowbank=parametric((u,v)=>{
  const z=zFront-L*v, root=shellPoint(side===1?0:Math.PI,z),x0=root[0]-side*.06;
  u=side===1?1-u:u;
  const w=.60+.92*fbm(z*.32,side*3,3,114)+.22*Math.sin(z*.96+side);
  const x=x0-side*u*w,h=(1-u)*(.18+.28*fbm(z*.57,u*2,4,99))+.085*Math.sin(Math.PI*u)*(1+.5*Math.sin(z*1.3));
  return[x,floorY(x,z)+h,z];
 },24,220);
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
 const near=floorY(x,zBack);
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
// Scattered blue ice blocks and dark angular slate fragments among snow drifts.
const stoneMesh=Array.from({length:6},(_,i)=>rock(301+i*37,2));
for(let i=0;i<132;i++){
 const z=range(zBack+.15,7), side=rng()<.5?-1:1,root=shellPoint(side===1?0:Math.PI,z);
 const x=root[0]-side*range(.28,1.5),s=range(.10,.52);
 objects.push(instance(stoneMesh[i%6],i%4===0?shale[i%2]:i%3===0?ice[i%4]:frost,[x,floorY(x,z)+s*.15,z],[range(-.17,.17),range(0,TAU),range(-.2,.2)],[s*range(.8,1.5),s*.46,s*range(.8,1.35)]));
}
for(let i=0;i<49;i++){
 const z=range(zBack+.15,7),x=centerX(z,(zFront-z)/L)+range(-2.8,2.8),s=range(.07,.37);
 const m=i%3===0?shale[i%2]:i%4===0?ice[2]:frost;
 objects.push(instance(stoneMesh[i%6],m,[x,floorY(x,z)+.02,z],[0,range(0,TAU),0],[s*range(1,1.7),s*(m===frost?.12:.42),s]));
}
// A few close fractured ice blocks create scale and blue silhouettes.
for(const [x,z,r,material] of [[-2.25,1.45,.65,ice[1]],[2.65,1.7,.60,ice[0]],[-1.85,-3.3,.29,shale[0]],[1.82,-5.7,.34,shale[1]]]){
 objects.push(instance(stoneMesh[Math.round(r*10)%6],material,[x,floorY(x,z)+r*.14,z],[.12,.74,.16],[r,r*.48,r*.76]));
}
// Slender hanging formations rooted on sampled shell vertices. The helper
// creates actual capped tip/root triangles and avoids oversized cone silhouettes.
for(let i=0;i<30;i++){
 const z=range(zBack+4.0,7),theta=range(.42,Math.PI-.42),root=shellPoint(theta,z),len=range(.24,.91)*(rng()<.1?1.45:1),r=range(.035,.095);
 objects.push(instance(iceStalactite({length:len,radius:r,seed:401+i,sides:10,rings:9,drift:[range(-.07,.07),range(-.04,.04)],roughness:.12,taper:.9}),ice[i%4],[root[0],root[1]+.025,root[2]]));
}
export const film={
 id:'cryos',hasLocalLights:true,title:'CRYOS · Gruta de hielo azul',description:'Un travelling dentro de una gruta glaciar, entre estratos azulados, hielo rugoso, estalactitas y una salida de luz fría.',duration:10,fps:24,
 frame(t){const u=clamp(t/10,0,1);return {objects,lights,camera:{eye:[-.55+.10*Math.sin(u*Math.PI),1.35,5-3*u],target:[1.1,2.4,-20],fov:67,near:.06,far:100},time:t,shadowRadius:28,
 sun:{direction:[.15,.29,-.945],color:[.96,.98,1],intensity:2.7},
 environment:{skyTop:[.42,.57,.72],skyHorizon:[.72,.80,.87],fogColor:[.38,.49,.57],fogDensity:.004,ambient:.70,exposure:1.06}};},
 cues:[{start:0,end:3.5,es:'La cavidad es una superficie arqueada deformada por campos de ruido.',en:'The cave is an arched surface warped by noise fields.',formula:'P(θ,z)=(c(z)+rₓ(z)cosθ,rᵧ(z)sinθ,z)'},{start:3.5,end:7,es:'Escamas y ondulaciones en la superficie del hielo.',en:'Layered undulations in glacial ice.',formula:'r=1+FBM(θ,z)+A sin(ωθ+φ(z))'},{start:7,end:10,es:'La salida es una abertura real que revela el paisaje de nieve.',en:'The exit is a true opening onto a snowy landscape.',formula:'z∈[−19.5,8]'}]
};
export const cryos=film;
export default film;
