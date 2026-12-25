import {film as current} from './research-horologium-machined-normals.js';
export function applyWatchDiagonalCamera2(f){return {...f,camera:{...f.camera,eye:[-3.6,9,8.5],target:[.10,.60,.70],fov:24.5}};}
export const film={...current,id:'horologium-macro-diagonal2',title:'HOROLOGIUM · Cámara macro diagonal centrada',description:'Reencuadre con volante entero y plano superior más cerrado; misma geometría, luz, materiales.',frame:t=>applyWatchDiagonalCamera2(current.frame(t))};export default film;
