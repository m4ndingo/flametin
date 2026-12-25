import {createPapilio,papilioEnvironment,papilioSun} from './papilio-scene.js';
const cam=(eye,target,fov)=>({eye,target,fov,near:.035,far:90});
const env={...papilioEnvironment,fogDensity:.019,ambient:.74,exposure:1.04};
const sun={...papilioSun,direction:[-.45,.85,-.45],color:[1,.88,.68],intensity:3.2};
const make=(id,wing,foreSpread,hindSpread,pitch,eye,target,fov)=>createPapilio({id,wings:wing,foreSpread,hindSpread,pitch,background:'far',camera:cam(eye,target,fov),sun,environment:env});
export const films=[make('papilio-probe-m','anatomy',.65,.42,-.30,[.55,3.8,-5.7],[0,.49,0],32),make('papilio-probe-n','baseline',.65,.42,-.30,[.55,3.8,-5.7],[0,.49,0],32),make('papilio-probe-o','anatomy',.62,.45,-.43,[.70,3.0,-5.5],[0,.49,0],32)];export const film=films[0];export default film;
