import {preC116PointShadowSource} from './c116-point-shadow-frozen-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {readFileSync,mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {films as C64} from '../examples/c64-light-bloom-combined.js';
import {extendedLightingTraceWGSL} from '../src/extended-lighting-wgsl.js';
import {volumetricFogUniforms,extendedLightingRoute} from '../src/extended-lighting.js';
import {createLivePreview} from '../src/live-preview.js';
import {films,finiteDryChartVariants,finiteDryChartFrame} from '../examples/c65-finite-dry-chart.js';
import {WebGpuRenderer,packGpuParams,prepareFiniteDryFrame} from '../src/webgpu-renderer.js';
import {finiteDryRequest,assertFiniteDryFilmFrame,finiteDryPreview} from '../src/finite-dry-route.js';
import {finiteVolumeTraceWGSL} from '../src/finite-medium-local-wgsl.js';
import {traceDirectionalCompatibilityWGSL} from '../src/webgpu-shaders.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {packExtendedLighting} from '../src/extended-lighting.js';
import {packDenseBloom} from '../src/bloom-gaussian.js';
import {Renderer} from '../src/renderer.js';
import {prepareGpuAnimation} from '../src/gpu-animation.js';
import {exportGpuClip} from '../src/gpu-export.js';
const get=id=>films.find(f=>f.id==='c65-fog-'+id).frame(2);
const film=id=>films.find(f=>f.id==='c65-fog-'+id);
const bytes=v=>v instanceof ArrayBuffer?new Uint8Array(v):new Uint8Array(v.buffer,v.byteOffset,v.byteLength);
const eq=(a,b)=>assert.deepEqual(bytes(a),bytes(b));
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
test('exact extracted real C64 shader, actual 21 chart variants and 512+816/272 ABI; disabled exact OFF',()=>{
 assert.equal(sha(preC116PointShadowSource(finiteVolumeTraceWGSL())),'14c0bb9713ddf0286751a0f43567aba109ff6ea3f4d97016c7932249271fa826');
 assert.equal(films.length,21);
 for(const v of finiteDryChartVariants){
  const f=finiteDryChartFrame(v),base=finiteDryChartFrame({mode:v.mode,volume:'off',bloom:'off'}),s=buildGpuScene(base),p=packGpuParams(base,96,54,s.nodeCount);
  if(v.volume!=='on'){
   const q=packGpuParams(f,96,54,s.nodeCount);eq(p.f32,q.f32);eq(p.lightingF32,q.lightingF32);eq(p.postF32,q.postF32);continue;
  }
  const q=prepareFiniteDryFrame(f,96,54);eq(q.params.f32.subarray(0,112),p.f32);eq(p.lightingF32,q.params.lightingF32);
  eq(q.scene.triangles,s.triangles);eq(q.scene.nodes,s.nodes);eq(q.scene.materials,s.materials);
  assert.equal(q.params.f32.byteLength,512);assert.equal(q.params.f32[126],0);assert.equal(q.params.f32[127],1);
  assert.equal(q.params.lightingF32.byteLength,816);assert.equal(q.probes.indices.length,144);
  assert.ok(Array.from(new Uint32Array(q.params.lightingF32.buffer).subarray(1,12)).every(v=>v===0));
  if(v.bloom==='default'||v.bloom==='diagnostic'){eq(q.dense.f32,packDenseBloom(f.environment.bloom,96,54,p.f32[41]).f32);assert.equal(q.dense.f32.byteLength,272);}
  else assert.equal(q.dense,null);
 }
});
test('strict profile/film and explicit unsupported offline/P context; prior untagged OFF remains',async()=>{
 const f=get('combined-on');
 assert.ok(finiteDryRequest(f));assert.equal(assertFiniteDryFilmFrame(film('combined-on'),f),f);
 assert.throws(()=>assertFiniteDryFilmFrame({hasLocalLights:true},f),/advertise/);
 for(const v of [{...f.environment.volumetricFog,enabled:false,profile:'unknown'}, {...f.environment.volumetricFog,enabled:false,density:NaN}, {profile:'finite-aabb-single-scatter-v1',enabled:false,foo:1}]){
  assert.throws(()=>finiteDryRequest({...f,environment:{...f.environment,volumetricFog:v}}),/finite dry volume/);
 }
 assert.equal(finiteDryRequest({...f,environment:{...f.environment,volumetricFog:{profile:'finite-aabb-single-scatter-v1',enabled:false}}}),null);
 assert.equal(finiteDryRequest({...f,environment:{...f.environment,volumetricFog:{enabled:false,maxDistance:35}}}),null);
 for(const legacy of [true,{maxDistance:35,density:.04}])assert.equal(finiteDryRequest({...f,environment:{...f.environment,volumetricFog:legacy}}),null);
 assert.throws(()=>packGpuParams(f,96,54,1),/Finite dry volume requires owned scene/);assert.throws(()=>prepareGpuAnimation([f]),/volume|volumetric/i);
 await assert.rejects(exportGpuClip({renderer:{setFrame(){throw Error('must not dispatch')},sample(){},canvas:{}},film:film('combined-on'),start:0,duration:1,width:96,height:54}),/animation\/export not supported/);
 const p=finiteDryPreview(f);assert.equal(p.label.includes('finite-volume-unavailable'),true);assert.equal(p.frame.environment.volumetricFog,f.environment.volumetricFog);assert.equal(p.lights.length,12);
 const result=Renderer.prototype.render.call({_renderFrame(frame){return {profile:frame.environment.volumetricFog.profile};}},f);
 assert.equal(result.profile,'finite-aabb-single-scatter-v1');
 assert.throws(()=>Renderer.prototype.render.call({},f,{inspectionReceiver:true}),/ordinary dry full-frame/);
});
function mock({traversal='compat',mobile='balanced',status=null}={}){
 globalThis.GPUMapMode={READ:1};globalThis.GPUTextureUsage={COPY_DST:2,RENDER_ATTACHMENT:16,COPY_SRC:1};globalThis.GPUBufferUsage={STORAGE:128,COPY_DST:8,COPY_SRC:4,UNIFORM:64,MAP_READ:1};
 const noop=()=>{},buffers=[],textures=[],groups=[],events=[],modules=[];let compileHook=null,allocHook=null,popHook=null,configHook=null,loss;const lost=new Promise(r=>loss=r);
 const pipe=id=>({id,getBindGroupLayout(){return {};}});
 const d={limits:{maxStorageBufferBindingSize:2**27,maxBufferSize:2**28,maxTextureDimension2D:8192,maxComputeWorkgroupsPerDimension:65535,maxComputeWorkgroupSizeX:256,maxComputeWorkgroupSizeY:256,maxComputeInvocationsPerWorkgroup:256,maxComputeWorkgroupStorageSize:16384,maxStorageBuffersPerShaderStage:8,maxUniformBufferBindingSize:65536,maxUniformBuffersPerShaderStage:12},lost,
 queue:{writeBuffer(b,o,x){b.bytes.set(bytes(x),o);},submit(cmds){events.push(...cmds.flat());},async onSubmittedWorkDone(){}},
 createBuffer(o){allocHook?.(o.label);const b={...o,bytes:new Uint8Array(o.size),destroyCount:0,destroy(){this.destroyCount++;},async mapAsync(){},getMappedRange(){return this.bytes.buffer.slice(0);},unmap(){}};buffers.push(b);return b;},
 createShaderModule(o){modules.push(o);return{...o,async getCompilationInfo(){return {messages:[]};}};},
 async createComputePipelineAsync(o){const l=o.compute.module.label;await compileHook?.(l);return pipe(l.includes('finite dry')?'F':l.includes('extended lighting and volumetric')?'E':l.includes('horizontal')?'H':'V');},
 async createRenderPipelineAsync(o){await compileHook?.(o.fragment.module.label);return pipe('G');},
 createTexture(){allocHook?.('texture');const t={destroyCount:0,destroy(){this.destroyCount++;},createView(){return {};}};textures.push(t);return t;},
 createBindGroup(o){allocHook?.('bindGroup');const g={...o};groups.push(g);return g;},
 createCommandEncoder(){let commands=[];const pass=()=>{let id,group;return{setPipeline(p){id=p.id;},setBindGroup(_,g){group=g;},dispatchWorkgroups(){commands.push({id,group});},draw(){commands.push({id,group});},setScissorRect:noop,end:noop};};return{beginComputePass:pass,beginRenderPass:pass,copyTextureToTexture(){commands.push({id:'copy'});},copyBufferToBuffer(source,so,dest,doff,size){dest.bytes.set(source.bytes.subarray(so,so+size),doff);},finish(){return commands;}};},
 pushErrorScope:noop,async popErrorScope(){return popHook?.()??null;},destroy:noop};
 const canvas={width:96,height:54};
 const r=new WebGpuRenderer(canvas,{info:{}},d,{configure(){configHook?.();},unconfigure:noop,getCurrentTexture(){return {}; }},'rgba8unorm',e=>status?.(e),traversal,mobile);
 r.tracePipeline=r._legacyTracePipeline=pipe('L');r.presentPipeline=pipe('old');r._baseClearcoatTrace=traceDirectionalCompatibilityWGSL;
 return {r,canvas,buffers,textures,groups,events,modules,loss:()=>loss({message:'lost test'}),hook:f=>compileHook=f,alloc:f=>allocHook=f,pop:f=>popHook=f,config:f=>configHook=f};
}
const opts={width:96,height:54,reuseKey:'same'};
test('actual normal host finite and Gaussian binding, trace -> H/V -> present, exact OFF round trips',async()=>{
 const m=mock(),r=m.r;await r.setFrame(get('combined-off'),opts);await r.sample(1,{present:false});
 const old=r.uniform;await r.setFrame(get('combined-on-diagnostic'),opts);assert.equal(old.destroyCount,1);
 assert.equal(r.tracePipeline.id,'F');assert.equal(r.uniform.size,512);assert.equal(r.lightingUniform.size,816);
 assert.equal(r.traceGroup.entries.length,9);assert.equal(r.traceGroup.entries[7].resource.buffer.label,'threaded BVH directional ropes');assert.equal(r.traceGroup.entries[8].resource.buffer,r.lightingUniform);
 assert.equal(r.info.finiteVolume.profile,'finite-aabb-single-scatter-v1');assert.equal(r.info.finiteVolume.gaussian,true);
 assert.equal(r.info.frameStorageBytes,96*54*52+144*16+64+816+272+96*54*32);
 assert.equal(r.presentGroup.entries.length,6);assert.equal(r._denseBloom.horizontal.entries[1].resource.buffer,r.traceGroup.entries[4].resource.buffer);
 assert.equal(r._denseBloom.horizontal.entries[2].resource.buffer,r._denseBloom.vertical.entries[1].resource.buffer);
 const n=m.events.length;await r.sample(2,{present:false,filter:false});assert.deepEqual(m.events.slice(n).map(e=>e.id),['F','F']);await r.filterAccumulation({present:false});assert.deepEqual(m.events.slice(n).map(e=>e.id),['F','F','H','V','G']);assert.equal(r.outputSamples,2);
 const finite=r.uniform;await r.setFrame(get('combined-on'),opts);assert.equal(finite.destroyCount,1);assert.equal(r.info.finiteVolume.gaussian,false);assert.equal(r.info.gaussianBloom,undefined);
 await r.setFrame(get('combined-disabled'),opts);assert.equal(r.uniform.size,448);assert.equal(r.info.finiteVolume,undefined);assert.equal(r.info.extendedLighting,true);
 await r.setFrame(get('combined-on'),opts);assert.equal(r.tracePipeline.id,'F');r.dispose();assert(m.buffers.every(b=>b.destroyCount===1));
});
test('finite actual host owns input at invocation before callback: mutable frame and status cannot alter current pack',async()=>{
 const f=get('multi-on-diagnostic'),expected=prepareFiniteDryFrame(f,96,54);let statusMut=0;
 const m=mock({status:e=>{if(e.state==='building'){statusMut++;f.environment.volumetricFog.density=9;f.lights.at(-1).color[0]=0;f.objects[0].mesh.positions[0]=2e3;f.camera.eye[0]=500;e.info.extendedLighting=false;}}});
 const promise=m.r.setFrame(f,opts);f.environment.volumetricFog.min[0]=-100;f.lights[0].position[0]=100;
 await promise;assert.equal(statusMut,1);eq(m.r.uniform.bytes,expected.params.f32);eq(m.r.lightingUniform.bytes,expected.params.lightingF32);eq(m.r.traceGroup.entries[1].resource.buffer.bytes.subarray(0,expected.scene.triangles.byteLength),expected.scene.triangles);
 assert.equal(m.r.info.extendedLighting,true);assert.equal(m.r._probeFrame,null);m.r.dispose();
});
test('finite lazy/alloc/config failure retains old correct frame, staged resources cleaned',async()=>{
 for(const failure of ['compile','allocation','texture','binding','configure','scope']){
  const m=mock(),r=m.r;await r.setFrame(get('combined-off'),opts);await r.sample(1,{present:false});
  const old=r.uniform,oldOutput=r._output,n=m.buffers.length,tn=m.textures.length;let once=true;
  if(failure==='compile')m.hook(l=>{if(l.includes('finite dry'))throw Error('compile fail');});
  else if(failure==='configure')m.config(()=>{if(once){once=false;throw Error('configure fail');}});
  else if(failure==='scope')m.pop(()=>{if(once){once=false;return {message:'scope fail'};}});
  else m.alloc(label=>{if((failure==='allocation'&&label==='Gaussian bloom vertical HDR')||(failure==='texture'&&label==='texture')||(failure==='binding'&&label==='bindGroup'))throw Error('alloc fail');});
  await assert.rejects(r.setFrame(get('combined-on-diagnostic'),opts),/fail|compilation|allocation/);
  assert.equal(r.uniform,old);assert.equal(r._output,oldOutput);assert.equal(old.destroyCount,0);assert.equal(r.samples,1);assert.equal(r.info.finiteVolume,undefined);
  assert(m.buffers.slice(n).every(b=>b.destroyCount===1));assert(m.textures.slice(tn).every(t=>t.destroyCount===1));
  r.dispose();
 }
});
test('new finite supersession or cancel during lazy await does not replace old verified frame; device loss cleans pending',async()=>{
 for(const mode of ['supersede','cancel','lost']){
  const m=mock(),r=m.r;await r.setFrame(get('combined-off'),opts);await r.sample(1,{present:false});const old=r.uniform;
  let entered,unblock;const gate=new Promise(res=>entered=res);const hold=new Promise(res=>unblock=res);
  m.hook(async label=>{if(label.includes('finite dry')){entered();await hold;}});
  const pending=r.setFrame(get('combined-on'),opts);const rejection=assert.rejects(pending,/superseded|cancelled|lost/);await gate;
  let next;if(mode==='supersede')next=r.setFrame(get('spot-off-off'),opts);
  else if(mode==='cancel')r.cancelFinitePreparation();else m.loss();
  unblock();await rejection;if(next){await next;assert.equal(r.uniform.size,448);assert.notEqual(r.uniform,old);}
  else if(mode==='cancel'){assert.equal(r.uniform,old);assert.equal(old.destroyCount,0);}
  else assert.equal(r.isUsable,false);
  r.dispose();
 }
});

