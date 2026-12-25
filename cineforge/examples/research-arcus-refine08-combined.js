import {film as current} from './research-arcus-refine08-arch.js';
import {applyArcusTalus} from './research-arcus-refine08-talus.js';
/** Combines independently tested local bed fractures and basal talus. The
 * selected original terrain, material, sun, and camera remain frozen; no
 * high-cost sand-grid experiment is active. */
export const film={...current,id:'arcus-refine08-combined',title:'ARCUS · Estratos y base de detritus',description:'Estratos y fracturas localizadas en una sola malla; dos faldones de roca y fragmentos apoyados. Material nominal, terreno, luz y cámara se conservan.',frame:t=>applyArcusTalus(current.frame(t))};
export default film;
