// HOROLOGIUM · asset-free mechanical watch movement. No reference pixels
// enter any geometry, material, light, shader or render pipeline.
import {plane} from '../src/geometry.js';
import {createWatchGearTrain} from '../src/watch-gears.js';
import {createWatchHousing} from '../src/watch-housing.js';
import {createWatchBalance} from '../src/watch-balance.js';
const matte={kind:'default',color:[.038,.040,.045],roughness:.96,metallic:0,grain:.25};
const background={id:'horologium-background',groupId:'horologium-background',category:'environment',part:'dark-matte-ground',mesh:plane(40,40,1,1),material:matte,position:[0,-.52,0],rotation:[0,0,0],scale:[1,1,1],castShadow:false};
export const watchCamera={eye:[1.4,8.5,8.5],target:[0,.48,0],fov:32,near:.06,far:80};
export const watchSun={direction:[-.70,.89,-.30],color:[1,.92,.78],intensity:2.6,angularRadius:.19};
export const watchEnvironment={skyTop:[.39,.42,.47],skyHorizon:[.25,.27,.30],fogColor:[.16,.17,.19],fogDensity:0,ambient:.68,exposure:1.04,rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx',rasterPointMode:'physical-approx',toneMap:{shadows:.22,highlights:.48}};
const housingMemo=new Map();
export function watchSettings(t){return {time:t,camera:watchCamera,sun:watchSun,environment:watchEnvironment,shadowTarget:[0,.4,0],shadowRadius:5.5,lights:[]};}
export function createHorologium({id='horologium',title='HOROLOGIUM · Corazón mecánico',description='Movimiento de reloj original: engranajes, puentes, volante y espiral calculados como mallas procedurales. Sin marca, modelos, texturas ni referencia usada como material.',gears='baseline',housing='baseline',balance='baseline'}={}){
 return {id,title,description,duration:8,fps:24,hasLocalLights:false,cues:[{start:0,end:2.7,es:'Tren mecánico con perfiles de dientes calculados y ejes comunes.',en:'Mechanical train with calculated tooth profiles and shared axes.',formula:'r(θ), z=r_p±m'},{start:2.7,end:5.3,es:'Puentes perforados y tornillos con ranuras reales; mallas cerradas.',en:'Perforated bridges and cut screw slots; closed meshes.',formula:'∂Ω extrudida / malla cerrada'},{start:5.3,end:8,es:'Volante, espiral y cojinetes con forma procedural; sin textura de referencia.',en:'Procedural balance wheel, hairspring and bearings, no reference texture.',formula:'r(θ)=r₀+bθ'}],frame(t){
  if(!housingMemo.has(housing))housingMemo.set(housing,createWatchHousing({revision:housing}));
  return {...watchSettings(t),objects:[background,...housingMemo.get(housing),...createWatchGearTrain(t,{revision:gears}),...createWatchBalance(t,{revision:balance})]};
 }};
}
