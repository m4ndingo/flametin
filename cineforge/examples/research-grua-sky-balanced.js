import {film as original} from './research-grua.js';
// Separate atmosphere preset: darker sky, opt-in low-coverage thin cirrus.
export const film={...original,id:'grua-sky-balanced',title:'GRÚA · Cielo y contraluz calibrados',description:'Subprueba aislada del cielo; misma escena, cámara, luz y exposición.',frame(t){const f=original.frame(t);return {...f,environment:{...f.environment,skyTop:[.040,.085,.165],skyHorizon:[.14,.18,.23],clouds:{coverage:.24,scale:2.4,elevation:.85,wind:[0,0],haze:.18,azimuth:12,sunDisk:.38}}};}};
export default film;
