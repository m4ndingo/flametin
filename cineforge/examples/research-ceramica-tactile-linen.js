import {film as current} from './research-ceramica-active.js';
/** Only activate tactile woven surface on existing fabric, not geometry,
 * stitches, palette scalars, clay, wood, camera, environment or light. */
export function applyTactileLinen(frame){return {...frame,objects:frame.objects.map(o=>o.id==='ceramica-linen-fabric'&&o.material.kind==='woven-linen'?{...o,material:{...o.material,kind:'tactile-linen'}}:o)};}
export const film={...current,id:'ceramica-tactile-linen',title:'CERÁMICA · Lino táctil',description:'Subprueba aislada del material del lino: variación no periódica de grupos de hilos y fibra seca, mantiene trama métrica filtrada y geometría original.',frame:t=>applyTactileLinen(current.frame(t))};
function macro(f,id){return {...f,id,title:'CERÁMICA · Macro '+id,frame(t){const a=f.frame(t);return {...a,camera:{...a.camera,eye:[.155,.10,.342],target:[.155,.0035,.275],fov:31,near:.001}};}};}
export const films=[film,macro(current,'ceramica-tactile-linen-macro-before'),macro(film,'ceramica-tactile-linen-macro-after')];
export default film;
