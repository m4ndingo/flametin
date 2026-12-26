import {sphere,box,plane,rock} from '../src/geometry.js';
const matte={color:[.48,.46,.39],roughness:.7,grain:0};
const orange={color:[.9,.18,.04],roughness:.27,grain:0};
const s=sphere(.28,48,24),ground=box(3.8,.2,3.8),water=plane(3.8,3.8,12,12);
const obj=(mesh,material,position,scale=[1,1,1],castShadow=true)=>({mesh,material,position,scale,castShadow,rotation:[0,0,0]});
const bedrocks=Array.from({length:32},(_,i)=>obj(rock(800+i,3),{color:[.5,.48,.41],roughness:.8,grain:.25},[(i%8-3.5)*.39,-.61,(Math.floor(i/8)-1.5)*.52],[.16,.11,.15]));
function frame(t,caustics){return {time:t,objects:[obj(ground,matte,[0,-.8,0]),...bedrocks,obj(s,orange,[0,.02,-.15]),obj(water,{kind:'water-clear-pool',color:[.69,.86,.89],grain:0,depth:.7,roughness:.13},[0,0,0],[1,1,1],false)],camera:{eye:[0,3.6,3.0],target:[0,-.05,0],fov:38,near:.04,far:40},sun:{direction:[-.48,.84,.29],color:[1,.94,.82],intensity:1.75,angularRadius:.035},environment:{skyTop:[.16,.33,.51],skyHorizon:[.55,.66,.72],fogColor:[.44,.55,.57],fogDensity:0,ambient:.49,exposure:1.04,rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx',rasterFogMode:'physical-approx',...(caustics?{caustics:{intensity:.63,scale:6.5,speed:1.25,waterLevel:0,center:[0,0],radius:[3,3]}}:{})},shadowTarget:[0,0,0],shadowRadius:3.2};}
export const films=[{id:'caustic-control',title:'Water caustic control',duration:3,fps:24,frame:t=>frame(t,false)},{id:'caustic-active',title:'Water caustic field',duration:3,fps:24,frame:t=>frame(t,true)}];
