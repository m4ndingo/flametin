import {film as current} from './research-grua-pavement-active.js';
/** The cloud-enabled physical sky shows full radiance on camera rays, but
 * uses environment.ambient*1.45 for reflected/indirect sky rays. The original
 * ambient=.38 therefore dims the same environment to .551 on diffuse and
 * glossy paths. Calibrate strength to unity, not add a visible fill light.
 * This is a scene-level correction; the shared engine/tone mapper is unchanged. */
export const MATCH_SKY_INDIRECT=1/1.45;
export const isConcreteWall=o=>o.groupId==='seawall'&&o.material.kind==='masonry';
export function calibrateWallAlbedo(f){return {...f,objects:f.objects.map(o=>{
 if(!isConcreteWall(o))return o;
 // Typical medium-grey dressed concrete; artistic estimated diffuse rather
 // than reading photograph pixel values. Keep dark runoff/tide growth separate.
 const c=o.material.color,mean=c.reduce((a,b)=>a+b,0)/3,tone=Math.min(.57,Math.max(.49,mean+.20));
 return {...o,material:{...o.material,color:c.map(v=>tone+(v-mean)*.6)}};
})};}
export function matchEnvironmentRadiance(f){return{...f,environment:{...f.environment,ambient:MATCH_SKY_INDIRECT}};}
const variant=(id,title,transform)=>({...current,id,title,description:'Subprueba aislada del muro en contraluz: reflectancia difusa del cemento y/o intensidad indirecta del cielo. No se altera exposición, geometría, sol, cámara ni se añaden luces.',frame:t=>transform(current.frame(t))});
export const films=[variant('grua-wall-albedo','GRÚA · Reflectancia del muro',calibrateWallAlbedo),variant('grua-sky-fill','GRÚA · Cielo indirecto a radiancia visible',matchEnvironmentRadiance),variant('grua-wall-fill','GRÚA · Cemento y cielo indirecto calibrados',f=>matchEnvironmentRadiance(calibrateWallAlbedo(f)))];
export const film=films[2];
export default film;
