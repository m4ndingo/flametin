import {film as current} from './research-grua-pavement-active.js';
import {calibrateWallAlbedo,matchEnvironmentRadiance} from './research-grua-wall-fill.js';
import {gradeFrame} from './research-grua-tonal-experiments.js';
// This combines independently evaluated wall reflectance, indirect sky and
// display response. Each component remains swappable and can be tested alone.
function version(id,title,shadows,highlights,wall=true,sky=true){return {...current,id,title,frame:t=>{
 let f=current.frame(t);if(wall)f=calibrateWallAlbedo(f);if(sky)f=matchEnvironmentRadiance(f);
 return gradeFrame(f,shadows,highlights);
}};}
export const films=[
 version('grua-fill-soft','GRÚA · Muro y cielo + curva moderada',.4,.85),
 version('grua-fill-balanced','GRÚA · Muro y cielo + curva equilibrada',.65,1),
 version('grua-fill-full','GRÚA · Muro y cielo + curva amplia',.85,1),
 version('grua-wall-graded','GRÚA · Muro + curva sin ambiente reforzado',.8,1,true,false)
];
export const film=films[1];export default film;
