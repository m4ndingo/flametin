/** Bounded nearest-interface receiver atlas research. All actual opaque geometry
 * plus clear-pool interface triangles in a conservative near domain; no object-ID
 * selection. Exact only within origin guard + total-path/per-medium distance.
 * Handles immutable mesh/transform signatures generically: static partitions
 * cached separately from dynamic changed signatures across temporal frames.
 */
import {buildGpuScene} from './gpu-scene.js';
import {mat4TRS} from './math.js';
// Keep identity and partitions local to a single renderer/cache lifetime.
// Dropping the builder releases strong references to the last atlas and BVHs.
export function createInspectionReceiverAtlasBuilder({underReach=.28}={}){
 if(!Number.isFinite(underReach)||underReach<=0||underReach>.85)throw RangeError("inspection receiver reach");
const meshBounds=new WeakMap(),meshIds=new WeakMap(),clipCache=new WeakMap();let nextID=1,last=null,previousSignatures=new Set(),staticCache=null;
function bounds(m){
 let b=meshBounds.get(m);if(b)return b;
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<m.positions.length;i++){const j=i%3,x=m.positions[i];lo[j]=Math.min(lo[j],x);hi[j]=Math.max(hi[j],x);}
 b={lo,hi};meshBounds.set(m,b);return b;
}
function transform(o){return mat4TRS(o.position??[0,0,0],o.rotation??[0,0,0],typeof o.scale==='number'?Array(3).fill(o.scale):(o.scale??[1,1,1]));}
function worldBounds(o){const M=transform(o),{lo,hi}=bounds(o.mesh);let l=[Infinity,Infinity,Infinity],h=[-Infinity,-Infinity,-Infinity];
 for(let n=0;n<8;n++){const q=[0,1,2].map(j=>(n&(1<<j))?hi[j]:lo[j]);for(let k=0;k<3;k++){let x=M[k]*q[0]+M[k+4]*q[1]+M[k+8]*q[2]+M[k+12];l[k]=Math.min(l[k],x);h[k]=Math.max(h[k],x);}}return {lo:l,hi:h};}
function signature(o){if(!meshIds.has(o.mesh))meshIds.set(o.mesh,nextID++);return JSON.stringify([meshIds.get(o.mesh),o.position,o.rotation,o.scale,o.material]);}
function clippedObject(o,domain){const {lo,hi}=domain,k=JSON.stringify([o.position,o.rotation,o.scale,lo,hi]),m=o.mesh;let cached=clipCache.get(m);
 if(cached?.key===k)return {...o,mesh:cached.mesh};
 const M=transform(o),p=m.positions,wp=new Float32Array(p.length),idx=[];
 for(let i=0;i<p.length;i+=3)for(let j=0;j<3;j++)wp[i+j]=M[j]*p[i]+M[j+4]*p[i+1]+M[j+8]*p[i+2]+M[j+12];
 for(let i=0;i<m.indices.length;i+=3){let a=m.indices[i]*3,b=m.indices[i+1]*3,c=m.indices[i+2]*3;if(lo.some((v,j)=>Math.max(wp[a+j],wp[b+j],wp[c+j])<v-1e-5||Math.min(wp[a+j],wp[b+j],wp[c+j])>hi[j]+1e-5))continue;idx.push(m.indices[i],m.indices[i+1],m.indices[i+2]);}
 const mesh={...m,indices:new m.indices.constructor(idx)};clipCache.set(m,{key:k,mesh});return {...o,mesh};}
function partition(frame,objects,domain){const clipped=objects.map(o=>clippedObject(o,domain)).filter(o=>o.mesh.indices.length);return clipped.length?buildGpuScene({...frame,objects:clipped},{leafSize:8}):null;}
/** Combine cached independent BVHs into one virtual tree, preserving adjacent
 * child indices, packed leaf order and material indices. Shader calls one trace. */
