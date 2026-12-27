/** Conservative exact snapshot cache for explicit free-inspection media.
 * Array identity/freeze alone is NOT an immutability promise for typed arrays.
 * Keep bounded contexts and compare relevant content byte-for-byte before reuse.
 * No cache used by ordinary authored cameras. No public scene mutation. */
import {mat4TRS,mat4TransformPoint,vec3Normalize} from './math.js';
import {prepareFreePoolBoundaryTopology,contactHoleAtEye,prepareFreePoolOpaqueWitness,freePoolContactWitness} from './inspection-pool-topology.js';
const MAX_CONTEXTS=4,MAX_EYES=160,MAX_CONTACTS=32;
const contexts=new Map();
const counters={contextsBuilt:0,poolReused:0,equivalentFrames:0,poolInvalidations:0,explicitInvalidations:0,evictions:0,verticalQueries:0,verticalHits:0,opaqueBuilds:0,opaqueReused:0,opaqueInvalidations:0,contactQueries:0,contactHits:0,validatedBytes:0,nonCacheable:0};
const same=(a,b)=>Object.is(a,b);
function clone(v){if(v===null||typeof v!=='object')return v;if(Array.isArray(v))return v.map(clone);const o={};for(const k of Object.keys(v))o[k]=clone(v[k]);return o;}
function materialKey(m){
 // Preserve exceptional numbers/undefined/sparse array slots as distinct.
 // Unsupported material getters, prototypes, cycles, or symbols are not
 // an immutable plain scene contract: fall back to the fresh exact query.
 const active=new Set();
 function key(x){
  if(x===null)return 'null';
  const t=typeof x;
  if(t==='undefined')return 'u';
  if(t==='number')return 'n'+(Object.is(x,-0)?'-0':String(x));
  if(t==='string')return 's'+JSON.stringify(x);
  if(t==='boolean')return x?'true':'false';
  if(t!=='object'||active.has(x)||Object.getOwnPropertySymbols(x).length)throw Error('non-plain material');
  const proto=Object.getPrototypeOf(x);
  if(!Array.isArray(x)&&proto!==Object.prototype&&proto!==null)throw Error('non-plain material');
  active.add(x);
  const a=Array.isArray(x)?'array':'object',keys=Object.getOwnPropertyNames(x),v=[];
  // Getter results can vary without a scene mutation, so never cache.
  for(const k of keys){const d=Object.getOwnPropertyDescriptor(x,k);if(!d||!('value'in d))throw Error('dynamic material');v.push(JSON.stringify(k)+':'+key(d.value));}
  active.delete(x);
  return a+(a==='array'?x.length:'')+'{'+v.join(',')+'}';
 }
 try{return key(m);}catch{return null;}
}
function vec(v,d){return Array.from(v??d);}
function transformStamp(o){return [...vec(o?.position,[0,0,0]),...vec(o?.rotation,[0,0,0]),...(typeof o?.scale==='number'?Array(3).fill(o.scale):vec(o?.scale,[1,1,1]))];}
function sameList(a,b){return a.length===b.length&&a.every((v,i)=>same(v,b[i]));}
function bytesSnapshot(a){
 if(!ArrayBuffer.isView(a)||!Number.isFinite(a.byteLength))return null;
 // Concurrently mutable shared memory cannot be certified by a synchronous
 // byte comparison; keep fresh query behavior, never cache such buffers.
 if(typeof SharedArrayBuffer!=='undefined'&&a.buffer instanceof SharedArrayBuffer)return null;
 return {ref:a,type:a.constructor,length:a.length,bytes:new Uint8Array(a.buffer,a.byteOffset,a.byteLength).slice()};
}
function bytesEqual(a,s,allowEquivalent=false){
 if(!s||!ArrayBuffer.isView(a)||(!allowEquivalent&&a!==s.ref)||a.constructor!==s.type||a.length!==s.length||a.byteLength!==s.bytes.byteLength)return false;
 if(typeof SharedArrayBuffer!=='undefined'&&a.buffer instanceof SharedArrayBuffer)return false;
 counters.validatedBytes+=a.byteLength;
 const len=a.byteLength;
 // Exact bit comparison, including signed zero and NaN payload if any.
 // Aligned Uint32 comparisons reduce validation work on mesh buffers.
 let i=0;
 if(a.byteOffset%4===0){
  const words=len>>>2,A=new Uint32Array(a.buffer,a.byteOffset,words),B=new Uint32Array(s.bytes.buffer,0,words);
  for(let k=0;k<words;k++)if(A[k]!==B[k])return false;
  i=words*4;
 }
 const aa=new Uint8Array(a.buffer,a.byteOffset,len),bb=s.bytes;
 for(;i<len;i++)if(aa[i]!==bb[i])return false;
 return true;
}
function poolStamp(pool){
 const material=materialKey(pool.material),p=bytesSnapshot(pool.mesh.positions),i=bytesSnapshot(pool.mesh.indices);
 return material===null||!p||!i?null:{pool,mesh:pool.mesh,materialRef:pool.material,material,transform:transformStamp(pool),visible:pool.visible!==false,p,i};
}
function validPool(s,pool,allowEquivalent=false){
 return !!s&&(allowEquivalent||s.pool===pool&&s.mesh===pool.mesh&&s.materialRef===pool.material)&&s.material===materialKey(pool.material)&&s.visible===(pool.visible!==false)&&
  sameList(s.transform,transformStamp(pool))&&bytesEqual(pool.mesh.positions,s.p,allowEquivalent)&&bytesEqual(pool.mesh.indices,s.i,allowEquivalent);
}
function adoptPool(s,pool){
 s.pool=pool;s.mesh=pool.mesh;s.materialRef=pool.material;s.p.ref=pool.mesh.positions;s.i.ref=pool.mesh.indices;
}
function ownedArray(s){
 // Snapshot-owned bytes, not a live input array that could mutate after a
 // content-equivalent fresh frame was adopted.
 return new s.type(s.bytes.buffer,s.bytes.byteOffset,s.length);
}
function touch(map,key,value,limit){map.delete(key);map.set(key,value);while(map.size>limit)map.delete(map.keys().next().value);}
function eyeKey(eye,eps){return [...eye,eps].map(x=>Object.is(x,-0)?'-0':String(x)).join('|');}
function opaqueRelevant(o){
 return !!o&&o.visible!==false&&o.mesh?.positions?.length&&o.mesh?.indices?.length&&!((o.material?.opacity??1)<.999)&&
 !['water-clear-pool','water-clear-droplet','water','water-surface-parity','orbital-clouds','atmosphere-shell'].includes(o.material?.kind);
}
function opaqueStamp(objects){
 const rows=[],buffers=new Map(),ownedObjects=[];
 for(const o of objects){
  const material=materialKey(o?.material);
  if(material===null)return null;
  const relevant=!!opaqueRelevant(o),r={object:o,mesh:o?.mesh,materialRef:o?.material,material,visible:o?.visible!==false,transform:transformStamp(o),positions:o?.mesh?.positions,indices:o?.mesh?.indices,relevant};
  if(relevant){
   for(const a of [o.mesh.positions,o.mesh.indices])if(!buffers.has(a)){const s=bytesSnapshot(a);if(!s)return null;buffers.set(a,s);}
   r.pSnap=buffers.get(o.mesh.positions);r.iSnap=buffers.get(o.mesh.indices);
   // Exact owned copy of inputs read by opaqueScene. No stale old arrays
   // even if a different equivalent frame is adopted and the former frame
   // is later edited in place. Snapshot storage is shared for instances.
   ownedObjects.push({visible:o.visible,material:{kind:o.material?.kind,opacity:o.material?.opacity},
    position:vec(o.position,[0,0,0]),rotation:vec(o.rotation,[0,0,0]),scale:typeof o.scale==='number'?o.scale:vec(o.scale,[1,1,1]),
    mesh:{positions:ownedArray(r.pSnap),indices:ownedArray(r.iSnap)}});
  }
  rows.push(r);
 }
 return {rows,buffers,ownedFrame:{objects:ownedObjects}};
}
function validOpaque(s,objects){
 if(!s||s.rows.length!==objects.length)return false;
 const seen=new Map();
 const verify=(a,snapshot)=>{
  let verified=seen.get(a);if(verified?.has(snapshot))return true;
  if(!bytesEqual(a,snapshot,true))return false;
  if(!verified){verified=new Set();seen.set(a,verified);}verified.add(snapshot);return true;
 };
 for(let i=0;i<objects.length;i++){
  const o=objects[i],r=s.rows[i];
  if(materialKey(o?.material)!==r.material||r.visible!==(o?.visible!==false)||!sameList(r.transform,transformStamp(o))||r.relevant!==!!opaqueRelevant(o))return false;
  if(r.relevant&&(!verify(o.mesh.positions,r.pSnap)||!verify(o.mesh.indices,r.iSnap)))return false;
 }
 return true;
}
function makeContext(frame,pool){
 const stamp=poolStamp(pool),scale=typeof pool.scale==='number'?Array(3).fill(pool.scale):pool.scale??[1,1,1],p=stamp?ownedArray(stamp.p):pool.mesh.positions,idx=stamp?ownedArray(stamp.i):pool.mesh.indices;
 const M=mat4TRS(pool.position??[0,0,0],pool.rotation??[0,0,0],scale),world=new Float64Array(p.length);
 for(let k=0;k<p.length;k+=3)world.set(mat4TransformPoint(M,p.subarray(k,k+3)),k);
 counters.contextsBuilt++;
 return {time:frame.time,stamp,world,idx,eyes:new Map(),loops:undefined,opaque:null,cacheable:!!stamp};
}
function contextFor(frame,pool){
 const key=frame.objects;
 if(!Array.isArray(key)){counters.nonCacheable++;return makeContext(frame,pool);}
 let ctx=contexts.get(key);
 if(ctx&&same(ctx.time,frame.time)&&validPool(ctx.stamp,pool)){
  counters.poolReused++;contexts.delete(key);contexts.set(key,ctx);return ctx;
 }
 if(ctx){counters.poolInvalidations++;contexts.delete(key);}
 // Some deterministic players rebuild object and mesh arrays at exactly
 // the same paused time. Reuse ONLY when all relevant pool contents match
 // byte-for-byte, not merely time or a hash. Contact proof will separately
 // validate the entire opaque scene before it can reuse an owned witness.
 for(const [oldKey,old] of contexts){
  if(same(old.time,frame.time)&&validPool(old.stamp,pool,true)){
   counters.equivalentFrames++;adoptPool(old.stamp,pool);contexts.delete(oldKey);contexts.set(key,old);return old;
  }
 }
 ctx=makeContext(frame,pool);
 if(!ctx.cacheable){counters.nonCacheable++;return ctx;}
 contexts.set(key,ctx);
 while(contexts.size>MAX_CONTEXTS){contexts.delete(contexts.keys().next().value);counters.evictions++;}
 return ctx;
}
function normalAt(world,idx,k){
 if(k<0)return null;
 const a=3*idx[k],b=3*idx[k+1],c=3*idx[k+2],ax=world[a],az=world[a+2],bx=world[b]-ax,bz=world[b+2]-az,cx=world[c]-ax,cz=world[c+2]-az;
 const n=[(world[b+1]-world[a+1])*cz-bz*(world[c+1]-world[a+1]),bz*cx-bx*cz,bx*(world[c+1]-world[a+1])-(world[b+1]-world[a+1])*cx];
 return vec3Normalize(n.map(v=>v*(n[1]<0?-1:1)));
}
function verticalBoth(world,idx,eye,eps){
 let near=Infinity,up=Infinity,nk=-1,uk=-1;
 for(let k=0;k<idx.length;k+=3){
  const a=3*idx[k],b=3*idx[k+1],c=3*idx[k+2];
  const ax=world[a],az=world[a+2],bx=world[b]-ax,bz=world[b+2]-az,cx=world[c]-ax,cz=world[c+2]-az,dx=eye[0]-ax,dz=eye[2]-az;
  const det=bx*cz-bz*cx;if(Math.abs(det)<1e-14)continue;
  const u=(dx*cz-dz*cx)/det,v=(bx*dz-bz*dx)/det;if(u< -1e-9||v< -1e-9||u+v>1+1e-9)continue;
  const y=world[a+1]+u*(world[b+1]-world[a+1])+v*(world[c+1]-world[a+1]);
  // Exact same comparison, arithmetic and triangle order as the established
  // query; compute both outcomes once (auto/waterline vs explicit submerged).
  if(Math.abs(y-eye[1])<Math.abs(near-eye[1])){near=y;nk=k;}
  if(y>eye[1]+eps&&y<up){up=y;uk=k;}
 }
 return {near,nearNormal:normalAt(world,idx,nk),up,upNormal:normalAt(world,idx,uk)};
}
export function queryFreeInspectionMedium(frame,pool,eye,eps,atLine){
 const ctx=contextFor(frame,pool),key=eyeKey(eye,eps);
 let q=ctx.eyes.get(key);
 if(q){counters.verticalHits++;touch(ctx.eyes,key,q,MAX_EYES);}
 else{q=verticalBoth(ctx.world,ctx.idx,eye,eps);counters.verticalQueries++;touch(ctx.eyes,key,q,MAX_EYES);}
 const hit=atLine?q.near:q.up,normal=atLine?q.nearNormal:q.upNormal;
 return {ctx,key,hit,normal:normal?Array.from(normal):null};
}
export function queryFreeInspectionContact(frame,ctx,key,eye,eps){
 if(ctx.loops===undefined)ctx.loops=prepareFreePoolBoundaryTopology(ctx.world,ctx.idx);
 // Cheap rejected shore/above/no-hole cases depend only on actual pool
 // topology; do not touch unrelated opaque geometry snapshots.
 if(!contactHoleAtEye(ctx.world,ctx.loops,eye,eps))return null;
 let opaque=ctx.opaque;
 if(opaque&&validOpaque(opaque.stamp,frame.objects)){counters.opaqueReused++;}
 else{
  if(opaque)counters.opaqueInvalidations++;
  const stamp=opaqueStamp(frame.objects??[]),rayOpaque=prepareFreePoolOpaqueWitness(stamp?.ownedFrame??frame);
  opaque={stamp,rayOpaque,contacts:new Map()};ctx.opaque=stamp?opaque:null;counters.opaqueBuilds++;
 }
 if(opaque.contacts.has(key)){
  counters.contactHits++;const q=opaque.contacts.get(key);touch(opaque.contacts,key,q,MAX_CONTACTS);return clone(q);
 }
 counters.contactQueries++;
 const q=freePoolContactWitness(frame,ctx.world,ctx.idx,eye,eps,{loops:ctx.loops,rayOpaque:opaque.rayOpaque});
 if(opaque.stamp)touch(opaque.contacts,key,clone(q),MAX_CONTACTS);
 return q;
}
/** For explicit document/project mutation events; validation still protects
 * in-place changes when integration forgets to call invalidation. */
export function invalidateInspectionMedium(frameOrObjects){
 if(frameOrObjects===undefined){contexts.clear();counters.explicitInvalidations++;return;}
 const key=Array.isArray(frameOrObjects)?frameOrObjects:frameOrObjects?.objects;
 // An equivalent fresh frame may have adopted the context from an older
 // object-array identity. If the requested identity is no longer retained,
 // conservatively clear all bounded contexts instead of missing an alias.
 if(key&&contexts.has(key))contexts.delete(key);else contexts.clear();
 counters.explicitInvalidations++;
}
export function inspectionMediumCacheStats(){return {...counters,retainedContexts:contexts.size};}
