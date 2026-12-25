import {film as current} from './research-arcus-eroded.js';
import {createDesertWindTerrain} from '../src/desert-wind-terrain.js';
let ground;
export function arcusRippleTerrain(){return ground??=createDesertWindTerrain({seed:2401,detail:'ripple-continuous'});}
export function applyArcusRippleTerrain(f){
 const terrain=arcusRippleTerrain(),hero=f.objects.filter(o=>o.groupId==='arcus-arch');
 return {...f,objects:[...hero,...terrain.objects]};
}
export const film={...current,id:'arcus-refine08-ground',title:'ARCUS · Rizaduras de arena continuas',description:'Experimento aislado: campo de arena y contacto de chips, sin modificar arco, cámara, luz, materiales ni mesas.',frame:t=>applyArcusRippleTerrain(current.frame(t))};
export default film;
