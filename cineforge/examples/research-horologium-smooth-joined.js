import {film as current} from './research-horologium-combined.js';
import {createJoinedWatchHousingSmooth} from '../src/watch-housing-joined-smooth.js';
const corrected=createJoinedWatchHousingSmooth({revision:'refined'}).find(o=>o.id==='horologium-bridge-upper-joined-plate');
export function applySmoothWatchJoin(f){return {...f,objects:f.objects.map(o=>o.id===corrected.id?{...o,mesh:corrected.mesh}:o)};}
export const film={...current,id:'horologium-smooth-joined',title:'HOROLOGIUM · Curvas mecanizadas del puente',description:'Experimento únicamente de geometría del puente: PCHIP monótono por controles originales, contorno ≤.04 unidad por cuerda, bisel .025→.022 para evitar autointersección; seis orificios y pies intactos.',frame:t=>applySmoothWatchJoin(current.frame(t))};export default film;
