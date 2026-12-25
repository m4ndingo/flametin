import {film as current} from './research-grua-range-active.js';
export const film={...current,hasWater:true,frame(t){const f=current.frame(t);return {...f,environment:{...f.environment,rasterLightingMode:'physical-approx'}};}};
export default film;
