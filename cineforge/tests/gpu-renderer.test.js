import test from 'node:test';
import assert from 'node:assert/strict';
import {WebGpuRenderer,packGpuParams} from '../src/webgpu-renderer.js';
import {prepareGpuAnimation} from '../src/gpu-animation.js';
import {box} from '../src/geometry.js';

// Host-side mock: asserts queue ordering and lifecycle, not GPU rendering.
function mockGpu(traversal='auto',mobileMode='auto',format='rgba8unorm',diagnostics=false){
  globalThis.GPUTextureUsage={COPY_DST:2,RENDER_ATTACHMENT:16,COPY_SRC:1};
  globalThis.GPUBufferUsage={STORAGE:128,COPY_DST:8,COPY_SRC:4,UNIFORM:64,MAP_READ:1};
  globalThis.GPUMapMode={READ:1};
  let created=[],writes=[],submitted=[],uniformIndex=-1,completion=0,render=0,validation=null,pending=0,peakPending=0,copies=0,dispatches=0,readbackCopies=0;
  const tileDispatches=[],scissors=[],textureReadbacks=[];let tileOrigin=[0,0],swapchainReads=0;
  const scopes=[];let failureScope=null,waitHook=null;const statuses=[];
  const noop=()=>{},pass=()=>({setPipeline:noop,setBindGroup:noop,dispatchWorkgroups(x,y){dispatches++;tileDispatches.push({origin:tileOrigin.slice(),groups:[x,y],sample:uniformIndex});},setScissorRect(x,y,w,h){scissors.push([x,y,w,h]);},draw:noop,end:noop});
  const dev={
    limits:{maxStorageBufferBindingSize:2**27,maxBufferSize:2**28,maxTextureDimension2D:8192,maxComputeWorkgroupsPerDimension:65535},
    lost:new Promise(()=>{}),
    queue:{
      writeBuffer(buffer,offset,data){
        writes.push([buffer.label,offset,data.byteLength]);
        const bytes=ArrayBuffer.isView(data)?new Uint8Array(data.buffer,data.byteOffset,data.byteLength):new Uint8Array(data);
        buffer.bytes.set(bytes,offset);
        if(buffer.label==='frame parameters'){uniformIndex=new Uint32Array(buffer.bytes.buffer)[38];tileOrigin=Array.from(new Float32Array(buffer.bytes.buffer).slice(42,44));}
      },
      submit(){submitted.push(uniformIndex);peakPending=Math.max(peakPending,++pending);},
      async onSubmittedWorkDone(){completion++;pending=0;waitHook?.(completion);}
    },
    createBuffer(o){const b={...o,bytes:new Uint8Array(o.size),destroy(){this.destroyed=true;},async mapAsync(){},getMappedRange(){return this.bytes.buffer;},unmap:noop};created.push(b);return b;},
    createTexture(o){return {...o,createView(){return {};},destroy:noop};},
    createBindGroup(){return {};},
    createCommandEncoder(){return {beginComputePass:pass,beginRenderPass(){render++;return pass();},copyTextureToTexture(){copies++;},copyTextureToBuffer(src,dst,size){textureReadbacks.push({label:src.texture.label,bytesPerRow:dst.bytesPerRow,size});dst.buffer.bytes.fill(99);for(let y=0;y<size[1];y++)for(let x=0;x<size[0];x++)dst.buffer.bytes.set([10+x,20+y,30+x+y,42],y*dst.bytesPerRow+x*4);},copyBufferToBuffer(src,from,dst,to,size){readbackCopies++;dst.bytes.set(src.bytes.slice(from,from+size),to);},finish(){return {};}};},
    pushErrorScope(filter){scopes.push(filter);},async popErrorScope(){const filter=scopes.pop();if(failureScope&&failureScope.filter===filter){const e=failureScope.error;failureScope=null;return e;}const e=validation;validation=null;return e;},destroy:noop
  };
  const ctx={configure:noop,unconfigure:noop,getCurrentTexture(){swapchainReads++;return {};}},canvas={width:64,height:32};
  const r=new WebGpuRenderer(canvas,{info:{}},dev,ctx,format,event=>statuses.push(event),traversal,mobileMode,{diagnostics});
  r.tracePipeline=r.presentPipeline={getBindGroupLayout(){return {};}};
  return {r,created,writes,submitted,statuses,setWaitHook(fn){waitHook=fn;},get completion(){return completion;},get render(){return render;},get peakPending(){return peakPending;},get copies(){return copies;},get dispatches(){return dispatches;},get readbackCopies(){return readbackCopies;},tileDispatches,scissors,textureReadbacks,get swapchainReads(){return swapchainReads;},get scopeDepth(){return scopes.length;},failScope(filter,message){failureScope={filter,error:{message}};},failValidation(){validation={message:'mock validation error'};}};
}
// Controlled host clock: assert phase boundaries, exact call counts and cleanup.
// This is not a GPU performance benchmark.
async function withStartupMock(run,{missingInfo=false,failPipeline=false}={}){
  const originals=new Map(['navigator','performance'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  let elapsed=0,modules=0;const calls=[],statuses=[],comp=(label,ms)=>{calls.push(label);elapsed+=ms;};
  const device={
    limits:{maxStorageBufferBindingSize:2**27,maxTextureDimension2D:8192},lost:new Promise(()=>{}),
    createShaderModule(){const index=modules++;comp('module'+index,6+index);
      return missingInfo&&index===0?{}:{async getCompilationInfo(){comp('info'+index,8+index);return{messages:[]};}};},
    async createComputePipelineAsync(){comp('trace',10);if(failPipeline)throw Error('test pipeline failure');return{};},
    async createRenderPipelineAsync(){comp('present',11);return{};},
    destroy(){calls.push('destroy');}
  };
  const ctx={unconfigure(){calls.push('unconfigure');}},canvas={getContext(kind){assert.equal(kind,'webgpu');comp('context',4);return ctx;}};
  const adapter={info:{vendor:'mock'},async requestDevice(){comp('device',3);return device;}};
  const gpu={async requestAdapter(){comp('adapter',2);return adapter;},getPreferredCanvasFormat(){comp('format',1);return'rgba8unorm';}};
  Object.defineProperty(globalThis,'navigator',{value:{gpu},configurable:true});
  Object.defineProperty(globalThis,'performance',{value:{now:()=>elapsed},configurable:true});
  try{await run(()=>WebGpuRenderer.create(canvas,{mobileMode:'balanced',traversal:'compat',onStatus:e=>statuses.push(e.state)}),calls,statuses);}
  finally{for(const [k,d] of originals){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}}
}
test('WebGPU create measures one host startup receipt without re-request, recompile or hidden draw',async()=>{
  await withStartupMock(async(create,calls,statuses)=>{
    const r=await create();
    assert.deepEqual(calls,['adapter','device','context','format','module0','module1','info0','info1','trace','present']);
    assert.deepEqual(statuses,['requesting-adapter','requesting-device','compiling','ready']);
    assert.equal(r.info.traversalDetail,'directional-xz-ropes');
    assert.deepEqual(r.info.startupTimings,{adapterMs:2,deviceMs:3,contextMs:5,shaderSourceMs:0,shaderModuleMs:13,traceInfoMs:8,presentInfoMs:9,tracePipelineMs:10,presentPipelineMs:11,totalMs:61});
    assert(Object.isFrozen(r.info.startupTimings));assert.equal(r.samples,0);
    r.dispose();r.dispose();assert.deepEqual(calls.slice(-2),['unconfigure','destroy']);
  });
});
test('WebGPU startup optional WGSL info stays unavailable rather than a fictitious zero',async()=>{
  await withStartupMock(async(create,calls)=>{
    const r=await create();assert.equal(r.info.startupTimings.traceInfoMs,null);assert.equal(r.info.startupTimings.totalMs,53);
    assert.ok(!calls.includes('info0'));r.dispose();
  },{missingInfo:true});
});
test('WebGPU compilation failure disposes the fresh device and does not declare ready',async()=>{
  await withStartupMock(async(create,calls,statuses)=>{
    await assert.rejects(create(),/test pipeline failure/);
    assert.deepEqual(calls.slice(-3),['trace','unconfigure','destroy']);assert.ok(!calls.includes('present'));
    assert.deepEqual(statuses,['requesting-adapter','requesting-device','compiling']);
  },{failPipeline:true});
});

const mesh=box();
function pose(x){return {objects:[{mesh,position:[0,0,0]},{mesh,position:[x,1,0]}],camera:{eye:[0,1,3],target:[0,0,0]}};}

test('WebGPU host path: static scene retained, updates copied, sample indices ordered, fallback safe',async()=>{
  const mock=mockGpu(),{r,created,submitted}=mock;
  const plan=prepareGpuAnimation([pose(2),pose(3)]);
  assert(plan.optimized);
  await r.setAnimationFrame(plan,0,{width:64,height:32});
  const allocated=created.length;
  assert(r.info.animationOptimized);
  await r.sample(10);
  assert.deepEqual(submitted,[0,1,2,3,4,5,6,7,8,9]);
  assert.equal(mock.render,1);
  assert.equal(mock.completion,2);
  assert.equal(mock.peakPending,8);
  assert.equal(r.samples,10);
  const expected=plan.update(1);
  await r.setAnimationFrame(plan,1,{width:64,height:32});
  assert.equal(created.length,allocated);
  assert.equal(r.samples,0);
  assert.equal(r.info.animationWriteBytes,expected.writes.reduce((n,w)=>n+w.data.byteLength,0));
  const names={triangles:'triangles',nodes:'BVH',materials:'materials'};
  for(const w of expected.writes){
    const src=ArrayBuffer.isView(w.data)?new Uint8Array(w.data.buffer,w.data.byteOffset,w.data.byteLength):new Uint8Array(w.data);
    const target=created.find(x=>x.label===names[w.buffer]);
    assert.deepEqual(target.bytes.slice(w.offset,w.offset+src.byteLength),src);
  }
  await r.sample(2);
  assert.deepEqual(submitted.slice(-2),[0,1]);assert.equal(mock.render,2);
  // A changed slot count must use full geometry, not stale static buffers.
  const unopt=prepareGpuAnimation([pose(2),{...pose(3),objects:[]}]);
  assert(!unopt.optimized);
  await r.setAnimationFrame(unopt,0,{width:64,height:32});
  assert.equal(created.length,allocated*2);assert.equal(r.info.animationOptimized,false);
  r.dispose();
});

test('WebGPU host path: failed asynchronous validation rejects and resets accumulator',async()=>{
  const mock=mockGpu(),{r,submitted}=mock;
  await r.setFrame(pose(2),{width:64,height:32});
  await r.sample(2);assert.equal(r.samples,2);
  mock.failValidation();
  await assert.rejects(r.sample(3),/mock validation error/);
  assert.equal(r.samples,0);
  await r.sample(2);
  assert.deepEqual(submitted.slice(-2),[0,1]);
  assert.equal(r.samples,2);
  r.dispose();
});

test('WebGPU keyed geometry reuse: identical explicit pose key keeps buffers and resets all samples',async()=>{
  const mock=mockGpu(),{r,created,writes,submitted}=mock;
  const options={width:64,height:32,reuseKey:'film-a/pose-2/materials-v1'};
  await r.setFrame(pose(2),options);
  const allocated=created.length,initialWrites=writes.length;
  assert.equal(r.info.geometryReused,false);
  await r.sample(3);
  const newFrame={...pose(2),camera:{eye:[4,2,7],target:[0,0,0]},sun:{direction:[1,1,1],intensity:3}};
  await r.setFrame(newFrame,options);
  assert.equal(created.length,allocated);
  assert.equal(writes.length,initialWrites+4,'Only prior sample and post uniform writes; no geometry writes on reuse');
  assert.equal(r.info.geometryReused,true);
  assert.equal(r.info.buildMs,0);
  assert.equal(r.samples,0);
  await r.sample(2);
  assert.deepEqual(submitted.slice(-2),[0,1]);
  const uniform=created.find(x=>x.label==='frame parameters');
  assert.deepEqual(Array.from(new Float32Array(uniform.bytes.buffer).slice(0,3)),[4,2,7]);
  // New pose/material key reconstructs even at identical resolution.
  await r.setFrame(pose(3),{...options,reuseKey:'film-a/pose-3/materials-v1'});
  assert.equal(created.length,allocated*2);assert.equal(r.info.geometryReused,false);
  // Missing/empty keys and resize cannot hit the cache.
  await r.setFrame(pose(3),{width:64,height:32});
  assert.equal(created.length,allocated*3);
  await r.setFrame(pose(3),{...options,width:80});
  assert.equal(created.length,allocated*4);
  await r.setFrame(pose(3),options);
  assert.equal(created.length,allocated*5);
  r.dispose();
});

test('WebGPU keyed geometry reuse invalidates on animation and rejected GPU operation',async()=>{
  const mock=mockGpu(),{r,created}=mock;
  const options={width:64,height:32,reuseKey:'pose'};
  await r.setFrame(pose(2),options);
  const allocated=created.length;
  mock.failValidation();
  await assert.rejects(r.sample(2),/mock validation error/);
  await r.setFrame(pose(2),options);
  assert.equal(created.length,allocated*2,'Failed GPU operation invalidates reuse');
  const plan=prepareGpuAnimation([pose(2),pose(3)]);
  await r.setAnimationFrame(plan,1,{width:64,height:32});
  assert.equal(created.length,allocated*3);
  await r.setFrame(pose(2),options);
  assert.equal(created.length,allocated*4,'Animation invalidates prior key');
  r.dispose();
  await assert.rejects(r.setFrame(pose(2),options),/disposed/);
});

test('WebGPU hidden canvas can accumulate and present retained image separately without retracing',async()=>{
  const mock=mockGpu(),{r}=mock;
  await r.setFrame(pose(2),{width:64,height:32});
  await r.sample(2,{present:false});
  assert.equal(r.samples,2);assert.equal(mock.dispatches,2);assert.equal(mock.render,1);assert.equal(mock.copies,0);
  await r.present();
  assert.equal(r.samples,2);assert.equal(mock.dispatches,2);assert.equal(mock.render,1);assert.equal(mock.copies,1);
  mock.failScope('internal','mock compositor failure');
  await assert.rejects(r.present(),/mock compositor failure/);
  assert.equal(r.samples,2,'A failed swapchain copy must not discard the retained physical frame');
  assert.equal(mock.scopeDepth,0);
  await r.present();assert.equal(mock.copies,3);
  r.dispose();
});

test('WebGPU catches out-of-memory allocation and internal sample failures; never reports false samples',async()=>{
  const mock=mockGpu(),{r}=mock;
  mock.failScope('out-of-memory','mock GPU allocation exhausted');
  await assert.rejects(r.setFrame(pose(2),{width:64,height:32}),/mock GPU allocation exhausted/);
  assert.equal(r.samples,0);assert.equal(mock.scopeDepth,0);
  await assert.rejects(r.sample(),/setFrame before sample/);
  await r.setFrame(pose(2),{width:64,height:32});
  assert.equal(r.info.frameStorageBytes,64*32*52);assert(r.info.sceneBytes>0);
  mock.failScope('internal','mock GPU internal failure');
  await assert.rejects(r.sample(2),/mock GPU internal failure/);
  assert.equal(r.samples,0);assert.equal(mock.scopeDepth,0);
  await r.sample();assert.equal(r.samples,1);
  r.dispose();
});

test('point-light uniform ABI preserves original camera/sample offsets, validates and linearizes sRGB',()=>{
  const base=packGpuParams(pose(2),64,32,10);
  const lights=[{position:[1,2,3],color:[1,.5,0],intensity:12},{position:[-2,0,1],color:[.2,.7,1],intensity:5}];
  const lit=packGpuParams({...pose(2),lights},64,32,10);
  assert.equal(lit.f32.byteLength,448);
  assert.deepEqual(lit.u32.slice(0,44),base.u32.slice(0,44));
  assert.equal(lit.u32[38],0);assert.equal(base.u32[44],0);assert.equal(lit.u32[44],2);
  assert.deepEqual(Array.from(lit.f32.slice(48,52)),[1,2,3,12]);
  assert(Math.abs(lit.f32[53]-.21404114)<1e-6);
  assert.deepEqual(Array.from(lit.f32.slice(56,60)),[-2,0,1,5]);
  assert(lit.u32.slice(64).every(x=>x===0));
  assert.throws(()=>packGpuParams({...pose(2),lights:Array(17).fill(lights[0])},64,32,10),/at most 16/);
  assert.throws(()=>packGpuParams({...pose(2),lights:[{...lights[0],intensity:-1}]},64,32,10),/Invalid point light/);
});
test('point-light changes reuse existing geometry and upload the new light uniforms only',async()=>{
  const mock=mockGpu(),{r,created,writes}=mock;
  const opts={width:64,height:32,reuseKey:'same-pose'};
  await r.setFrame(pose(2),opts);const allocated=created.length,initialWrites=writes.length;
  const lights=[{position:[0,2,0],color:[1,.6,.25],intensity:20}];
  await r.setFrame({...pose(2),lights},opts);
  assert.equal(r.info.pointLightCount,1);assert(r.info.geometryReused);
  assert.equal(created.length,allocated);assert.equal(writes.length,initialWrites);
  await r.sample();
  const uniform=created.find(x=>x.label==='frame parameters');
  assert.equal(uniform.size,448);assert.equal(new Uint32Array(uniform.bytes.buffer)[44],1);
  assert.deepEqual(Array.from(new Float32Array(uniform.bytes.buffer).slice(48,52)),[0,2,0,20]);
  await r.setFrame(pose(2),opts);assert.equal(r.info.pointLightCount,0);
  await r.sample();assert.equal(new Uint32Array(uniform.bytes.buffer)[44],0);
  r.dispose();
});

test('geometry verification detects a false all-sky GPU frame, accepts actual geometry and intentional sky',async()=>{
 const mock=mockGpu('compat'),{r,created}=mock;
 await r.setFrame(pose(2),{width:64,height:32,reuseKey:'same'});
 const escapes=created.find(x=>x.label==='threaded BVH directional ropes');assert(escapes);
 await r.sample();
 let guide=created.find(x=>x.label==='normal/depth guides');
 const depths=new Float32Array(guide.bytes.buffer);
 for(let i=3;i<depths.length;i+=4)depths[i]=-1;
 const verdict=await r.verifyFrame();assert.equal(verdict.status,'empty-geometry');
 assert(verdict.expectedHitPixels>0);assert.equal(verdict.hitPixels,0);assert.equal(verdict.traversal,'threaded-compat');
 assert.equal(await r.verifyFrame(),verdict,'verification is cached for the same first-hit guide');
 await r.setFrame(pose(2),{width:64,height:32,reuseKey:'same'});await r.sample();
 for(let i=3;i<depths.length;i+=4)depths[i]=2;
 const presence=await r.verifyFrame();assert.equal(presence.status,'ok');assert.equal(presence.maskStatus,'mismatch');assert(presence.unexpectedHitPixels>0);
 const sky={...pose(2),camera:{eye:[0,2,7],target:[0,10,7]}};
 await r.setFrame(sky,{width:64,height:32,reuseKey:'same'});await r.sample();
 for(let i=3;i<depths.length;i+=4)depths[i]=-1;
 const skyResult=await r.verifyFrame();assert.equal(skyResult.status,'sky-only');assert.equal(skyResult.expectedHitPixels,0);
 r.dispose();
});

test('compatibility animation intentionally uses a complete pose rather than stale threaded links',async()=>{
 const {r,created}=mockGpu('compat');
 const plan=prepareGpuAnimation([pose(2),pose(3)]);
 await r.setAnimationFrame(plan,0,{width:64,height:32});
 const first=created.length;assert.equal(r.info.animationOptimized,false);
 await r.setAnimationFrame(plan,1,{width:64,height:32});
 assert.equal(created.length,first*2);assert.equal(r.info.animationOptimized,false);
 assert.equal(created.filter(x=>x.label==='threaded BVH directional ropes').length,2);
 r.dispose();
});

test('mobile compatibility dispatches bounded complete tiles, compact probes use one copy',async()=>{
 const mock=mockGpu('compat','safe'),{r,created}=mock;
 await r.setFrame(pose(2),{width:260,height:130});
 const guide=created.find(x=>x.label==='normal/depth guides');
 assert.equal(guide.size,(260*130+144)*16);
 assert.equal(r.info.tileSize,128);
 await r.sample(2,{present:false});
 assert.equal(r.samples,2);assert.equal(mock.peakPending,1);
 assert.equal(mock.dispatches,12);assert.equal(mock.render,6);
 const origins=[[0,0],[128,0],[256,0],[0,128],[128,128],[256,128]];
 assert.deepEqual(mock.tileDispatches.slice(0,6).map(t=>t.origin),origins);
 assert.deepEqual(mock.tileDispatches.slice(6).map(t=>t.origin),origins);
 assert.deepEqual(mock.tileDispatches.slice(0,6).map(t=>t.groups),[[16,16],[16,16],[1,16],[16,1],[16,1],[1,1]]);
 assert.deepEqual(mock.tileDispatches.map(t=>t.sample),[0,0,0,0,0,0,1,1,1,1,1,1]);
 assert.deepEqual(mock.scissors,[[0,0,128,128],[128,0,128,128],[256,0,4,128],[0,128,128,2],[128,128,128,2],[256,128,4,2]]);
 const values=new Float32Array(guide.bytes.buffer);
 // Fill only the compact tail. The full guide region remains zero:
 // a verification using old sparse copies would fail this test.
 for(let i=260*130*4+3;i<values.length;i+=4)values[i]=3;
 const result=await r.verifyFrame();assert.equal(result.status,'ok');assert.equal(result.readback,'compact');
 assert.equal(result.hitPixels,144);assert.equal(mock.readbackCopies,1);
 await r.verifyFrame();assert.equal(mock.readbackCopies,1,'cached verification');
 r.dispose();
});

test('balanced mobile scheduling reduces queue waits and groups post tiles without changing sample indices',async()=>{
 const mock=mockGpu('compat','balanced'),{r}=mock;
 await r.setFrame(pose(2),{width:854,height:480});
 assert.equal(r.info.mobileMode,'balanced');assert.equal(r.info.traversalDetail,'directional-xz-ropes');assert.equal(r.info.tileSize,256);
 assert.equal(r.info.tileBatch,2);assert.equal(r.info.postTileBatch,2);
 await r.sample(2,{present:false});
 assert.equal(r.samples,2);assert.equal(mock.peakPending,2);
 assert.equal(mock.dispatches,16);assert.equal(mock.render,4);assert.equal(mock.completion,12);
 assert.equal(r.info.lastComputeTiles,16);assert.equal(r.info.lastComputeWaits,8);assert.equal(r.info.lastPostTiles,8);assert.equal(r.info.lastPostPasses,4);
 assert.deepEqual(mock.tileDispatches.map(t=>t.sample),[...Array(8).fill(0),...Array(8).fill(1)]);
 assert.deepEqual(mock.scissors,[[0,0,256,256],[256,0,256,256],[512,0,256,256],[768,0,86,256],
 [0,256,256,224],[256,256,256,224],[512,256,256,224],[768,256,86,224]]);
 r.dispose();
});
test('automatic compat chooses balanced while desktop fast remains unchanged',()=>{
 const mobile=mockGpu('compat','auto').r,desktop=mockGpu('fast','auto').r;
 assert.equal(mobile.info.mobileMode,'balanced');assert.equal(mobile.info.mobileModeRequested,'auto');assert.equal(mobile.info.traversalDetail,'directional-xz-ropes');
 assert.equal(desktop.info.mobileMode,null);assert.equal(desktop.info.tileSize,null);
 mobile.dispose();desktop.dispose();
});

test('accumulation-only batches preserve exact samples and reject stale output until explicitly filtered',async()=>{
 for(const mode of ['fast','compat']){
  const mock=mockGpu(mode),{r}=mock;
  await r.setFrame(pose(2),{width:64,height:32});
  await r.sample(1,{present:false});assert.equal(r.outputSamples,1);
  const oldRender=mock.render,oldDispatch=mock.dispatches;
  await r.sample(3,{filter:false,present:false});
  assert.equal(r.samples,4);assert.equal(r.outputSamples,1);
  assert.equal(mock.render,oldRender);assert.equal(mock.dispatches,oldDispatch+3);
  await assert.rejects(r.present(),/stale/);await assert.rejects(r.captureCanvas(),/stale/);
  await r.filterAccumulation({present:false});
  assert.equal(r.samples,4);assert.equal(r.outputSamples,4);
  assert.equal(mock.dispatches,oldDispatch+3);assert.equal(mock.render,oldRender+1);
  await r.present();assert.equal(r.outputSamples,4);
  await r.sample(2,{filter:false,present:false});
  await r.sample(1,{present:false});assert.equal(r.samples,7);assert.equal(r.outputSamples,7);
  r.dispose();
 }
});

test('durable physical snapshot reads retained output (not swapchain), strips row padding and remains independent after disposal',async()=>{
 const originalDocument=globalThis.document,originalImageData=globalThis.ImageData;
 globalThis.ImageData=class{constructor(data,width,height){Object.assign(this,{data,width,height});}};
 globalThis.document={createElement(type){
  assert.equal(type,'canvas');
  return {width:0,height:0,image:null,getContext(){return {putImageData:im=>{this.image=new Uint8ClampedArray(im.data);}};},
   toBlob(callback,type){callback(new Blob([this.image],{type}));}};
 }};
 try{
  for(const format of ['rgba8unorm','bgra8unorm']){
   const mock=mockGpu('fast','auto',format),{r}=mock,width=65,height=3;
   await r.setFrame(pose(2),{width,height});
   await assert.rejects(r.capture(),/No rendered sample/);
   await r.sample(2,{present:false});
   const before=mock.dispatches,blob=await r.capture();
   assert.equal(blob.type,'image/png');
   assert.equal(mock.swapchainReads,0,'Readback must not access the visible canvas current texture');
   assert.deepEqual(mock.textureReadbacks,[{label:'persistent rendered frame',bytesPerRow:512,size:[65,3]}]);
   assert.equal(mock.dispatches,before,'Capture must not render additional samples');
   const expected=[];
   for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    expected.push(...(format.startsWith('bgra')?[30+x+y,20+y,10+x,255]:[10+x,20+y,30+x+y,255]));
   }
   await r.setFrame(pose(3),{width,height});
   await assert.rejects(r.capture(),/No rendered sample/,'Changed pose cannot capture the retained previous output');
   r.dispose();
   await assert.rejects(r.capture(),/disposed/);
   assert.deepEqual(new Uint8Array(await blob.arrayBuffer()),Uint8Array.from(expected),'Snapshot bytes are independent of later pose and device disposal');
  }
 }finally{
  if(originalDocument===undefined)delete globalThis.document;else globalThis.document=originalDocument;
  if(originalImageData===undefined)delete globalThis.ImageData;else globalThis.ImageData=originalImageData;
 }
});


test('diagnostic opt-in host: exact six layers, one same-pose sample, verified readback; legacy path unchanged',async()=>{
 const legacy=mockGpu();await legacy.r.setFrame(pose(2),{width:64,height:32});
 const ordinary=legacy.created.find(x=>x.label==='linear albedo and luminance squared moment');assert.equal(ordinary.size,64*32*16);assert.equal(ordinary.usage&GPUBufferUsage.COPY_SRC,0);
 await assert.rejects(legacy.r.captureDiagnosticBuffers(),/not enabled/);legacy.r.dispose();
 for(const [traversal,mobileMode] of [['auto','auto'],['compat','safe'],['compat','balanced']]){
  const mock=mockGpu(traversal,mobileMode,'rgba8unorm',true),{r,created}=mock;
  const width=64,height=32,n=width*height;await r.setFrame(pose(2),{width,height,reuseKey:'one'});
  const g=created.find(x=>x.label==='normal/depth guides'),a=created.find(x=>x.label==='diagnostic aux layers');
  assert.equal(g.size,n*16+(traversal==='compat'?144*16:0));assert.equal(a.size,n*96);assert.equal(a.usage&GPUBufferUsage.COPY_SRC,GPUBufferUsage.COPY_SRC);
  assert.equal(r.info.frameStorageBytes,n*132+(traversal==='compat'?144*16:0));
  await assert.rejects(r.captureDiagnosticBuffers(),/exactly one/);await assert.rejects(r.sample(2),/exactly one sample/);
  await r.sample(1,{present:false});assert.equal(mock.swapchainReads,0);assert.equal(r.outputSamples,1);
  await assert.rejects(r.captureDiagnosticBuffers(),/verifyFrame/);await assert.rejects(r.sample(1),/exactly one sample/);
  const gv=new Float32Array(g.bytes.buffer),av=new Float32Array(a.bytes.buffer);for(let i=3;i<gv.length;i+=4)gv[i]=2;
  for(const [i,pixel] of r._expectedProbe.indices.entries()){const d=r._expectedProbe.hits[i]?2:-1;gv[pixel*4+3]=d;if(traversal==='compat')gv[(n+i)*4+3]=d;}
  for(let k=0;k<6;k++)av.fill(k+.25,k*n*4,(k+1)*n*4);
  assert.equal((await r.verifyFrame()).status,'ok');const res=await r.captureDiagnosticBuffers();
  assert.equal(res.width,width);assert.equal(res.height,height);assert.equal(res.samples,1);assert.equal(res.auxLayers,6);assert.equal(res.guides.length,n*4);assert.equal(res.aux.length,n*24);assert.equal(res.guides[3],2);
  for(let k=0;k<6;k++)assert.equal(res.aux[k*n*4],k+.25);
  const readbacks=created.filter(x=>x.label?.startsWith('diagnostic ')&&x.label.endsWith('readback'));assert.equal(readbacks.length,2);assert(readbacks.every(x=>x.destroyed));assert.equal(mock.scopeDepth,0);
  const {indices,hits}=r._expectedProbe;const hit=indices[hits.indexOf(1)],miss=indices[hits.indexOf(0)];
  gv[hit*4+3]=-1;gv[miss*4+3]=2;await assert.rejects(r.captureDiagnosticBuffers(),/did not match verified/);gv[hit*4+3]=2;gv[miss*4+3]=-1;
  av[0]=NaN;await assert.rejects(r.captureDiagnosticBuffers(),/invalid or incomplete/);assert(readbacks.every(x=>x.destroyed));assert.equal(mock.scopeDepth,0);av[0]=.25;
  mock.failScope('internal','mock diagnostic readback failure');await assert.rejects(r.captureDiagnosticBuffers(),/mock diagnostic readback failure/);assert.equal(mock.scopeDepth,0);
  await r.setFrame(pose(2),{width,height,reuseKey:'one'});assert.equal(r.samples,0);await assert.rejects(r.captureDiagnosticBuffers(),/exactly one/);r.dispose();
  assert.equal(res.aux[0],.25,'CPU result remains independent of staging/source after disposal');
 }
});
test('diagnostic allocation limit checks six-layer memory before allocation',async()=>{
 const {r,created}=mockGpu('auto','auto','rgba8unorm',true);
 await assert.rejects(r.setFrame(pose(2),{width:1536,height:1536}),/storage exceeds/);assert.equal(created.length,0);r.dispose();
});

test('opt-in HDR bloom remains in separate buffer across mobile tiles and unchanged geometry reuse',async()=>{
 const mock=mockGpu('compat','safe'),{r,created}=mock;
 const frame={...pose(2),environment:{bloom:{intensity:.3,threshold:1.25,radius:1.5}}};
 await r.setFrame(frame,{width:260,height:130,reuseKey:'orbital'});
 await r.sample(1,{present:false});
 const trace=created.find(x=>x.label==='frame parameters'),post=created.find(x=>x.label==='optical bloom post parameters');
 assert.equal(trace.size,448);assert.equal(post.size,16);
 const unpack=()=>Array.from(new Float32Array(post.bytes.buffer));
 assert.ok(Math.abs(unpack()[0]-.3)<1e-6);assert.deepEqual(unpack().slice(1),[1.25,1.5,0]);
 assert.deepEqual(mock.tileDispatches.map(t=>t.origin),[[0,0],[128,0],[256,0],[0,128],[128,128],[256,128]]);
 assert.deepEqual(Array.from(new Float32Array(trace.bytes.buffer).slice(42,44)),[0,0]);
 await r.setFrame({...frame,environment:{bloom:0}},{width:260,height:130,reuseKey:'orbital'});
 await r.sample(1,{present:false});
 assert.equal(unpack()[0],0);
 r.dispose();assert.equal(post.destroyed,true);
});

test('WGSL compiler errors retain route, line and column and dispose the failed device',async()=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'navigator');let destroyed=false,pipelines=0;
 const device={limits:{maxStorageBufferBindingSize:2**27,maxBufferSize:2**28,maxTextureDimension2D:4096},lost:new Promise(()=>{}),createShaderModule(){return {getCompilationInfo:async()=>({messages:[{type:'error',lineNum:83,linePos:19,message:"unresolved value 'mats'"}]})}},createComputePipelineAsync(){pipelines++;throw Error('must not create pipeline')},destroy(){destroyed=true}};
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{userAgent:'Android',gpu:{requestAdapter:async()=>({info:{vendor:'qualcomm'},requestDevice:async()=>device}),getPreferredCanvasFormat:()=> 'rgba8unorm'}}});
 const canvas={getContext:()=>({unconfigure(){}})};
 try{
  await assert.rejects(WebGpuRenderer.create(canvas),e=>e.name==='ShaderCompilationError'&&e.route==='directional-xz-ropes'&&e.message.includes("83:19 unresolved value 'mats'"));
  assert.equal(pipelines,0);assert.equal(destroyed,true);
 }finally{if(original)Object.defineProperty(globalThis,'navigator',original);else delete globalThis.navigator;}
});


