import {film as glaze} from './research-ceramica-glaze.js';
import {film as speckle} from './research-ceramica-speckled.js';
import {film as cloth} from './research-ceramica-cloth.js';
import {film as linen} from './research-ceramica-linen.js';
function macro(f,id,camera){return {...f,id,title:'CERÁMICA · Macro '+id,frame(t){const a=f.frame(t);return {...a,camera:{...a.camera,...camera,near:.001}};}};}
const vaseCam={eye:[-.16,.196,.24],target:[-.16,.166,.057],fov:24};
const clothCam={eye:[.155,.10,.342],target:[.155,.0035,.275],fov:31};
export const films=[macro(glaze,'ceramica-macro-glaze',vaseCam),macro(speckle,'ceramica-macro-speckled',vaseCam),macro(cloth,'ceramica-macro-cloth',clothCam),macro(linen,'ceramica-macro-linen',clothCam)];
