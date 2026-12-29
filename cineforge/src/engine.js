import * as geometry from './geometry.js';
import {validateRectAreaLights} from './rect-light-route.js';
export {spotLightAt} from './spot-light-at.js';
export {geometry};
export {bevelMesh,bevelMeshAudit,extrudeProfile,extrudeSimpleProfile,grillePanel,grillePanelAudit} from './modeling.js';
export {appendLeaf,leafMesh,appendFernFrond} from './organic-geometry.js';
export {iceCaveShell,iceStalactite} from './ice-geometry.js';
export {sculptNoise3,createMultiscaleField,scatterSculptFeatures,sculptMesh,implicitSurface} from './multiscale-geometry.js';
export {fracturedChunk,snowDrift} from './geological-solids.js';
export {createFruit,createBasket,createStall} from './fruit-geometry.js';
export {createBotanicalFruit,sectionSupports} from './botanical-fruit.js';
export {createNautilusShell,createBeachPebble,createBeachGrains} from './nautilus-geometry.js';
export {withSurfacePhase,ensureSurfacePhase,PHASE_REQUIRED_MATERIAL_KINDS,validateMaterialPhaseRequirements} from './surface-phase.js';
export {EXTENDED_LIGHTING_UNIFORM_BYTES,volumetricFogUniforms,extendedLightingFrameEnabled,packExtendedLighting,normalizeSpotLight} from './extended-lighting.js';
export {createBryophyteCarpet,makeMossSurfaceSampler} from './bryophyte-carpet.js';
export {expandMossCanopy} from './bryophyte-canopy.js';
export {calibrateDielectricMaterial} from './dielectric-material.js';
export {Renderer} from './renderer.js';
export {box,sphere,cylinder,torus,plane,parametric,mesh,roundedBox,rock,terrain,lathe,sweep,noise2,fbm} from './geometry.js';