test('opt-in compatible physical preview aborts superseded compute only at completed tile batch; geometry retained',async()=>{
  const mock=mockGpu('compat','balanced'),{r,created,statuses}=mock;
  const raw=pose(2),size={width:768,height:432,reuseKey:'immutable-geometry'};
  await r.setFrame(raw,size);assert.equal(r.supportsPreviewCancellation,true);
  const allocated=created.length,baseWait=mock.completion,baseDispatch=mock.dispatches,baseRender=mock.render,baseCopy=mock.copies,baseReady=statuses.filter(s=>s.state==='sample-ready').length;
  let superseded=false;mock.setWaitHook(n=>{if(n===baseWait+1)superseded=true;});
  await r.sample(1,{present:false,shouldCancel:()=>superseded});
  assert.equal(mock.dispatches-baseDispatch,2); // completed balanced batch, not all six tiles
  assert.equal(mock.completion-baseWait,1);
  assert.equal(mock.render,baseRender);assert.equal(mock.copies,baseCopy);
  assert.equal(r.samples,0);assert.equal(r.outputSamples,0);assert.equal(r._reuseKey,'immutable-geometry');
  assert.equal(statuses.at(-1).state,'preview-cancelled');
  assert.equal(statuses.at(-1).geometryRetained,true);
  assert.equal(statuses.filter(s=>s.state==='sample-ready').length,baseReady);
  assert.equal(mock.scopeDepth,0);
  // A camera-only pose reuses same real geometry, restarts exact sample 0,
  // and a normal complete hidden physical result can then be presented.
  mock.setWaitHook(null);
  await r.setFrame({...raw,camera:{eye:[.2,1,3],target:[0,0,0]}},size);
  assert.equal(created.length,allocated);assert.equal(r.info.geometryReused,true);
  await r.sample(1,{present:false,shouldCancel:()=>false});
  assert.equal(mock.dispatches-baseDispatch,8);assert.equal(r.samples,1);assert.equal(r.outputSamples,1);
  assert(mock.tileDispatches.slice(-6).every(t=>t.sample===0));
  assert.equal(statuses.at(-1).state,'sample-ready');
  await r.present();assert.equal(mock.copies,baseCopy+1);r.dispose();
});

