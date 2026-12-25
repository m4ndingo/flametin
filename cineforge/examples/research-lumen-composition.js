import {films as originalFilms} from './research-lumen-variants.js';
import {createLighthouse} from '../src/lighthouse-geometry.js';
import {createCoastalRock} from '../src/coastal-rock-geometry.js';
import {createCoastalSlatePlates} from '../src/coastal-slate-plates.js';
import {widenCoastalForeground,createShoreSamplerFromMesh} from '../src/coastal-foreground-geometry.js';
import {createStormOcean} from '../src/storm-ocean-geometry.js';
import {lumenSettings,lumenSeabed} from './lumen-scene.js';
import {wideFaroOptions,wideCoastOptions} from './research-lumen-proportion.js';
const source=originalFilms.find(f=>f.id==='lumen-ensemble');
const tower=createLighthouse({...wideFaroOptions,revision:'refined'});
const coastOptions={...wideCoastOptions,revision:'refined'};
const cache=new Map();
export function compositionFrame(t,{plate='slate',foamProfile='patch',coastalThreshold=.34,horizonProfile='flat'}={}){
 const key=plate+':'+coastalThreshold+':'+horizonProfile;
 if(!cache.has(key)){
  const r=(plate==='slate'?createCoastalSlatePlates(coastOptions):createCoastalRock(coastOptions))[0];
  const rock={...r,mesh:widenCoastalForeground(r.mesh,{startZ:0,fullZ:20,shift:6.4})};
  const shore=createShoreSamplerFromMesh(rock.mesh,0);
  const ocean=createStormOcean({id:'lumen-ocean',bounds:{x:[-65,20],z:[-60,28]},seed:410,level:0,quality:'high',shoreDistance:shore,coastalThreshold,horizon:{x:[-2200,2200],z:[-3000,160],fade:35,profile:horizonProfile},waterMaterial:{kind:'water',color:[.10,.19,.23],roughness:.09,grain:.58,metallic:0},foamMaterial:{kind:'snow',color:[.78,.83,.83],roughness:.88,grain:.38,metallic:0}});
  cache.set(key,{rock,ocean});
 }
 const {rock,ocean}=cache.get(key);
 return {objects:[...tower,rock,...ocean.objectsAt(t,{revision:'refined',foam:'both',foamProfile}),lumenSeabed],...lumenSettings(t,'storm')};
}
const make=(id,plate)=>({...source,id,title:'LUMEN · Composición '+plate,description:'Ensamble experimental: faro de perfil más ancho (2,50m), costa diagonal, ola y espuma procedural, cielo de tormenta. '+(plate==='slate'?'Placas angulares.':'Roca refinada anterior.'),frame:t=>compositionFrame(t,{plate})});
export const films=[make('lumen-composition','slate'),make('lumen-composition-rounded','rounded')];export const film=films[0];export default film;
