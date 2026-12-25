import {film as current} from './research-ceramica-baseline.js';
function make(id,angularRadius){return {...current,id,title:'CERÁMICA · Disco direccional '+angularRadius+' rad',description:'Experimento isolated de apertura angular, intensidad/color/dirección, geometría, exposición, materiales y cámara exactos. P: sombra de contacto aproximada.',frame(t){const f=current.frame(t);return {...f,sun:{...f.sun,angularRadius}};}};}
export const films=[make('ceramica-soft-18',.18),make('ceramica-soft-33',.33)];export const film=films[0];export default film;
