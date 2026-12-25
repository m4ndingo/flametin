import {film as current} from './research-noctis.js';
export const film={...current,description:current.description+' Preview calibrado al cielo y reflexión especular directa; luces locales raster todavía sin sombras propias.',frame(t){
 const f=current.frame(t);return {...f,environment:{...f.environment,rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx',rasterPointMode:'physical-approx'}};
}};
export default film;
