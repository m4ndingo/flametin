import {test} from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {Renderer} from '../src/renderer.js';
import {box} from '../src/geometry.js';
import {recordingGL,syntheticSequence,makeFrame,publicArtisticSequence,runSequence} from './renderer-mesh-cache-harness.mjs';
const solid=mesh=>({mesh,material:{kind:'stone',color:[.4,.5,.6]}});
const opts={quality:'draft'};
const renderer=async mode=>{const m=recordingGL({useHashes:false}),r=mode==='async'?await Renderer.createAsync(m.canvas):new Renderer(m.canvas);m.attach(r);return {m,r};};

test('actual Renderer water multipass: one cache epoch per outer frame, exact raster draw signatures, static/A-B identities stay warm',()=>{
 const s=syntheticSequence(),m=recordingGL(),r=new Renderer(m.canvas);m.attach(r);const fixed=new Map(),hashes=[],counts=[];
 for(let i=0;i<s.frames.length;i++){
  const {frame,options,active,dynamic}=s.frames[i];m.begin();const stats=r.render(frame,options),x=m.finish();
  const c=stats.meshCache;assert.equal(r._meshEpoch,i+1);assert.equal(r._meshRenderDepth,0);assert.equal(c.entries,r.resources.size);assert.equal(c.bytes,x.liveBytes);assert.equal(c.uploadedBytes,x.uploadBytes);assert.equal(x.liveVAOs,c.entries+1);assert.ok(c.staleEntries<=512&&c.staleBytes<=32*1024*1024);
  if(c.evictedMeshes){const lastDraw=x.events.lastIndexOf('draw');assert.ok(x.events.indexOf('deleteVAO')>lastDraw,'mesh eviction only after final pass/draw');}
  for(const key of [s.bed,active]){const value=r.cache.get(key);assert.ok(value);if(!fixed.has(key))fixed.set(key,value);else assert.equal(value,fixed.get(key),'same static mesh never reuploaded');}
  if(i>=3)assert.equal(r.cache.get(s.frames[i-3].dynamic),undefined,'evicted WeakMap entry cannot reference deleted buffers');
  assert.ok(r.cache.get(dynamic));assert.ok(c.entries<=11);hashes.push(x.hash);counts.push(c.entries);
 }
 // Full command fingerprint is generated independently from immutable C66
 // baseline renderer, not from this cache implementation.
 assert.equal(createHash('sha256').update(hashes.join('/')).digest('hex'),BASELINE_HASHES);
 const previousHandle=r.cache.get(s.frames[0].dynamic);assert.equal(previousHandle,undefined);
 r.render(s.frames[0].frame,s.frames[0].options);assert.ok(r.cache.get(s.frames[0].dynamic),'evicted mesh safely reuploads on return');
 r.clearMeshes();m.begin();const cleared=m.finish();assert.equal(cleared.liveBuffers,0);assert.equal(cleared.liveVAOs,1);assert.equal(r.resources.size,0);
 r.dispose();r.dispose();m.begin();const disposed=m.finish();assert.equal(disposed.liveBuffers,0);assert.equal(disposed.liveVAOs,0);assert.equal(disposed.createdBuffers,disposed.deletedBuffers);
});

test('retired count is bounded even when one current frame exceeds the stale budget',async()=>{
 const {m,r}=await renderer('sync'),big=Array.from({length:520},()=>solid(box()));m.begin();let c=r.render(makeFrame(big),opts).meshCache;assert.equal(c.currentEntries,520);assert.equal(c.entries,520);assert.equal(c.staleEntries,0);
 const small=solid(box());m.begin();c=r.render(makeFrame([small]),opts).meshCache;assert.equal(c.currentEntries,1);assert.equal(c.staleEntries,512);assert.equal(c.evictedMeshes,8);assert.equal(c.entries,513);assert.equal(m.finish().liveBytes,c.bytes);r.dispose();
});

