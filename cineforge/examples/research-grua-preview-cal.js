import {film as current} from './research-grua-range-active.js';
export const film={...current,id:'grua-preview-cal',title:'GRÚA · Preview calibrado',description:'Experimento P-only: misma escena y física, aproximación de radiancia directa e indirecta en raster.',frame(t){const f=current.frame(t);return {...f,environment:{...f.environment,rasterLightingMode:'physical-approx'}};}};
export default film;
