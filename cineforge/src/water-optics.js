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
import {mat4Multiply,mat4Perspective,mat4LookAt,mat4Ortho,vec3Normalize,vec3Sub} from './math.js';
export function waterRefractionCamera(frame,aspect){
 const surfaces=(frame.objects??[]).filter(o=>o?.visible!==false&&o?.material?.kind==='water-clear-pool');
 if(surfaces.length!==1||!waterOpticalCoefficients(surfaces[0].material))return null;
 const camera=frame.camera??{},eye=camera.eye??[6,4,8],target=camera.target??[0,0,0],level=surfaces[0].material.waterLevel??0;
 const inside=clearWaterCamera(frame);
 if(!inside&&eye[1]<=level+.002)return null;
 const forward=vec3Normalize(vec3Sub(target,eye));
 // This receiver projection is valid only for a single flat interface
 // with unchanged normals, an eye in air, and opaque receiver geometry.
 // Do not change the existing underwater or waterline camera passes.
 const flat=!inside&&frame.environment?.rasterRefractionProjection==='planar-snell'&&flatSnellSurface(surfaces[0],level)&&Number.isFinite(surfaces[0].material.waterLevel)&&
  !(frame.environment?.rasterAO&&frame.environment.rasterAO.enabled!==false&&frame.environment.rasterAO.strength!==0)&&
  !(frame.objects??[]).some(o=>o?.visible!==false&&o?.material?.opacity!=null&&o.material.opacity<.999&&o.material.kind!=='water-clear-droplet');
 const steep=Math.abs(forward[1])>=.68;
 if(!inside&&steep&&!flat)return null;
 const fov=(Number.isFinite(camera.fov)?camera.fov:45)*Math.PI/180;
 const expanded=flat&&steep?fov:Math.min(125*Math.PI/180,2*Math.atan(Math.tan(fov/2)*(inside?1.65:1.45)));
 const scale=Math.tan(expanded/2)/Math.tan(fov/2);
 if(scale<1.10&&!flat)return null;
 const inspect=camera.freeInspection===true||frame.environment?.rasterInspectionOptics===true;
 const up=(flat||inspect)&&Math.abs(forward[1])>.98?[0,0,1]:[0,1,0];
 const vp=mat4Multiply(mat4Perspective(expanded,aspect,camera.near??.05,camera.far??400),mat4LookAt(eye,target,up));
 return {camera:{...camera,eye,target,fov:expanded*180/Math.PI},fov:expanded,scale,vp:Array.from(vp),...(flat?{projection:'planar-snell',level}:{})};
}

/** All transformed vertices must be exactly level and all transformed
 * shading normals vertical. Validate geometry, not a feature label. */
function flatSnellSurface(o,level){
 const p=o.mesh?.positions,n=o.mesh?.normals,scale=typeof o.scale==='number'?[o.scale,o.scale,o.scale]:o.scale??[1,1,1];
 if(!Number.isFinite(level)||o.material?.grain!==0||!p?.length||n?.length!==p.length||!Array.isArray(scale)||scale.length!==3||!scale.every(v=>Number.isFinite(v)&&Math.abs(v)>1e-8))return false;
 const m=mat4TRS(o.position??[0,0,0],o.rotation??[0,0,0],scale);
 const sx=1/(scale[0]*scale[0]),sy=1/(scale[1]*scale[1]),sz=1/(scale[2]*scale[2]);
 for(let i=0;i<p.length;i+=3){
  const y=m[1]*p[i]+m[5]*p[i+1]+m[9]*p[i+2]+m[13];
  if(!Number.isFinite(y)||Math.abs(y-level)>1e-5)return false;
  const nx=m[0]*n[i]*sx+m[4]*n[i+1]*sy+m[8]*n[i+2]*sz,ny=m[1]*n[i]*sx+m[5]*n[i+1]*sy+m[9]*n[i+2]*sz,nz=m[2]*n[i]*sx+m[6]*n[i+1]*sy+m[10]*n[i+2]*sz;
  const l=Math.hypot(nx,ny,nz);
  if(!Number.isFinite(l)||l<1e-8||Math.hypot(nx,nz)>l*1e-4)return false;
 }
 return true;
}

