import {film as current} from './research-ceramica-active.js';
/** Preserve target-plane framing; change perspective only, by moving camera
 * along its viewing line and narrowing vertical FOV. No object transforms. */
export function applyLongerLens(frame,factor=1.55){const c=frame.camera;return {...frame,camera:{...c,eye:c.eye.map((x,i)=>c.target[i]+factor*(x-c.target[i])),fov:2*Math.atan(Math.tan(c.fov*Math.PI/360)/factor)*180/Math.PI}};}
export const film={...current,id:'ceramica-long-lens',title:'CERÁMICA · Perspectiva comprimida',description:'Experimento de cámara aislado: focal aparente más larga, encuadre del plano objetivo conservado. Mismo resto.',frame:t=>applyLongerLens(current.frame(t))};export default film;
