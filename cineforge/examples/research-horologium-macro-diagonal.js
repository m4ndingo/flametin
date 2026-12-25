import {film as current} from './research-horologium-machined-normals.js';
export function applyWatchDiagonalCamera(f){return {...f,camera:{...f.camera,eye:[-2.5,9,8.5],target:[.10,.60,.10],fov:24}};}
export const film={...current,id:'horologium-macro-diagonal',title:'HOROLOGIUM · Cámara macro diagonal',description:'Óptica y orientación más cerradas; volante desplazado visualmente hacia el centro y dientes de primer plano más grandes. Misma geometría, luz y materiales.',frame:t=>applyWatchDiagonalCamera(current.frame(t))};export default film;
