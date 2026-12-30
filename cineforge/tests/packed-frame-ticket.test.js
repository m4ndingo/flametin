import test from 'node:test';
import assert from 'node:assert/strict';
import {WebGpuRenderer,packGpuParams} from '../src/webgpu-renderer.js';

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

import {createProjectCatalog} from '../src/project-catalog.js';
import {fingerprintPackedOrdinary} from '../src/packed-frame-fingerprint.js';
import {prepareOrdinaryGpuFrame} from '../src/gpu-preparation-core.js';
const cat=createProjectCatalog();
const scopeKey='revision|1280x720|64spp|filter-final|codec|device';
const f=await cat.ensure('kinema');
const opt={width:96,height:54,scopeKey};
const sha=(await import('node:crypto')).createHash;
const hashes=(created)=>Object.fromEntries(created.filter(b=>['triangles','BVH','materials','frame parameters','optical bloom post parameters','threaded BVH directional ropes','threaded BVH escapes'].includes(b.label)&&!b.destroyed).map(b=>[b.label,sha('sha256').update(b.bytes).digest('hex')]));

for(const mode of ['balanced','safe'])test('actual owned ticket upload matches stock and nonconsecutive hit needs no GPU '+mode,async()=>{
 const stock=mockGpu('compat',mode),candidate=mockGpu('compat',mode);
 const frames=[f.frame(0),f.frame(1),f.frame(0),f.frame(2),f.frame(1)],keys=new Map();
 let receipts=[];
 const traversalDetail=mode==='balanced'?'directional-xz-ropes':'escape-left-first';
 for(let i=0;i<frames.length;i++){
  const frame=frames[i];await stock.r.setFrame(frame,opt);
  const oldCreated=candidate.created.length,oldWrites=candidate.writes.length,oldSubmits=candidate.submitted.length;
  const ticket=await prepareOrdinaryFingerprint(frame,{...opt,traversalDetail,format:'rgba8unorm'});
  assert(ticket.fingerprint);
  const reused=keys.has(ticket.fingerprint);receipts.push({reused,fingerprint:ticket.fingerprint});
  if(reused){assert(discardOrdinaryFingerprint(ticket));assert.equal(candidate.created.length,oldCreated);assert.equal(candidate.writes.length,oldWrites);assert.equal(candidate.submitted.length,oldSubmits);}
  else{await candidate.r.setPreparedFingerprintFrame(ticket,{scopeKey});assert.deepEqual(hashes(candidate.created),hashes(stock.created));keys.set(ticket.fingerprint,i);await candidate.r.sample(1,{present:false,filter:true});}
 }
 assert.deepEqual(receipts.map(r=>r.reused),[false,false,true,false,true]);assert.equal(receipts[0].fingerprint,receipts[2].fingerprint);assert.equal(receipts[1].fingerprint,receipts[4].fingerprint);
 stock.r.dispose();candidate.r.dispose();
});
test('ticket upload cancellation and supersession leave no unverified new output',async()=>{
 const m=mockGpu('compat','balanced'),r=m.r;
 const ac=new AbortController();const t=await prepareOrdinaryFingerprint(f.frame(0),ticketOpts);ac.abort();await assert.rejects(r.setPreparedFingerprintFrame(t,{scopeKey,signal:ac.signal}),/cancelled/);assert.equal(m.created.length,0);assert(discardOrdinaryFingerprint(t));
 const ticket=await prepareOrdinaryFingerprint(f.frame(0),ticketOpts);
 const pending=r.setPreparedFingerprintFrame(ticket,{scopeKey}),next=r.setFrame(f.frame(1),opt);
 await assert.rejects(pending,/cancelled/);await next;assert(m.created.length>0);
 r.dispose();
});
test('packed fingerprint isolates format, traversal, namespace, geometry, params, phase; invalid packed NaN no key',async()=>{
 const a=prepareOrdinaryGpuFrame(f.frame(0),{width:96,height:54,traversalDetail:'directional-xz-ropes'}),b=prepareOrdinaryGpuFrame(f.frame(1),{width:96,height:54,traversalDetail:'directional-xz-ropes'});
 const p=x=>fingerprintPackedOrdinary({...x,format:'rgba8unorm',scopeKey});
 const A=await p(a),B=await p(b);assert(A&&B);assert.notEqual(A,B);
 assert.notEqual(await fingerprintPackedOrdinary({...a,format:'bgra8unorm',scopeKey}),A);
 assert.notEqual(await fingerprintPackedOrdinary({...a,format:'rgba8unorm',scopeKey:scopeKey+'2'}),A);
 a.scene.materials[0]=NaN;assert.equal(await p(a),null);
});
import {prepareOrdinaryFingerprint,discardOrdinaryFingerprint} from '../src/packed-frame-ticket.js';
const ticketOpts={...opt,traversalDetail:'directional-xz-ropes',format:'rgba8unorm'};
test('CPU opaque ticket acquired before renderer, consumed once without rebuilding, owned bytes unaffected by caller mutation',async()=>{
 const frame=structuredClone(f.frame(0)),a=await prepareOrdinaryFingerprint(frame,ticketOpts),b=await prepareOrdinaryFingerprint(f.frame(0),ticketOpts);
 assert(Object.isFrozen(a));assert.equal(a.fingerprint,b.fingerprint);assert.deepEqual(Object.keys(a).sort(),['fingerprint','format','height','scopeKey','traversalDetail','width']);
 frame.objects[0].mesh.positions[0]+=1000;frame.camera.eye[0]+=20;
 const stock=mockGpu('compat','balanced'),candidate=mockGpu('compat','balanced');
 await stock.r.setFrame(f.frame(0),opt);const result=await candidate.r.setPreparedFingerprintFrame(a,{scopeKey});assert.deepEqual(result,{reused:false,fingerprint:a.fingerprint});assert.deepEqual(hashes(candidate.created),hashes(stock.created));
 const allocations=candidate.created.length;await assert.rejects(candidate.r.setPreparedFingerprintFrame(a,{scopeKey}),{code:'fingerprint-unsupported'});assert.equal(candidate.created.length,allocations);
 assert.equal(discardOrdinaryFingerprint(b),true);await assert.rejects(candidate.r.setPreparedFingerprintFrame(b,{scopeKey}),{code:'fingerprint-unsupported'});
 let got=0;const forged={get width(){got++;return 96}};await assert.rejects(candidate.r.setPreparedFingerprintFrame(forged,{scopeKey}),{code:'fingerprint-unsupported'});assert.equal(got,0);stock.r.dispose();candidate.r.dispose();
});
test('ticket exact scope/format/traversal, unsupported authored route and aborted preflight',async()=>{
 const safe=mockGpu('compat','safe'),balanced=mockGpu('compat','balanced','bgra8unorm');
 for(const [m,opts] of [[safe,ticketOpts],[balanced,ticketOpts],[safe,{...ticketOpts,traversalDetail:'escape-left-first',scopeKey:'different'}]]){
  const ticket=await prepareOrdinaryFingerprint(f.frame(0),opts);await assert.rejects(m.r.setPreparedFingerprintFrame(ticket,{scopeKey}),{code:'fingerprint-unsupported'});assert.equal(m.created.length,0);
 }
 const invalid=structuredClone(f.frame(0));invalid.camera.freeInspection=true;await assert.rejects(prepareOrdinaryFingerprint(invalid,ticketOpts),{code:'fingerprint-unsupported'});
 const ac=new AbortController();ac.abort();await assert.rejects(prepareOrdinaryFingerprint(f.frame(0),{...ticketOpts,signal:ac.signal}),/cancelled/);
 const t=await prepareOrdinaryFingerprint(f.frame(0),{...ticketOpts,traversalDetail:'escape-left-first'});const res=await safe.r.setPreparedFingerprintFrame(t,{scopeKey});assert.equal(res.fingerprint,t.fingerprint);safe.r.dispose();balanced.r.dispose();
});

