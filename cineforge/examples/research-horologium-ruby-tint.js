import {film as current} from './research-horologium-active.js';
/** Saturation/value-only material calibration, opaque ruby proxy; no optical transmission. */
export function applyWatchRubyTint(frame,{color=[.12,.004,.026]}={}) {
  if(!Array.isArray(color)||color.length!==3||!color.every(x=>Number.isFinite(x)&&x>=0&&x<=1)) throw RangeError('ruby tint RGB');
  return {...frame,objects:frame.objects.map(o=>o.id?.startsWith('h-balance-')&&o.part?.endsWith('-jewel')?{...o,material:{...o.material,color:[...color]}}:o)};
}
export const film={...current,id:'horologium-ruby-tint',title:'HOROLOGIUM · Color del rubí',description:'Experimento aislado: rojo vino oscuro de las cinco piedras; conserva geometría y respuesta opaca de material, no transmite luz ni simula óptica de gema.',frame:t=>applyWatchRubyTint(current.frame(t))};
export default film;
