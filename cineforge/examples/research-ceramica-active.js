import {film as current} from './research-ceramica-combined.js';
import {applySpeckledGlaze} from './research-ceramica-speckled.js';
import {applyVariedWood} from './research-ceramica-wood-varied.js';
import {tuneCup,tuneLinen,tuneWall} from './research-ceramica-palette.js';
export const film={...current,id:'ceramica',title:'CERÁMICA · La arcilla y el lino',description:'Vasija torneada, taza de interior real y asa soldada, platillo en lino cosido. Esmalte mineral, lino y nogal procedurales, luz direccional de disco amplio. En mejora; no fotografía ni textura externa.',frame(t){
 const f=tuneWall(tuneLinen(tuneCup(applyVariedWood(applySpeckledGlaze(current.frame(t))))));
 return {...f,sun:{...f.sun,angularRadius:.33}};
}};export default film;
