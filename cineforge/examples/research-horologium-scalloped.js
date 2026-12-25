import {film as current} from './research-horologium-macro-camera.js';
import {createScallopedWatchHousing} from '../src/watch-housing-scalloped.js';
const housing=new Map(createScallopedWatchHousing({revision:'refined'}).map(o=>[o.id,o]));
export function applyScallopedHousing(f){return {...f,objects:f.objects.map(o=>housing.has(o.id)?{...o,mesh:housing.get(o.id).mesh}:o)};}
export const film={...current,id:'horologium-scalloped',title:'HOROLOGIUM · Puentes escotados',description:'Experimento: sólo tres puentes más anchos y curvilíneos, con bores y pies conservados. Misma cámara macro, materiales y tren.',frame:t=>applyScallopedHousing(current.frame(t))};export default film;