export const palette = hex => {
  if (!/^#[\da-f]{6}$/i.test(hex)) throw Error('Expected #RRGGBB');
  return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
};
export const clamp = (x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));
export const mix = (a,b,t)=>Array.isArray(a)?a.map((v,i)=>mix(v,b[i],t)):a+(b-a)*t;
export const smooth = t=>{t=clamp(t);return t*t*(3-2*t)};
export function seeded(seed=1) {
  let a = seed|0;
  return ()=>{a |= 0; a = a+0x6D2B79F5|0; let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296};
}
export function keyframes(keys,{ease='linear'}={}) {
  if (!keys.length || keys.some((k,i)=>!Number.isFinite(k[0]) || i>0&&k[0]<=keys[i-1][0])) throw Error('Keyframe times must increase');
  return t=>{
    if(t<=keys[0][0])return keys[0][1];
    if(t>=keys.at(-1)[0])return keys.at(-1)[1];
    const j=keys.findIndex(k=>k[0]>t), [a,x]=keys[j-1], [b,y]=keys[j];
    let u=(t-a)/(b-a);if(ease==='smooth')u=smooth(u);else if(typeof ease==='function')u=ease(u);
    return mix(x,y,u);
  };
}
export const material = (color,options={})=>({color:typeof color==='string'?palette(color):color,roughness:.65,metallic:0,grain:0,...options});
export const defaultSun = {direction:[-.4,.8,.35],color:[1,.8,.57],intensity:3};
export const defaultEnvironment = {skyTop:[.1,.18,.36],skyHorizon:[.55,.62,.7],fogColor:[.42,.49,.59],fogDensity:.012,ambient:.32,exposure:1};
import {extendedLightingRequested,normalizeExtendedLights} from './extended-lighting.js';
/** Maximum explicit point/spot lights supported by the real-time render contract. */
export const MAX_POINT_LIGHTS=16;
/** Validate without mutating authored/animated light arrays. Coordinates Y-up, color normalized sRGB. */
export function validatePointLights(lights){
  if(!Array.isArray(lights)||lights.length>MAX_POINT_LIGHTS)throw new RangeError('Point lights must be an array of at most '+MAX_POINT_LIGHTS);
  if(extendedLightingRequested({lights})){normalizeExtendedLights(lights);return lights;}
  const vec=v=>v?.length===3&&Array.from(v).every(Number.isFinite);
  for(const light of lights){
    if(!light||!vec(light.position)||!vec(light.color)||Array.from(light.color).some(v=>v<0||v>1)||!Number.isFinite(light.intensity)||light.intensity<0)throw new RangeError('Invalid point light: expected finite position, normalized sRGB color, nonnegative intensity');
  }
  return lights;
}
const val = (p,t)=>typeof p==='function'?p(t):p;
const v = (p,d,t)=>val(p,t)??d;
class Entity {
  constructor(mesh,mat,options={}) {
    if(!mesh||!mesh.positions||!mesh.indices||!mesh.normals)throw Error('Missing mesh data');
    this.mesh=mesh;this.material=mat;this.options=options;this.motion=null;
  }
  animate(fn){this.motion=fn;return this}
  at(t){
    const p={...this.options,...(this.motion?.(t)||{})};
    const scale=v(p.scale,[1,1,1],t);
    return {mesh:this.mesh,material:val(p.material,t)??this.material,position:v(p.position,[0,0,0],t),rotation:v(p.rotation,[0,0,0],t),scale:typeof scale==='number'?[scale,scale,scale]:scale,castShadow:p.castShadow!==false};
  }
}
export class World {
  constructor(){this.geometry=geometry;this.entities=[];this.sun=structuredClone(defaultSun);this.environment=structuredClone(defaultEnvironment);this.generators=[]}
  add(mesh,mat,opts={}){const entity=new Entity(mesh,mat,opts);this.entities.push(entity);return entity}
  // A generator can emit arbitrary world-space objects including linked mechanisms.
  generate(fn){this.generators.push(fn);return this}
  at(t){return [...this.entities.map(e=>e.at(t)),...this.generators.flatMap(g=>g(t))]}
}
export class Film {
  constructor({id='untitled',title=id,description='',duration=10,fps=24,seed=1,resolution=[1920,1080]}={}){
    if(!Number.isFinite(duration)||duration<=0||!Number.isInteger(fps)||fps<=0)throw Error('Invalid duration/fps');
    if(Math.abs(duration*fps-Math.round(duration*fps))>1e-7)throw Error('duration × fps must be an integer for exact export');
    this.id=id;this.title=title;this.description=description;this.duration=duration;this.fps=fps;this.seed=seed;this.resolution=resolution;
    this.world=new World();this.shots=[];this.cues=[];
  }
  shot(start,end,camera){
    if(!(start>=0&&end>start&&end<=this.duration)||this.shots.some(s=>start<s.end&&end>s.start))throw Error('Camera shots must be disjoint and inside timeline');
    this.shots.push({start,end,camera});this.shots.sort((a,b)=>a.start-b.start);return this;
  }
  cue(start,end,es,en,formula=''){if(!(start>=0&&end>start&&end<=this.duration))throw Error('Invalid cue interval');this.cues.push({start,end,es,en,formula});return this}
  validate(){
    if(!this.shots.length||this.shots[0].start!==0||this.shots.at(-1).end!==this.duration||this.shots.some((s,i)=>i>0&&Math.abs(s.start-this.shots[i-1].end)>1e-8))throw Error('Camera timeline must cover entire film');
    return this;
  }
  frame(t){
    t=clamp(t,0,this.duration);
    const shot=this.shots.find(s=>t>=s.start&&t<s.end)??this.shots.at(-1);
    if(!shot)throw Error('No camera shot');
    const frame={objects:this.world.at(t),camera:val(shot.camera,t),sun:val(this.world.sun,t),environment:val(this.world.environment,t),time:t};
    if(this.world.lights!==undefined)frame.lights=validatePointLights(val(this.world.lights,t));
    if('areaLights' in this.world){
      const d=Object.getOwnPropertyDescriptor(this.world,'areaLights');
      if(!d?.enumerable||!Object.hasOwn(d,'value'))throw Error('RectLight R: World.areaLights must be own data');
      frame.areaLights=validateRectAreaLights(val(d.value,t));
    }
    return frame;
  }
  descriptor(){this.validate();
    const area=Object.getOwnPropertyDescriptor(this.world,'areaLights');
    if('areaLights' in this.world&&(!area?.enumerable||!Object.hasOwn(area,'value')))throw Error('RectLight R: World.areaLights must be own data');
    // A temporal function is conservatively advertised without evaluating it.
    const hasArea=area&&(typeof area.value==='function'||validateRectAreaLights(area.value).length>0);
    return {id:this.id,title:this.title,description:this.description,duration:this.duration,fps:this.fps,cues:this.cues,frame:t=>this.frame(t),...(typeof this.world.lights==='function'||this.world.lights?.length?{hasLocalLights:true}:{}),...(hasArea?{hasAreaLights:true}:{}),...(this.world.environment?.clouds&&this.world.environment.clouds.enabled!==false?{hasClouds:true}:{})}}
}
export {createHarborCrane} from './harbor-crane.js';
export {createHarborBench,createHarborRailing,createMooringBollard,createHarborBin,createHarborPerson,createFishingRod,createHarborGull,createHarborBuoy,createLifebuoyStand} from './harbor-props.js';
export {dampWaterGeometry} from './water-geometry.js';
export {createCeramicVase,createCeramicCup,createCeramicSaucer,createCeramicWholeMesh,ceramicSaucerSeat} from './ceramic-geometry.js';
export {createLinenCloth,createLinenSurface,linenContactHeight} from './linen-geometry.js';
export {createOrganicLinenLift,deformOrganicLinen,createOrganicLinenCloth} from './linen-organic-geometry.js';
export {createLighthouse,createLighthouseAssembly,createLighthouseWallMesh,lighthouseInfo} from './lighthouse-geometry.js';
export {createCoastalRock,coastalRockHeight,createCoastalShoreSampler,coastalShoreDistance} from './coastal-rock-geometry.js';
export {createStormOcean} from './storm-ocean-geometry.js';
export {createCoastalSlate} from './coastal-slate-geometry.js';
export {createCoastalSlatePlates} from './coastal-slate-plates.js';
export {widenCoastalForeground,createShoreSamplerFromMesh} from './coastal-foreground-geometry.js';
export {refineCoastalFlakes} from './coastal-flake-geometry.js';
export {involuteGearOutline,createInvoluteSpurGear,watchGearAngles,createWatchGearTrain} from './watch-gears.js';
export {perforatedMechanicalPlate,turnedMechanicalProfile,slottedMechanicalScrew,createWatchHousing} from './watch-housing.js';
export {createBalanceWheelMesh,createHairspringMesh,createPivotJewelMesh,createWatchBalance} from './watch-balance.js';
export {withMachinedGearNormals} from './machined-gear-normals.js';
export {withMachiningPhase} from './machining-phase.js';
export {reductionLayout,reductionAngles,createAuxiliaryReduction} from './watch-reduction.js';
export {contouredMechanicalPlate,createJoinedWatchHousing} from './watch-housing-joined.js';
export {sampleMonotoneContour,createJoinedWatchHousingSmooth} from './watch-housing-joined-smooth.js';
export {createSmoothBalanceCockMesh} from './watch-balance-cock-v2.js';
export {bakeCoupledFloatingSphere,sphericalCapVolume} from './coupled-water.js';
export {createSphereWaterContact,radialWaterBoundary,buildSphereContactWaterMesh} from './water-contact.js';
export {createSplashSystem,signedMeshVolume} from './fluid-splash.js';

export {recedingPassageBoxes} from './receding-passage.js';

export {earthAtmosphere,atmosphereFrameEnabled,packAtmosphere} from './physical-atmosphere.js';
