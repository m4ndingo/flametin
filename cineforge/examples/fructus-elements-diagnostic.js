// Fixed neutral diagnostic of real scene-generated FRUCTUS object groups.
// These isolated film descriptors are not registered research scenes.
import {createFructusDiagnostic,film as mainFilm} from './research-fructus.js';
import {createHash} from 'node:crypto';
import {plane} from '../src/geometry.js';
import {mat4TRS,mat4TransformPoint} from '../src/math.js';

export const elementTypes=['apple','pear','orange','basket','stall'];
const gray=Object.freeze({color:[.58,.58,.58],roughness:.72,metallic:0,grain:0,kind:'default'});
const floorMaterial={color:[.27,.27,.27],roughness:.85,metallic:0,grain:0,kind:'default'};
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
  const pMin=[Infinity,Infinity,Infinity],pMax=[-Infinity,-Infinity,-Infinity];
  const xyz=[];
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
   const area2=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]);
   // Degenerate triangle warning only; shared poles may have duplicate vertices.
   if(area2<1e-15)degenerateTriangles++;
  }
  triangleCount+=m.indices.length/3;vertexCount+=m.positions.length/3;instanceCount++;
  parts.push({id:o.id??null,part:o.part??null,groupId:o.groupId??null,seed:o.seed??null,min:pMin,max:pMax,triangles:m.indices.length/3});
 }
 if(!instanceCount)throw Error('empty diagnostic');
 return {min,max,triangleCount,vertexCount,instanceCount,degenerateTriangles,geometry_sha256:digest.digest('hex'),parts};
}
function pair(kind){
 const before=createFructusDiagnostic(kind,{baseline:true}),after=createFructusDiagnostic(kind,{baseline:false});
 const a=objectBounds(before),b=objectBounds(after),min=a.min.map((x,i)=>Math.min(x,b.min[i])),max=a.max.map((x,i)=>Math.max(x,b.max[i]));
 const dimension=max.map((x,i)=>x-min[i]),scale=2.65/Math.max(...dimension),origin=[(min[0]+max[0])/2,min[1],(min[2]+max[2])/2];
 if(!Number.isFinite(scale)||scale<=0)throw Error('invalid bounds');
 // Same common normalization on both variants; no individual grounding/filling frame.
 const display=objects=>objects.filter(o=>o.visible!==false).map(o=>({...o,material:gray,
  position:mul(add(o.position??[0,0,0],mul(origin,-1)),scale),scale:mul(typeof o.scale==='number'?[o.scale,o.scale,o.scale]:o.scale??[1,1,1],scale)}));
 const structures={before:a,after:b};
 for(const o of Object.values(structures)){
  o.displayGroundGap=(o.min[1]-min[1])*scale;
  o.sourceExtent=o.max.map((x,i)=>x-o.min[i]);
 }
 const targetHeight=dimension[1]*scale*.48;
 const target=[0,targetHeight,0];
 const camera={eye:[3.7,targetHeight+2.55,5.75],target,fov:27,near:.025,far:40};
 const altCamera={eye:[-2.9,targetHeight+4.4,5.1],target,fov:27,near:.025,far:40};
 const sun={direction:[-.70,.82,.49],color:[1,1,1],intensity:3.1};
 const environment={skyTop:[.26,.26,.26],skyHorizon:[.46,.46,.46],fogColor:[.40,.40,.40],fogDensity:0,ambient:.46,exposure:1};
 const films=[];
 for(const [role,objects] of [['before',before],['after',after]]){
  const scene=[...display(objects),{mesh:floorMesh,material:floorMaterial,castShadow:false,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]}];
  films.push({id:'fructus-'+kind+'-'+role,title:kind+' '+role+' neutral',description:'Original procedurally generated element isolation; shared neutral light and material.',duration:2,fps:24,frame(t){return {objects:scene,camera:t<1?camera:altCamera,sun,environment,time:t,shadowRadius:5}},cues:[]});
 }
 const representative=mainFilm.inventory.find(o=>o.type===kind||o.id===kind);
 return {films,metadata:{kind,representative,sourceBounds:structures,displayScale:scale,displayOrigin:origin,commonCamera:camera,alternateCamera:altCamera,sun,environment,material:gray,floorY:0}};
}
const cache=new Map();
function getPair(kind){if(!cache.has(kind))cache.set(kind,pair(kind));return cache.get(kind);}
export const films=elementTypes.flatMap(kind=>['before','after'].map((role,i)=>({
 id:'fructus-'+kind+'-'+role,title:kind+' '+role+' neutral',
 description:'Original procedurally generated element isolation; shared neutral light and material.',
 duration:2,fps:24,frame(t){return getPair(kind).films[i].frame(t);},cues:[]
})));
export function diagnosticMetadata(kinds=elementTypes){return kinds.map(kind=>getPair(kind).metadata);}