const oldShaft=()=>{const f=C64.find(f=>f.id==='c64-lb-legacy8-off').frame(2);return {...f,environment:{...f.environment,fogDensity:0,volumetricFog:{density:.03,scattering:1.2,steps:12}}};};
test('public old standalone shaft remains exact old route, tagged active separate, getter/unknown profile denied',async()=>{
 const old=oldShaft(),p=packGpuParams(old,96,54,1);assert.equal(p.f32.byteLength,448);assert.deepEqual(Array.from(new Uint32Array(p.lightingF32.buffer).subarray(0,4)),[8,12,3,0]);assert.equal(volumetricFogUniforms(old.environment).enabled,true);assert.equal(extendedLightingRoute(old).length,8);
 assert.equal(finiteDryRequest(old),null);assert.equal(finiteDryPreview(old),null);
 const source=extendedLightingTraceWGSL(traceDirectionalCompatibilityWGSL);assert.equal(sha(preC116PointShadowSource(source)),'12cbef22d99a75552f6167479694a3232699f11734e66a04a7f00fd67e585c37');assert.match(source,/extVolumetricSegment/);assert.doesNotMatch(finiteVolumeTraceWGSL(),/extVolumetricSegment/);
 const active=get('combined-on');assert.throws(()=>extendedLightingRoute(active),/finite profile requires/);
 for(const legacy of [true,{density:.03,steps:12}]){const f={...old,environment:{...old.environment,volumetricFog:legacy}};assert.equal(finiteDryRequest(f),null);assert.equal(volumetricFogUniforms(f.environment).enabled,true);assert.ok(packGpuParams(f,96,54,1).lightingF32);}
 let getterCalls=0;const bad=Object.defineProperty({...active.environment.volumetricFog},'profile',{get(){getterCalls++;return 'finite-aabb-single-scatter-v1'},enumerable:true});for(const v of [bad,Object.create(active.environment.volumetricFog),{...active.environment.volumetricFog,maxDistance:35},{profile:'wrong',enabled:false}])assert.throws(()=>finiteDryRequest({...active,environment:{...active.environment,volumetricFog:v}}),/finite dry volume/);assert.equal(getterCalls,0);
 const m=mock(),r=m.r;await r.setFrame(old,opts);assert.equal(r.tracePipeline.id,'E');assert.equal(r.info.experimentalShaftApproximation,true);assert.equal(r.uniform.size,448);assert.equal(r.info.finiteVolume,undefined);
 await r.setFrame(active,opts);assert.equal(r.tracePipeline.id,'F');assert.equal(r.info.experimentalShaftApproximation,undefined);assert.equal(r.uniform.size,512);
 await r.setFrame(old,opts);assert.equal(r.tracePipeline.id,'E');assert.equal(r.info.experimentalShaftApproximation,true);assert.equal(r.info.finiteVolume,undefined);eq(r.lightingUniform.bytes,p.lightingF32);r.dispose();
});
test('actual finite verifyFrame treats one positive-depth mask mismatch as unavailable; old presence semantics stay separate',async()=>{
 const m=mock(),r=m.r;await r.setFrame(get('combined-on'),opts);await r.sample(1,{present:false});
 const fill=flip=>{const exp=r._expectedProbe;const v=new Float32Array(r._guideBuffer.bytes.buffer,96*54*16,exp.hits.length*4);for(let i=0;i<exp.hits.length;i++)v[i*4+3]=!!exp.hits[i]!==Boolean(flip&&i===0)?1:-1;};
 fill(true);let report=await r.verifyFrame();assert.equal(report.maskStatus,'mismatch');assert.equal(report.status,'unavailable');assert.equal(report.maskMatches,143);
 await r.setFrame(get('combined-on'),opts);await r.sample(1,{present:false});fill(false);report=await r.verifyFrame();assert.equal(report.maskStatus,'match');assert.equal(report.status,'ok');assert.equal(report.maskMatches,144);r.dispose();
});
function fakeGL(floatHDR){
 let serial=1000,draw=null,program=null;const c=new Map(),compiled=[],calls=[],uniforms=new Map();
 const api={createFramebuffer:()=>({id:++serial}),createTexture:()=>({id:++serial}),createRenderbuffer:()=>({id:++serial}),createVertexArray:()=>({id:++serial}),createBuffer:()=>({id:++serial}),createShader:k=>({id:++serial,k}),createProgram:()=>({id:++serial,shaders:[]}),shaderSource:(s,src)=>s.src=src,compileShader:s=>compiled.push(s.src),getShaderParameter:()=>true,getShaderInfoLog:()=>'',attachShader:(p,s)=>p.shaders.push(s),linkProgram:()=>{},getProgramParameter:(p,n)=>n===g.ACTIVE_UNIFORMS?0:true,isContextLost:()=>false,getError:()=>0,getParameter:k=>k===g.MAX_TEXTURE_SIZE?4096:k===g.DRAW_FRAMEBUFFER_BINDING||k===g.READ_FRAMEBUFFER_BINDING?draw:0,checkFramebufferStatus:()=>g.FRAMEBUFFER_COMPLETE,getExtension:n=>floatHDR&&n==='EXT_color_buffer_float'?{}:null,bindFramebuffer:(t,f)=>draw=f,useProgram:p=>program=p,drawElements:()=>calls.push({kind:'elements',program,uniforms:{...uniforms.get(program)}}),drawArrays:()=>calls.push({kind:'arrays',program})};
 const g=new Proxy(api,{get(t,k){if(k in t)return t[k];if(typeof k==='string'&&/^[A-Z_\d]+$/.test(k)){if(!c.has(k))c.set(k,++serial);return c.get(k);}return ()=>{};}});
 for(let i=0;i<8;i++)c.set('TEXTURE'+i,0x84c0+i);c.set('NO_ERROR',0);
 const renderer=new Renderer({width:320,height:180,getContext:()=>g});
 renderer._u=(p,name,type,value)=>{const u=uniforms.get(p.p)||{};u[name]={type,value:ArrayBuffer.isView(value)?Array.from(value):value};uniforms.set(p.p,u);};
 return {renderer,compiled,calls,uniforms};
}
test('actual public P mock old shaft ON -> finite unavailable (all old shaft uniforms zero) -> old exact, float/no-float and zero Gaussian',()=>{
 for(const hdr of [true,false]){const m=fakeGL(hdr),r=m.renderer;try{
  const capture=f=>{m.calls.length=0;const stats=r.render(f);const draw=m.calls.find(c=>c.uniforms?.uVolumetricParams);assert.ok(draw);const u=draw.uniforms;return {stats:{...stats},params:u.uVolumetricParams.value,color:u.uVolumetricColor.value,steps:u.uVolumetricSteps.value,flags:u.uVolumetricFlags.value};};
  const old=capture(oldShaft());assert.equal(old.stats.experimentalShaftApproximation,true);assert.equal(old.steps,12);assert.equal(old.flags,3);assert.ok(old.params[0]>0);assert.ok(old.color[3]>0);
  const finite=capture(get('combined-on-default'));assert.equal(finite.stats.finiteVolumePreview,'unavailable');assert.equal(finite.stats.experimentalShaftApproximation,false);assert.equal(finite.stats.extendedLightingLocalShadows,false);assert.equal(finite.stats.localLights,12);assert.equal(finite.stats.bloomKernel,hdr?'legacy-preview-approximation':'unavailable-preview');assert.deepEqual(finite.params,[0,0,0,0]);assert.deepEqual(finite.color,[0,0,0,0]);assert.equal(finite.steps,0);assert.equal(finite.flags,0);
  const zero=capture(get('combined-on-zero'));assert.equal(zero.stats.bloomRequested,false);assert.equal(zero.stats.finiteVolumePreview,'unavailable');
  const again=capture(oldShaft());assert.equal(again.stats.finiteVolumePreview,undefined);assert.equal(again.stats.experimentalShaftApproximation,true);assert.deepEqual(again.params,old.params);assert.deepEqual(again.color,old.color);assert.equal(again.steps,old.steps);assert.equal(again.flags,old.flags);
 }finally{r.dispose();}}
});
test('finite offline CLI public R/P/Cycles fail before payload, no dispatch; legacy guard retained by stock tests',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'cineforge-finite-no-export-'));try{
  const id='c65-fog-combined-on',moduleName='c65-finite-dry-chart.js';
  // Extract the actual pre-adapter JS from the Python smoke, as the existing
  // public C64 guard does. Node suite needs no native module or GPU.
  const smoke=readFileSync('scripts/gpu_native_smoke.py','utf8').match(/code=r'''([\s\S]*?)'''/)[1];
  const args=[['scripts/export_scene.js','--module',moduleName,id,'2','1','24'],['scripts/cycles_export_scene.js',id,'2','1','24','examples/'+moduleName],['--input-type=module','-e',smoke,tmp,id,'2','8','8','full',moduleName,'','fast','no']];
  for(const argv of args){const x=spawnSync(process.execPath,argv,{encoding:'utf8',timeout:30000});assert.notEqual(x.status,0);assert.match(x.stderr+x.stdout,/finite dry volume requires ordinary per-frame WebGPU host/i);assert.equal(x.stdout.trim(),'');}
  assert.deepEqual(readdirSync(tmp),[]);
 }finally{rmSync(tmp,{recursive:true,force:true});}
});
test('P live status carries finite volume unavailable and old shaft label independently; physical quick path denied before adapter',async()=>{
 const events=[],queue=[];let calls=0;const canvas=()=>({width:0,height:0,addEventListener(){},removeEventListener(){}});let stats=null;
 const controller=createLivePreview({rasterCanvas:canvas(),physicalCanvas:canvas(),onStatus:s=>events.push(s),requestFrame:f=>{queue.push(f);return queue.length;},cancel(){},createPhysical(){calls++;throw Error('must not initialize adapter');},createRaster(){return {get stats(){return stats;},render(frame){const p=finiteDryPreview(frame);stats=p?{extendedLighting:true,experimentalShaftApproximation:false,localLights:p.lights.length,bloomKernel:'legacy-preview-approximation',finiteVolumePreview:'unavailable'}:{extendedLighting:true,experimentalShaftApproximation:true,localLights:8};return stats;},dispose(){}};}});
 controller.setMode('raster');controller.request(get('combined-on-default'));queue.shift()();let x=events.at(-1);assert.equal(x.state,'frame');assert.equal(x.finiteVolumePreview,'unavailable');assert.equal(x.experimentalShaftApproximation,false);
 controller.request(oldShaft());queue.shift()();x=events.at(-1);assert.equal(x.state,'frame');assert.equal(x.finiteVolumePreview,undefined);assert.equal(x.experimentalShaftApproximation,true);
 controller.setMode('physical');controller.request(get('combined-on'));while(queue.length)queue.shift()();await new Promise(r=>setTimeout(r,0));assert.equal(calls,0);assert(events.some(e=>e.state==='error'&&/Niebla finita/.test(e.message)));await controller.dispose();
});
