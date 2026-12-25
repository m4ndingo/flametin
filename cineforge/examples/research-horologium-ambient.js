import {film as current} from './research-horologium-combined.js';
export function applyWatchAmbient(f){return {...f,environment:{...f.environment,ambient:.46}};}
export const film={...current,id:'horologium-ambient',title:'HOROLOGIUM · Relleno de estudio reducido',description:'Experimento aislado: ambiente .68→.46, sol y exposición intactos; pretende separación de metal y contacto sin ocultar detalle.',frame:t=>applyWatchAmbient(current.frame(t))};export default film;
