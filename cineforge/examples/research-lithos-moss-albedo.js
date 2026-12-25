import {film as current} from './research-lithos-moss-canopy.js';
export function brightenMossFronds(frame){return {...frame,objects:frame.objects.map(o=>o.category==='moss'&&o.part?.startsWith('fronds-')?{...o,material:{...o.material,color:o.material.color.map((v,k)=>Math.min(.95,v*[1.35,1.50,1.10][k]))}}:o)};}
export const film={...current,id:'lithos-moss-albedo',title:'LITHOS · Frondas frescas',description:'Experimento de material solamente: ajustar albedo de frondas visibles, misma forma, raíces, suelo, piedra, cámara y luz.',frame:t=>brightenMossFronds(current.frame(t))};
export default film;
