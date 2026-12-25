/** Shared clear dielectric material contract for raster P and physical R.
 * Coefficients are linear inverse-world-length, not display/sRGB color.
 * A null result preserves old water-clear-pool R13 packing exactly. */
export function waterOpticalCoefficients(material={}){
 const drop=material.kind==='water-clear-droplet';
 if(!drop&&material.kind!=='water-clear-pool')return null;
 const value=material.absorption??(drop?[.16,.045,.02]:null);
 if(value===null)return null;
 if(!Array.isArray(value)||value.length!==3||!value.every(v=>Number.isFinite(v)&&v>=0))throw Error('Water absorption requires three finite nonnegative linear coefficients');
 return value.map(v=>Math.min(v,20));
}
export function waterTransmission(coefficients,length){
 if(!Number.isFinite(length)||length<0)throw Error('Water path length must be finite and nonnegative');
 return coefficients.map(v=>Math.exp(-v*length));
}

/** P overscan only for a single explicit open-medium surface viewed at a
 * grazing angle. Same eye and direction: extra pixels are actual scene
 * geometry, not an extrapolated or mirrored image. */
import {mat4Multiply,mat4Perspective,mat4LookAt,vec3Normalize,vec3Sub} from './math.js';
export function waterRefractionCamera(frame,aspect){
 const surfaces=(frame.objects??[]).filter(o=>o?.visible!==false&&o?.material?.kind==='water-clear-pool');
 if(surfaces.length!==1||!waterOpticalCoefficients(surfaces[0].material))return null;
 const camera=frame.camera??{},eye=camera.eye??[6,4,8],target=camera.target??[0,0,0],level=surfaces[0].material.waterLevel??0;
 if(eye[1]<=level+.002)return null;
 const forward=vec3Normalize(vec3Sub(target,eye));
 if(Math.abs(forward[1])>=.68)return null;
 const fov=(Number.isFinite(camera.fov)?camera.fov:45)*Math.PI/180;
 const expanded=Math.min(125*Math.PI/180,2*Math.atan(Math.tan(fov/2)*1.45));
 const scale=Math.tan(expanded/2)/Math.tan(fov/2);
 if(scale<1.10)return null;
 const vp=mat4Multiply(mat4Perspective(expanded,aspect,camera.near??.05,camera.far??400),mat4LookAt(eye,target,[0,1,0]));
 return {camera:{...camera,eye,target,fov:expanded*180/Math.PI},fov:expanded,scale,vp:Array.from(vp)};
}
