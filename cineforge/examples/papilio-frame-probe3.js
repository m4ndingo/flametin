import {createPapilio,papilioEnvironment,papilioSun} from './papilio-scene.js';
const cam=(eye,target,fov)=>({eye,target,fov,near:.035,far:90});
const env={...papilioEnvironment,fogDensity:.019,ambient:.74,exposure:1.04};
const sun={...papilioSun,direction:[-.45,.85,-.45],color:[1,.88,.68],intensity:3.2};
const make=(id,foreSpread,hindSpread,eye,target,fov)=>createPapilio({id,foreSpread,hindSpread,background:'far',camera:cam(eye,target,fov),sun,environment:env});
export const films=[make('papilio-probe-g',.42,.37,[.55,5.1,-4.9],[0,.32,0],30),make('papilio-probe-h',.65,.42,[1.45,4.7,-4.6],[0,.50,0],30),make('papilio-probe-i',.45,.32,[2.0,4.25,-4.7],[0,.37,0],29)];export const film=films[0];export default film;