test('retired byte budget does not degrade current geometry, including large upload',async()=>{
 const {m,r}=await renderer('sync');const arr=new Float32Array(4456449); // two GPU attributes >32 MiB (single shared CPU array)
 const large={positions:arr,normals:arr,indices:new Uint32Array([0,1,2])};m.begin();let c=r.render(makeFrame([solid(large)]),opts).meshCache;assert.equal(c.currentBytes,2*arr.byteLength+12);assert.ok(c.currentBytes>32*1024*1024);assert.equal(c.currentEntries,1);assert.equal(m.finish().liveBytes,c.bytes);
 m.begin();c=r.render(makeFrame([solid(box())]),opts).meshCache;assert.equal(c.staleEntries,0);assert.equal(c.evictedMeshes,1);assert.equal(r.cache.get(large),undefined);assert.equal(m.finish().liveBytes,c.bytes);r.dispose();
});

test('same retention policy in async viewer and synchronous direct constructor',async()=>{
 for(const mode of ['sync','async']){const {m,r}=await renderer(mode),fixed=solid(box()),first=makeFrame([fixed]);r.render(first,opts);const cached=r.cache.get(fixed.mesh);for(let i=0;i<12;i++){m.begin();const f=makeFrame([fixed,solid(box())]);const c=r.render(f,opts).meshCache;assert.equal(c.uploadedMeshes,1);assert.equal(r.cache.get(fixed.mesh),cached);assert.ok(c.entries<=4);assert.equal(m.finish().liveBytes,c.bytes);}r.dispose();}
});

for(const [name,nth,mode] of [['createBuffer',2,'null'],['createBuffer',2,'throw'],['bufferData',2,'throw'],['bufferData',2,'glError'],['draw',2,'throw']])test('failed outer frame releases new allocations, preserves static cache: '+name+'/'+mode,async()=>{
 const {m,r}=await renderer('sync'),a=solid(box()),b=solid(box());r.render(makeFrame([a]),opts);const original=r.cache.get(a.mesh);r.lastGlCheckTime=-100000;
 m.begin();m.inject(name,nth,mode);assert.throws(()=>r.render(makeFrame([a,b]),opts),/injected|WebGL2/);assert.equal(r._meshRenderDepth,0);assert.equal(r._meshFrameUpload,null);assert.equal(r.cache.get(a.mesh),original);assert.equal(r.cache.get(b.mesh),undefined);assert.equal(m.finish().liveBuffers,3);assert.equal(r.resources.size,1);
 m.begin();const retry=r.render(makeFrame([a,b]),opts).meshCache;assert.equal(retry.currentEntries,2);assert.equal(retry.uploadedMeshes,1);assert.equal(m.finish().liveBuffers,6);r.dispose();
});

