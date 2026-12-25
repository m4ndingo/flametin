import {film as current} from './research-horologium-macro-camera.js';
import {watchGearAngles} from '../src/watch-gears.js';
import {createAuxiliaryReduction} from '../src/watch-reduction.js';
export function applyAuxiliaryReduction(f){return {...f,objects:[...f.objects,...createAuxiliaryReduction(watchGearAngles(f.time,{revision:'refined'})[0])]};}
export const film={...current,id:'horologium-reduction',title:'HOROLOGIUM · Tren inferior coaxial',description:'Experimento de geometría: par inferior real de engranajes con fase/ratio y apoyos, visible a través de radios de la rueda superior. Mismo resto y cámara macro; no simulación de torque.',frame:t=>applyAuxiliaryReduction(current.frame(t))};export default film;
