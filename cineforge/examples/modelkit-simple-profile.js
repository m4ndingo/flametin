/** Generic opt-in ModelKit geometry demo; not an official research study. */
import {extrudeSimpleProfile} from '../src/engine.js';

// Edit one simple CCW XY contour. No holes or bevels in this operator.
export const contours={
 l:[[-.75,-.60],[.75,-.60],[.75,-.20],[-.25,-.20],[-.25,.60],[-.75,.60]],
 u:[[-.80,-.55],[.80,-.55],[.80,.55],[.40,.55],[.40,-.15],[-.40,-.15],[-.40,.55],[-.80,.55]],
};
export const profileDepth=.22;
const camera={eye:[.38,.36,2.85],target:[0,0,0],fov:36,near:.01,far:12};
const sun={direction:[-.48,.84,.25],color:[1,.97,.92],intensity:2,angularRadius:.02};
const environment={skyTop:[.20,.26,.34],skyHorizon:[.33,.40,.48],fogColor:[.42,.46,.49],fogDensity:0,ambient:.65,exposure:1,rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx',rasterFogMode:'physical-approx',rasterPointMode:'physical-approx'};
const material={kind:'steel',color:[.27,.53,.78],roughness:.36,metallic:.55,grain:0};
export const films=Object.entries(contours).map(([id,contour])=>{
 const shape=extrudeSimpleProfile(contour,profileDepth);
 const objects=[{id:'profile',mesh:shape,material,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true}];
 return {id:'modelkit-simple-profile-'+id,title:'ModelKit · perfil '+id.toUpperCase(),description:'Probeta genérica de extrusión recta de contorno simple sin agujeros ni bisel.',duration:2,fps:24,frame(t){return {time:t,objects,camera,sun,environment,lights:[],shadowTarget:[0,0,0],shadowRadius:1.6};}};
});
