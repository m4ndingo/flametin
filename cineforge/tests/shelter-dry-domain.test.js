import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {film} from '../examples/shelter-materials.js';
import {box,material,sphere} from '../src/engine.js';
import {WebGpuRenderer,packGpuParams,DRY_DOMAIN_PROFILE} from '../src/webgpu-renderer.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {traceWGSL,presentWGSL} from '../src/webgpu-shaders.js';
import {specializeShelterDry} from '../src/shelter-dry-domain.js';
const width=192,height=108,intent={width,height};
const bytes=v=>typeof v==='string'?new TextEncoder().encode(v):ArrayBuffer.isView(v)?new Uint8Array(v.buffer,v.byteOffset,v.byteLength):new Uint8Array(v);
const sha=v=>createHash('sha256').update(bytes(v)).digest('hex');
const SHA={stock:'8c3ed6f400813bed735ac3bbccf9d5df900a8711723bb7ace955bf4272559b00',shelter:'6169f75ba9ff3727610c92a3e43beee4bd00c84efb551d58ad37387c486348a1'};
const pose=t=>structuredClone(film.frame(t));
async function waitForTrace(calls){for(let i=0;i<200;i++){if(calls.includes('trace'))return;await new Promise(r=>setTimeout(r,5));}throw Error('test trace compile was not reached');}
function setup({failTrace=false,holdTrace=null,hook=null,userAgent='',adapterInfo={}}={}){
 const calls=[],modules=[],buffers=[],scopes=[],dispatches=[],states=[],pipelines=[];
 globalThis.GPUTextureUsage={COPY_DST:2,RENDER_ATTACHMENT:16,COPY_SRC:1};globalThis.GPUBufferUsage={STORAGE:128,COPY_DST:8,COPY_SRC:4,UNIFORM:64,MAP_READ:1};globalThis.GPUMapMode={READ:1};
 let resolveLost;const lost=new Promise(r=>resolveLost=r),noop=()=>{};
 const pass={setPipeline:p=>pipelines.push(p.code),setBindGroup:noop,dispatchWorkgroups(x,y){dispatches.push([x,y])},draw:noop,end:noop};
 const device={
  limits:{maxStorageBufferBindingSize:2**27,maxBufferSize:2**28,maxTextureDimension2D:8192,maxComputeWorkgroupsPerDimension:65535,maxStorageBuffersPerShaderStage:8,maxBindingsPerBindGroup:16},
  lost,queue:{writeBuffer(b,o,a){b.bytes.set(bytes(a),o)},submit:noop,async onSubmittedWorkDone(){}},
  createShaderModule({label,code}){modules.push({label,code});return {code,async getCompilationInfo(){return{messages:[]}}}},
  async createComputePipelineAsync(o){calls.push('trace');if(holdTrace)await holdTrace;if(failTrace)throw Error('test trace compile failure');return {code:o.compute.module.code,getBindGroupLayout(){return{}}}},
  async createRenderPipelineAsync(o){calls.push('post');return {code:o.vertex.module.code,getBindGroupLayout(){return{}}}},
  createBuffer(o){const b={...o,bytes:new Uint8Array(o.size),destroy(){this.destroyed=true}};buffers.push(b);return b},
  createTexture(o){return {...o,createView(){return{}},destroy:noop}},createBindGroup(){return{}},
  createCommandEncoder(){return {beginComputePass(){return pass},beginRenderPass(){return pass},copyTextureToTexture:noop,finish(){return{}}}},
  pushErrorScope(f){scopes.push(f)},async popErrorScope(){scopes.pop();return null},destroy(){calls.push('destroy')}
 };
 const ctx={configure(){calls.push('configure')},unconfigure(){calls.push('unconfigure')},getCurrentTexture(){return{}}};
 const canvas={width,height,getContext(){return ctx}};
 const adapter={info:adapterInfo,async requestDevice(){calls.push('device');return device}};
 Object.defineProperty(globalThis,'navigator',{value:{userAgent,gpu:{async requestAdapter(){calls.push('adapter');return adapter},getPreferredCanvasFormat(){return'rgba8unorm'}}},configurable:true});
 return {calls,modules,buffers,scopes,dispatches,states,pipelines,canvas,device,resolveLost,create(){return WebGpuRenderer.createDryDomain(canvas,{onStatus:e=>{states.push(e.state);hook?.(e)}})}};
}

