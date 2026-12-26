/** One horizontal reflection plane per raster frame; opt-in clear-pool only.
 * Mirror camera positions about Y=level. Camera handedness is corrected with
 * reflected up reference. World geometry is clipped in the actual shader. */
import {mat4Multiply,mat4Perspective,mat4LookAt} from './math.js';
const norm=v=>{const n=Math.hypot(...v);if(n<1e-8)throw Error('Degenerate reflection camera');return v.map(x=>x/n)};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export function planarReflectionForFrame(frame,aspect){
 const surfaces=(frame.objects??[]).filter(o=>o?.visible!==false&&o?.material?.kind==='water-clear-pool'&&o.material.planarReflection===true);
 if(!surfaces.length)return null;
 const level=surfaces[0].material.waterLevel??0;
 if(!Number.isFinite(level)||surfaces.some(o=>(o.material.waterLevel??0)!==level))throw Error('Planar reflection requires one finite horizontal plane per frame');
 const c=frame.camera??{},eye0=c.eye??[6,4,8],target0=c.target??[0,0,0];
 if(eye0[1]<=level+.002)return null;
 const flip=v=>[v[0],2*level-v[1],v[2]],eye=flip(eye0),target=flip(target0);
 const forward=norm(target.map((v,i)=>v-eye[i])),upRef=Math.abs(forward[1])>.98?[0,0,1]:[0,-1,0];
 const right=norm(cross(forward,upRef)),up=norm(cross(right,forward));
 const fov=(Number.isFinite(c.fov)?c.fov:45)*Math.PI/180;
 const vp=mat4Multiply(mat4Perspective(fov,aspect,c.near??.05,c.far??400),mat4LookAt(eye,target,upRef));
 return {level,camera:{...c,eye,target},forward,right,up,upRef,vp:Array.from(vp)};
}
