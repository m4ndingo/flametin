/** ModelKit procedural test assembly: actual independent disjoint convex bars,
 * existing beveled rail cap and extruded convex switch cover. Same controlled
 * camera & illumination for manual-reference and cached builds; local meshes
 * are expanded (not GPU instancing). */
import {box,plane} from '../../src/geometry.js';
import {bevelMesh,extrudeProfile,grillePanel} from '../../src/modeling.js';
import {grillePanel as legacyPanel} from './modeling-reference.js';
export const panelOptions={width:.82,height:.44,depth:.042,slats:6,frameWidth:.035,slatWidth:.023,jointGap:.0015,radius:.003};
// Independent reference authoring using old API plus exact quarter-turn.
export function manualHorizontal(opts){
 const panel=legacyPanel({...opts,width:opts.height,height:opts.width});
 const q=([x,y,z])=>[-y,x,z],names={'rail-left':'rail-bottom','rail-right':'rail-top','rail-top':'rail-left','rail-bottom':'rail-right'};
 return {...panel,size:[opts.width,opts.height,opts.depth],parts:panel.parts.map(p=>({id:names[p.id]||p.id,position:q(p.position),size:[p.size[1],p.size[0],p.size[2]],
 mesh:{positions:new Float32Array(Array.from({length:p.mesh.positions.length/3},(_,i)=>q(p.mesh.positions.slice(i*3,i*3+3))).flat()),
 normals:new Float32Array(Array.from({length:p.mesh.normals.length/3},(_,i)=>q(p.mesh.normals.slice(i*3,i*3+3))).flat()),indices:p.mesh.indices.slice()}})),
 openSlots:panel.openSlots.map(s=>({id:s.id,center:q(s.center),width:s.height,height:s.width}))};
}
const mat=(color,roughness=.45,metallic=.1)=>({color,roughness,metallic,grain:0});
const steel={kind:'steel',color:[.69,.75,.78],roughness:.28,metallic:.82,grain:0};
const copper={kind:'steel',color:[.72,.38,.16],roughness:.26,metallic:.8,grain:0};
const body=mat([.105,.13,.16],.6,.25),dark=mat([.045,.055,.07],.8),orange=mat([.86,.24,.055],.41,.2);
function object(id,mesh,material,position=[0,0,0],rotation=[0,0,0],castShadow=true,groupId='modelkit'){
 return {id,mesh,material,position,rotation,scale:[1,1,1],castShadow,groupId};
}
const coverContour=[[-.125,-.072],[.085,-.072],[.125,-.034],[.125,.045],[.07,.072],[-.10,.072],[-.125,.035]];
const switchCover=extrudeProfile(coverContour,.03,{radius:.006});
const terminal=bevelMesh(box(.13,.14,.08),{radius:.012});
function stage(panel){
 const objects=[object('base',plane(3,3),dark,[0,0,0],[0,0,0],false),
 object('housing',bevelMesh(box(1.02,.72,.10),{radius:.016}),body,[0,.36,-.16]),
 object('recess',box(.85,.46,.012),dark,[0,.42,-.104]),
 object('orange-core',box(.68,.33,.02),orange,[0,.42,-.073]),
 object('switch-cover',switchCover,copper,[-.27,.11,-.037]),
 object('switch-terminal',terminal,steel,[.30,.11,-.036])];
 for(let i=0;i<6;i++)objects.push(object('cooling-vane-'+i,box(.015,.37,.025),dark,[(i-2.5)*.11,.42,-.048]));
 for(const part of panel.parts)objects.push(object('frame-'+part.id,part.mesh,steel,[part.position[0],part.position[1]+.42,part.position[2]]));
 return objects;
}
const env={skyTop:[.43,.49,.59],skyHorizon:[.55,.61,.68],fogColor:[.42,.46,.49],fogDensity:0,ambient:.65,exposure:1.04,rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx',rasterFogMode:'physical-approx',rasterPointMode:'physical-approx'};
const sun={direction:[-.48,.84,.25],color:[1,.97,.92],intensity:2.1,angularRadius:.02};
const lights=[{position:[.48,.65,.56],color:[.9,.95,1],intensity:.12}];
const camera={eye:[.36,.63,1.30],target:[0,.37,-.04],fov:36,near:.01,far:12};
const variants={legacy:legacyPanel(panelOptions),cached:grillePanel(panelOptions),manual:manualHorizontal(panelOptions),horizontal:grillePanel({...panelOptions,orientation:'horizontal'})};
export const films=Object.entries(variants).map(([id,panel])=>{
 const objects=stage(panel);return{id:'c55-'+id,title:'Mechanical vent · '+id,description:'Controlled procedural model kit',duration:2,fps:24,frame(t){return{time:t,objects,camera,sun,environment:env,lights,shadowTarget:[0,.36,0],shadowRadius:.8};}};
});