test('actual two packed domains select exact proven shader bytes; no legacy initialization',async()=>{
 const m=setup(),r=await m.create();assert.deepEqual(m.calls,['adapter','device']);assert.equal(m.modules.length,0);assert.equal(r._legacyTracePipeline,undefined);assert.equal(r.tracePipeline,undefined);
 for(const t of [1,2,3,0,1]){
  const frame=pose(t),pack=buildGpuScene(frame),params=packGpuParams(frame,width,height,pack.nodeCount),spec=specializeShelterDry(pack,params);
  await r.setFrame(frame,intent);const receipt=r.getDryDomainReceipt();
  assert.equal(receipt.profile,DRY_DOMAIN_PROFILE);assert.equal(receipt.traceHash,SHA[t?'shelter':'stock']);assert.equal(receipt.traceHash,sha(spec.source));assert.equal(receipt.originalTraceHash,sha(spec.original));assert.equal(receipt.postHash,sha(presentWGSL));
  for(const [name,v] of Object.entries({triangles:pack.triangles,nodes:pack.nodes,materials:pack.materials,params:params.f32,post:params.postF32})){assert.equal(receipt.hashes[name],sha(v));assert.equal(receipt.sizes[name],v.byteLength);}
  assert.notEqual(receipt.hashes.nodes,sha(new ArrayBuffer(0)));assert(Object.isFrozen(receipt)&&Object.isFrozen(receipt.hashes)&&Object.isFrozen(receipt.domain));assert.equal(r.samples,0);
  assert.equal(r._legacyTracePipeline,undefined);assert.equal(r._baseClearcoatTrace,undefined);assert.equal(sha(r.tracePipeline.code),receipt.traceHash);
  await r.sample(1,{present:false,filter:false});assert.equal(r.samples,1);
 }
 assert.deepEqual(m.modules.map(x=>sha(x.code)),[SHA.shelter,sha(presentWGSL),SHA.stock]);assert.deepEqual(m.dispatches,Array(5).fill([24,14]));assert.equal(m.scopes.length,0);r.dispose();assert.equal(r.getDryDomainReceipt(),null);
});
test('generic scene with one Shelter material and default shares admitted superset pipeline, not chart ID',async()=>{
 const m=setup(),r=await m.create();
 await r.setFrame(pose(1),intent);
 const before=r.getDryDomainReceipt(),generic={
  camera:{eye:[0,1.8,4],target:[0,0,0],fov:45},
  objects:[{mesh:sphere(.45,24,16),material:material('#af7348',{kind:'aged-ceramic',metallic:0,emissive:0,grain:1,roughness:.4}),position:[-.5,0,0]},
   {mesh:box(),material:material('#ddd8cc',{kind:'default'}),position:[.5,-.35,0]}]
 };
 await r.setFrame(generic,intent);
 const receipt=r.getDryDomainReceipt();assert.deepEqual(receipt.domain,[0,52]);assert.deepEqual(receipt.admittedSuperset,[0,12,51,52,53,54,55]);assert.equal(receipt.identity,before.identity);assert.equal(receipt.traceHash,before.traceHash);assert.notEqual(receipt.contentHash,before.contentHash);assert.equal(m.modules.length,2);
 await r.sample(1,{present:false,filter:false});assert.equal(r.samples,1);
 const stock={...generic,objects:[generic.objects[1]]};await r.setFrame(stock,intent);assert.deepEqual(r.getDryDomainReceipt().domain,[0]);assert.equal(r.getDryDomainReceipt().traceHash,SHA.stock);assert.equal(m.modules.length,3);r.dispose();
});
test('ordinary factory still compiles stock trace and post with its old behavior',async()=>{
 const m=setup(),r=await WebGpuRenderer.create(m.canvas,{traversal:'fast'});assert.deepEqual(m.modules.map(x=>x.code),[traceWGSL,presentWGSL]);assert.equal(r.getDryDomainReceipt(),null);r.dispose();
});
test('generic admission rejects unsupported frames/options without GPU mutation',async()=>{
 const m=setup(),r=await m.create();let getters=0;const bad={...intent};Object.defineProperty(bad,'width',{get(){getters++;return width}});
 await assert.rejects(r.setFrame(pose(1),bad),/own-data/);assert.equal(getters,0);
 await assert.rejects(r.setFrame(pose(1),{...intent,reuseKey:'danger'}),/own-data/);
 const accessor=pose(1);Object.defineProperty(accessor.objects[0].material,'opacity',{get(){getters++;return 1},enumerable:true});await assert.rejects(r.setFrame(accessor,intent),/own-data/);assert.equal(getters,0);
 const unsupported=pose(1);unsupported.objects[0].material.kind='wood';await assert.rejects(r.setFrame(unsupported,intent),/uncertified packed domain/);
 const opacity=pose(1);opacity.objects[0].material.opacity=.8;await assert.rejects(r.setFrame(opacity,intent),/dry opaque/);
 const water=pose(0);water.objects[0].material.kind='water';await assert.rejects(r.setFrame(water,intent),/uncertified packed domain|air marker/);
 const fog=pose(1);fog.environment.volumetricFog={enabled:true};await assert.rejects(r.setFrame(fog,intent),/dry opaque|ordinary dry|Extended lighting/);
 await assert.rejects(r.setOrdinaryWorkerFrame(null),/Workers/);await assert.rejects(r.setAnimationFrame(null,0),/animation plans/);
 await assert.rejects(r.sample(),/frame superseded/);assert.equal(m.modules.length,0);assert.equal(m.buffers.length,0);r.dispose();
});
test('snapshot owns bytes across status mutation and invalid requests preserve previous receipt',async()=>{
 const input=pose(1),packed=buildGpuScene(input);let r;
 const m=setup({hook:e=>{if(e.state==='building'){input.objects[0].material.kind='moss';input.objects[0].position[0]=42;}}});r=await m.create();
 await r.setFrame(input,intent);assert.equal(r.getDryDomainReceipt().hashes.triangles,sha(packed.triangles));assert.equal(r.getDryDomainReceipt().hashes.materials,sha(packed.materials));
 const receipt=r.getDryDomainReceipt();await assert.rejects(r.setFrame(input,intent),/uncertified packed domain/);assert.equal(r.getDryDomainReceipt(),receipt);r.dispose();
});
test('failed and cancelled cold specialized compiles never create post or upload stale frames',async()=>{
 const m=setup({failTrace:true}),r=await m.create();await assert.rejects(r.setFrame(pose(1),intent),/test trace compile failure/);assert.equal(m.modules.length,1);assert.equal(m.buffers.length,0);assert.equal(m.scopes.length,0);assert.equal(r.getDryDomainReceipt(),null);r.dispose();
 let resume;const gate=new Promise(r=>resume=r),n=setup({holdTrace:gate}),q=await n.create();
 const pending=q.setFrame(pose(1),intent);await waitForTrace(n.calls);
 q.cancelFinitePreparation();resume();await assert.rejects(pending,/superseded or cancelled/);assert.equal(n.modules.length,1);assert.equal(n.buffers.length,0);assert.equal(n.scopes.length,0);q.dispose();
});
test('loss during compile and reentrant status cancellation do not certify work',async()=>{
 let resume;const gate=new Promise(r=>resume=r),m=setup({holdTrace:gate}),r=await m.create();const pending=r.setFrame(pose(1),intent);
 await waitForTrace(m.calls);m.resolveLost({reason:'unknown',message:'test device lost'});await new Promise(r=>setTimeout(r,0));resume();await assert.rejects(pending,/device lost/);assert.equal(r.getDryDomainReceipt(),null);assert.equal(m.buffers.length,0);assert.equal(m.scopes.length,0);r.dispose();
 let q;const n=setup({hook:e=>{if(e.state==='sampling')q.cancelFinitePreparation()}});q=await n.create();await q.setFrame(pose(1),intent);
 await assert.rejects(q.sample(),/frame superseded/);assert.equal(n.dispatches.length,0);assert.equal(q.getDryDomainReceipt(),null);q.dispose();
});
test('factory rejects detected compatibility devices and invalid options before GPU work',async()=>{
 for(const args of [{userAgent:'Android'},{adapterInfo:{vendor:'Qualcomm',architecture:'Adreno'}}]){const m=setup(args);await assert.rejects(m.create(),/detected stock-fast/);assert.deepEqual(m.calls,['adapter']);}
 const m=setup();await assert.rejects(WebGpuRenderer.createDryDomain(m.canvas,{traversal:'compat'}),/own-data/);assert.deepEqual(m.calls,[]);
});
