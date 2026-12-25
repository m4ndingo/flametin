import {film as current} from './research-ceramica-wood.js';
/** Stronger longitudinal pigment only; all material numbers and objects
 * identical to planed wood control. No increase in actual/normal relief. */
export function applyVariedWood(frame){return {...frame,objects:frame.objects.map(o=>o.id==='ceramica-table'&&['wood','planed-wood'].includes(o.material.kind)?{...o,material:{...o.material,kind:'planed-wood-varied'}}:o)};}
export const film={...current,id:'ceramica-wood-varied',title:'CERÁMICA · Nogal de veta variada',description:'Subprueba aislada del pigmento longitudinal: vetas finas y contrastes naturales, sin agregar canales ni relieve. Misma geometría, exposición, cámara y otros materiales.',frame:t=>applyVariedWood(current.frame(t))};
export default film;