test('opt-in preview cancellation during post wait never presents partial output and preserves geometry',async()=>{
  const mock=mockGpu('compat','balanced'),{r,created,statuses}=mock;
  const raw=pose(2),size={width:768,height:432,reuseKey:'fixed-geometry'};await r.setFrame(raw,size);
  const allocated=created.length,base=mock.completion,baseCopy=mock.copies,baseRender=mock.render;
  let stop=false;mock.setWaitHook(n=>{if(n===base+4)stop=true;}); // 3 compute waits, first post batch complete
  await r.sample(1,{present:false,shouldCancel:()=>stop});
  assert.equal(mock.completion-base,4);assert.equal(mock.render-baseRender,1);assert.equal(mock.copies,baseCopy);
  assert.equal(r.samples,0);assert.equal(r.outputSamples,0);assert.equal(r._reuseKey,'fixed-geometry');
  assert.equal(statuses.at(-1).state,'preview-cancelled');assert.equal(mock.scopeDepth,0);
  mock.setWaitHook(null);
  await r.setFrame({...raw,camera:{eye:[0,1.1,3],target:[0,0,0]}},size);assert.equal(created.length,allocated);
  await r.sample(1,{present:false});assert.equal(r.samples,1);assert.equal(r.outputSamples,1);assert.equal(mock.render-baseRender,4);
  assert(mock.tileDispatches.slice(-6).every(t=>t.sample===0));r.dispose();
});

