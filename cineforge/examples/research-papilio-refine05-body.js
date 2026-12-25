import {film as current} from './research-papilio-active.js';
import {applyButterflyAnatomyDetail} from '../src/butterfly-anatomy-v3.js';
const frame=(t,options)=>{const f=current.frame(t);return {...f,objects:applyButterflyAnatomyDetail(f,options).objects};};
export const films=[
 {...current,id:'papilio-refine05-body',title:'PAPILIO · Anatomía articulada',description:'Experimento de anatomía aislado: envolvente del ojo compuesta y alargada, rodilla anterior avanzada, tibia y tarso acodados con fibras geométricas de cutícula. Exactos seis pies, mismas alas, cámara, luz y materiales; no simulación de locomoción ni óptica de omatidios.',frame:t=>frame(t,{eyes:true,legs:true})},
 {...current,id:'papilio-refine05-eyes',title:'PAPILIO · Ojos integrados',frame:t=>frame(t,{eyes:true,legs:false})},
 {...current,id:'papilio-refine05-legs',title:'PAPILIO · Patas articuladas',frame:t=>frame(t,{eyes:false,legs:true})}
];
export const film=films[0]; export default film;
