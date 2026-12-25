import {film as current} from './research-lumen-grade.js';
import {applyWaterPreview} from './research-lumen-water-parity.js';
export const film={...current,id:'lumen',title:'LUMEN · Faro y tormenta atlántica',description:'Faro con huecos reales, mampostería y linterna emisiva, costa diagonal de placas de pizarra, oleaje dispersivo y espuma adherida a las caras, cielo direccional de tormenta. Vista P de agua aproximada por Fresnel (R intacto); no vidrio, nubes volumétricas ni simulación de rompientes reales.',frame:t=>applyWaterPreview(current.frame(t))};export default film;