test('preview cancellation rejects present/final and non-compatible or diagnostic scope without dispatch',async()=>{
  for(const [route,mobile,diagnostics] of [['auto','auto',false],['compat','balanced',true],['compat','balanced',false]]){
    const mock=mockGpu(route,mobile,'rgba8unorm',diagnostics),{r}=mock;
    await r.setFrame(pose(2),{width:64,height:32,reuseKey:'g'});
    await assert.rejects(r.sample(1,{present:true,shouldCancel:()=>true}),/Preview cancellation requires/);
    if(!r.supportsPreviewCancellation)await assert.rejects(r.sample(1,{present:false,shouldCancel:()=>true}),/Preview cancellation requires/);
    assert.equal(mock.dispatches,0);assert.equal(r._reuseKey,'g');r.dispose();
  }
});

test('safe compat preview cancellation bails after one completed tile; real GPU error still rejects and invalidates key',async()=>{
 const mock=mockGpu('compat','safe'),{r,created,statuses}=mock;const raw=pose(2),size={width:384,height:216,reuseKey:'safe-geometry'};
 await r.setFrame(raw,size);const allocated=created.length,base=mock.completion,d=mock.dispatches;
 let stop=false;mock.setWaitHook(n=>{if(n===base+1)stop=true;});
 await r.sample(1,{present:false,shouldCancel:()=>stop});assert.equal(mock.dispatches-d,1);assert.equal(r._reuseKey,'safe-geometry');assert.equal(r.samples,0);assert.equal(r.outputSamples,0);assert.equal(mock.render,0);
 mock.setWaitHook(null);await r.setFrame({...raw,camera:{eye:[0,1.2,3],target:[0,0,0]}},size);assert.equal(created.length,allocated);
 // Cancellation must not mask real GPU validation failure at the boundary.
 const base2=mock.completion;let cancel=false;mock.setWaitHook(n=>{if(n===base2+1){cancel=true;mock.failValidation();}});
 await assert.rejects(r.sample(1,{present:false,shouldCancel:()=>cancel}),/mock validation error/);
 assert.equal(r._reuseKey,null);assert.equal(r.samples,0);assert.equal(r.outputSamples,0);assert.equal(mock.scopeDepth,0);
 assert.equal(statuses.filter(s=>s.state==='sample-ready').length,0);r.dispose();
});

