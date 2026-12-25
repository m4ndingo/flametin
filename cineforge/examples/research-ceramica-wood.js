import {film as current} from './research-ceramica-baseline.js';
/** Only activate fine longitudinal wood surface on the original walnut table.
 * No other material scalar, transform, geometry, camera or light changes. */
export function applyPlanedWood(frame){return {...frame,objects:frame.objects.map(o=>o.id==='ceramica-table'&&o.material.kind==='wood'?{...o,material:{...o.material,kind:'planed-wood'}}:o)};}
export const film={...current,id:'ceramica-wood',title:'CERÁMICA · Nogal cepillado',description:'Subprueba aislada del material del tablero. Vetado longitudinal fino y barniz mate, sin anillos de tronco ni juntas simuladas. Mismos parámetros y escena.',frame:t=>applyPlanedWood(current.frame(t))};
export default film;
