import {film as current} from './research-lumen-composition.js';
export function applyWaterPreview(frame){return {...frame,objects:frame.objects.map(o=>o.material.kind==='water'?{...o,material:{...o.material,kind:'water-surface-parity'}}:o)};}
export const film={...current,id:'lumen-water-parity',title:'LUMEN · Agua preview Fresnel',description:'Experimento P únicamente, R kind 13 idéntico. Reflejo de cielo direccional y Fresnel de agua, sin refracción ni reflexión de objetos en P.',frame:t=>applyWaterPreview(current.frame(t))};export default film;
