import {film as current} from './research-lithos-active.js';
export const film={...current,id:'lithos-preview-cal',title:'LITHOS · Preview calibrado',description:'Experimento P-only: misma escena y física, aproximación de radiancia directa e indirecta en raster.',frame(t){const f=current.frame(t);return {...f,environment:{...f.environment,rasterLightingMode:'physical-approx'}};}};
export default film;
