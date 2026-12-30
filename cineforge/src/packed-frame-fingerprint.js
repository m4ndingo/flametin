/** Exact ordinary R ABI8 fingerprint for renderer-owned packed arrays.
 * NEVER use it on caller-supplied/unvalidated packets. SHA256 binds concrete
 * bytes, lengths, format, dimensions, traversal and a caller's exact render
 * namespace (source/codec/filter/samples/device profile). */
const enc=new TextEncoder(),hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const finiteFloat=a=>{for(let i=0;i<a.length;i++)if(!Number.isFinite(a[i]))return false;return true};
const exact=(v,C,n)=>v instanceof C&&v.byteOffset===0&&v.byteLength===n&&v.buffer instanceof ArrayBuffer&&v.buffer.byteLength===n&&!v.buffer.resizable&&!v.buffer.detached;
export async function fingerprintPackedOrdinary({scene,params,escapes,width,height,traversalDetail,format,scopeKey},crypto=globalThis.crypto){
 // All array buffers are exclusively owned by renderer's preparer, no caller
 // callback can observe them. Unsupported/NaN is never a cache hit.
 if(!crypto?.subtle?.digest||typeof scopeKey!=='string'||!scopeKey.length||scopeKey.length>4096||
    !['rgba8unorm','bgra8unorm'].includes(format)||!['directional-xz-ropes','escape-left-first'].includes(traversalDetail))return null;
 const n=scene?.triangleCount,k=scene?.nodeCount,m=scene?.materialCount,stride=traversalDetail==='directional-xz-ropes'?4:1;
 if(![n,k,m,width,height].every(x=>Number.isSafeInteger(x)&&x>0)||k>2*n-1||
    scene.materialFloatStride!==undefined||scene.materialModel!==undefined||scene.rectLight!==undefined||scene.vertexColorMultiplier!==undefined||
    !exact(scene.triangles,Float32Array,n*96)||!(scene.nodes instanceof ArrayBuffer)||scene.nodes.byteLength!==k*32||
    !exact(scene.materials,Float32Array,m*32)||!exact(escapes,Uint32Array,k*stride*4)||
    !params||Reflect.ownKeys(params).sort().join(',')!=='f32,postF32,u32'||!exact(params.f32,Float32Array,448)||!exact(params.u32,Uint32Array,448)||params.f32.buffer!==params.u32.buffer||!exact(params.postF32,Float32Array,16)||
    params.u32[36]!==width||params.u32[37]!==height||params.u32[38]!==0||params.u32[39]!==k||params.f32[42]!==0||params.f32[43]!==0)return null;
 if(!finiteFloat(scene.triangles)||!finiteFloat(scene.materials)||!finiteFloat(params.f32)||!finiteFloat(params.postF32))return null;
 const bounds=new Float32Array(scene.nodes);for(let i=0;i<bounds.length;i+=8){if(![bounds[i],bounds[i+1],bounds[i+2],bounds[i+4],bounds[i+5],bounds[i+6]].every(Number.isFinite))return null;}
 // Independently SHA256 each concrete buffer, then domain-separated ordered
 // manifest. Avoid concatenating tens of MB solely for a digest.
 const parts=[['triangles',scene.triangles],['nodes',scene.nodes],['materials',scene.materials],['params',params.f32],['post',params.postF32],['escapes',escapes]];
 try{
  const hashes=await Promise.all(parts.map(async ([name,bytes])=>[name,bytes.byteLength,hex(await crypto.subtle.digest('SHA-256',bytes))]));
  return 'packed-ordinary-r-v1:'+hex(await crypto.subtle.digest('SHA-256',enc.encode(JSON.stringify(['packed-ordinary-r-v1',scopeKey,width,height,traversalDetail,format,n,k,m,hashes]))));
 }catch{return null;}
}