function packPartitions(parts,width,maxTexSize){const list=parts.filter(Boolean);if(!list.length)return null;
 const nr=list.length===2?1:0,nodeCount=nr+list.reduce((n,p)=>n+p.nodeCount,0),triangleCount=list.reduce((n,p)=>n+p.triangleCount,0),nMat=list.reduce((n,p)=>n+p.materials.length/4,0);
 const triOffset=nodeCount*2,matOffset=triOffset+triangleCount*6,total=matOffset+nMat,height=Math.ceil(total/width);
 if(height>maxTexSize)return null;
 let nodeBases=list.length===1?[0]:[1,2],extraBase=nr?3:1;
 const data=new Float32Array(width*height*4);let triBase=0,matBase=0;
 for(let k=0;k<list.length;k++){
  const s=list[k],nodes=new Float32Array(s.nodes),u=new Uint32Array(s.nodes),base=extraBase;
  const remap=i=>i===0?nodeBases[k]:base+i-1;
  for(let n=0;n<s.nodeCount;n++){const dst=remap(n)*8,src=n*8;data.set(nodes.subarray(src,src+8),dst);const count=u[src+7];data[dst+3]=count?u[src+3]+triBase:remap(u[src+3]);data[dst+7]=count;}
  const dst=(triOffset+triBase*6)*4;data.set(s.triangles,dst);for(let n=0;n<s.triangleCount;n++)data[dst+n*24+3]+=matBase/2;
  data.set(s.materials,(matOffset+matBase)*4);
  extraBase+=s.nodeCount-1;triBase+=s.triangleCount;matBase+=s.materials.length/4;
 }
 if(nr){for(let j=0;j<3;j++){data[j]=Math.min(data[8+j],data[16+j]);data[4+j]=Math.max(data[12+j],data[20+j]);}data[3]=1;data[7]=0;}
 return {data,width,height,triOffset,matOffset,triangleCount,nodeCount};
}
return function makeInspectionReceiverAtlas(frame,maxTexSize=4096){
 const focus=frame.camera.target.map(v=>Math.round(v*2)/2),radius=1.25,reach=.85;
 const surfaces=frame.objects.filter(o=>o.material?.kind==='water-clear-pool').map(worldBounds);if(!surfaces.length)return null;
 // A secondary underwater segment is bounded to underReach. Therefore all
 // opaque hits along it lie no farther below the actual interface min than
 // underReach, with a conservative 1cm round-down. Air rays can have negative
 // world y while still remaining on the air side of the displaced interface.
 const surfaceMin=Math.min(...surfaces.map(b=>b.lo[1]));
 const lo=focus.map(v=>v-radius-reach),hi=focus.map(v=>v+radius+reach);lo[1]=Math.max(lo[1],Math.floor((surfaceMin-underReach-.001)*10)/10);
 const domain={lo,hi};
 const objects=frame.objects.filter(o=>o?.visible!==false&&o?.mesh&&o.material?.opacity!==0&&((o.material?.opacity??1)>=.999)&&!['water-clear-droplet','atmosphere-shell','orbital-clouds'].includes(o.material?.kind)).filter(o=>{const b=worldBounds(o);return !lo.some((v,j)=>b.hi[j]<v||b.lo[j]>hi[j]);});
 const signatures=objects.map(signature),current=new Set(signatures),domainKey=JSON.stringify([focus,lo,hi,maxTexSize]);
 const key=JSON.stringify([domainKey,signatures]);if(last?.key===key)return last.value;
 const stat=[],dyn=[],statKeys=[];for(let i=0;i<objects.length;i++){if(previousSignatures.has(signatures[i])){stat.push(objects[i]);statKeys.push(signatures[i]);}else dyn.push(objects[i]);}
 const statKey=JSON.stringify([domainKey,statKeys]);let staticReused=staticCache?.key===statKey;
 const staticPart=staticReused?staticCache.value:partition(frame,stat,domain);if(!staticReused)staticCache={key:statKey,value:staticPart};
 const dynamicPart=partition(frame,dyn,domain);previousSignatures=current;
 const packed=packPartitions([staticPart,dynamicPart],Math.min(1024,maxTexSize),maxTexSize);if(!packed)return null;
 const value={...packed,focus,radius,reach,underReach,surfaceMin,staticReused,staticTriangles:staticPart?.triangleCount??0,dynamicTriangles:dynamicPart?.triangleCount??0};
 last={key,value};return value;
};
}
// Standalone native proof can use this convenience builder. The live renderer
// uses its own instance, never sharing scene/size history across contexts.
export const makeInspectionReceiverAtlas=createInspectionReceiverAtlasBuilder();
