import {silvae as current} from './silvae.js';
const leaves=new Set(['leaf','foliage']);
export const silvae={...current,hasWater:true,description:current.description+' Vista raster con radiometría, cielo, niebla y respuesta de hoja fina aproximadas al físico; no sustituye GI ni reflejos reales.',frame(t){
 const f=current.frame(t);return {...f,environment:{...f.environment,rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx',rasterFogMode:'physical-approx'},objects:f.objects.map(o=>leaves.has(o.material?.kind)?{...o,material:{...o.material,kind:'leaf-thin-parity'}}:o)};
}};
