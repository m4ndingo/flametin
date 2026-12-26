/** Matched procedural optical coupons: actual shallow/deep receiver geometry,
 * fixed camera/light, explicit attenuation vs zero-absorption control. */
import {sphere,box,plane} from '../src/geometry.js';
const matte=color=>({kind:'default',color,roughness:.7,grain:0});
const white=matte([.78,.78,.78]),red=matte([.88,.13,.04]),green=matte([.10,.66,.23]),blue=matte([.12,.32,.82]);
const water=plane(4.4,3.8,8,8),bed=box(1.38,.1,3.7),tile=box(.22,.03,.29);
const obj=(mesh,material,position,castShadow=true)=>({mesh,material,position,rotation:[0,0,0],scale:[1,1,1],castShadow});
const receiver=[...[-1.42,0,1.42].flatMap((x,i)=>{
 const y=[-.24,-.65,-1.30][i];return [obj(bed,white,[x,y-.05,0]),
 ...Array.from({length:6},(_,j)=>obj(tile,[red,green,blue][j%3],[x+(j%2?.27:-.27),y+.015,-1.15+.66*Math.floor(j/2)]))];
})];
const accent=sphere(.27,40,20),drop=sphere(.15,40,20);
function frame(t,absorption,low=false,droplets=false){
 const mat={kind:'water-clear-pool',color:[.69,.86,.89],absorption,roughness:.09,grain:0,depth:.7,planarReflection:true,waterLevel:0};
 return {time:t,objects:[...receiver,obj(accent,red,[0,.24,.68]),obj(water,mat,[0,0,0],false),
 ...(droplets?[obj(drop,{kind:'water-clear-droplet',color:[.85,.94,.98],absorption:[.16,.045,.02],depth:.25,roughness:.055,grain:0},[-.70,.30,.15],false)]:[])],
 camera:{eye:low?[0,1.35,4.7]:[.25,4.5,4.1],target:[0,-.16,0],fov:48,near:.04,far:40},
 sun:{direction:[-.48,.84,.30],color:[1,.94,.85],intensity:1.55,angularRadius:.035},
 environment:{skyTop:[.16,.33,.51],skyHorizon:[.55,.66,.72],fogColor:[.44,.55,.57],fogDensity:0,ambient:.55,exposure:1.05,rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx',rasterFogMode:'physical-approx'},shadowTarget:[0,0,0],shadowRadius:4};
}
const build=(id,absorption,low=false,droplets=false)=>({id,title:id,description:'Water optics: actual depths .24/.65/1.30 plus foreground occlusion and viewing angles',fps:24,duration:1,cues:[],frame:t=>frame(t,absorption,low,droplets)});
export const films=[build('water-depth-zero',[0,0,0]),build('water-depth-absorption',[1.10,.26,.12]),build('water-depth-grazing',[1.10,.26,.12],true),build('water-depth-droplet',[1.10,.26,.12],false,true)];
export const film=films[1];export default film;
