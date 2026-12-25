// CLI-only source mesh evaluation. A neutral same-view render is evidence of
// visible shape, not independent proof of realism or simulation.
import {createHash} from 'node:crypto';
import {plane} from '../src/geometry.js';
import {mat4TRS,mat4TransformPoint} from '../src/math.js';
const gray=Object.freeze({color:[.58,.58,.58],roughness:.72,metallic:0,grain:0,kind:'default'});
const grayFloor={color:[.27,.27,.27],roughness:.85,metallic:0,grain:0,kind:'default'};
const floorMesh=plane(18,18,1,1);
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const mul=(a,s)=>a.map(x=>x*s);
function objectBounds(objects){
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 let triangleCount=0,instanceCount=0,vertexCount=0,degenerateTriangles=0;
 const parts=[],digest=createHash('sha256');
 for(const o of objects){
  if(o.visible===false)continue;
  const m=o.mesh;
  if(!m||m.positions.length%3||m.indices.length%3||m.normals.length!==m.positions.length)throw Error('invalid generated mesh');
  const trs=mat4TRS(o.position??[0,0,0],o.rotation??[0,0,0],o.scale??[1,1,1]);
  digest.update(JSON.stringify([o.id??null,o.part??null]));
  for(const a of [trs,m.positions,m.normals,m.indices])digest.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength));
  const pMin=[Infinity,Infinity,Infinity],pMax=[-Infinity,-Infinity,-Infinity],xyz=[];
  for(let i=0;i<m.positions.length;i+=3){
   const p=mat4TransformPoint(trs,[m.positions[i],m.positions[i+1],m.positions[i+2]]);
   if(!p.every(Number.isFinite)||!Array.from(m.normals.subarray(i,i+3)).every(Number.isFinite))throw Error('non-finite mesh');
   xyz.push(p);
   for(let j=0;j<3;j++){min[j]=Math.min(min[j],p[j]);max[j]=Math.max(max[j],p[j]);pMin[j]=Math.min(pMin[j],p[j]);pMax[j]=Math.max(pMax[j],p[j]);}
  }
  for(let i=0;i<m.indices.length;i+=3){
   const a=xyz[m.indices[i]],b=xyz[m.indices[i+1]],c=xyz[m.indices[i+2]];
   if(!a||!b||!c)throw Error('index out of range');
   const u=b.map((x,j)=>x-a[j]),v=c.map((x,j)=>x-a[j]);
   if(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])<1e-15)degenerateTriangles++;
  }
  triangleCount+=m.indices.length/3;vertexCount+=m.positions.length/3;instanceCount++;
  parts.push({id:o.id??null,part:o.part??null,groupId:o.groupId??null,min:pMin,max:pMax,triangles:m.indices.length/3});
 }
 if(!instanceCount)throw Error('empty diagnostic');
 return {min,max,triangleCount,vertexCount,instanceCount,degenerateTriangles,geometry_sha256:digest.digest('hex'),parts};
}

/** getObjects(kind,role) must return the actual representative scene Object[],
 * never rebuilt lookalikes. getOrigin strips an optional representative-level
 * world translation for a fair local pose but never rotates or rescales either
 * variant individually; original scene bounds and digests are retained.
 */
export function createNeutralStudy({prefix,kinds,getObjects,getRepresentative=()=>null,getOrigin=()=>[0,0,0],getView=()=>({})}){
 const cache=new Map();
 function pair(kind){
  const before=getObjects(kind,'before'),after=getObjects(kind,'after');
  const sceneBounds={before:objectBounds(before),after:objectBounds(after)};
  const representatives={before:getRepresentative(kind,'before'),after:getRepresentative(kind,'after')};
  const removedOrigin={before:getOrigin(kind,'before'),after:getOrigin(kind,'after')};
  for(const p of Object.values(removedOrigin))if(!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite))throw Error('invalid removed origin');
  const local=(objects,role)=>objects.map(o=>({...o,position:add(o.position??[0,0,0],mul(removedOrigin[role],-1))}));
  const candidates={before:local(before,'before'),after:local(after,'after')};
  const a=objectBounds(candidates.before),b=objectBounds(candidates.after),min=a.min.map((x,i)=>Math.min(x,b.min[i])),max=a.max.map((x,i)=>Math.max(x,b.max[i]));
  const dimension=max.map((x,i)=>x-min[i]),scale=2.65/Math.max(...dimension),origin=[(min[0]+max[0])/2,min[1],(min[2]+max[2])/2];
  if(!Number.isFinite(scale)||scale<=0)throw Error('invalid bounds');
  const display=objects=>objects.filter(o=>o.visible!==false).map(o=>({...o,material:gray,
   position:mul(add(o.position??[0,0,0],mul(origin,-1)),scale),scale:mul(typeof o.scale==='number'?[o.scale,o.scale,o.scale]:o.scale??[1,1,1],scale)}));
  const structures={before:a,after:b};
  for(const o of Object.values(structures)){
   o.displayGroundGap=(o.min[1]-min[1])*scale;o.sourceExtent=o.max.map((x,i)=>x-o.min[i]);
  }
  const targetHeight=dimension[1]*scale*.48,target=[0,targetHeight,0];
  const options=getView(kind,{min,max,origin,scale,dimension,targetHeight})??{};
  const camera=options.camera??{eye:[3.7,targetHeight+2.55,5.75],target,fov:27,near:.025,far:40};
  const altCamera=options.alternateCamera??{eye:[-2.9,targetHeight+4.4,5.1],target,fov:27,near:.025,far:40};
  const sun={direction:[-.70,.82,.49],color:[1,1,1],intensity:3.1};
  const environment={skyTop:[.26,.26,.26],skyHorizon:[.46,.46,.46],fogColor:[.40,.40,.40],fogDensity:0,ambient:.46,exposure:1};
  const films=[];
  // Ground applies only to stand-alone specimens. Surface studies keep entire
  // actual mesh and can use a documented shared crop camera.
  const floor=options.ground===false?[]:[{mesh:floorMesh,material:grayFloor,castShadow:false,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]}];
  for(const [role,objects] of Object.entries(candidates)){
   const scene=[...display(objects),...floor];
   films.push({id:prefix+'-'+kind+'-'+role,title:kind+' '+role+' neutral',description:'Original procedurally generated element isolation; shared neutral light and material.',duration:2,fps:24,frame(t){return {objects:scene,camera:t<1?camera:altCamera,sun,environment,time:t,shadowRadius:5}},cues:[]});
  }
  return {films,metadata:{kind,representatives,sceneBounds,removedRepresentativeTranslation:removedOrigin,sourceBounds:structures,displayScale:scale,displayOrigin:origin,commonCamera:camera,alternateCamera:altCamera,sun,environment,material:gray,floorY:options.ground===false?null:0,viewNotes:options.notes??null}};
 }
 function getPair(kind){if(!cache.has(kind))cache.set(kind,pair(kind));return cache.get(kind);}
 const films=kinds.flatMap(kind=>['before','after'].map((role,i)=>({
  id:prefix+'-'+kind+'-'+role,title:kind+' '+role+' neutral',description:'Neutral mesh evaluation: same camera/gray/light and shared normalization.',
  duration:2,fps:24,frame(t){return getPair(kind).films[i].frame(t);},cues:[]
 })));
 return {films,diagnosticMetadata:(selected=kinds)=>selected.map(kind=>getPair(kind).metadata)};
}
