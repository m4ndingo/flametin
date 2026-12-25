/** Frozen neutral terrain comparison; opt-in geometry only. */
import {createDesertWindTerrain} from '../src/desert-wind-terrain.js';
const camera={eye:[1.1,1.15,20],target:[-.6,0,13],fov:48,near:.05,far:240};
const sun={direction:[-.91,.29,.26],color:[1,1,1],intensity:3};
const environment={skyTop:[.26,.26,.26],skyHorizon:[.46,.46,.46],fogColor:[.40,.40,.40],fogDensity:0,ambient:.46,exposure:1};
const gray={color:[.58,.58,.58],roughness:.72,metallic:0,grain:0,kind:'default'};
export const films=['ripples','ripple-continuous'].map(detail=>{
 let ground;
 return{id:'arcus-ground-'+detail,title:'ARCUS · Arena neutra '+detail,duration:2,fps:24,description:'Misma luz, cámara y material neutro. Único cambio terreno procedural real.',frame(t){
 ground??={...createDesertWindTerrain({seed:2401,detail}).ground,material:gray};
 return{time:t,camera,sun,environment,objects:[ground],shadowTarget:[0,0,13],shadowRadius:24};
 }};
});
export const film=films[1]; export default film;
