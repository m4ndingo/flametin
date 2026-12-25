/** Code-only neutral pool coupon for reusable water modules, no reference images.
 * Common simulation/camera across effect controls; bounded linear surface model. */
import {parametric,rock,sphere,seeded,bakeCoupledFloatingSphere,createSplashSystem,createSphereWaterContact,radialWaterBoundary,buildSphereContactWaterMesh} from '../src/engine.js';
const duration=6,fps=24,level=0,R=.23,ballX=.09,ballZ=-.10,radiusX=1.6,radiusZ=1.18;
const contains=(x,z)=>Math.hypot(x/radiusX,z/radiusZ)<1;
const depthAt=(x,z)=>Math.max(.06,.57*(1-.88*Math.pow(Math.min(1,Math.hypot(x/radiusX,z/radiusZ)),5)));
const radial=(a,r)=>[radiusX*r*Math.cos(a),radiusZ*r*Math.sin(a)];
const material=(color,roughness=.65,kind='sedimentary-rock-grain')=>({color,roughness,kind,grain:.40});
const object=(id,mesh,material,position=[0,0,0],scale=[1,1,1],category='environment',castShadow=true)=>({id,groupId:category,part:id,category,mesh,material,position,scale,rotation:[0,0,0],castShadow});
const rng=seeded(71);
// Neutral matte floor and two equal-size neutral stones at different depths.
const floor=parametric((u,v)=>{const a=u*2*Math.PI,r=v*1.17,[x,z]=radial(a,r);return [x,r<=1? -depthAt(x,z):.28*(r-1)/.17-.06,z]},80,30,{wrapU:true,poleVStart:true});
const bed=object('neutral-bed',floor,material([.40,.41,.38]));
const pebble=rock(113,3),stone=rock(115,3),props=[bed];
for(let i=0;i<42;i++){
 const a=rng()*Math.PI*2,r=.15+.79*Math.sqrt(rng()),[x,z]=radial(a,r),size=.04+.105*rng();
 if(Math.hypot(x-ballX,z-ballZ)<.32)continue;
 props.push(object('bed-pebble-'+i,pebble,material([.34+.20*rng(),.37+.16*rng(),.35+.12*rng()]),[x,-depthAt(x,z)+size*.43,z],[size,size*.66,size*.86],'bed-rocks'));
}
for(const [id,x,z] of [['deep-depth-control',-.67,.22],['shallow-depth-control',1.33,.25]]){
 props.push(object(id,stone,material([.64,.63,.60],.63),[x,-depthAt(x,z)+.07,z],[.12,.12,.12],'depth-control'));
}
const ballMesh=sphere(R,48,24),ballMaterial={color:[.54,.12,.56],roughness:.22,metallic:.02,grain:.12};
const options={radius:R,densityRatio:.55,initialY:.88,release:.24,duration,ballX,ballZ,basinRadiusX:radiusX,basinRadiusZ:radiusZ,domainContains:contains,depthAt,spacing:.065,fps};
let baked;
export function prepareWaterInteractionCoupon(){
 if(baked)return baked;
 // A short prefix is sufficient for splash launch positions; assert rather
 // than silently sampling the clamped end if a new setting needs more time.
 let first=bakeCoupledFloatingSphere({...options,duration:1.75});
 if(first.contact===null)first=bakeCoupledFloatingSphere(options);
 const makeSplash=()=>createSplashSystem({impactTime:first.contact,impactSpeed:first.at(first.contact).vy,ballRadius:R,centerX:ballX,centerZ:ballZ,densityRatio:options.densityRatio,seed:155,surfaceAt:(t,x,z)=>{if(t>first.duration)throw new Error('PREFIX_TOO_SHORT');return first.surfaceAt(t,x,z)}});
 if(first.contact===null)throw Error('sphere does not reach the water');
 let splash;try{splash=makeSplash();}catch(e){if(e.message!=='PREFIX_TOO_SHORT')throw e;first=bakeCoupledFloatingSphere(options);splash=makeSplash();}
 const simulation=bakeCoupledFloatingSphere({...options,landingEvents:splash.landingEvents});
 const outer=radialWaterBoundary([ballX,0,ballZ],contains,3);
 baked={simulation,splash,outer,cache:new Map()};return baked;
}
const defaults={meniscus:true,splash:true,foam:true,reflection:true,caustics:true,absorption:true,normals:true};
export function waterInteractionFrame(time,controls={}){
 const fx={...defaults,...controls},t=Math.min(duration,Math.max(0,Math.round(time*fps)/fps)),{simulation,splash,outer,cache}=prepareWaterInteractionCoupon(),p=simulation.at(t),key=t+'|'+fx.meniscus;
 if(!cache.has(key)){
  const contact=createSphereWaterContact({center:[ballX,p.y,ballZ],radius:R,sample:(x,z)=>simulation.surfaceAt(t,x,z),time:t,contactAngle:74,capillaryLength:fx.meniscus?.0027:.000001,angularSamples:64});
  const mesh=buildSphereContactWaterMesh(contact,{outerRadius:outer,thetaSegments:64,radialSegments:29,contactSegments:fx.meniscus?6:0,innerOverlap:.0002});
  mesh.surfacePhase=new Float32Array(mesh.positions.length/3).fill(t*3.1);
  cache.set(key,mesh);
 }
 const waterMaterial={kind:'water-clear-pool',color:[.52,.80,.85],roughness:.11,metallic:0,grain:fx.normals?.3:0,depth:.57,planarReflection:fx.reflection,waterLevel:level,absorption:fx.absorption?[.93,.28,.15]:[0,0,0]};
 const objects=[...props,object('floating-test-sphere',ballMesh,ballMaterial,[ballX,p.y,ballZ],[1,1,1],'body'),object('water-surface',cache.get(key),waterMaterial,[0,0,0],[1,1,1],'fluid',false)];
 if(fx.splash||fx.foam)for(const o of splash.sample(t,simulation.surfaceAt,simulation.at).objects){if(o.category==='foam'?fx.foam:fx.splash)objects.push(o);}
 return {time,objects,camera:{eye:[1.77,1.19,1.68],target:[0,.08,0],fov:48,near:.04,far:30},sun:{direction:[-.48,.84,.30],color:[1,.96,.90],intensity:1.3,angularRadius:.035},environment:{skyTop:[.16,.29,.45],skyHorizon:[.55,.62,.68],fogColor:[.5,.57,.63],ambient:.44,fogDensity:0,exposure:1,rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx',rasterFogMode:'physical-approx',toneMap:{shadows:.1,highlights:.32},...(fx.caustics?{caustics:{intensity:.65,scale:7,speed:1,waterLevel:level,center:[0,0],radius:[radiusX,radiusZ]}}:{})},shadowTarget:[0,0,0],shadowRadius:2.7};
}
export const film={id:'water-interaction-coupon',title:'Agua · Cupón de impacto y flotación',description:'Cupón procedural neutro: superficie libre lineal acoplada, contacto capilar, lámina y gotas analíticas y óptica de agua. No CFD completo.',duration,fps,frame:waterInteractionFrame,cues:[],hasWater:true};
export const films=[film,...[['meniscus','Sin menisco'],['splash','Sin lámina ni gotas'],['foam','Sin espuma'],['reflection','Sin reflejo planar P'],['caustics','Sin cáusticas'],['absorption','Sin absorción explícita'],['normals','Sin micro-normales']].map(([key,title])=>({...film,id:'water-interaction-no-'+key,title:'Agua · '+title,frame:t=>waterInteractionFrame(t,{[key]:false})}))];
export default film;
