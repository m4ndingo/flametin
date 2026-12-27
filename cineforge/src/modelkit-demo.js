import {box,plane,bevelMesh,extrudeProfile,grillePanelAudit} from './engine.js';
const steel={kind:'steel',color:[.69,.75,.78],roughness:.27,metallic:.82,grain:0};
const dark={color:[.055,.071,.089],roughness:.68,metallic:.22,grain:0};
const orange={color:[.8,.24,.055],roughness:.43,metallic:.25,grain:0};
const object=(id,mesh,material,position=[0,0,0],castShadow=true)=>({id,mesh,material,position,rotation:[0,0,0],scale:[1,1,1],castShadow,groupId:'modelkit'});
const stage=[object('base',plane(5,5),dark,[0,0,0],false),object('support-L',bevelMesh(box(.15,.16,.20),{radius:.015}),dark,[-.5,.08,-.035]),object('support-R',bevelMesh(box(.15,.16,.20),{radius:.015}),dark,[.5,.08,-.035]),object('chassis',bevelMesh(box(1.37,.78,.08),{radius:.015}),dark,[0,.57,-.15]),object('recess',box(1.23,.64,.018),orange,[0,.57,-.094]),object('control',extrudeProfile([[-.05,-.03],[.03,-.03],[.05,-.01],[.05,.03],[-.05,.03]],.023,{radius:.003}),steel,[.59,.23,-.025])];
const environment={skyTop:[.43,.49,.59],skyHorizon:[.55,.61,.68],fogColor:[.42,.46,.49],fogDensity:0,ambient:.65,exposure:1.04,rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx',rasterFogMode:'physical-approx',rasterPointMode:'physical-approx'};
const sun={direction:[-.48,.84,.25],color:[1,.97,.92],intensity:2.1,angularRadius:.02};
const lights=[{position:[.48,.65,.56],color:[.9,.95,1],intensity:.12}];
export const demoOptions=Object.freeze({width:1.28,height:.70,depth:.065,frameWidth:.055,slatWidth:.021,jointGap:.0015,radius:.003});
export function buildModelkit({orientation='vertical',slats=12,radius=demoOptions.radius,showStage=true}={}){
 const opts={...demoOptions,orientation,slats,radius};
 const before=performance.now(); const {panel,stats}=grillePanelAudit(opts); const ms=performance.now()-before;
 const objects=[...(showStage?stage:[]),...panel.parts.map(p=>object(p.id,p.mesh,steel,[p.position[0],p.position[1]+.57,p.position[2]]))];
 return {panel,stats,ms,opts,objects};
}
export function modelkitFrame(build,camera,time=0){return {time,objects:build.objects,camera:{...camera,fov:36,near:.01,far:16},sun,environment,lights,shadowTarget:[0,.57,0],shadowRadius:1.4};}