test('protected material, lighting, camera and non-plain input stay outside public ordinary preflight',async()=>{
 const mutations=[
  frame=>{frame.camera.aperture=.1;},
  frame=>{frame.camera.shutter={duration:.02};},
  frame=>{frame.camera.guidedEntrancePort={};},
  frame=>{frame.camera.medium='auto-inspection';},
  frame=>{frame.spotLight={};},
  frame=>{frame.areaLights=[{kind:'rect',id:'rect',center:[0,2,0],axisU:[1,0,0],axisV:[0,0,1],width:1,height:1,color:[1,1,1],radiance:1}];},
  frame=>{frame.objects[0].mesh.positions=new Float32Array(new SharedArrayBuffer(12));},
  frame=>{frame.extra=frame;},
  frame=>Object.defineProperty(frame,'extra',{enumerable:true,get(){throw Error('must not evaluate');}})
 ];
 for(const mutate of mutations){const raw=structuredClone(f.frame(0));mutate(raw);await assert.rejects(prepareOrdinaryFingerprint(raw,ticketOpts),{code:'fingerprint-unsupported'});}
 const ticket=await prepareOrdinaryFingerprint(f.frame(0),ticketOpts);
 const m=mockGpu('fast','balanced');await assert.rejects(m.r.setPreparedFingerprintFrame(ticket,{scopeKey}),/requires ordinary compatible/);assert(discardOrdinaryFingerprint(ticket));assert.equal(m.created.length,0);m.r.dispose();
});
test('digest absence and incomplete/wrong packed data cannot authorize cache hits',async()=>{
 const a=prepareOrdinaryGpuFrame(f.frame(0),{width:96,height:54,traversalDetail:'directional-xz-ropes'});
 assert.equal(await fingerprintPackedOrdinary({...a,format:'rgba8unorm',scopeKey},{}),null);
 assert.equal(await fingerprintPackedOrdinary({...a,format:'rgba8unorm',scopeKey,escapes:new Uint32Array(1)}),null);
 assert.equal(await fingerprintPackedOrdinary({...a,format:'rgba8unorm',scopeKey,width:97}),null);
 const original=a.params.f32[42];a.params.f32[42]=2;assert.equal(await fingerprintPackedOrdinary({...a,format:'rgba8unorm',scopeKey}),null);a.params.f32[42]=original;
 const ticket=await prepareOrdinaryFingerprint(f.frame(0),ticketOpts);assert(discardOrdinaryFingerprint(ticket));
});
