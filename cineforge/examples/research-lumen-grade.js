import {films} from './research-lumen-polish.js';
const source=films.find(f=>f.id==='lumen-finish');
export function applyStormGrade(f){return {...f,environment:{...f.environment,toneMap:{shadows:.36,highlights:.65}}};}
export const film={...source,id:'lumen-grade',title:'LUMEN · Rango de sombra y brillo',description:'Únicamente mapeo de rango dinámico, sombras .36 y altas luces .65. No cambia radiancia o geometría.',frame:t=>applyStormGrade(source.frame(t))};export default film;
