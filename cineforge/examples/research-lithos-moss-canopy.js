import {films as originals,film as current} from './research-lithos-moss-carpet.js';
import {expandMossCanopy} from '../src/bryophyte-canopy.js';
export {expandMossCanopy};
const candidate=f=>({...f,id:f===current?'lithos-moss-canopy':f.id.replace('after','canopy'),title:f.title+' · Cobertura hoja',description:'Únicamente ampliación de frondas individuales adheridas, sin cambio de color, suelo, piedras, cámara ni luz.',frame:t=>expandMossCanopy(f.frame(t))});
export const film=candidate(current);export const films=[film,...originals.filter(f=>f.id.includes('after')).map(candidate)];export default film;
