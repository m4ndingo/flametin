/** Internal dedicated-worker transport for authored Frame data. It copies every
 * transferred ArrayBuffer; authored caches are never detached. Standard meshes
 * have a one-frame, byte-compared delta cache, preserving identity for GPU
 * uploads. Unusual/shared meshes travel as an exact full graph instead. */
const plainMeshKeys=new Set(['positions','normals','indices','surfacePhase','growth']);
const typedPrototypes=new Map([Float32Array,Float64Array,Uint32Array,Uint16Array,Uint8Array,Int32Array,Int16Array,Int8Array,Uint8ClampedArray].map(T=>[T.name,T.prototype]));
// Use intrinsic typed-array getters. Authored own length/buffer getters
// must not run or spoof the element count before extras are rejected.
const typedArrayPrototype=Object.getPrototypeOf(Float32Array.prototype);
const viewLength=Object.getOwnPropertyDescriptor(typedArrayPrototype,'length').get;
const viewBuffer=Object.getOwnPropertyDescriptor(typedArrayPrototype,'buffer').get;
const viewKind=Object.getOwnPropertyDescriptor(typedArrayPrototype,Symbol.toStringTag).get;
const fail=message=>{throw new TypeError('Transporte de fotograma: '+message);};
const ownData=o=>{
 const ds=Object.getOwnPropertyDescriptors(o),keys=Reflect.ownKeys(ds);
 if(keys.some(k=>typeof k!=='string'||k==='__proto__'||!ds[k].enumerable||!Object.hasOwn(ds[k],'value')))fail('solo datos propios enumerables, sin accesores ni símbolos');
 return keys.map(k=>[k,ds[k].value]);
};
const isBuffer=o=>o instanceof ArrayBuffer&&Object.getPrototypeOf(o)===ArrayBuffer.prototype;
function checkBuffer(o){
 if(!isBuffer(o)||Reflect.ownKeys(o).length||o.resizable===true)fail('buffer compartido, extensible o no estándar');
}
function visitArrayData(x,visit){
 if(Object.getPrototypeOf(x)!==Array.prototype||x.length>1000000||Reflect.ownKeys(x).length!==x.length+1)fail('array disperso o no estándar');
 for(let i=0;i<x.length;i++){const d=Object.getOwnPropertyDescriptor(x,String(i));if(!d||!d.enumerable||!Object.hasOwn(d,'value'))fail('array con accesores o huecos');visit(d.value);}
}
function standardMesh(x){
 if(!x||Object.getPrototypeOf(x)!==Object.prototype)return false;
 const ds=Object.getOwnPropertyDescriptors(x),keys=Reflect.ownKeys(ds);
 if(!['positions','normals','indices'].every(k=>Object.hasOwn(ds,k)))return false;
 return keys.every(k=>typeof k==='string'&&plainMeshKeys.has(k)&&ds[k].enumerable&&Object.hasOwn(ds[k],'value')&&
 Object.getPrototypeOf(ds[k].value??{})===(k==='indices'?Uint32Array.prototype:Float32Array.prototype));
}
function byteEqual(a,b){
 if(a.byteLength!==b.byteLength)return false;
 const T=a.byteLength%4===0?Uint32Array:Uint8Array,x=new T(a),y=new T(b);
 for(let i=0;i<x.length;i++)if(x[i]!==y[i])return false;
 return true;
}
function sameMesh(a,b){
 const k=Object.keys(a),other=Object.keys(b);
 if(k.length!==other.length||k.some((x,i)=>x!==other[i]))return false;
 for(let i=0;i<k.length;i++){
  const x=a[k[i]],y=b[k[i]];
  if(Object.getPrototypeOf(x)!==Object.getPrototypeOf(y)||x.length!==y.length||x.byteOffset!==y.byteOffset||x.buffer.byteLength!==y.buffer.byteLength)return false;
  for(let j=0;j<i;j++)if((x===a[k[j]])!==(y===b[k[j]])||(x.buffer===a[k[j]].buffer)!==(y.buffer===b[k[j]].buffer))return false;
  if(!k.slice(0,i).some(z=>a[z].buffer===x.buffer)&&!byteEqual(x.buffer,y.buffer))return false;
 }
 return true;
}
function graphBuffers(root){
 const seen=new WeakSet(),buffers=new Set();
 const walk=x=>{
  if(!x||typeof x!=='object'||seen.has(x))return;
  seen.add(x);
  if(ArrayBuffer.isView(x)){buffers.add(x.buffer);return;}
  if(isBuffer(x)){buffers.add(x);return;}
  for(const v of Object.values(x))walk(v);
 };
 walk(root);return [...buffers];
}
/** The sender caches only isolated standard mesh data in the immediately
 * preceding response. Every reuse includes exact byte equality, not a hash or
 * the assumption that an object is immutable. */
