import {silvae as current} from './silvae.js';
import {dampWaterGeometry} from '../src/water-geometry.js';
export const film={...current,id:'silvae-calm-water',title:'SÍLVAE · Agua calma',description:'Experimento aislado: reduce en 82% amplitud geométrica de ondas, material y resto exactos.',frame:t=>dampWaterGeometry(current.frame(t),{strength:.18,level:.025})};export const films=[film];export default film;