test('experimental clearcoat host selects lazy ABI12, invalidates reuse keys, and restores exact legacy ABI',async()=>{
 const {traceWGSL}=await import('../src/webgpu-shaders.js');
 const mock=mockGpu('fast'),{r,created}=mock;
 const legacy=r.tracePipeline,modules=[];r._legacyTracePipeline=legacy;r._baseClearcoatTrace=traceWGSL;
 r.device.createShaderModule=({code})=>{modules.push(code);return {getCompilationInfo:async()=>({messages:[]})};};
 r.device.createComputePipelineAsync=async()=>({name:'coat',getBindGroupLayout(){return {};}});
 const dry=(w,rgh=.08)=>{const f=pose(2);return {...f,objects:f.objects.map(o=>({...o,material:{color:[.78,.13,.1],roughness:.38,metallic:0,grain:0,clearcoat:w,clearcoatRoughness:rgh}}))};};
 const options={width:64,height:32,reuseKey:'same-caller-key-even-when-coat-edits'};
 await r.setFrame(dry(0),options);assert.equal(r.tracePipeline,legacy);assert.equal(modules.length,0);
 const old=created.filter(x=>x.label==='materials').at(-1);assert.equal(old.size,32);
 await r.setFrame(dry(1),options);assert.equal(r.tracePipeline.name,'coat');assert.equal(r.info.materialFloatStride,12);assert.equal(modules.length,1);assert.ok(old.destroyed);
 const first=created.filter(x=>x.label==='materials').at(-1);assert.equal(first.size,48);assert.equal(new Float32Array(first.bytes.buffer)[8],1);
 await r.setFrame(dry(.5,.25),options);
 const second=created.filter(x=>x.label==='materials').at(-1);assert.equal(new Float32Array(second.bytes.buffer)[8],.5);assert.equal(new Float32Array(second.bytes.buffer)[9],.25);assert.ok(first.destroyed);
 assert.equal(modules.length,1);assert.equal(r.info.geometryReused,false);
 await r.setFrame(dry(0),options);assert.equal(r.tracePipeline,legacy);assert.equal(r.info.materialFloatStride,undefined);assert.equal(created.filter(x=>x.label==='materials').at(-1).size,32);
 r.dispose();
});

