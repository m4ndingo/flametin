import {denyVertexColorOffline} from '../src/vertex-color-entry.js';
import {createProjectCatalog} from '../src/project-catalog.js';
import {rasterPointLights,rasterLightBeamProgramSources} from '../src/renderer.js';
import {rasterBeamUniforms,rasterBeamPreviewFrame} from '../src/raster-light-beams.js';
import {extendedLightingRoute} from '../src/extended-lighting.js';
import {denyFiniteDryOffline} from '../src/finite-dry-route.js';
import {rectLightAdvertised,assertRectLightFilmFrame,denyRectLightOffline,RECT_OFFLINE_UNAVAILABLE} from '../src/rect-light-entry.js';
import {denseBloomRequested} from '../src/bloom-gaussian.js';
import {denyRestrictedExperimentalNative} from '../src/restricted-native-offline.js';
import {cloudUniforms} from '../src/clouds.js';
import {vacuumUniforms} from '../src/vacuum.js';
import {planarReflectionForFrame} from '../src/planar-reflection.js';
import {waterRefractionCamera} from '../src/water-optics.js';
import {causticUniforms} from '../src/caustics.js';
import {bloomUniforms} from '../src/bloom.js';
import {toneMapUniforms} from '../src/tone-map.js';
import {readFileSync} from 'node:fs';
import {importProjectParameters,parameterizedFilm} from '../src/project-parameters.js';
import {mat4Multiply,mat4TRS,mat4LookAt,mat4Perspective,mat4Ortho} from '../src/math.js';
const argv=process.argv.slice(2), parameterIndex=argv.indexOf('--parameters');
let parameters=null;
if(parameterIndex!==-1){
 const source=argv[parameterIndex+1];
 if(!source || argv.indexOf('--parameters',parameterIndex+1)!==-1)throw Error('Expected one --parameters JSON file or inline object');
 parameters=source.trimStart().startsWith('{')?source:readFileSync(source,'utf8');
 argv.splice(parameterIndex,2);
}
const moduleIndex=argv.indexOf('--module'),catalog=createProjectCatalog();
if(moduleIndex!==-1){
 const moduleName=argv[moduleIndex+1];
 if(!moduleName||argv.indexOf('--module',moduleIndex+1)!==-1)throw Error('Expected one --module filename.js');
 await catalog.loadModule(moduleName);argv.splice(moduleIndex,2);
}
const [id='alta',start='0',count='1',fps='24',aspect='1.7777778']=argv;
let film=catalog.find(id);if(!film)throw Error('Unknown film');
if(rectLightAdvertised(film))throw Error(RECT_OFFLINE_UNAVAILABLE);
const authored=film;film={...authored,frame:t=>denyRectLightOffline(assertRectLightFilmFrame(authored,denyVertexColorOffline(authored.frame(t),'native raster authored frame')),authored)};
if(parameters!==null)film=parameterizedFilm(film,importProjectParameters(parameters,id));
const sub=(a,b)=>a.map((v,i)=>v-b[i]), add=(a,b)=>a.map((v,i)=>v+b[i]),mul=(a,s)=>a.map(v=>v*s);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>mul(a,1/Math.hypot(...a));
const meshes=[],ids=new Map(),frames=[];let beamShaders=null;
function register(mesh){
 if(ids.has(mesh))return ids.get(mesh);
 const i=meshes.length;ids.set(mesh,i);
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(let k=0;k<mesh.positions.length;k++) {let d=k%3;min[d]=Math.min(min[d],mesh.positions[k]);max[d]=Math.max(max[d],mesh.positions[k]);}
 const b64=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength).toString('base64');
 meshes.push({positions:b64(mesh.positions),normals:b64(mesh.normals),indices:b64(mesh.indices),...((mesh.surfacePhase??mesh.growth)?{surfacePhase:b64(mesh.surfacePhase??mesh.growth)}:{}),count:mesh.indices.length,min,max});
 return i;
}
for(let n=0;n<+count;n++){
 const authoredFrame=denyRectLightOffline(denyFiniteDryOffline(assertRectLightFilmFrame(film,denyVertexColorOffline(film.frame(+start+n/+fps),'native raster export'))),film);
 // The native P bridge uses precisely the browser's sanitized beam pack and
 // P-only fallback filtering. Do not remove any authored fallback from R.
 const rasterBeam=rasterBeamUniforms(authoredFrame),f=rasterBeamPreviewFrame(authoredFrame,rasterBeam);
 if(rasterBeam&&!beamShaders){const {FRAGMENT,SKY_FRAG}=rasterLightBeamProgramSources();beamShaders={FRAGMENT,SKY_FRAG};}
 if(extendedLightingRoute(f))throw Error('Extended lighting/shaft approximation: legacy native P exporter cannot render this route; use browser WebGL2 preview');
 if(denseBloomRequested(f.environment))throw Error('Active Gaussian bloom: legacy native P exporter is not this route; use browser WebGPU R or approximate WebGL2 preview');
 denyRestrictedExperimentalNative(f,'P');
 const camera=f.camera,eye=camera.eye,target=camera.target,light=norm(f.sun.direction);
 const forward=norm(sub(target,eye)),upRef=Math.abs(forward[1])>.98?[0,0,1]:[0,1,0],right=norm(cross(forward,upRef)),up=norm(cross(right,forward));
 const fov=camera.fov*Math.PI/180,vp=mat4Multiply(mat4Perspective(fov,+aspect,camera.near??.05,camera.far??400),mat4LookAt(eye,target,upRef));
 let rad=8;const center=f.shadowTarget??target;
 const objects=f.objects.filter(o=>o.visible!==false).map(o=>{
 const idx=register(o.mesh),m=meshes[idx],pos=o.position??[0,0,0],scale=typeof o.scale==='number'?[o.scale,o.scale,o.scale]:o.scale??[1,1,1];
 if(o.castShadow!==false){const half=Math.hypot(...m.min.map((x,i)=>Math.max(Math.abs(x),Math.abs(m.max[i]))*Math.abs(scale[i])));rad=Math.max(rad,Math.hypot(...sub(pos,center))+half);}
 return {idx,model:Array.from(mat4TRS(pos,o.rotation??[0,0,0],scale)),material:o.material,castShadow:o.castShadow!==false};
 });
 rad=f.shadowRadius??Math.min(150,rad*1.04);
 const lightEye=add(center,mul(light,rad*2.5)),lightUp=Math.abs(light[1])>.98?[0,0,1]:[0,1,0];
 const lightVP=mat4Multiply(mat4Ortho(-rad,rad,-rad,rad,.1,rad*5),mat4LookAt(lightEye,center,lightUp));
 const refraction=waterRefractionCamera(f,+aspect);
 if(refraction)refraction.cameraMVP=objects.map(o=>Array.from(mat4Multiply(refraction.vp,o.model)));
 frames.push({objects,camera,refraction,reflection:planarReflectionForFrame(f,+aspect),sun:f.sun,shadowRadius:rad,lights:rasterPointLights(f.lights),environment:f.environment,causticUniforms:causticUniforms(f.environment,f.time),cloudUniforms:cloudUniforms(f.environment,f.time),vacuumUniforms:vacuumUniforms(f.environment,f.sun),toneMapUniforms:toneMapUniforms(f.environment),bloomUniforms:bloomUniforms(f.environment),time:f.time,forward,right,up,light,fov,aspect:+aspect,...(rasterBeam?{rasterBeam}:{}),vp:Array.from(vp),lightVP:Array.from(lightVP),cameraMVP:objects.map(o=>Array.from(mat4Multiply(vp,o.model))),shadowMVP:objects.map(o=>Array.from(mat4Multiply(lightVP,o.model)))});
}
process.stdout.write(JSON.stringify({id,meshes,frames,...(beamShaders?{beamShaders}:{})}));
