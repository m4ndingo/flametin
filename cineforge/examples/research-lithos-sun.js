import {film as current} from './research-lithos-composed.js';
export const film={...current,id:'lithos-sun',title:'LITHOS · Sol rasante moderado',description:'Experimento P/R/F: reducir solo intensidad solar 3 a 1,65 tras detectar caras de piedra demasiado claras, con geometría, exposición, cielo y materiales intactos.',frame(t){const f=current.frame(t);return {...f,sun:{...f.sun,intensity:1.65}};}};
export default film;
