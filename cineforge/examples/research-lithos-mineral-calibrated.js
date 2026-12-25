import {film as current} from './research-lithos-mineral-micro.js';
export const film={...current,id:'lithos-mineral-calibrated',title:'LITHOS · Mineral y preview calibrado',description:'Material mineral ID28 comprobado; preview ajustado a convención radiométrica del trazador. Ambas técnicas son genéricas y opt-in.',frame(t){const f=current.frame(t);return {...f,environment:{...f.environment,rasterLightingMode:'physical-approx'}};}};
export default film;
