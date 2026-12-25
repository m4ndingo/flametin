import {film as current} from './research-horologium-machined-normals.js';
import {createJoinedWatchHousing} from '../src/watch-housing-joined.js';
const joined=createJoinedWatchHousing({revision:'refined'}),map=new Map(joined.map(o=>[o.id,o]));
const gone=new Set(['horologium-bridge-main-wheel-perforated-bridge','horologium-bridge-train-wheel-perforated-bridge','horologium-bridge-escape-wheel-perforated-bridge']);
export function applyJoinedWatchHousing(f){
 const plate=map.get('horologium-bridge-upper-joined-plate');
 return {...f,objects:[...f.objects.filter(o=>!gone.has(o.id)),plate]};
}
export const film={...current,id:'horologium-joined',title:'HOROLOGIUM · Placa superior conectada',description:'Experimento: un solo puente curvilíneo continuo con seis orificios y recortes, soportes preservados, sustituye tres brazos independientes. Cámara macro, normales y materiales intactos.',frame:t=>applyJoinedWatchHousing(current.frame(t))};export default film;
