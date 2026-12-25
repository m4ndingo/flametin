import {film as original} from './research-grua.js';
// Separate artistic atmosphere preset; camera, mesh, lights and exposure frozen.
export const film={...original,id:'grua-sky-tuned',title:'GRÚA · Cielo calibrado',description:'Subprueba aislada de la atmósfera; conserva la misma escena, cámara y luz.',frame(t){const f=original.frame(t);return {...f,environment:{...f.environment,skyTop:[.036,.085,.175],skyHorizon:[.115,.155,.205],clouds:{coverage:.42,scale:.90,elevation:1,wind:[0,0],haze:.13,azimuth:24,sunDisk:.32}}};}};
export default film;
