import {shelterFrame} from './shelter-materials.js';
import {denyVertexColorOffline} from './vertex-color-entry.js';
/** Optional static/dynamic scene packing for deterministic film exports.
 *
 * prepareGpuAnimation({film,start,count,fps}) scans all requested times, or
 * prepareGpuAnimation(frames) consumes a supplied array. Meshes must be
 * immutable (CineForge frame contract). A stable object slot is compared by
 * mesh identity, TRS, material fields and visibility. Any change marks that
 * slot dynamic. Invalidated plans return a full packed scene, never stale data.
 *
 * initialScene is a complete first-frame GPU upload, with trailing buffer
 * capacities reserved for the dynamic subtree. update(index) does NOT mutate
 * those buffers; it returns GPU queue.writeBuffer-ready writes with BYTE offsets.
 * All new indices remain in the renderer's existing triangle/material/BVH ABI.
 */
import {buildGpuScene,GPU_TRIANGLE_FLOATS as TF,GPU_NODE_BYTES as NB,GPU_MATERIAL_FLOATS as MF} from './gpu-scene.js';
import {extendedLightingRoute} from './extended-lighting.js';
import {denyFiniteDryOffline} from './finite-dry-route.js';
import {resolveRectLightRoute} from './rect-light-route.js';
import {rectLightAdvertised,assertRectLightFilmFrame} from './rect-light-entry.js';
const MAX=1_000_000;
const now=()=>performance.now();
const visible=o=>!!(o&&o.mesh&&o.visible!==false);
const triCount=o=>visible(o)?o.mesh.indices.length/3:0;
function signature(o){
  if(!visible(o))return 'hidden';
  const m=o.material??{},c=m.color;
  const scale=typeof o.scale==='number'?[o.scale,o.scale,o.scale]:(o.scale??[1,1,1]);
  // Exactly the parameters that the GPU scene packer consumes. Comparing
  // primitive strings also detects a mutable material/transform object.
  return JSON.stringify([Array.from(o.position??[0,0,0]),
    Array.from(o.rotation??[0,0,0]),Array.from(scale),
    typeof c==='string'?c:c?Array.from(c):null,
    m.metallic??null,m.roughness??null,m.emissive??null,m.grain??null,m.kind??null,
    m.materialName??null]);
}
function repackNodes(scene,childDelta,triOffset){
  const copy=scene.nodes.slice(0),u=new Uint32Array(copy);
  for(let i=0;i<scene.nodeCount;i++){
    const p=i*8,count=u[p+7];
    // Internal children never point to their own original root; only
    // children are offset. Leaf first-triangle offsets follow concatenation.
    u[p+3]+=count?triOffset:childDelta;
  }
  return new Uint8Array(copy);
}
function unionRoot(staticScene,dynamicScene){
  const src=new Float32Array(staticScene.nodes),dyn=new Float32Array(dynamicScene.nodes),
    result=new ArrayBuffer(NB),f=new Float32Array(result),u=new Uint32Array(result);
  for(let i=0;i<3;i++){f[i]=Math.min(src[i],dyn[i]);f[4+i]=Math.max(src[4+i],dyn[4+i]);}
  u[3]=1;u[7]=0;return new Uint8Array(result);
}
function reindexMaterials(scene,offset){
  // The scene pack is freshly allocated for this frame, safe to edit in place.
  for(let i=3;i<scene.triangles.length;i+=TF)scene.triangles[i]+=offset;
  return scene.triangles;
}
export function prepareGpuAnimation(input){
  const begin=now();
  const options=Array.isArray(input)?{frames:input}:input??{};
  const {frames,film}=options;
  let start=options.start??0,fps=options.fps??film?.fps??24,count=options.count??frames?.length;
  if(count===undefined&&film)count=Math.round((film.duration-start)*fps);
  if(!Number.isFinite(start)||start<0||!Number.isFinite(fps)||fps<=0||
     !Number.isInteger(count)||count<=0||count>100000)throw Error('Invalid GPU animation interval');
  if(frames&&(!Array.isArray(frames)||frames.length!==count))throw Error('GPU animation frames array/count mismatch');
  if(!frames&&(!film||typeof film.frame!=='function'))throw Error('GPU animation needs a film or array of frames');
  if(!frames&&start+(count-1)/fps>film.duration+1e-8)throw Error('GPU animation frame interval exceeds film');
  const budget=options.maxTriangles??MAX;
  if(!Number.isInteger(budget)||budget<1||budget>MAX)throw Error('Invalid GPU animation triangle budget');
  function frame(index){
    if(!Number.isInteger(index)||index<0||index>=count)throw RangeError('GPU animation frame index outside plan');
    const f=denyVertexColorOffline(frames?frames[index]:film.frame(start+index/fps),'animation');
    if(film)assertRectLightFilmFrame(film,f);else resolveRectLightRoute(f);
    if(!f||!Array.isArray(f.objects))throw Error('GPU animation frame lacks objects');
    denyFiniteDryOffline(f);
    extendedLightingRoute(f);
    return f;
  }
  const first=frame(0),slots=first.objects.length;
  const immutable=first.objects.map(o=>({mesh:visible(o)?o.mesh:null,sig:signature(o)}));
  const dynamic=new Uint8Array(slots),maxCount=new Float64Array(slots);
  let scanReason=rectLightAdvertised(film)?'RectLight R requires full per-frame packing':'',maxFull=0;
  for(let i=0;i<count;i++){
    const f=i===0?first:frame(i);
    if(resolveRectLightRoute(f)){scanReason='RectLight R requires full per-frame packing';continue;}
    if(scanReason)continue;
    if(shelterFrame(f)){scanReason='Shelter materials require full per-frame packing';continue;}
    if(extendedLightingRoute(f)){scanReason='Extended lighting requires full per-frame packing';if(frames)continue;break;}
    if(f.objects.some(o=>visible(o)&&o.material?.energySubstrate==='paired-fresnel'))throw Error('Paired-Fresnel experimental ABI requires full per-frame packing; optimized animation unavailable');
    if(f.objects.some(o=>visible(o)&&o.material?.clearcoat>0))throw Error('Clearcoat experimental ABI requires full per-frame packing; optimized animation unavailable');
    if(f.objects.length!==slots){scanReason='Object slot count changed across timeline';if(frames)continue;break;}
    let whole=0;
    for(let j=0;j<slots;j++){
      const o=f.objects[j],m=visible(o)?o.mesh:null,n=triCount(o);
      whole+=n;maxCount[j]=Math.max(maxCount[j],n);
      if(!dynamic[j]&&(m!==immutable[j].mesh||signature(o)!==immutable[j].sig))dynamic[j]=1;
    }
    maxFull=Math.max(maxFull,whole);
    if(whole>budget){scanReason='Animation exceeds GPU triangle budget';if(frames)continue;break;}
  }
  const scanMs=now()-begin;
  function fullFallback(reason,existing){
    const initialScene=existing??buildGpuScene(first,{maxTriangles:budget});
    return {optimized:false,reason,initialScene,count,fps,start,scanMs,frame,
      update(index){const f=frame(index),scene=buildGpuScene(f,{maxTriangles:budget});
        return {optimized:false,reason,frame:f,scene,triangleCount:scene.triangleCount,
          nodeCount:scene.nodeCount,materialCount:scene.materialCount,buildMs:scene.buildMs};}};
  }
  if(scanReason)return fullFallback(scanReason);
  const staticSlots=[],dynamicSlots=[];
  for(let j=0;j<slots;j++)(dynamic[j]?dynamicSlots:staticSlots).push(j);
  const staticCount=staticSlots.reduce((a,j)=>a+maxCount[j],0);
  const dynamicCapacity=dynamicSlots.reduce((a,j)=>a+maxCount[j],0);
  if(!staticCount&&dynamicCapacity)return fullFallback('No visible immutable geometry; full pack is simpler');
  if(staticCount+dynamicCapacity>budget)return fullFallback('Conservative combined buffer capacity exceeds GPU triangle budget');
  // Dynamic-only scenes should not pay the static split overhead.
  let staticScene=buildGpuScene({...first,objects:staticSlots.map(i=>first.objects[i])},{maxTriangles:budget});
  const staticStats={staticObjects:staticSlots.length,dynamicObjects:dynamicSlots.length,
    staticTriangles:staticScene.triangleCount,dynamicTriangleCapacity:dynamicCapacity,maxFullTriangles:maxFull};
  let invalidReason='';
  function fallbackFrame(f,reason){
    invalidReason=reason;
    const scene=buildGpuScene(f,{maxTriangles:budget});
    return {optimized:false,reason,frame:f,scene,triangleCount:scene.triangleCount,
      nodeCount:scene.nodeCount,materialCount:scene.materialCount,buildMs:scene.buildMs};
  }
  function validStatic(f){
    if(resolveRectLightRoute(f)||extendedLightingRoute(f)||shelterFrame(f))return false;
    if(f.objects.length!==slots)return false;
    for(const j of staticSlots){const o=f.objects[j],m=visible(o)?o.mesh:null;
      if(m!==immutable[j].mesh||signature(o)!==immutable[j].sig)return false;}
    return true;
  }
  if(!dynamicCapacity){
    const initialScene=staticScene;
    return {optimized:true,staticOnly:true,reason:'',initialScene,frame,count,fps,start,scanMs,
      prepareMs:now()-begin, ...staticStats,
      update(index){const t=now(),f=frame(index);
        if(invalidReason||!validStatic(f)||dynamicSlots.some(j=>triCount(f.objects[j])>0))return fallbackFrame(f,invalidReason||'Static classification changed after scan');
        return {optimized:true,frame:f,writes:[],triangleCount:initialScene.triangleCount,nodeCount:initialScene.nodeCount,
          materialCount:initialScene.materialCount,buildMs:now()-t};}};
  }
  const Ns=staticScene.nodeCount,Ts=staticScene.triangleCount,Ms=staticScene.materialCount;
  // A binary BVH has <=2*N-1 nodes. Reserve capacity once; actual live counts
  // can change if triangles degenerate or a dynamic object becomes hidden.
  const nodeCapacity=Ns+1+2*dynamicCapacity-1,materialCapacity=Ms+dynamicSlots.length;
  function dynamicScene(f){
    const dynamicObjects=dynamicSlots.map(i=>f.objects[i]);
    let cap=dynamicObjects.reduce((a,o)=>a+triCount(o),0);
    if(cap<=0||cap>dynamicCapacity)throw Error('Dynamic triangle count outside prepared capacity');
    const packed=buildGpuScene({...f,objects:dynamicObjects},{maxTriangles:dynamicCapacity});
    if(packed.nodeCount>2*dynamicCapacity-1||packed.materialCount>dynamicSlots.length)throw Error('Dynamic packed buffers exceed capacity');
    return packed;
  }
  function composeWrites(f,d,t){
    // Combined tree layout: [root, static root, dynamic root,
    //                         static children..., dynamic children...].
    // Original static children idx i>=1 -> i+2;
    // Original dynamic children idx i>=1 -> i+Ns+1.
    const tree=repackNodes(d,Ns+1,Ts),tri=reindexMaterials(d,Ms);
    const writes=[
      {buffer:'nodes',offset:0,data:unionRoot(staticScene,d)},
      {buffer:'nodes',offset:2*NB,data:tree.subarray(0,NB)},
      {buffer:'triangles',offset:Ts*TF*4,data:tri},
      {buffer:'materials',offset:Ms*MF*4,data:d.materials},
    ];
    if(d.nodeCount>1)writes.push({buffer:'nodes',offset:(Ns+2)*NB,data:tree.subarray(NB)});
    return {optimized:true,frame:f,writes,triangleCount:Ts+d.triangleCount,
      nodeCount:Ns+1+d.nodeCount,materialCount:Ms+d.materialCount,buildMs:now()-t};
  }
  let d0;
  try{d0=dynamicScene(first);}
  catch(e){return fullFallback('Cannot initialize dynamic subtree: '+e.message);}
  const initialScene={
    triangles:new Float32Array((Ts+dynamicCapacity)*TF),
    nodes:new ArrayBuffer(nodeCapacity*NB),
    materials:new Float32Array(materialCapacity*MF),
    triangleCount:Ts+d0.triangleCount,nodeCount:Ns+1+d0.nodeCount,materialCount:Ms+d0.materialCount,
    skippedDegenerate:staticScene.skippedDegenerate+d0.skippedDegenerate,
    maxDepth:1+Math.max(staticScene.maxDepth,d0.maxDepth),buildMs:0
  };
  initialScene.triangles.set(staticScene.triangles);
  initialScene.materials.set(staticScene.materials);
  const nodeBytes=new Uint8Array(initialScene.nodes),tree=repackNodes(staticScene,2,0);
  nodeBytes.set(tree.subarray(0,NB),NB);
  if(Ns>1)nodeBytes.set(tree.subarray(NB),3*NB);
  const init=composeWrites(first,d0,begin);
  for(const w of init.writes){
    const dst=w.buffer==='nodes'?nodeBytes:new Uint8Array(initialScene[w.buffer].buffer);
    const src=w.data instanceof ArrayBuffer?new Uint8Array(w.data):new Uint8Array(w.data.buffer,w.data.byteOffset,w.data.byteLength);
    dst.set(src,w.offset);
  }
  initialScene.buildMs=now()-begin;
  // Keep only static BVH root bytes and counts for subsequent updates; the
  // initialScene owns the large immutable geometry buffers.
  staticScene={nodes:staticScene.nodes.slice(0,NB)};
  return {optimized:true,staticOnly:false,reason:'',initialScene,frame,count,fps,start,scanMs,
    nodeCapacity,materialCapacity,triangleCapacity:Ts+dynamicCapacity,
    prepareMs:now()-begin,...staticStats,
    update(index){
      const t=now(),f=frame(index);
      if(invalidReason||!validStatic(f))return fallbackFrame(f,invalidReason||'Static classification changed after scan');
      try{return composeWrites(f,dynamicScene(f),t);}
      catch(e){return fallbackFrame(f,'Dynamic subtree requires full rebuild: '+e.message);}
    }};
}
