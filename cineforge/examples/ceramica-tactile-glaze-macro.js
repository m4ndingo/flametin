import {film as current} from './research-ceramica-active.js';
import {film as candidate} from './research-ceramica-tactile-glaze.js';
const camera={eye:[-.16,.196,.24],target:[-.16,.166,.057],fov:24,near:.001};
const wrap=(f,id)=>({...f,id,title:'CERÁMICA · Macro material '+id,frame(t){const a=f.frame(t);return {...a,camera:{...a.camera,...camera}};}});
export const films=[wrap(current,'ceramica-tactile-macro-a'),wrap(candidate,'ceramica-tactile-macro-b')];