test('experimental substrate host lazy ABI12 is separate from clearcoat ABI12 and restores legacy',async()=>{
 const {traceWGSL}=await import('../src/webgpu-shaders.js');
 const mock=mockGpu('fast'),{r,created}=mock;
 const legacy=r.tracePipeline,modules=[];r._legacyTracePipeline=legacy;r._baseClearcoatTrace=traceWGSL;
 r.device.createShaderModule=({code})=>{modules.push(code);return {code,getCompilationInfo:async()=>({messages:[]})};};
 r.device.createComputePipelineAsync=async({compute})=>({name:compute.module.code.includes('fn energySubstrateBrdf')?'substrate':'coat',getBindGroupLayout(){return {};}});
 const dry=(model)=>{const f=pose(2);return {...f,objects:f.objects.map(o=>({...o,material:{color:[.78,.13,.1],roughness:.38,metallic:0,grain:0,...model}}))};};
 const options={width:64,height:32,reuseKey:'same-caller-key-even-when-material-edits'};
 await r.setFrame(dry({energySubstrate:'legacy'}),options);assert.equal(r.tracePipeline,legacy);assert.equal(modules.length,0);
 await r.setFrame(dry({energySubstrate:'paired-fresnel'}),options);assert.equal(r.tracePipeline.name,'substrate');assert.equal(r.info.experimentalSubstrateEnergy,true);assert.equal(r.info.experimentalClearcoat,undefined);assert.equal(modules.length,1);
 const first=created.filter(x=>x.label==='materials').at(-1);assert.equal(first.size,48);assert.equal(new Float32Array(first.bytes.buffer)[10],1);
 await r.setFrame(dry({clearcoat:1,clearcoatRoughness:.08}),options);assert.equal(r.tracePipeline.name,'coat');assert.equal(r.info.experimentalClearcoat,true);assert.equal(r.info.experimentalSubstrateEnergy,undefined);assert.equal(modules.length,2);
 const second=created.filter(x=>x.label==='materials').at(-1);assert.equal(new Float32Array(second.bytes.buffer)[8],1);assert.equal(new Float32Array(second.bytes.buffer)[10],0);
 await assert.rejects(r.setFrame(dry({energySubstrate:'paired-fresnel',clearcoat:1}),options),/substrate/i);
 await r.setFrame(dry({energySubstrate:'legacy'}),options);assert.equal(r.tracePipeline,legacy);assert.equal(r.info.materialFloatStride,undefined);
 await r.setFrame(dry({energySubstrate:'paired-fresnel'}),options);assert.equal(r.tracePipeline.name,'substrate');assert.equal(modules.length,2);r.dispose();
});

