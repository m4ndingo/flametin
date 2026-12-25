import {film as current} from './research-grua-pavement-active.js';
import {calibrateWallAlbedo,matchEnvironmentRadiance} from './research-grua-wall-fill.js';
import {gradeFrame} from './research-grua-tonal-experiments.js';
export const film={...current,id:'grua',description:'Recreación procedural de tres fotografías propias del usuario. Sillería, chapa, pavimento, muro y radiancia de cielo calibrados, con curva de cámara de rango dinámico. No se usan fotos como texturas. Misma geometría y sol; el ajuste de exposición se conserva.',frame:t=>gradeFrame(matchEnvironmentRadiance(calibrateWallAlbedo(current.frame(t))),.4,.85)};
export const films=[film];export default film;
