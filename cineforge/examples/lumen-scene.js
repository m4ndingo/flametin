// LUMEN: seeded Atlantic headland, procedural geometry only. Reference is
// independent evaluation, never a texture, mesh or input to the renderer.
import {createLighthouse,lighthouseInfo} from '../src/lighthouse-geometry.js';
import {createCoastalRock,createCoastalShoreSampler} from '../src/coastal-rock-geometry.js';
import {createStormOcean} from '../src/storm-ocean-geometry.js';
import {plane} from '../src/geometry.js';
const mat=(kind,color,roughness,grain=.4,metallic=0)=>({kind,color,roughness,grain,metallic});
export const lumenCoastOptions={id:'lumen-promontory',seed:810,bounds:{min:[1,-4,-18],max:[14,2.4,25]},lighthouse:{center:[5,2,-5],radius:1.7},material:mat('sedimentary-rock-grain',[.20,.22,.23],.78,.65)};
export const lumenFaroOptions={id:'lumen-faro',position:[5,2,-5],height:12,radius:1.65,yaw:0,seed:137};
// Root poses are unchanged between isolated variants.
export const lumenCamera={eye:[0,3.8,30],target:[-4.6,5,-5],fov:36,near:.06,far:4200};
const sun={direction:[-.66,.24,-.71],color:[.92,.88,.79],intensity:1.20,angularRadius:.15};
const env={skyTop:[.16,.22,.29],skyHorizon:[.29,.34,.39],fogColor:[.29,.34,.39],fogDensity:.0007,ambient:.38,exposure:1.05,rasterSkyMode:'physical-approx',rasterFogMode:'physical-approx',rasterLightingMode:'physical-approx',rasterPointMode:'physical-approx',toneMap:{shadows:.10,highlights:.16},clouds:{coverage:.78,scale:1.6,elevation:.65,haze:.2,azimuth:20,sunDisk:.70,wind:[.006,0]}};
const basin={id:'lumen-seabed',groupId:'lumen-seabed',category:'environment',part:'seabed',mesh:plane(7500,7500,1,1),material:mat('sand',[.13,.14,.12],.94,.45),position:[0,-7,-1500],rotation:[0,0,0],scale:[1,1,1],castShadow:false};
const rocks=new Map(),lighthouses=new Map(),oceans=new Map();
function rocksFor(revision){if(!rocks.has(revision))rocks.set(revision,createCoastalRock({...lumenCoastOptions,revision}));return rocks.get(revision);}
function lighthouseFor(revision){if(!lighthouses.has(revision))lighthouses.set(revision,createLighthouse({...lumenFaroOptions,revision}));return lighthouses.get(revision);}
function oceanFor(shoreRevision){if(!oceans.has(shoreRevision)){const shoreDistance=createCoastalShoreSampler({...lumenCoastOptions,revision:shoreRevision},0);oceans.set(shoreRevision,createStormOcean({id:'lumen-ocean',bounds:{x:[-65,20],z:[-60,28]},seed:410,level:0,quality:'high',shoreDistance,waterMaterial:mat('water',[.10,.19,.23],.09,.58),foamMaterial:mat('snow',[.78,.83,.83],.88,.38)}));}return oceans.get(shoreRevision);}
// Scene state without geometry (allows assembled variants to avoid duplicate ocean builds).
export function lumenSettings(t,sky='cirrus'){
 const info=lighthouseInfo(lumenFaroOptions),lamp=info.lampCenter??[5,12.7,-5];
 return {camera:lumenCamera,time:t,shadowRadius:28,shadowTarget:[3,2,0],sun,environment:{...env,clouds:{...env.clouds,...(sky==='storm'?{mode:'storm'}:{})}},lights:[0,1,2,3].map(i=>({position:[lamp[0]+.34*Math.cos(i*Math.PI/2),lamp[1]+.07,lamp[2]+.34*Math.sin(i*Math.PI/2)],color:[1,.62,.20],intensity:1.5}))};
}
export const lumenSeabed=basin;
export function createLumenFilm({id='lumen',title='LUMEN · Faro y tormenta atlántica',description='Faro de piedra, costa estratificada y olas procedurales bajo tormenta.',tower='baseline',coast='baseline',ocean='baseline',foam='none',sky='cirrus',shoreRevision=coast}={}){
 return {id,title,description,duration:12,fps:24,hasClouds:true,hasLocalLights:true,hasWater:true,
 cues:[{start:0,end:4,es:'Faro construido a partir de perfiles de revolución, huecos, cornisa y linterna.',en:'Lighthouse built from radial profiles, openings, cornice and lantern.',formula:'r(y), θ ∈ [0,2π)'},{start:4,end:8,es:'La costa es una superficie rocosa cerrada, con estratos y fisuras calculadas.',en:'The coast is a closed layered rock surface with calculated fractures.',formula:'y=h(x,z; seed)'},{start:8,end:12,es:'Olas direccionales y cielo procedural, sin imágenes usadas como textura.',en:'Directional waves and procedural sky, without texture images.',formula:'h(x,z,t)=Σ aᵢ sin(kᵢ·p−ωᵢt+φᵢ)'}],
 frame(t){
  const objects=[...lighthouseFor(tower),...rocksFor(coast),...oceanFor(shoreRevision).objectsAt(t,{revision:ocean,foam}),basin];
  return {objects,...lumenSettings(t,sky)};
 }};
}
