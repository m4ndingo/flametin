import {sphere,box,plane} from '../src/geometry.js';
const matte={color:[.39,.38,.28],roughness:.7,grain:0};
const orange={color:[.96,.14,.025],roughness:.28,grain:0};
const green={color:[.08,.40,.12],roughness:.5,grain:0};
const s=sphere(.35,48,24),ground=box(4,.2,4),shore=box(.7,.5,.5),water=plane(4,4,8,8);
const obj=(mesh,material,position,castShadow=true)=>({mesh,material,position,castShadow,rotation:[0,0,0],scale:[1,1,1]});
function frame(t,planar){return {time:t,objects:[obj(ground,matte,[0,-.8,0]),obj(s,orange,[0,.15,-.15]),obj(shore,green,[.7,.45,-1.45]),obj(water,{kind:'water-clear-pool',color:[.69,.86,.89],grain:0,depth:.7,roughness:.13,planarReflection:planar,waterLevel:0},[0,0,0],false)],camera:{eye:[0,1.2,3.1],target:[0,.1,0],fov:38,near:.04,far:40},sun:{direction:[-.55,.83,.33],color:[1,.94,.82],intensity:1.65,angularRadius:.035},environment:{skyTop:[.16,.33,.51],skyHorizon:[.55,.66,.72],fogColor:[.44,.55,.57],fogDensity:0,ambient:.49,exposure:1.04,rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx',rasterFogMode:'physical-approx'},shadowTarget:[0,0,0],shadowRadius:3};}
export const films=[{id:'planar-coupon-control',title:'Planar water control',duration:2,fps:24,frame:t=>frame(t,false)},{id:'planar-coupon',title:'Planar water mirror',duration:2,fps:24,frame:t=>frame(t,true)}];
