/** ARCUS · El arco del viento. Original editable, mathematically authored
 * sandstone landscape. Reference is external EVALUATION ONLY: no path/file
 * loaded by this module, no downloaded textures or models.
 * One frozen shot for the comparison; scene clock preserved for the player.
 */
import {createSandstoneArch} from '../src/sandstone-arch.js';
import {createDesertWindTerrain} from '../src/desert-wind-terrain.js';

const camera=Object.freeze({eye:[1.8,1.4,20],target:[-.10,3.3,0],fov:32,near:.10,far:240});
const sun=Object.freeze({direction:[-.91,.29,.26],color:[1,.77,.50],intensity:3.0,angularRadius:.035});
const environment=Object.freeze({skyTop:[.32,.48,.65],skyHorizon:[.68,.67,.62],fogColor:[.58,.565,.55],fogDensity:.009,ambient:.56,exposure:1.04,
  rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx',rasterFogMode:'physical-approx',rasterPointMode:'physical-approx',toneMap:{shadows:.12,highlights:.35}});
const cached=new Map();
let terrain;
const archSeed=29171,terrainSeed=2401;
function geom(detail){
  if(!terrain) terrain=createDesertWindTerrain({seed:terrainSeed,detail:'ripples'});
  if(!cached.has(detail)){
    const archResult=createSandstoneArch({seed:archSeed,detail});
    const arch=Array.isArray(archResult)?archResult:archResult.objects;
    if(!Array.isArray(arch)||!Array.isArray(terrain.objects))throw new Error('Invalid procedural geology output');
    cached.set(detail,{arch,terrain,objects:[...arch,...terrain.objects]});
  }
  return cached.get(detail);
}
export function inspectArcus(detail='baseline'){return geom(detail);}
export function createArcus({id='arcus-baseline',detail='baseline',title='ARCUS · Perfil geológico inicial'}={}){
  return{id,title,duration:8,fps:24,description:'Arco de arenisca asimétrico y continuo, estratos y erosión calculados, suelo con rizaduras e horizonte de mesas reales. Misma cámara, semilla, luz y suelo en comparativa del arco. Referencia independiente sólo para evaluación.',
  cues:[{start:0,end:4,es:'El arco surge de una superficie continua erosionada, con dos apoyos sobre el terreno.',en:'The arch is a continuous eroded surface with two grounded supports.',formula:'S(u,v)'},{start:4,end:8,es:'Rizaduras del viento, piedras apoyadas y mesas erosionadas; iluminación solar rasante.',en:'Wind ripples, grounded stones and eroded mesas under a grazing sun.',formula:'h(x,z)'}],
  frame(t){return{time:t,camera,sun,environment,shadowTarget:[0,2,2],shadowRadius:28,objects:geom(detail).objects};}};
}
