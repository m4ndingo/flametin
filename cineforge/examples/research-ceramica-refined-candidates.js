import {film as current} from './research-ceramica-active.js';
import {applyFullBelly,applyBroadDish} from './research-ceramica-shape.js';
import {applyOrganicLinen} from './research-ceramica-organic-linen.js';
import {applyNeutralDaylight} from './research-ceramica-daylight.js';
import {applyEarthyOlive} from './research-ceramica-olive-tone.js';
import {applyLongerLens} from './research-ceramica-long-lens.js';
export function refineCeramica(f){return applyNeutralDaylight(applyEarthyOlive(applyOrganicLinen(applyBroadDish(applyFullBelly(f)))));}
const make=(id,lens)=>({...current,id,title:'CERÁMICA · Forma y presencia refinadas',description:'Ensamble de variantes probadas: vasija más robusta, plato amplio, lino de caída natural, pigmento oliva terroso y luz menos cálida. Geometría y materiales procedurales. '+(lens?'Perspectiva comprimida.':'Cámara original.'),frame(t){const f=refineCeramica(current.frame(t));return lens?applyLongerLens(f):f;}});
export const films=[make('ceramica-refined-candidate',false),make('ceramica-refined-lens',true)];export const film=films[0];export default film;
