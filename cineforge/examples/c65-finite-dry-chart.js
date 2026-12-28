/** C64 fixed opaque bay, not greenhouse glass/vegetation or a production scene.
 * All data regenerated per invocation. Thin panel near the real emitter tests
 * finite endpoint visibility; beyond-emitter panel tests no overshoot. */
import {box,sphere} from '../src/geometry.js';
const modes=['spot-open','spot-near-blocker','spot-beyond-emitter','spot-away','spot-off','combined','sun-only','omni-open','multi'];
export const localFogModes=Object.freeze(modes);
export function localFogFixture(mode,...rest){
 if(rest.length||!modes.includes(mode))throw RangeError('C64 fixed local fog mode');
 const matte=(color,roughness=.8)=>({kind:'default',color,roughness,metallic:0,grain:0});
 const frame={time:2,objects:[],camera:{eye:[3.15,1.87,4.90],target:[0,1.13,-.86],fov:51,near:.03,far:30},
  sun:{direction:[-.25,.93,.27],color:[1,.92,.78],intensity:mode==='combined'||mode==='sun-only'||mode==='multi'?2:0,angularRadius:.01},
  environment:{skyTop:[.10,.14,.18],skyHorizon:[.09,.11,.13],fogColor:[0,0,0],fogDensity:0,ambient:.16,exposure:1.0,
    rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx',rasterPointMode:'physical-approx',rasterFogMode:'physical-approx',bloom:0,reconstructionDetail:0},
  lights:[],shadowTarget:[0,1,0],shadowRadius:5};
 const add=(id,mesh,material,position)=>frame.objects.push({id,mesh,material,position,rotation:[0,0,0],scale:[1,1,1],castShadow:true});
 const slab=(id,w,h,d,m,x,y,z)=>add(id,box(w,h,d),m,[x,y,z]);
 const dark=matte([.19,.25,.24]);
 const floor=matte([.43,.46,.39]);
 slab('floor',5.8,.14,6.6,floor,0,-.07,-.20);
 slab('back',5.8,3.2,.12,dark,0,1.6,-3.35);
 for(const x of [-2.60,2.60])for(const z of [-2.8,-1.0,.8])
   slab('steel-upright-'+x+'-'+z,.10,2.8,.14,{kind:'steel',color:[.20,.27,.25],roughness:.43,metallic:.75,grain:0},x,1.4,z);
 for(const z of [-2.70,-.90,.90])slab('roof-strut-'+z,5.5,.15,.13,dark,0,2.90,z);
 for(const [i,x] of [-1.25,1.25].entries()){
   slab('receiver-'+i,.90,.12,.92,floor,x,.06,-1.5);
   add('neutral-sphere-'+i,sphere(.26,24,16),matte([.54,.56,.52],.5),[x,.38,-1.5]);
 }
 slab('center-receiver',.72,.1,.79,matte([.56,.55,.44]),0,.05,-.8);
 const position=[0,2.48,-.95],direction=mode==='spot-away'?[0,1,0]:[0,-1,0];
 // Emitter itself deliberately has no visible emissive mesh: source model is
 // regularized punctual, not a finite emissive area or proxy shaft.
 frame.lights=Array.from({length:mode==='multi'?16:12},(_,i)=>({position:[(i%4-1.5)*.8,2.6,-2.5+Math.floor(i/4)*.5],color:[1,1,1],intensity:0}));
 frame.lights[frame.lights.length-1]={position,color:[1,.88,.62],intensity:['spot-off','sun-only'].includes(mode)?0:6,
   ...(mode==='omni-open'?{}:{direction,innerAngle:.18,outerAngle:.44})};
 if(mode==='multi'){
  frame.lights[0]={position:[-1.4,1.85,-.35],color:[.26,.60,1],intensity:2.5};
  frame.lights[8]={position:[1.4,2.1,-.8],color:[1,.32,.19],intensity:3,direction:[-.45,-1,-.20],innerAngle:.20,outerAngle:.62};
 }
 // Above the medium; both controls unambiguously straddle the source endpoint.
 if(mode==='spot-near-blocker'||mode==='spot-beyond-emitter'){
  slab('endpoint-control',.080,.004,.080,dark,0,position[1]+(mode==='spot-near-blocker'?-.015:.015),position[2]);
 }
 return frame;
}
export function localFogMedium(){
 return {min:[-2.42,.06,-2.92],max:[2.42,2.32,1.70],density:.065,heightFalloff:.13,baseHeight:.82,albedo:[.88,.92,.95],anisotropy:.42,steps:2};
}

/** Actual C65 normal renderer chart. Exact fixed C64 geometry/pose and optics.
 * Preview of active finite transport is explicitly unsupported; final R only
 * in ordinary compat-balanced mode. No greenhouse or cinematic approval. */
export const finiteDryChartModes=Object.freeze(['spot-open','spot-near-blocker','spot-beyond-emitter','spot-away','spot-off','combined','multi']);
export const finiteDryChartVariants=Object.freeze([
 ...finiteDryChartModes.flatMap(mode=>['off','on'].map(volume=>Object.freeze({mode,volume,bloom:'off'}))),
 ...['combined','multi'].flatMap(mode=>['zero','default','diagnostic'].map(bloom=>Object.freeze({mode,volume:'on',bloom}))),
 Object.freeze({mode:'combined',volume:'disabled',bloom:'off'}),
]);
export function finiteDryChartName({mode,volume,bloom}){
 return mode+'-'+volume+(bloom==='off'?'':'-'+bloom);
}
export function finiteDryChartFrame({mode,volume,bloom},...rest){
 if(rest.length||!finiteDryChartVariants.some(q=>q.mode===mode&&q.volume===volume&&q.bloom===bloom))throw RangeError('C65 finite dry fixed chart variant');
 const frame=localFogFixture(mode);
 if(volume!=='off')frame.environment.volumetricFog={profile:'finite-aabb-single-scatter-v1',enabled:volume==='on',...localFogMedium()};
 frame.environment.bloom=bloom==='off'?0:{kernel:'gaussian',intensity:bloom==='zero'?0:.32,threshold:bloom==='diagnostic'?.20:1.05,radius:1.35};
 return frame;
}
export const films=Object.freeze(finiteDryChartVariants.map(v=>Object.freeze({
 id:'c65-fog-'+finiteDryChartName(v),
 title:'Niebla finita + luces · '+finiteDryChartName(v),
 description:'Carta seca fija de laboratorio, pose t=2. R físico con niebla finita AABB y luces locales; halo Gaussian opcional. P no representa la niebla activa. Sin invernadero, GPU física ni aprobación cinematográfica.',
 duration:4,fps:24,hasLocalLights:true,hasVolumetricFog:v.volume==='on',
 frame(){return finiteDryChartFrame(v);}
})));
