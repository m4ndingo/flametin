import {film as current} from './research-ceramica-active.js';
export function applyTactileGlaze(frame){return {...frame,objects:frame.objects.map(o=>o.material.kind==='speckled-glaze'?{...o,material:{...o.material,kind:'tactile-glaze'}}:o)}}
export const film={...current,id:'ceramica-tactile-glaze',title:'CERÁMICA · Esmalte mineral más irregular',description:'Experimento aislado: pigmento mineral y óxidos elipsoidales/lobulados filtrados. Misma geometría, luz, albedo nominal y reflejo del material base.',frame:t=>applyTactileGlaze(current.frame(t))};export default film;
