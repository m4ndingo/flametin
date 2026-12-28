/** Deterministic Punctual fixture: actual 9th/16th lamps and punctual beam.
 * P direct cones approximate; only R checks local blocker visibility. */
import {box,sphere} from '../src/geometry.js';
const matte=(color,roughness=.76)=>({kind:'default',color,roughness,metallic:0,grain:0});
const receiver={id:'receiver',mesh:box(3.2,.06,3.2),position:[0,-.03,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true,material:matte([.59,.61,.63])};
const wall={id:'back',mesh:box(4,1.6,.06),position:[0,.8,-1.7],rotation:[0,0,0],scale:[1,1,1],castShadow:true,material:matte([.18,.2,.24])};
const marker={id:'neutral-marker',mesh:sphere(.16,24,16),position:[-.86,.16,-.64],rotation:[0,0,0],scale:[1,1,1],castShadow:true,material:matte([.36,.4,.45],.55)};
const blocker={id:'emitter-near-thin-blocker',mesh:box(.012,.002,.012),position:[0,1.495,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true,material:matte([.25,.25,.25])};
const camera={eye:[0,2.25,3.15],target:[0,.05,0],fov:48,near:.01,far:16};
const environment={skyTop:[.10,.13,.17],skyHorizon:[.09,.10,.12],fogColor:[0,0,0],fogDensity:0,ambient:.2,exposure:1,rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx',rasterPointMode:'physical-approx',rasterFogMode:'physical-approx',bloom:0,reconstructionDetail:0};
const sun={direction:[-.3,.9,.4],color:[1,1,1],intensity:0};
const zero=(i)=>({position:[(i%4-1.5)*.8,1.8,Math.floor(i/4)*.5-.6],color:[1,1,1],intensity:0});
function variant(id,count,power=4,mode='omni',occluded=false){
 const spot=mode!=='omni';const direction=mode==='outside'?[0,1,0]:mode==='penumbra'?[Math.sin(.36),-Math.cos(.36),0]:[0,-1,0];
 return{id,title:'Punctual · Luces locales · '+id,description:'Banco diagnóstico de 9ª/16ª luz y cono puntual. P sin sombras locales; R con visibilidad finita. Sin niebla ni luces de área.',duration:4,fps:24,hasLocalLights:true,frame(t){
  const lights=Array.from({length:count},(_,i)=>zero(i));
  if(count)lights[count-1]={position:[0,1.5,0],color:[1,.92,.78],intensity:power,...(spot?{direction,innerAngle:.18,outerAngle:.55}:{})};
  return {time:t,objects:[receiver,wall,marker,...(occluded?[blocker]:[])],camera,sun,environment,lights,shadowTarget:[0,0,0],shadowRadius:4};
 }};
}
export const films=[
 variant('extended-local-legacy8',8,4),
 variant('extended-local-9-off',9,0),variant('extended-local-9-on',9,4),
 variant('extended-local-16-off',16,0),variant('extended-local-16-on',16,4),
 variant('extended-local-spot-dark',1,0,'inside'),
 variant('extended-local-spot-center',1,4,'inside'),
 variant('extended-local-spot-outside',1,4,'outside'),
 variant('extended-local-spot-penumbra',1,4,'penumbra'),
 variant('extended-local-spot-blocked',1,4,'inside',true)
];
