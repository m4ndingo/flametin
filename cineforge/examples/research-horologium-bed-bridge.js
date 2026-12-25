import {film as current} from './research-horologium-active.js';
import {applyExpandedWatchBed} from './research-horologium-bed-expanded.js';
import {applyAsymmetricUpperWatchPlate} from './research-horologium-upper-asymmetric.js';
export function applyWatchBedBridge(frame){return applyAsymmetricUpperWatchPlate(applyExpandedWatchBed(frame));}
export const film={...current,id:'horologium-bed-bridge',title:'HOROLOGIUM · Cama y puente mecanizados',description:'Ensamble experimental tras pruebas aisladas: cajeados escalonados, diez orificios y asientos preservados, puente asimétrico con dos ventanas y seis apoyos. Sólo geometría, sin tocar materiales, cámara, luz o pose.',frame:t=>applyWatchBedBridge(current.frame(t))};export default film;
