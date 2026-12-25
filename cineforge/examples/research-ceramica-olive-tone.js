import {film as current} from './research-ceramica-active.js';
/** Only glaze pigment palette of vessel; roughness/finish/geometry unchanged. */
export function applyEarthyOlive(frame){return {...frame,objects:frame.objects.map(o=>o.groupId==='ceramica-vase'&&o.material.kind==='speckled-glaze'?{...o,material:{...o.material,color:o.part==='inner'?[.29,.265,.16]:[.36,.33,.20]}}:o)}}
export const film={...current,id:'ceramica-olive-tone',title:'CERÁMICA · Pigmento oliva terroso',description:'Experimento aislado: pigmento de esmalte más oliva terroso, no cambia rugosidad, material, luz, exposición, pose o malla.',frame:t=>applyEarthyOlive(current.frame(t))};export default film;
