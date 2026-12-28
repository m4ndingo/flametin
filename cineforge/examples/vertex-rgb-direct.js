/** Generic direct API test, not a catalog Film or a cinematic scene. */
import {box} from '../src/geometry.js';
export function vertexRgbFrame(mode='active'){
 if(!['stock','neutral','active'].includes(mode))throw Error('Use stock, neutral or active');
 const mesh=box(1.4,1.4,.15),material={kind:'sandstone',color:[.55,.47,.36],roughness:.72,grain:.25,metallic:0};
 const object={id:'color-coupon',mesh,material,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true};
 if(mode!=='stock'){
  const multipliers=new Float32Array(mesh.positions.length).fill(1);
  if(mode==='active')for(let i=0;i<mesh.positions.length;i+=3){
   const x=mesh.positions[i]/1.4+.5,y=mesh.positions[i+1]/1.4+.5;
   multipliers[i]=.5+x; multipliers[i+1]=.7+.6*y; multipliers[i+2]=1.25-.5*x;
  }
  object.vertexColorMultiplier=multipliers;
 }
 return {objects:[object],camera:{eye:[0,.25,3],target:[0,0,0],fov:48},sun:{intensity:1.2,direction:[.4,1,1],color:[1,.94,.85]},lights:[],environment:{fogDensity:0,ambient:.38,exposure:1,skyTop:[.16,.27,.42],skyHorizon:[.46,.4,.34],fogColor:[.48,.42,.37]},time:0};
}