/** Experimental P-only direct shadow visibility through a nominal flat
 * water surface. The air map queried at the interface naturally excludes
 * occluders behind that interface. A second clipped map tests the submerged
 * segment along Snell's bent direction. No change to R, absorption or sky. */
export function waterShadowPlan(frame,rad,center){
 const mode=frame.environment?.rasterWaterShadows;
 if(mode!=='air-exit'&&mode!=='split')return null;
 const pools=(frame.objects??[]).filter(o=>o?.visible!==false&&o?.material?.kind==='water-clear-pool');
 if(pools.length!==1||!waterOpticalCoefficients(pools[0].material))return null;
 const level=pools[0].material.waterLevel,sun=vec3Normalize(frame.sun?.direction??[.7,1,.4]);
 if(!Number.isFinite(level)||sun[1]<=.05||!Number.isFinite(rad)||rad<=0)return null;
 const eta=1/1.333,lx=eta*sun[0],lz=eta*sun[2],ly=Math.sqrt(Math.max(0,1-lx*lx-lz*lz));
 const direction=[lx,ly,lz],eye=center.map((v,i)=>v+direction[i]*rad*2.5),up=ly>.98?[0,0,1]:[0,1,0];
 const vp=mat4Multiply(mat4Ortho(-rad,rad,-rad,rad,.1,rad*5),mat4LookAt(eye,center,up));
 return {mode:mode==='split'?2:1,level,direction,vp:Array.from(vp)};
}

/** Explicit camera in one open clear-water medium. Validate against actual
 * upward intersection with the authored displaced surface, not nominal Y
 * alone. Caller authors a watertight basin and avoids solids; the surface
 * mesh's XZ coverage is the conservative admissible footprint. Camera under
 * a solid-cutout hole is not inferred as valid.
 * This intentionally does not auto-trigger when an ordinary camera moves low.
 * Only the interactive viewer explicitly opts into auto-inspection; it resolves
 * the concrete medium before rendering, never in the authored film.
 */
import {mat4TRS,mat4TransformPoint} from './math.js';
import {queryFreeInspectionMedium,queryFreeInspectionContact} from './inspection-medium-cache.js';
/** Numerical, world-scale eye/interface tolerance for an explicitly free camera.
 * Keep the authored split-level contract (.1mm) unchanged. A real air/water
 * gap larger than f32 uncertainty must cross the actual interface, not get
 * treated as an on-surface camera simply because it is close. */
