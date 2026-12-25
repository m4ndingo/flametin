import {film as current} from './research-lithos-composed.js';
export const film={...current,id:'lithos-fill',title:'LITHOS · Relleno difuso',description:'Experimento P/R/F: solo el nivel de radiancia ambiental cambia de 0,49 a 0,9 para estudiar contraste; sin cambio de cámara, geometría, albedo o sol.',frame(t){const f=current.frame(t);return {...f,environment:{...f.environment,ambient:.9}};}};
export default film;
