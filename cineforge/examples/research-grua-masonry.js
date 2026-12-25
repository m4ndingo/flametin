import {film as active} from './research-grua-active.js';
/** Isolated pedestal material test. Same object/mesh transforms, camera, light,
 * sky, material scalars, and non-masonry parts. Newly opt-in shader only. */
export const isPedestalStone=o=>o.groupId==='crane-base'&&o.material.kind==='masonry';
export function weatherPedestal(frame){return {...frame,objects:frame.objects.map(o=>isPedestalStone(o)?{...o,material:{...o.material,kind:'weathered-masonry'}}:o)};}
export const film={...active,id:'grua-masonry',title:'GRÚA · Sillería y desgaste mineral',description:'Subprueba aislada del material del pedestal: envejecimiento procedural con escorrentía; misma geometría, cámara, luz y valores del material.',frame:t=>weatherPedestal(active.frame(t))};
export default film;
