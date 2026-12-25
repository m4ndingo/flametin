import {film as current} from './research-horologium-ensemble.js';
export function applyWatchMacroCamera(f){return {...f,camera:{...f.camera,eye:[.75,8.5,8.2],target:[0,.60,.25],fov:27}};}
export const film={...current,id:'horologium-macro-camera',title:'HOROLOGIUM · Encuadre macro',description:'Experimento de cámara: encuadre más cercano centrado en el tren y volante. Geometría, luz y materiales congelados.',frame:t=>applyWatchMacroCamera(current.frame(t))};export default film;
