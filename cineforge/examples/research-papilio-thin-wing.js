import {film as current} from './research-papilio-material.js';
/** Experimental thin diffuse transmission on orange wing pigments and scale
 * proxies only; reuse existing leaf-thin-parity response. Not a validated
 * biological wing BSDF, no spectral interference/true scale optics. */
export function applyPapilioThinWing(frame){return {...frame,objects:frame.objects.map(o=>o.id?.startsWith('papilio-wing-')&&(/wing-cell-pigment|wing-scales/.test(o.part))?{...o,material:{...o.material,kind:'leaf-thin-parity'}}:o)};}
export const film={...current,id:'papilio-thin-wing',title:'PAPILIO · Transmisión difusa alar aproximada',description:'Experimento de material solamente con respuesta delgada difusa reutilizada de follaje, sobre pigmentos y escamas naranjas. No simula óptica biológica/espectral ni sustituye geometría.',frame:t=>applyPapilioThinWing(current.frame(t))};export default film;