test('failed wire upload or wire draw does not poison prior static mesh; retry exact buffer accounting',async()=>{
 const {m,r}=await renderer('sync'),a=solid(box()),f=makeFrame([a]);r.render(f,opts);const original=r.cache.get(a.mesh);
 for(const [name,nth] of [['bufferData',1],['draw',4]]){
  m.begin();m.inject(name,nth,'throw');assert.throws(()=>r.render(f,{...opts,mesh:true}),/injected/);assert.equal(r.cache.get(a.mesh),original);assert.equal(original.wire,null);assert.equal(m.finish().liveBuffers,3);
 }
 m.begin();const c=r.render(f,{...opts,mesh:true}).meshCache;assert.ok(original.wire);assert.equal(c.uploadedMeshes,0);assert.equal(c.uploadedBytes,a.mesh.indices.byteLength*2);assert.equal(m.finish().liveBuffers,4);r.dispose();
});
test('nested water-pass failure unwinds the outer epoch and cannot leave a deleted buffer in later water draws',()=>{
 const s=syntheticSequence(2),m=recordingGL(),r=new Renderer(m.canvas);m.attach(r);const a=s.frames[0],b=s.frames[1];r.render(a.frame,a.options);const fixed=r.cache.get(s.bed),oldEntries=r.resources.size;
 m.begin();m.inject('draw',3,'throw');assert.throws(()=>r.render(b.frame,b.options),/injected draw/);assert.equal(r._meshRenderDepth,0);assert.equal(r._meshEpoch,2);assert.equal(r.resources.size,oldEntries);assert.equal(r.cache.get(s.bed),fixed);assert.equal(r.cache.get(b.dynamic),undefined);
 m.begin();const retry=r.render(b.frame,b.options),record=m.finish();assert.ok(retry.planarReflectionPass);assert.ok(retry.meshCache.currentEntries>0);assert.equal(retry.meshCache.bytes,record.liveBytes);assert.equal(r.cache.get(s.bed),fixed);r.dispose();
});
test('lost context leaves no partial epoch and later disposal is idempotent',()=>{
 const m=recordingGL(),r=new Renderer(m.canvas);m.attach(r);const a=makeFrame([solid(box())]);r.render(a,opts);m.lose();assert.throws(()=>r.render(a,opts),/CONTEXT_LOST_WEBGL/);assert.equal(r._meshRenderDepth,0);assert.equal(r._meshFrameUpload,null);
 r.dispose();r.dispose();m.begin();const end=m.finish();assert.equal(end.liveBuffers,0);assert.equal(end.liveVAOs,0);assert.equal(end.createdBuffers,end.deletedBuffers);
});
const BASELINE_HASHES='c11f9ad026e16868246b8e78718b6cf84c04d3f10d23c899d86b5a30df577a40';

// Original public PR7 standalone shaft path, including real nonzero uniforms;
// it must not be silently replaced by the private finite-volume approximation.
test('public old artistic P shader and host draw sequence stay exact through cache and async prewarm',async()=>{
 const frames=publicArtisticSequence(),sync=runSequence(Renderer,frames);assert.equal(createHash('sha256').update(sync.records.map(r=>r.hash).join('/')).digest('hex'),'df672511aa7664545f8bb416453eda3598b365ff1a46b7a4cdfe0cb51daef264');
 const m=recordingGL(),r=await Renderer.createAsync(m.canvas);m.attach(r);const seen=new Map(),cb=r._u;r._u=(p,name,type,value)=>{cb(p,name,type,value);if(name.startsWith('uVolumetric'))seen.set(name,value);};
 await r.prepareFrameAsync(frames[0].frame,frames[0].options);const program=r.extendedLightingProgram.p;assert.equal(program.hash,'db5b3f2321bc4c8fa3b1a6bcf08ce91f0726036341b3e41b984fed0c1d121f93');assert.equal(r.resources.size,0,'prewarm no mesh uploads');
 const on=r.render(frames[0].frame,frames[0].options);assert.equal(on.experimentalShaftApproximation,true);assert.equal(seen.get('uVolumetricParams')[0],.03);assert.equal(seen.get('uVolumetricFlags'),3);assert.equal(r.extendedLightingProgram.p,program);
 const off=r.render(frames[2].frame,frames[2].options);assert.ok(!off.experimentalShaftApproximation);assert.equal(r.extendedLightingProgram.p,program);r.dispose();
});

// C66 legacy/manual-prototype disposal did not allocate an AbortController.
test('borrowed legacy dispose prototype without program abort remains compatible',()=>{
 let cleared=0;const r=Object.create(Renderer.prototype);Object.assign(r,{gl:{deleteVertexArray(){},deleteProgram(){}},program:{p:{}},sky:{p:{}},depth:{p:{}},_disposeBloom(){},_disposeWaterColor(){},clearMeshes(){cleared++;},releaseInspectionReceiver(){}});
 assert.doesNotThrow(()=>r.dispose());r.dispose();assert.equal(cleared,1);
});
