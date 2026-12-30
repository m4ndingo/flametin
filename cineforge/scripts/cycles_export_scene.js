import {denyVertexColorOffline} from '../src/vertex-color-entry.js';
/** Export actual deterministic scene data for the optional native Blender backend. */
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {mat4TRS} from '../src/math.js';
import {extendedLightingRoute} from '../src/extended-lighting.js';
import {denyFiniteDryOffline} from '../src/finite-dry-route.js';
import {rectLightAdvertised,assertRectLightFilmFrame,denyRectLightOffline,RECT_OFFLINE_UNAVAILABLE} from '../src/rect-light-entry.js';
import {denseBloomRequested} from '../src/bloom-gaussian.js';
import {denyRestrictedExperimentalNative} from '../src/restricted-native-offline.js';
const [id='alta',start='0',count='1',fps='24',modulePath]=process.argv.slice(2);
// An optional local module may export films[] or a default Film/descriptor.
const mod=modulePath?await import(pathToFileURL(resolve(modulePath)).href):await import('../examples/films.js');
const candidates=mod.films??(mod.default?[mod.default]:mod.film?[mod.film]:[]);
const films=candidates.map(f=>typeof f.descriptor==='function'?f.descriptor():f);
const film=films.find(f=>f.id===id);if(!film)throw Error('Unknown film '+id);
if(rectLightAdvertised(film))throw Error(RECT_OFFLINE_UNAVAILABLE);
if(!Number.isInteger(+count)||+count<1||+fps<=0)throw Error('Bad frame count / fps');
const meshes=[],ids=new Map(),frames=[];
function register(mesh){
 if(ids.has(mesh))return ids.get(mesh);
 const i=meshes.length;ids.set(mesh,i);
 const b64=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength).toString('base64');
 meshes.push({positions:b64(mesh.positions),normals:b64(mesh.normals),indices:b64(mesh.indices),count:mesh.indices.length});
 return i;
}
for(let n=0;n<+count;n++){
 const f=denyRectLightOffline(denyFiniteDryOffline(assertRectLightFilmFrame(film,denyVertexColorOffline(film.frame(+start+n/+fps),'Cycles scene export'))),film);
 if(extendedLightingRoute(f)||denseBloomRequested(f.environment))throw Error('Extended lighting/shaft approximation or active Gaussian bloom is unsupported by this legacy offline exporter; use the browser WebGPU R route');
 denyRestrictedExperimentalNative(f,'Cycles');
 const objects=f.objects.filter(o=>o.visible!==false).map(o=>({
   idx:register(o.mesh),model:Array.from(mat4TRS(o.position??[0,0,0],o.rotation??[0,0,0],o.scale??[1,1,1])),
   material:o.material,castShadow:o.castShadow!==false
 }));
 frames.push({objects,camera:f.camera,sun:f.sun,environment:f.environment,time:f.time});
}
process.stdout.write(JSON.stringify({version:1,id,sceneSpace:'Y-up',duration:film.duration,fps:+fps,meshes,frames}));