test('experimental atmospheric host uses isolated 96B binding, OFF/ON transitions and no stale reuse', async()=>{
 const {traceWGSL}=await import('../src/webgpu-shaders.js');
 const {earthAtmosphere}=await import('../src/physical-atmosphere.js');
 const {r,created}=mockGpu('fast');
 const legacy=r.tracePipeline,modules=[];r._legacyTracePipeline=legacy;r._baseClearcoatTrace=traceWGSL;
 r.device.createShaderModule=({code})=>{modules.push(code);return {code,getCompilationInfo:async()=>({messages:[]})};};
 r.device.createComputePipelineAsync=async({compute})=>({name:compute.module.code.includes('fn atmoSegment')?'atmosphere':'material',getBindGroupLayout(){return {};}});
 const q=on=>({...pose(2),sun:{direction:[0,1,0],angularRadius:0},environment:{fogDensity:0,atmosphere:{...earthAtmosphere,enabled:on}}});
 const opt={width:64,height:32,reuseKey:'same-user-key'};
 await r.setFrame(q(false),opt);assert.equal(r.tracePipeline,legacy);assert.equal(modules.length,0);
 await r.setFrame(q(true),opt);assert.equal(r.tracePipeline.name,'atmosphere');assert.equal(r.info.experimentalPhysicalAtmosphere,true);assert.equal(r.info.atmosphereUniformBytes,96);
 const first=created.find(x=>x.label==='experimental atmosphere parameters');assert.equal(first.size,96);await r.sample(1);
 await r.setFrame(q(true),opt);assert.equal(r.info.geometryReused,false);assert.equal(r.samples,0);assert(first.destroyed);assert.equal(modules.length,1);
 const second=created.filter(x=>x.label==='experimental atmosphere parameters').at(-1);assert.notEqual(first,second);
 await r.setFrame(q(false),opt);assert.equal(r.tracePipeline,legacy);assert.equal(r.info.experimentalPhysicalAtmosphere,undefined);assert(second.destroyed);
 await r.setFrame(q(true),opt);assert.equal(r.tracePipeline.name,'atmosphere');assert.equal(modules.length,1);
 r.diagnostics=true;await assert.rejects(r.setFrame(q(true),opt),/ordinary full-frame R/);r.diagnostics=false;
 r.dispose();assert(created.filter(x=>x.label==='experimental atmosphere parameters').every(x=>x.destroyed));
});

test('ordinary first-hit verification distinguishes same-count mask disagreement, exact match and absent expectation',async()=>{
 for(const traversal of ['fast','compat']){
  const {r,created}=mockGpu(traversal);
  await r.setFrame(pose(2),{width:64,height:32,reuseKey:'same'});await r.sample(1);
  const expected=r._expectedProbe,depths=new Float32Array(created.find(x=>x.label==='normal/depth guides').bytes.buffer);
  const set=(i,depth)=>depths[(traversal==='compat'?64*32+i:expected.indices[i])*4+3]=depth;
  for(let i=0;i<expected.hits.length;i++)set(i,expected.hits[i]?2:-1);
  let a=expected.hits.indexOf(1),b=expected.hits.indexOf(0);assert(a>=0&&b>=0);
  set(a,-1);set(b,2);
  const mismatch=await r.verifyFrame();assert.equal(mismatch.status,'ok');assert.equal(mismatch.maskStatus,'mismatch');assert.equal(mismatch.maskMatches,142);assert.equal(mismatch.missingHitPixels,1);assert.equal(mismatch.unexpectedHitPixels,1);assert.equal(mismatch.hitPixels,mismatch.expectedHitPixels);
  await r.setFrame(pose(2),{width:64,height:32,reuseKey:'same'});await r.sample(1);set(a,2);set(b,-1);
  const exact=await r.verifyFrame();assert.equal(exact.status,'ok');assert.equal(exact.maskStatus,'match');assert.equal(exact.maskMatches,144);
  const moved={...pose(2),camera:{eye:[0,1,4],target:[0,0,0]}};
  await r.setFrame(moved,{width:64,height:32,reuseKey:'same'});assert.equal(r._expectedProbe,null);await r.sample(1);
  const absent=await r.verifyFrame();assert.equal(absent.status,'ok');assert.equal(absent.maskStatus,'not-compared');assert.equal(absent.maskMatches,null);assert.equal(absent.expectedHitPixels,null);
  r.dispose();
 }
});

