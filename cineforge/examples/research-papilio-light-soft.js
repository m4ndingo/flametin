import {film as current} from './research-papilio-material.js';
// One lighting family: a compromise between frontal and excessively grazing
// key. Keep geometry, materials, ambient, exposure, pose and camera fixed.
export const film={...current,id:'papilio-light-soft',title:'PAPILIO · Luz lateral intermedia',description:'Sol moderadamente lateral, más cálido e intermedio entre el control y la prueba rasante. Sin cambio de cámara, geometría, exposición, ambiente ni materiales.',frame(t){const f=current.frame(t);return {...f,sun:{...f.sun,direction:[-.64,.76,-.30],color:[1,.84,.55]}};}};export default film;
