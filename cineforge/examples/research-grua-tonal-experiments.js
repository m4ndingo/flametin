import {film as current} from './research-grua-pavement-active.js';
// Camera response alone, not edits to physically traced radiance, material,
// sky, exposure or lights. Vary toe and shoulder independently.
export const gradeFrame=(frame,shadows,highlights)=>({...frame,environment:{...frame.environment,toneMap:{shadows,highlights}}});
function version(id,title,shadows,highlights){return {...current,id,title,frame:t=>gradeFrame(current.frame(t),shadows,highlights)};}
export const films=[
 version('grua-toe','GRÚA · Recuperación de sombras (solo curva)',.75,0),
 version('grua-shoulder','GRÚA · Compresión de altas luces (solo curva)',0,.75),
 version('grua-tonal-soft','GRÚA · Rango dinámico moderado',.55,.65),
 version('grua-tonal-full','GRÚA · Rango dinámico completo',.92,1),
 version('grua-tonal-balanced','GRÚA · Rango dinámico equilibrado',.8,.85),
 version('grua-tone-control','GRÚA · Curva original',0,0)
];
export const film=films[4];export default film;
