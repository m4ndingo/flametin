import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {WebGpuRenderer} from '../src/webgpu-renderer.js';
import {films} from '../examples/films.js';
import {box} from '../src/geometry.js';
import {createFramePreparation} from '../src/frame-preparation.js';
import {createProjectParameters,updateProjectParameter,applyProjectParameters,commitParameterBase} from '../src/project-parameters.js';
import {ObservedNodeFrameWorker,actual} from './c68-public-combined-worker-adapter.mjs';
import {bytes,hash} from './c68-public-parity.mjs';
const noop=()=>{};
function mockGpu(traversal='compat',mobile='balanced',options={}){
 globalThis.GPUTextureUsage={COPY_DST:2,RENDER_ATTACHMENT:16,COPY_SRC:1};
 globalThis.GPUBufferUsage={STORAGE:128,COPY_DST:8,COPY_SRC:4,UNIFORM:64,MAP_READ:1};
 globalThis.GPUMapMode={READ:1};
 const buffers=[],writes=[],statuses=[],scopes=[];let dispatches=0,statusHook=null,allocationHook=null,lose;
 const pass=()=>({setPipeline:noop,setBindGroup:noop,dispatchWorkgroups(){dispatches++;},setScissorRect:noop,draw:noop,end:noop});
 const device={limits:{maxBufferSize:2**28,maxStorageBufferBindingSize:2**27,maxTextureDimension2D:4096,maxComputeWorkgroupsPerDimension:65535},lost:new Promise(resolve=>{lose=resolve;}),
   queue:{writeBuffer(b,offset,data){b.data.set(bytes(data),offset);writes.push({label:b.label,offset,dataBytes:data.byteLength});},submit:noop,async onSubmittedWorkDone(){}},
   createBuffer(d){const b={...d,data:new Uint8Array(d.size),destroy(){this.destroyed=true;},async mapAsync(){},getMappedRange(){return this.data.buffer;},unmap:noop};buffers.push(b);allocationHook?.(b);return b;},
   createTexture(){return {createView(){return {};},destroy:noop};},createBindGroup(){return {};},
   createCommandEncoder(){return {beginComputePass:pass,beginRenderPass:pass,copyTextureToTexture:noop,copyBufferToBuffer(src,from,dst,to,size){dst.data.set(src.data.subarray(from,from+size),to);},finish(){return {};}};},
   pushErrorScope(f){scopes.push(f);},async popErrorScope(){assert(scopes.pop());return null;},destroy:noop};
 const context={configure:noop,unconfigure:noop,getCurrentTexture(){return {};}};
 const r=new WebGpuRenderer({width:64,height:32},{info:{}},device,context,'rgba8unorm',event=>{statuses.push(event.state);statusHook?.(event);},traversal,mobile,options);
 r.tracePipeline=r.presentPipeline={getBindGroupLayout(){return {};}};
 return {r,device,buffers,writes,statuses,scopes,setStatusHook:f=>{statusHook=f;},setAllocationHook:f=>{allocationHook=f;},lose:()=>lose({reason:'destroyed',message:'test device lost'}),dispatches:()=>dispatches,read:label=>buffers.findLast(b=>b.label===label)};
}
const transfer=films.find(f=>f.id==='transfer'),edit=id=>[['exposure',1.45],['sunAzimuth',12],['ambient',.7],['fov',3],['roughness',-.15],['metallic',.1],['materialTint',[.85,.76,.93]],['cameraOffset',[.1,0,.2]],['toneHighlights',.2]].reduce((p,[id,v])=>updateProjectParameter(p,id,v),createProjectParameters(id));
const dims={width:64,height:32};
const tiny={objects:[{mesh:box()}],camera:{eye:[0,1,3],target:[0,0,0]}};
const withWorker=async(fn,id='transfer',module='')=>{const c=createFramePreparation({WorkerClass:ObservedNodeFrameWorker});try{const q=new URLSearchParams({film:id,t:id==='arcus'?'4':'.3'});if(module)q.set('module',module);await c.load(q,{prepareFrame:false});return await fn(c,actual.at(-1));}finally{c.dispose();await Promise.all(actual.filter(x=>x.terminated).map(x=>x.exit));}};
const waitFor=async pred=>{const start=performance.now();while(!pred()){if(performance.now()-start>5000)throw Error('worker stage timeout');await delay(5);}};
const statuses=m=>m.statuses.filter(s=>s==='frame-ready').length;
function assertHostPackParity(a,b,ropeLabel){
 for(const label of ['triangles','BVH','materials',ropeLabel])assert.equal(Buffer.compare(bytes(a.read(label).data),bytes(b.read(label).data)),0,label);
 assert.equal(Buffer.compare(bytes(a.r._params.f32),bytes(b.r._params.f32)),0);
 assert.equal(Buffer.compare(bytes(a.r._params.postF32),bytes(b.r._params.postF32)),0);
 assert.deepEqual(a.r._expectedProbe,b.r._expectedProbe);
 for(const k of ['triangleCount','nodeCount','materialCount','sceneBytes','frameStorageBytes','compactProbe','pointLightCount','geometryReused'])assert.equal(a.r.info[k],b.r.info[k],k);
}
function syntheticGuide(m,flip=false){const r=m.r,g=new Float32Array(m.read('normal/depth guides').data.buffer);for(let i=0;i<r._expectedProbe.indices.length;i++)g[(r.width*r.height+i)*4+3]=r._expectedProbe.hits[i]?1:-1;if(flip){const k=r.width*r.height*4+3;g[k]=g[k]===-1?1:-1;}}
for(const [mobile,ropeLabel] of [['balanced','threaded BVH directional ropes'],['safe','threaded BVH escapes']])test('actual renderer owned combined Worker R vs ordinary setFrame uploads and verification '+mobile,async()=>withWorker(async(c,w)=>{
 const p=mobile==='balanced'?edit('transfer'):commitParameterBase(edit('transfer')),snapshot=structuredClone(p),t=.3,raw=applyProjectParameters(transfer.frame(t),snapshot),a=mockGpu('compat',mobile),b=mockGpu('compat',mobile);
 try{
  await a.r.setFrame(raw,dims);
  const pending=b.r.setOrdinaryWorkerFrame(c,{time:t,parameters:p,...dims}); // sync owned snapshot
  p.values.exposure=3.9;p.baseValues.exposure=.5;
  await pending;assertHostPackParity(a,b,ropeLabel);
  assert.equal(b.r._probeFrame,null);assert.equal(b.r._reuseKey,null);assert.equal(b.r.samples,0);assert.equal(b.r.outputSamples,0);assert.equal(statuses(b),1);assert(b.r.info.workerOrdinaryPreparation);assert.equal(b.r.info.workerOrdinaryPreparation.projectId,'transfer');assert.equal(b.r.info.workerOrdinaryPreparation.time,t);assert.equal(b.r.info.workerOrdinaryPreparation.parameterMode,snapshot.mode);assert.equal(w.dispatched.filter(r=>r.kind==='pack-ordinary-r').length,1);assert.equal(w.dispatched.at(-1).inputTypedBytes,0);
  await a.r.sample(1,{present:false,filter:false});await b.r.sample(1,{present:false,filter:false});
  for(const label of ['frame parameters','optical bloom post parameters'])assert.equal(Buffer.compare(bytes(a.read(label).data),bytes(b.read(label).data)),0,label);
  assert.equal(a.dispatches(),b.dispatches());syntheticGuide(a);syntheticGuide(b);
  const va=await a.r.verifyFrame(),vb=await b.r.verifyFrame();assert.deepEqual(va,vb);assert.equal(vb.maskStatus,'match');assert.equal(vb.status,'ok');
  a.r._probeResult=null;b.r._probeResult=null;syntheticGuide(a,true);syntheticGuide(b,true);const wa=await a.r.verifyFrame(),wb=await b.r.verifyFrame();assert.deepEqual(wa,wb);assert.equal(wb.maskStatus,'mismatch');assert.equal(wb.status,'ok'); // legacy presence policy unchanged
  assert.equal(b.scopes.length,0);
  await b.r.setFrame(raw,{...dims,reuseKey:'new-key'});assert.equal(b.r.info.workerOrdinaryPreparation,undefined);assert.equal(b.r.info.geometryReused,false);assert.equal(b.r._probeFrame,raw);
 }finally{a.r.dispose();b.r.dispose();}
}));
test('hard cancel before worker reply preserves previous exact geometry; no frame-ready from cancelled generation', {timeout:30000},async()=>withWorker(async(c,w)=>{
 const m=mockGpu();try{
  await m.r.setFrame(tiny,dims);const old=m.r._sceneBuffers;await m.r.sample(1,{present:false,filter:false});const before=statuses(m),a=new AbortController();
  const pending=m.r.setOrdinaryWorkerFrame(c,{time:.3,parameters:edit('transfer'),...dims,signal:a.signal});const observed=assert.rejects(pending,{name:'AbortError'});
  await waitFor(()=>w.dispatched.at(-1).kind==='pack-ordinary-r');a.abort();await observed;assert(w.terminated&&c.closed);await w.exit;
  assert.equal(m.r._sceneBuffers,old);assert.equal(m.r.samples,1);assert.equal(statuses(m),before);assert(m.buffers.every(b=>!b.destroyed));
 }finally{m.r.dispose();}
}));
test('cancellation during real host upload releases only unfinished generation and never announces frame-ready',async()=>withWorker(async c=>{
 const m=mockGpu(),a=new AbortController();try{
  m.setAllocationHook(b=>{if(b.label==='triangles')a.abort();});
  await assert.rejects(m.r.setOrdinaryWorkerFrame(c,{time:.3,parameters:edit('transfer'),...dims,signal:a.signal}),{name:'AbortError'});
  assert.equal(statuses(m),0);assert.equal(m.r.traceGroup,null);assert.equal(m.r.samples,0);assert(m.buffers.length&&m.buffers.every(b=>b.destroyed));assert.equal(m.scopes.length,0);
  m.setAllocationHook(null);await m.r.setFrame(tiny,dims);assert.equal(statuses(m),1);assert(m.r.traceGroup);
 }finally{m.r.dispose();}
}));
test('renderer device-limit refusal occurs before resource replacement and keeps valid previous scene',async()=>withWorker(async c=>{
 const m=mockGpu();try{await m.r.setFrame(tiny,dims);const old=m.r._sceneBuffers;await m.r.sample(1,{present:false,filter:false});const before=statuses(m);m.device.limits.maxStorageBufferBindingSize=10000;
  await assert.rejects(m.r.setOrdinaryWorkerFrame(c,{time:.3,parameters:edit('transfer'),...dims}),/storage exceeds WebGPU adapter limits/);
  assert.equal(statuses(m),before);assert.equal(m.r._sceneBuffers,old);assert.equal(m.r.samples,1);assert(m.buffers.every(b=>!b.destroyed));assert.equal(m.scopes.length,0);
 }finally{m.r.dispose();}
}));
test('reentrant normal setFrame supersedes worker preparation at building status, no old request sent',async()=>withWorker(async(c,w)=>{
 const m=mockGpu();let next;try{m.setStatusHook(event=>{if(event.state==='building'&&!next){m.setStatusHook(null);next=m.r.setFrame(tiny,dims);}});
  await assert.rejects(m.r.setOrdinaryWorkerFrame(c,{time:.3,parameters:edit('transfer'),...dims}),{name:'AbortError'});await next;assert.equal(w.dispatched.filter(q=>q.kind==='pack-ordinary-r').length,0);assert.equal(statuses(m),1);assert.equal(m.r._probeFrame,tiny);
 }finally{m.r.dispose();}
}));
test('device loss during active scene Worker preparation aborts Worker and no replacement accepted', {timeout:30000},async()=>withWorker(async(c,w)=>{
 const m=mockGpu();try{const p=m.r.setOrdinaryWorkerFrame(c,{time:.3,parameters:edit('transfer'),...dims}),observed=assert.rejects(p);await waitFor(()=>w.dispatched.at(-1).kind==='pack-ordinary-r');m.lose();await observed;assert(m.r.lost);assert(c.closed&&w.terminated);assert.equal(statuses(m),0);assert.equal(m.r.traceGroup??null,null);await w.exit;}
 finally{m.r.dispose();}
}));
test('renderer command refuses arbitrary packet/client, extra pose/reuseKey and protected renderer routes',async()=>withWorker(async(c,w)=>{
 const m=mockGpu(),opts={time:.3,parameters:edit('transfer'),...dims},n=w.dispatched.length;try{
  await assert.rejects(m.r.setOrdinaryWorkerFrame({packet:{scene:{}}},opts),/no autorizado/);
  await assert.rejects(m.r.setOrdinaryWorkerFrame(c,{...opts,reuseKey:'x'}),/Unsupported/);
  await assert.rejects(m.r.setOrdinaryWorkerFrame(c,{...opts,signal:{}}),/AbortSignal/);
  await assert.rejects(m.r.setOrdinaryWorkerFrame(c,{...opts,pose:{eye:[0,1,2]}}),/Unsupported/);
  for(const [traversal,mobile,settings] of [['fast','auto',{}],['compat','balanced',{diagnostics:true}],['compat','balanced',{previewOptics:'split2'}],['compat','balanced',{guidedEntrancePort:true}]]){
   const q=mockGpu(traversal,mobile,settings);try{await assert.rejects(q.r.setOrdinaryWorkerFrame(c,opts),/compatible R Worker still only/);}finally{q.r.dispose();}
  }assert.equal(w.dispatched.length,n);assert.equal(statuses(m),0);
 }finally{m.r.dispose();}
}));