test('atmosphere and diagnostic exact-agreement routes refuse positive mismatches and invalid depths',async()=>{
 const {traceWGSL}=await import('../src/webgpu-shaders.js');const {earthAtmosphere}=await import('../src/physical-atmosphere.js');
 for(const diagnostics of [false,true]){
  const {r,created}=mockGpu('fast','auto','rgba8unorm',diagnostics);
  r._legacyTracePipeline=r.tracePipeline;r._baseClearcoatTrace=traceWGSL;
  r.device.createShaderModule=({code})=>({code,getCompilationInfo:async()=>({messages:[]})});
  r.device.createComputePipelineAsync=async()=>({getBindGroupLayout(){return {};}});
  const f=diagnostics?pose(2):{...pose(2),sun:{direction:[0,1,0],angularRadius:0},environment:{fogDensity:0,atmosphere:{...earthAtmosphere,enabled:true}}};
  const opts={width:64,height:32};
  for(const fault of ['mismatch','invalid','match']){
   await r.setFrame(f,opts);await r.sample(1,{present:false});
   const expected=r._expectedProbe,d=new Float32Array(created.filter(x=>x.label==='normal/depth guides').at(-1).bytes.buffer);
   for(const [i,p] of expected.indices.entries())d[4*p+3]=expected.hits[i]?2:-1;
   if(fault==='mismatch'){const miss=expected.hits.indexOf(0);assert(miss>=0);d[4*expected.indices[miss]+3]=2;}
   if(fault==='invalid')d[4*expected.indices[0]+3]=NaN;
   const report=await r.verifyFrame();assert.equal(report.status,fault==='match'?expected.expectedHitPixels?'ok':'sky-only':'unavailable');assert.equal(report.maskStatus,fault==='invalid'?'invalid-depth':fault);
   if(fault==='mismatch'){assert(report.hitPixels>0);assert.equal(report.unexpectedHitPixels,1);assert.match(report.reason,/Cause not established/);}
  }
  r.dispose();
 }
});

test('strict diagnostic camera-only reuse re-establishes the current CPU mask without GPU scene upload',async()=>{
 const {buildGpuScene}=await import('../src/gpu-scene.js'),{probePackedScene}=await import('../src/gpu-compat.js');
 for(const traversal of ['fast','compat']){
  const {r,created}=mockGpu(traversal,'auto','rgba8unorm',true),opts={width:64,height:32,reuseKey:'same'};
  await r.setFrame(pose(2),opts);const previous=r._expectedProbe.key;
  const moved={...pose(2),camera:{eye:[0,1,4],target:[0,0,0]}};
  const allocations=created.length;await r.setFrame(moved,opts);assert.equal(created.length,allocations);assert.equal(r._expectedProbe,null);assert.equal(r.info.geometryReused,true);
  await r.sample(1,{present:false});const expected=probePackedScene(buildGpuScene(moved),r._params,64,32);assert.notEqual(expected.key,previous);
  const d=new Float32Array(created.find(x=>x.label==='normal/depth guides').bytes.buffer);
  for(const [i,p] of expected.indices.entries())d[(traversal==='compat'?64*32+i:p)*4+3]=expected.hits[i]?2:-1;
  const result=await r.verifyFrame();assert.equal(result.maskStatus,'match');assert.equal(result.status,'ok');assert.equal(r._expectedProbe.key,expected.key);
  r.dispose();
 }
});

test('shelter family switches never honour an old caller geometry key or stale material pipeline',async()=>{
 const {traceWGSL}=await import('../src/webgpu-shaders.js');
 const {r,created}=mockGpu('fast');
 const legacy=r.tracePipeline,modules=[];r._legacyTracePipeline=legacy;r._baseClearcoatTrace=traceWGSL;
 r.device.createShaderModule=({code})=>{modules.push(code);return {code,getCompilationInfo:async()=>({messages:[]})};};
 r.device.createComputePipelineAsync=async()=>({name:'shelter',getBindGroupLayout(){return {};}});
 const f=kind=>({...pose(2),objects:[{mesh,position:[0,0,0],material:{kind,color:[.5,.4,.3],grain:1}}]});
 const opt={width:64,height:32,reuseKey:'same-caller-key'};
 const kind=()=>new Float32Array(created.filter(b=>b.label==='materials').at(-1).bytes.buffer)[7];
 await r.setFrame(f('moss'),opt);assert.equal(kind(),10);assert.equal(r.tracePipeline,legacy);
 await r.setFrame(f('moss-cushion'),opt);assert.equal(kind(),55);assert.equal(r.tracePipeline.name,'shelter');assert.equal(modules.length,1);assert.equal(r.info.geometryReused,false);assert.equal(r._reuseKey,null);
 await r.setFrame(f('crystal-membrane'),opt);assert.equal(kind(),54);assert.equal(modules.length,1);assert.equal(r.info.geometryReused,false);assert.equal(r._reuseKey,null);
 await r.setFrame(f('moss'),opt);assert.equal(kind(),10);assert.equal(r.tracePipeline,legacy);assert.equal(r.info.geometryReused,false);
 await r.setFrame(f('moss'),opt);assert.equal(r.info.geometryReused,true);
 const alias=f(undefined);alias.objects[0].material.materialName='moss-cushion';
 await assert.rejects(r.setFrame(alias,opt),/explicit matching material.kind/);assert.equal(kind(),10);assert.equal(r.tracePipeline,legacy);assert.equal(modules.length,1);
 r.dispose();
});

test('shelter unsupported live combination fails before replacing ordinary verified scene',async()=>{
 const {traceWGSL}=await import('../src/webgpu-shaders.js');
 const {r,created}=mockGpu('fast'),legacy=r.tracePipeline;
 r._legacyTracePipeline=legacy;r._baseClearcoatTrace=traceWGSL;
 const modules=[];r.device.createShaderModule=({code})=>{modules.push(code);return {code,getCompilationInfo:async()=>({messages:[]})};};
 r.device.createComputePipelineAsync=async()=>({getBindGroupLayout(){return {};}});
 const opt={width:64,height:32,reuseKey:'same'};
 await r.setFrame(pose(2),opt);const allocated=created.length,old=created.filter(x=>x.label==='materials').at(-1);
 const bad={...pose(2),objects:[{mesh,material:{kind:'moss-cushion',color:[.3,.5,.2]}},{mesh,material:{kind:'water',color:[.2,.3,.4]}}]};
 await assert.rejects(r.setFrame(bad,opt),/Shelter materials require ordinary dry opaque/);
 assert.equal(created.length,allocated);assert.equal(modules.length,0);assert.equal(old.destroyed,undefined);assert.equal(r.tracePipeline,legacy);r.dispose();
});
