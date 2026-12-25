import {film as current} from './research-horologium-smooth-joined.js';
import {createSmoothBalanceCockMesh} from '../src/watch-balance-cock-v2.js';
const cockpit=createSmoothBalanceCockMesh();
export function applySmoothWatchCock(f){return {...f,objects:f.objects.map(o=>o.id==='h-balance-cock'?{...o,mesh:cockpit}:o)};}
export const film={...current,id:'horologium-smooth-cock',title:'HOROLOGIUM · Contorno mecanizado del puente de volante',description:'Experimento únicamente de geometría del puente de volante: contorno continuo cuello y pie, bisel real, orificio de rubí y puntos de anclaje preservados.',frame:t=>applySmoothWatchCock(current.frame(t))};export default film;