test('renderer dispose while selected scene Worker pack active terminates client and never creates buffers', {timeout:30000},async()=>withWorker(async(c,w)=>{
 const m=mockGpu();try{const p=m.r.setOrdinaryWorkerFrame(c,{time:.3,parameters:edit('transfer'),...dims}),observed=assert.rejects(p);await waitFor(()=>w.dispatched.at(-1).kind==='pack-ordinary-r');m.r.dispose();await observed;assert(c.closed&&w.terminated);assert.equal(m.buffers.length,0);assert.equal(statuses(m),0);await w.exit;}finally{m.r.dispose();}
}));

test('public Worker receipt independent of mutable telemetry; ordinary raw path cancels receipt',async()=>withWorker(async c=>{
 const m=mockGpu();try{
  m.setStatusHook(event=>{if(event.state==='frame-ready'){event.info.workerOrdinaryPreparation.projectId='forged';event.info.workerOrdinaryPreparation.timings.buildMs=-1;}});
  await m.r.setOrdinaryWorkerFrame(c,{time:.3,parameters:edit('transfer'),...dims});
  const r=m.r.getOrdinaryWorkerReceipt();assert.equal(r.projectId,'transfer');assert(Object.isFrozen(r));assert(Object.isFrozen(r.timings));assert(r.timings.buildMs>=0);
  m.r.info.workerOrdinaryPreparation.projectId='forged-direct';assert.equal(m.r.getOrdinaryWorkerReceipt(),r);assert.equal(r.projectId,'transfer');
  m.setStatusHook(null);await m.r.setFrame(tiny,dims);assert.equal(m.r.getOrdinaryWorkerReceipt(),null);assert.equal(m.r.info.workerOrdinaryPreparation,undefined);
 }finally{m.r.dispose();}
}));
