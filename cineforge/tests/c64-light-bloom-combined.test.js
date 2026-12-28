import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLivePreview} from '../src/live-preview.js';
import {films} from '../examples/c64-light-bloom-combined.js';
import {extendedLightingRoute,extendedLightingPreviewBloom,packExtendedLighting} from '../src/extended-lighting.js';
import {bloomUniforms} from '../src/bloom.js';
import {denseBloomRequested,packDenseBloom} from '../src/bloom-gaussian.js';
import {packGpuParams,WebGpuRenderer} from '../src/webgpu-renderer.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {prepareGpuAnimation} from '../src/gpu-animation.js';
import {Renderer} from '../src/renderer.js';
import {traceWGSL,traceDirectionalCompatibilityWGSL} from '../src/webgpu-shaders.js';
const get=id=>films.find(f=>f.id==='c64-lb-'+id).frame(2);
const clone=f=>({...f,camera:{...f.camera,eye:[...f.camera.eye],target:[...f.camera.target]},environment:{...f.environment,bloom:{...f.environment.bloom}},objects:f.objects.map(o=>({...o,position:[...o.position],material:{...o.material,color:[...o.material.color]}})),lights:f.lights.map(l=>({...l,position:[...l.position],color:[...l.color],...(l.direction?{direction:[...l.direction]}:{})}))});
const bytes=v=>v instanceof ArrayBuffer?new Uint8Array(v):new Uint8Array(v.buffer,v.byteOffset,v.byteLength);
const eq=(a,b)=>assert.deepEqual(bytes(a),bytes(b));
test('same authored actual light scene packed geometry/main/secondary exact independent of Gaussian post; explicit OFF and f32 underflow',()=>{
 assert.equal(films.length,23);
 for(const film of films.filter(f=>f.id.endsWith('-gaussian'))){
  const on=film.frame(2),off=films.find(f=>f.id===film.id.replace(/-gaussian$/,'-off')).frame(2),A=buildGpuScene(on),B=buildGpuScene(off),a=packGpuParams(on,128,72,A.nodeCount),b=packGpuParams(off,128,72,B.nodeCount);
  for(const k of ['triangles','nodes','materials'])eq(A[k],B[k]);
  eq(a.f32,b.f32);assert.equal(a.f32.byteLength,448);
  if(a.lightingF32){eq(a.lightingF32,b.lightingF32);assert.equal(a.lightingF32.byteLength,816);eq(a.lightingF32,packExtendedLighting(on));}
  else assert.equal(b.lightingF32,undefined);
  assert.equal(denseBloomRequested(off.environment),null);
  const q=packDenseBloom(denseBloomRequested(on.environment),128,72,a.f32[41]);assert.equal(q.f32.byteLength,272);assert.equal(q.extraBytes,32*128*72+272);
  assert.equal(a.postF32[0],Math.fround(.3));assert.equal(b.postF32[0],0);
 }
 const off=get('spot-center-off'),p=packGpuParams(off,128,72,1);
 for(const id of ['spot-center-zero','spot-center-underflow']){
  const f=get(id),q=packGpuParams(f,128,72,1);
  eq(p.f32,q.f32);eq(p.postF32,q.postF32);eq(p.lightingF32,q.lightingF32);assert.equal(denseBloomRequested(f.environment),null);
  assert.equal(extendedLightingPreviewBloom(f.environment,bloomUniforms(f.environment),true).intensity,0);
 }
});
test('combined Gaussian requires exact explicit own-data parameters, zero legacy fog and exclusive ordinary frame',()=>{
 const f=get('spot-center-gaussian'),b=f.environment.bloom;assert.equal(extendedLightingRoute(f).length,16);
 const cases=[1,{intensity:.3,threshold:.6,radius:.65},{...b,kernel:'legacy'},{...b,kernel:'vogel'},
  {...b,extra:true},{...b,intensity:1.1},{...b,radius:.24},{...b,radius:3.01},{...b,threshold:.09},{...b,threshold:8.1},{...b,intensity:NaN},Object.create(b)];
 let calls=0;for(const k of Object.keys(b)){const x={...b};Object.defineProperty(x,k,{get(){calls++;return b[k]},enumerable:true});cases.push(x);}
 for(const bloom of cases){const x={...f,environment:{...f.environment,bloom}};assert.throws(()=>extendedLightingRoute(x),/Extended lighting/);assert.throws(()=>Renderer.prototype.render.call({},x),/Extended lighting/);}
 assert.equal(calls,0);
 for(const environment of [{...f.environment,fogDensity:undefined},{...f.environment,fogDensity:.01},{...f.environment,volumetricFog:true},{...f.environment,vacuum:{}},{...f.environment,atmosphere:{}},{...f.environment,reconstructionDetail:1}]){
  const x={...f,environment};assert.throws(()=>packGpuParams(x,128,72,1),/Extended lighting/);
 }
 assert.throws(()=>extendedLightingRoute(f,{diagnostics:true}),/Extended lighting/);
 assert.throws(()=>extendedLightingRoute(f,{inspection:true}),/Extended lighting/);
 assert.equal(prepareGpuAnimation([get('legacy8-off'),f]).optimized,false);
});
function mock(traversal='fast',mobileMode='balanced',statHook){
 globalThis.GPUTextureUsage={COPY_DST:2,RENDER_ATTACHMENT:16,COPY_SRC:1};globalThis.GPUBufferUsage={STORAGE:128,COPY_DST:8,COPY_SRC:4,UNIFORM:64,MAP_READ:1};
 const noop=()=>{},buffers=[],groups=[],events=[],modules=[];let compileHook=null,waitHook=null,allocFail=false;
 const pipe=id=>({id,getBindGroupLayout(){return {};}});
 const d={limits:{maxStorageBufferBindingSize:2**27,maxBufferSize:2**28,maxTextureDimension2D:8192,maxComputeWorkgroupsPerDimension:65535,maxComputeWorkgroupSizeX:256,maxComputeInvocationsPerWorkgroup:256,maxComputeWorkgroupStorageSize:16384,maxStorageBuffersPerShaderStage:8,maxUniformBufferBindingSize:65536},lost:new Promise(()=>{}),
 queue:{writeBuffer(b,o,x){b.bytes.set(bytes(x),o);},submit(cmds){events.push(...cmds.flat());},async onSubmittedWorkDone(){waitHook?.(events.at(-1));}},
 createBuffer(o){if(allocFail&&o.label==='Gaussian bloom vertical HDR')throw Error('dense scratch failure');const b={...o,bytes:new Uint8Array(o.size),destroy(){this.destroyed=true;}};buffers.push(b);return b;},
 createShaderModule(o){modules.push(o);return{...o,async getCompilationInfo(){return {messages:[]};}};},
 async createComputePipelineAsync(o){compileHook?.(o.compute.module.label);const l=o.compute.module.label;return pipe(l.includes('extended lighting')?'E':l.includes('horizontal')?'H':'V');},
 async createRenderPipelineAsync(o){compileHook?.(o.fragment.module.label);return pipe('G');},
 createTexture(){return {destroy(){this.destroyed=true;},createView(){return {};}};},createBindGroup(o){const x={...o};groups.push(x);return x;},
 createCommandEncoder(){let commands=[];const pass=()=>{let id,group;return{setPipeline(p){id=p.id;},setBindGroup(_,g){group=g;},dispatchWorkgroups(){commands.push({id,group});},draw(){commands.push({id,group});},setScissorRect:noop,end:noop};};return{beginComputePass:pass,beginRenderPass:pass,copyTextureToTexture(){commands.push({id:'copy'});},finish(){return commands;}};},
 pushErrorScope:noop,async popErrorScope(){return null;},destroy:noop};
 const r=new WebGpuRenderer({width:128,height:72},{info:{}},d,{configure:noop,unconfigure:noop,getCurrentTexture(){return {}; }},'rgba8unorm',e=>statHook?.(e),traversal,mobileMode);
 r.tracePipeline=r._legacyTracePipeline=pipe('L');r.presentPipeline=pipe('old');r._baseClearcoatTrace=traversal==='compat'?traceDirectionalCompatibilityWGSL:traceWGSL;
 return {r,buffers,groups,events,modules,setHook(f){compileHook=f;},waitHook(f){waitHook=f;},allocFail(){allocFail=true;}};
}
test('real WebGPU host combined separate bindings, H/V once, full storage accounting and no stale OFF',async()=>{
 const m=mock(),r=m.r,o={width:128,height:72,reuseKey:'same'};
 await r.setFrame(get('legacy8-off'),o);await r.sample(1,{present:false});
 await r.setFrame(get('spot-center-gaussian'),o);assert.equal(r.info.pointLightCount,16);assert.equal(r.info.combinedLightBloom.extraBytes,816+272+32*128*72);assert.equal(r.uniform.size,448);assert.equal(r.lightingUniform.size,816);assert.equal(r.info.frameStorageBytes,52*128*72+816+272+32*128*72);
 const old=m.buffers.filter(b=>b.label==='extended lighting and volumetric parameters'||b.label.startsWith('Gaussian bloom'));
 assert.equal(r.traceGroup.entries.at(-1).resource.buffer,r.lightingUniform);
 assert.equal(r.presentGroup.entries.length,6);assert.equal(r.presentGroup.entries[5].resource.buffer.label,'Gaussian bloom vertical HDR');
 assert.equal(r._denseBloom.horizontal.entries[1].resource.buffer,r.traceGroup.entries[4].resource.buffer);
 assert.equal(r._denseBloom.horizontal.entries[2].resource.buffer,r._denseBloom.vertical.entries[1].resource.buffer);
 const n=m.events.length;await r.sample(2,{present:false,filter:false});assert.deepEqual(m.events.slice(n).map(e=>e.id),['E','E']);await r.filterAccumulation({present:false});assert.deepEqual(m.events.slice(n).map(e=>e.id),['E','E','H','V','G']);assert.equal(r.outputSamples,2);
 await r.setFrame(get('spot-center-off'),o);assert(old.every(b=>b.destroyed));assert.equal(r.info.combinedLightBloom,undefined);assert.equal(r.info.gaussianBloom,undefined);assert.equal(r.info.extendedLighting,true);
 await r.setFrame(get('legacy8-gaussian'),o);assert.equal(r.info.extendedLighting,undefined);assert.equal(r.info.gaussianBloom.kernel,'gaussian');assert.equal(r.info.combinedLightBloom,undefined);
 await r.setFrame(get('legacy8-off'),o);assert.equal(r.info.gaussianBloom,undefined);assert.equal(r.info.extendedLighting,undefined);r.dispose();
});
test('combined lazy mutation in either compilation and callback retains previous verified buffers',async()=>{
 const o={width:128,height:72};
 for(const target of ['horizontal','extended lighting']){
  const m=mock(),r=m.r;await r.setFrame(get('legacy8-off'),o);await r.sample(1,{present:false});const old=r.uniform,x=clone(get('spot-center-gaussian'));
  m.setHook(label=>{if(label.includes(target))x.environment.bloom.radius=1.35;});
  await assert.rejects(r.setFrame(x,o),/changed during preparation/);assert.equal(r.uniform,old);assert(!old.destroyed);assert.equal(r.outputSamples,1);
  r.dispose();
 }
 let mutable=null;const m=mock('fast','balanced',e=>{if(e.state==='building'&&mutable)mutable.lights.at(-1).intensity=12;});const r=m.r;await r.setFrame(get('legacy8-off'),o);const old=r.uniform;mutable=clone(get('spot-center-gaussian'));await assert.rejects(r.setFrame(mutable,o),/changed during preparation/);assert(!old.destroyed);r.dispose();
});

