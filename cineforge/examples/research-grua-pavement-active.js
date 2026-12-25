import {film as current} from './research-grua-industrial-active.js';
import {calibratedPaving} from './research-grua-wet-paving.js';
export const film={...current,id:'grua',description:'Recreación procedural de tres fotografías propias del usuario. Desgaste mineral, chapa pintada y pavimento dieléctrico de microrrugosidad calibrada. Misma geometría, luz, cielo y cámaras. Las fotos no se usan como textura.',frame:t=>calibratedPaving(current.frame(t),{slabs:true,puddles:false,strong:true})};
export const films=[film];
export default film;
