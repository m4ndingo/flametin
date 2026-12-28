/** C64 same C63 opaque fixture, now bright energy genuinely produced by
 * 9th/16th light, plus independently controlled Gaussian HDR post. */
import {box,sphere} from '../src/geometry.js';
const matte=(color,roughness=.76)=>({kind:'default',color,roughness,metallic:0,grain:0});
const receiver={id:'receiver',mesh:box(3.2,.06,3.2),position:[0,-.03,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true,material:matte([.59,.61,.63])};
const wall={id:'back',mesh:box(4,1.6,.06),position:[0,.8,-1.7],rotation:[0,0,0],scale:[1,1,1],castShadow:true,material:matte([.18,.2,.24])};
const marker={id:'neutral-marker',mesh:sphere(.16,24,16),position:[-.86,.16,-.64],rotation:[0,0,0],scale:[1,1,1],castShadow:true,material:matte([.36,.4,.45],.55)};
const blocker={id:'emitter-near-thin-blocker',mesh:box(.012,.002,.012),position:[0,1.495,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true,material:matte([.25,.25,.25])};
const camera={eye:[0,2.25,3.15],target:[0,.05,0],fov:48,near:.01,far:16};
const environment={skyTop:[.10,.13,.17],skyHorizon:[.09,.10,.12],fogColor:[0,0,0],fogDensity:0,ambient:.2,exposure:1,rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx',rasterPointMode:'physical-approx',rasterFogMode:'physical-approx',reconstructionDetail:0};
const sun={direction:[-.3,.9,.4],color:[1,1,1],intensity:0};
const zero=i=>({position:[(i%4-1.5)*.8,1.8,Math.floor(i/4)*.5-.6],color:[1,1,1],intensity:0});
export const bloomModes={off:{kernel:'legacy',intensity:0,threshold:.6,radius:.65},gaussian:{kernel:'gaussian',intensity:.3,threshold:.6,radius:.65},zero:{kernel:'gaussian',intensity:0,threshold:.6,radius:.65},underflow:{kernel:'gaussian',intensity:Number.MIN_VALUE,threshold:.6,radius:.65}};
const definitions=[
 ['legacy8',8,32,'omni',false],
 ['9-dark',9,0,'omni',false],['9-lit',9,32,'omni',false],
 ['16-dark',16,0,'omni',false],['16-lit',16,32,'omni',false],
 ['spot-dark',16,0,'inside',false],['spot-center',16,32,'inside',false],
 ['spot-outside',16,32,'outside',false],['spot-penumbra',16,32,'penumbra',false],
 ['spot-blocked',16,32,'inside',true]
];
function variant([name,count,power,mode,occluded],post){
 const id='c64-lb-'+name+'-'+post;
 const spot=mode!=='omni';const direction=mode==='outside'?[0,1,0]:mode==='penumbra'?[Math.sin(.36),-Math.cos(.36),0]:[0,-1,0];
 return {id,title:'Luces puntuales + halo HDR · '+name+' · '+post,description:'Banco diagnóstico: 9ª/16ª luz real, sombra puntual R y halo Gaussian R. P aproxima conos sin sombra propia y bloom legacy. Sin niebla ni luces de área; no aprobación cinematográfica.',duration:4,fps:24,hasLocalLights:true,frame(t){
  const lights=Array.from({length:count},(_,i)=>zero(i));
  lights[count-1]={position:[0,1.5,0],color:[1,.92,.78],intensity:power,...(spot?{direction,innerAngle:.18,outerAngle:.55}:{})};
  return {time:t,objects:[receiver,wall,marker,...(occluded?[blocker]:[])],camera,sun,environment:{...environment,bloom:{...bloomModes[post]}},lights,shadowTarget:[0,0,0],shadowRadius:4};
 }};
}
export const films=definitions.flatMap(d=>['off','gaussian',...(['legacy8','spot-center'].includes(d[0])?['zero']:[]),...(d[0]==='spot-center'?['underflow']:[])].map(p=>variant(d,p)));