test('standalone public shaft approximation retains separate packed route and rejects active Gaussian/extended punctual combination',()=>{
 const fog=get('legacy8-off');fog.environment={...fog.environment,volumetricFog:{density:.03,scattering:1.2,steps:12}};
 const p=packGpuParams(fog,128,72,1);assert.equal(p.f32.byteLength,448);assert.equal(p.lightingF32.byteLength,816);assert.equal(new Uint32Array(p.lightingF32.buffer)[1],12);
 const active=get('spot-center-gaussian');assert.throws(()=>extendedLightingRoute({...fog,environment:{...fog.environment,bloom:active.environment.bloom}}),/standalone volumetric shafts are separate/);
 assert.throws(()=>extendedLightingRoute({...active,environment:{...active.environment,volumetricFog:fog.environment.volumetricFog}}),/separate/);
 const off=packGpuParams(get('spot-center-off'),128,72,1),on=packGpuParams(active,128,72,1);assert.equal(new Uint32Array(on.lightingF32.buffer)[1],0);eq(off.lightingF32,on.lightingF32);
});
test('public combined compat cancellation at H prevents partial output; retry H/V once, OFF releases all',async()=>{
 const m=mock('compat','safe'),r=m.r,o={width:270,height:137,reuseKey:'same'};await r.setFrame(get('spot-center-gaussian'),o);let cancel=false;m.waitHook(e=>{if(e?.id==='H')cancel=true;});
 await r.sample(1,{present:false,shouldCancel:()=>cancel});assert.equal(r.samples,0);assert.equal(r.outputSamples,0);assert.equal(m.events.at(-1).id,'H');assert(!m.events.some(e=>['V','G','copy'].includes(e.id)));
 m.waitHook(null);const n=m.events.length;await r.sample(1,{present:false});const phase=m.events.slice(n).map(x=>x.id);assert.equal(phase.filter(x=>x==='H').length,1);assert.equal(phase.filter(x=>x==='V').length,1);assert.equal(phase.filter(x=>x==='G').length,6);assert.equal(r.outputSamples,1);
 const old=m.buffers.filter(b=>b.label==='extended lighting and volumetric parameters'||b.label.startsWith('Gaussian bloom'));await r.setFrame(get('legacy8-off'),o);assert(old.every(b=>b.destroyed));assert.equal(r.info.combinedLightBloom,undefined);r.dispose();
});
test('P live preview emits explicit local shadow/legacy approximate bloom metadata without starting WebGPU',async()=>{
 const events=[],queue=[];const canvas=()=>({width:0,height:0,addEventListener(){},removeEventListener(){}});let stats=null;
 const controller=createLivePreview({rasterCanvas:canvas(),physicalCanvas:canvas(),onStatus:s=>events.push(s),requestFrame:f=>{queue.push(f);return queue.length;},cancel(){},createPhysical(){throw Error('GPU must not be used by raster preview');},createRaster(){return {get stats(){return stats;},render(frame){const env=frame.environment,ext=extendedLightingRoute(frame);stats=ext?{extendedLighting:true,experimentalShaftApproximation:false,localLights:ext.length,bloomKernel:denseBloomRequested(env)?'legacy-preview-approximation':undefined}:{};return stats;},dispose(){}};}});
 controller.setMode('raster');controller.request(get('spot-center-gaussian'));queue.shift()();const first=events.at(-1);assert.equal(first.state,'frame');assert.equal(first.extendedLighting,true);assert.equal(first.localLights,16);assert.equal(first.experimentalShaftApproximation,false);assert.equal(first.bloomKernel,'legacy-preview-approximation');
 controller.request(get('legacy8-off'));queue.shift()();assert.equal(events.at(-1).extendedLighting,undefined);assert.equal(events.at(-1).bloomKernel,undefined);await controller.dispose();
});
test('offline legacy R, P and Blender entrypoints explicitly reject active combined or standalone Gaussian, no payload',()=>{
 const dir=mkdtempSync(join(tmpdir(),'c64-bloom-export-guard-'));try{
  const smoke=readFileSync('scripts/gpu_native_smoke.py','utf8').match(/code=r\'\'\'([\s\S]*?)\'\'\'/)[1];
  for(const name of ['spot-center-gaussian','legacy8-gaussian']){
   const id='c64-lb-'+name;const a=spawnSync(process.execPath,['--input-type=module','-e',smoke,dir,id,'2','64','32','full','c64-light-bloom-combined.js','','fast','no'],{encoding:'utf8'});assert.notEqual(a.status,0);assert.match(a.stderr,/Active Gaussian bloom requires dedicated native study route/);assert.deepEqual(readdirSync(dir),[]);
   const b=spawnSync(process.execPath,['scripts/export_scene.js',id,'2','1','24','1.7778','--module','c64-light-bloom-combined.js'],{encoding:'utf8'});assert.notEqual(b.status,0);assert.equal(b.stdout,'');assert.match(b.stderr,/legacy native P exporter/);
   const c=spawnSync(process.execPath,['scripts/cycles_export_scene.js',id,'2','1','24','examples/c64-light-bloom-combined.js'],{encoding:'utf8'});assert.notEqual(c.status,0);assert.equal(c.stdout,'');assert.match(c.stderr,/unsupported by this legacy offline exporter/);
  }
 }finally{rmSync(dir,{recursive:true,force:true});}
});