export function freeWaterEyeEpsilon(eye){return Math.max(.000002,Math.max(...eye.map(Math.abs))*.00000096);}
export function clearWaterCamera(frame){
 const camera=frame.camera??{};
 if(camera.medium===undefined||camera.medium===null||camera.medium==='air')return null;
 const auto=camera.medium==='auto-inspection';
 if(!auto&&camera.medium!=='water-clear-pool'&&camera.medium!=='waterline')throw Error('Unknown authored camera medium');
 if(frame.environment?.vacuum){if(auto)return null;throw Error('Water camera and vacuum are incompatible');}
 const pools=(frame.objects??[]).filter(o=>o?.visible!==false&&o?.material?.kind==='water-clear-pool');
 if(pools.length!==1){if(auto)return null;throw Error('Explicit underwater camera needs one clear pool');}
 const pool=pools[0],coefficients=waterOpticalCoefficients(pool.material),level=pool.material.waterLevel;
 if(!coefficients||!Number.isFinite(level)||!pool.mesh){if(auto)return null;throw Error('Underwater camera requires explicit absorption and finite waterLevel');}
 const eye=camera.eye;
 if(!Array.isArray(eye)||eye.length!==3||!eye.every(Number.isFinite))throw Error('Underwater camera requires finite eye');
 const g=pool.mesh,scale=typeof pool.scale==='number'?[pool.scale,pool.scale,pool.scale]:pool.scale??[1,1,1];
 if(!Array.isArray(scale)||scale.length!==3||!scale.every(v=>Number.isFinite(v)&&Math.abs(v)>1e-8))throw Error('Explicit camera pool needs finite nonzero scale');
 const m=mat4TRS(pool.position??[0,0,0],pool.rotation??[0,0,0],scale);
 const p=g.positions,i=g.indices;
 const waterlineTolerance=camera.freeInspection===true?freeWaterEyeEpsilon(eye):.0001;
 let hit=Infinity,normal=null;const atLine=auto||camera.medium==='waterline';
 // Free orbit queries share one exact validated geometry snapshot. Authored
 // cameras keep their prior uncached triangle path, unchanged.
 if(camera.freeInspection===true){
  const q=queryFreeInspectionMedium(frame,pool,eye,waterlineTolerance,atLine);
  hit=q.hit;normal=q.normal;
  if(!Number.isFinite(hit)&&(auto||camera.medium==='water-clear-pool')){
   const w=queryFreeInspectionContact(frame,q.ctx,q.key,eye,waterlineTolerance);
   if(w)return {level,absorption:coefficients,...w};
  }
 }else{
 // Barycentric projection of each real triangle into horizontal XZ. First
 // upward exit, including waves and actual contact-cutout boundary.
 const world=new Float64Array(p.length);
 for(let k=0;k<p.length;k+=3)world.set(mat4TransformPoint(m,p.subarray(k,k+3)),k);
 for(let k=0;k<i.length;k+=3){
  const a=3*i[k],b=3*i[k+1],c=3*i[k+2];
  const ax=world[a],az=world[a+2],bx=world[b]-ax,bz=world[b+2]-az,cx=world[c]-ax,cz=world[c+2]-az,dx=eye[0]-ax,dz=eye[2]-az;
  const det=bx*cz-bz*cx;if(Math.abs(det)<1e-14)continue;
  const u=(dx*cz-dz*cx)/det,v=(bx*dz-bz*dx)/det;if(u< -1e-9||v< -1e-9||u+v>1+1e-9)continue;
  const y=world[a+1]+u*(world[b+1]-world[a+1])+v*(world[c+1]-world[a+1]);
  if((atLine?Math.abs(y-eye[1])<Math.abs(hit-eye[1]):y>eye[1]+(camera.freeInspection===true?waterlineTolerance:.002)&&y<hit)){hit=y;const n=[(world[b+1]-world[a+1])*cz-bz*(world[c+1]-world[a+1]),bz*cx-bx*cz,bx*(world[c+1]-world[a+1])-(world[b+1]-world[a+1])*cx];normal=vec3Normalize(n.map(v=>v*(n[1]<0?-1:1)));}
 }
 }
 if(auto){
  if(!Number.isFinite(hit)||eye[1]>hit+waterlineTolerance)return null;
  return {level,surfaceY:hit,absorption:coefficients,waterline:Math.abs(hit-eye[1])<=waterlineTolerance,normal};
 }
 if(!Number.isFinite(hit)||atLine&&Math.abs(hit-eye[1])>waterlineTolerance)throw Error('Explicit camera must be at/below actual clear pool surface as specified, inside its footprint');
 return {level,surfaceY:hit,absorption:coefficients,waterline:atLine,normal};
}

/** Optional preview-only rough Lambertian bed irradiance, linear reflectance.
 * Caller authors approximate mean reflectance/depth from visible bed materials.
 * Not a replacement for the physical path tracer's real diffuse bounces. */
export function waterBedApproximation(environment={}){
 const b=environment.rasterWaterBedApprox;
 if(!b)return [0,0,0,0];
 if(!Array.isArray(b.albedo)||b.albedo.length!==3||!b.albedo.every(v=>Number.isFinite(v)&&v>=0&&v<=.9)||!Number.isFinite(b.depth)||b.depth<=0)throw Error('Bed approximation requires finite linear RGB in [0,.9] and positive depth');
 return [...b.albedo,b.depth];
}