export function createFrameTransportSender({maxCacheBytes=64*1024*1024,guardWorkerViews=false}={}){
 let previous=new Map(),sequence=0;
 // An isolated known-module worker may lock the *shape* of the standard
 // numeric views after full first validation. This is not a buffer freeze:
 // numeric writes continue to work and delta comparison still checks bytes.
 // It avoids costly millions-of-index enumeration on every static pose.
 // Generic sender callers do not mutate authored objects.
 const guardedViews=new WeakSet();
 function pack(raw){
  const candidates=new Set();
  const rootObjects=Object.getOwnPropertyDescriptor(raw??{},'objects');
  if(!rootObjects||!rootObjects.enumerable||!Object.hasOwn(rootObjects,'value')||!Array.isArray(rootObjects.value))fail('objects ausente o no transportable');
  visitArrayData(rootObjects.value,o=>{const d=Object.getOwnPropertyDescriptor(o??{},'mesh');if(!d||!d.enumerable||!Object.hasOwn(d,'value'))fail('malla sin datos propios');if(standardMesh(d.value))candidates.add(d.value);});
  const seen=new WeakSet(),owners=new WeakMap(),conflicts=new Set(),bufferSet=new Set();
  const claim=(x,owner)=>{
   if(owners.has(x)&&owners.get(x)!==owner){if(owner)conflicts.add(owner);const other=owners.get(x);if(other)conflicts.add(other);}
   else owners.set(x,owner);
  };
  function scan(x,owner=null){
   if(x===null||x===undefined||['string','number','boolean','bigint'].includes(typeof x))return;
   if(typeof x!=='object')fail('función o dato no transportable');
   if(candidates.has(x))owner=x;
   if(ArrayBuffer.isView(x)){
    if(typedPrototypes.get(viewKind.call(x))!==Object.getPrototypeOf(x))fail('vista tipada no estándar');
    const buffer=viewBuffer.call(x);claim(x,owner);claim(buffer,owner);
    if(seen.has(x))return;seen.add(x);
    checkBuffer(buffer);
    // Enumerate once per view, before structured cloning can erase own extras.
    const length=viewLength.call(x);
    if(length>8000000||(!(guardedViews.has(x)&&!Object.isExtensible(x))&&Reflect.ownKeys(x).length!==length))fail('vista tipada con propiedades extra o fuera del límite de 8M elementos');
    bufferSet.add(buffer);return;
   }
   if(isBuffer(x)){claim(x,owner);if(!seen.has(x)){checkBuffer(x);bufferSet.add(x);seen.add(x);}return;}
   if(seen.has(x))return;seen.add(x);
   if(Array.isArray(x)){
    visitArrayData(x,v=>scan(v,owner));
   }else{
    if(![Object.prototype,null].includes(Object.getPrototypeOf(x)))fail('objeto no estándar');
    for(const [,v] of ownData(x))scan(v,owner);
   }
  }
  scan(raw);
  if([...bufferSet].reduce((n,b)=>n+b.byteLength,0)>256*1024*1024)fail('límite de fotograma de 256 MiB');
  const next=new Map(),entries=[],memo=new WeakMap(),nullPrototypes=[];
  let cacheBytes=0,reused=0;
  function walk(x){
   if(!x||typeof x!=='object'||ArrayBuffer.isView(x)||isBuffer(x))return x;
   if(memo.has(x))return memo.get(x);
   if(candidates.has(x)&&!conflicts.has(x)){
    const bytes=graphBuffers(x).reduce((n,b)=>n+b.byteLength,0),before=previous.get(x);
    if(cacheBytes+bytes<=maxCacheBytes){
     cacheBytes+=bytes;
     if(guardWorkerViews)for(const view of Object.values(x)){
      if(!guardedViews.has(view)){Object.preventExtensions(view);guardedViews.add(view);}
     }
     const ref={};memo.set(x,ref);
     if(before&&sameMesh(x,before.snapshot)){next.set(x,before);entries.push({ref,id:before.id});reused++;return ref;}
     const item={id:++sequence,snapshot:structuredClone(x)};
     next.set(x,item);entries.push({ref,id:item.id,mesh:x});return ref;
    }
   }
   if(Array.isArray(x)){const out=[];memo.set(x,out);for(const v of x)out.push(walk(v));return out;}
   const out={};memo.set(x,out);if(Object.getPrototypeOf(x)===null)nullPrototypes.push(out);
   for(const [k,v] of ownData(x))out[k]=walk(v);
   return out;
  }
  const wire=structuredClone({raw:walk(raw),entries,nullPrototypes});
  const transfer=graphBuffers(wire),bytes=transfer.reduce((n,b)=>n+b.byteLength,0);
  previous=next;
  return {wire,transfer,metrics:{bytes,cachedMeshes:entries.length,reusedMeshes:reused,cacheBytes}};
 }
 return {pack,clear(){previous.clear();}};
}
/** Called for every in-order response, even one whose caller was superseded,
 * so the next delta is decoded against the actual preceding response. */
export function createFrameTransportReceiver(){
 let previous=new Map();
 function unpack(wire){
  if(!wire||!Array.isArray(wire.entries)||!Array.isArray(wire.nullPrototypes))fail('respuesta inválida');
  const next=new Map(),refs=new Map();
  for(const entry of wire.entries){
   const {ref,id}=entry,mesh=Object.hasOwn(entry,'mesh')?entry.mesh:previous.get(id);
   if(!ref||typeof ref!=='object'||!Number.isSafeInteger(id)||id<1||!standardMesh(mesh)||refs.has(ref)||next.has(id))fail('referencia de malla inválida o vencida');
   refs.set(ref,mesh);next.set(id,mesh);
  }
  for(const o of wire.nullPrototypes)Object.setPrototypeOf(o,null);
  const seen=new WeakSet();
  function walk(x){
   if(!x||typeof x!=='object'||ArrayBuffer.isView(x)||isBuffer(x))return x;
   if(refs.has(x))return refs.get(x);
   if(seen.has(x))return x;seen.add(x);
   for(const k of Object.keys(x))x[k]=walk(x[k]);return x;
  }
  const raw=walk(wire.raw);
  previous=next;return raw;
 }
 return {unpack,clear(){previous.clear();}};
}
