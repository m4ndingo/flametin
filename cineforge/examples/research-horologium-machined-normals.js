import {film as current} from './research-horologium-macro-camera.js';
import {withMachinedGearNormals} from '../src/machined-gear-normals.js';
const cache=new WeakMap();
export function applyMachinedGearNormals(f){return {...f,objects:f.objects.map(o=>{if(o.category!=='watch-gear'||!['gear','lower-wheel','lower-pinion'].includes(o.part))return o;if(!cache.has(o.mesh))cache.set(o.mesh,withMachinedGearNormals(o.mesh));return {...o,mesh:cache.get(o.mesh)};})};}
export const film={...current,id:'horologium-machined-normals',title:'HOROLOGIUM · Normales de mecanizado',description:'Experimento aislado: normales casi planas de tapas de engranaje, borde físico y bisel conservados; no mueve posiciones/índices, materiales ni luz.',frame:t=>applyMachinedGearNormals(current.frame(t))};export default film;
