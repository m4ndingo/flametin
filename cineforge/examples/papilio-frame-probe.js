import {createPapilio,papilioEnvironment} from './papilio-scene.js';
const cam=(eye,target,fov)=>({eye,target,fov,near:.035,far:90});
export const films=[
 createPapilio({id:'papilio-probe-a',spread:.90,background:'far',camera:cam([.65,2.50,-5.30],[0,.54,0],34),environment:{...papilioEnvironment,fogDensity:.019}}),
 createPapilio({id:'papilio-probe-b',spread:1.04,background:'far',camera:cam([.66,2.90,-5.30],[0,.58,0],31),environment:{...papilioEnvironment,fogDensity:.019}}),
 createPapilio({id:'papilio-probe-c',spread:.85,background:'far',camera:cam([.90,3.55,-4.90],[0,.45,0],30),environment:{...papilioEnvironment,fogDensity:.019}}),
];export const film=films[0];export default film;
