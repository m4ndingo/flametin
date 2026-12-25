import {film as current} from './research-ceramica-glaze.js';
export function applySpeckledGlaze(frame){return {...frame,objects:frame.objects.map(o=>o.material?.kind==='glazed-ceramic'?{...o,material:{...o.material,kind:'speckled-glaze'}}:o)}}
export const film={...current,id:'ceramica-speckled',title:'CERÁMICA · Óxidos minerales en esmalte',description:'Experimento aislado: microinclusiones de óxidos en el esmalte, mismas mallas/materiales base, pose, luz, exposición.',frame:t=>applySpeckledGlaze(current.frame(t))};export default film;
