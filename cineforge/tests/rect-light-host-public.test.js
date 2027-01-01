import {preC116PointShadowSource} from './c116-point-shadow-frozen-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {box} from '../src/geometry.js';
import {WebGpuRenderer,packGpuParams} from '../src/webgpu-renderer.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {resolveRectLightRoute,appendRectLightParams,assertRectLightPair} from '../src/rect-light-route.js';
import {prepareGpuAnimation} from '../src/gpu-animation.js';
import {traceWGSL,traceCompatibilityWGSL,traceDirectionalCompatibilityWGSL} from '../src/webgpu-shaders.js';
import {spotLightAt} from '../src/engine.js';
import {earthAtmosphere} from '../src/physical-atmosphere.js';
import {films as extended} from '../examples/extended-lighting-regression.js';
import {films as finite} from '../examples/c65-finite-dry-chart.js';

// Real host CPU path plus instrumented GPU API. No GPU radiance result.
const noop=()=>{},sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const bytes=v=>v instanceof ArrayBuffer?new Uint8Array(v):new Uint8Array(v.buffer,v.byteOffset,v.byteLength);
const eq=(a,b)=>assert.deepEqual(bytes(a),bytes(b));
const opts={width:64,height:36,reuseKey:'same'};
const routes=[['fast','auto',traceWGSL,7,'52117c8c2b99c6e7a94288961991567d5c0cf4f9f65dc6bab632256d777f7126'],['compat','safe',traceCompatibilityWGSL,8,'8ec298df75ae04c01a0b8f6eb5905578b02cffcba3fd423264c8cc4145e9ba3d'],['compat','balanced',traceDirectionalCompatibilityWGSL,8,'681179e0c59f1373d7f22649ea06b5acb36bac5fb0d1e220212efb530c42a213']];
function fixture(mode='on',delta=0){
 const f={objects:[{id:'floor',mesh:box(3,.1,3),position:[0,-.05,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true,material:{kind:'default',color:[.64,.52,.45],roughness:.48,metallic:0,grain:0,emissive:0}}],camera:{eye:[0,2.4,3.8],target:[0,.25,0],fov:48},sun:{intensity:0,direction:[0,1,0],color:[0,0,0]},environment:{fogDensity:0,ambient:.2,exposure:1,skyTop:[0,0,0],skyHorizon:[0,0,0],fogColor:[0,0,0],bloom:0,reconstructionDetail:0},lights:[],time:1};
 if(mode==='off')return f;
 f.areaLights=mode==='empty'?[]:[{kind:'rect',id:'light',center:[delta,1.8,0],axisU:[1,0,0],axisV:[0,0,1],width:.85,height:.68,color:[1,.8,.67],radiance:6}];return f;
}
function mock({traversal='compat',mobile='balanced',status=null,diag=false,preview=null,guided=false}={}){
 globalThis.GPUTextureUsage={COPY_DST:2,RENDER_ATTACHMENT:16,COPY_SRC:1};globalThis.GPUBufferUsage={STORAGE:128,COPY_DST:8,COPY_SRC:4,UNIFORM:64,MAP_READ:1};globalThis.GPUMapMode={READ:1};
 const buffers=[],textures=[],groups=[],events=[],modules=[],scopes=[];let compileHook=null,moduleHook=null,allocHook=null,popHook=null,configHook=null,loss;const lost=new Promise(r=>loss=r);
 const pipe=id=>({id,getBindGroupLayout(){return {id};}});
 const d={limits:{maxStorageBufferBindingSize:2**27,maxBufferSize:2**28,maxTextureDimension2D:8192,maxComputeWorkgroupsPerDimension:65535,maxUniformBufferBindingSize:65536,maxStorageBuffersPerShaderStage:8,maxUniformBuffersPerShaderStage:12},lost,
  queue:{writeBuffer(b,o,x){b.bytes.set(bytes(x),o);},submit(cmds){events.push(...cmds.flat());},async onSubmittedWorkDone(){}},
  createBuffer(o){allocHook?.(o.label);const b={...o,bytes:new Uint8Array(o.size),destroyCount:0,destroy(){this.destroyCount++;},async mapAsync(){},getMappedRange(){return this.bytes.buffer;},unmap(){}};buffers.push(b);return b;},
  createShaderModule(o){modules.push(o);return{...o,async getCompilationInfo(){return {messages:moduleHook?.(o.label)??[]};}};},
  async createComputePipelineAsync(o){const l=o.compute.module.label;await compileHook?.(l);return pipe(l.includes('RectLight')?'Rect':l.includes('finite dry')?'Finite':l.includes('extended lighting and volumetric')?'Lighting':l.includes('paired-Fresnel')?'Substrate':l.includes('clearcoat')?'Coat':l.includes('spherical atmosphere')?'Atmo':l.includes('horizontal')?'H':l.includes('vertical')?'V':'Trace')},
  async createRenderPipelineAsync(o){const l=o.fragment.module.label;await compileHook?.(l);return pipe(l.includes('dense Gaussian')?'GaussianPost':'Post');},
  createTexture(o){allocHook?.('texture');const t={...o,destroyCount:0,destroy(){this.destroyCount++;},createView(){return {};}};textures.push(t);return t;},
  createBindGroup(o){allocHook?.('bindGroup');const g={...o};groups.push(g);return g;},
  createCommandEncoder(){let commands=[];const pass=()=>{let id,group;return{setPipeline(p){id=p.id;},setBindGroup(_,g){group=g;},dispatchWorkgroups(){commands.push({id,group});},draw(){commands.push({id,group});},setScissorRect:noop,end:noop};};return{beginComputePass:pass,beginRenderPass:pass,copyTextureToTexture(){commands.push({id:'copy'});},copyBufferToBuffer(src,off,dst,to,n){dst.bytes.set(src.bytes.subarray(off,off+n),to);},finish(){return commands;}};},
  pushErrorScope(f){scopes.push(f);},async popErrorScope(){const f=scopes.pop();assert(f);return popHook?.(f)??null;},destroy:noop};
 const canvas={width:64,height:36};
 const r=new WebGpuRenderer(canvas,{info:{}},d,{configure(){configHook?.();},unconfigure:noop,getCurrentTexture(){return {}; }},'rgba8unorm',e=>status?.(e),traversal,mobile,{diagnostics:diag,previewOptics:preview,guidedEntrancePort:guided});
 r.tracePipeline=r._legacyTracePipeline=pipe('Legacy');r.presentPipeline=pipe('Post');r._baseClearcoatTrace=diag||preview||guided?null:r.traversalDetail==='directional-xz-ropes'?traceDirectionalCompatibilityWGSL:r.traversalDetail==='escape-left-first'?traceCompatibilityWGSL:traceWGSL;
 return {r,d,canvas,buffers,textures,groups,events,modules,scopes,loss:()=>loss({message:'lost test'}),hook:f=>compileHook=f,module:f=>moduleHook=f,alloc:f=>allocHook=f,pop:f=>popHook=f,config:f=>configHook=f};
}
function receipt(m){const r=m.r;return {uniform:r.uniform,output:r._output,traceGroup:r.traceGroup,presentGroup:r.presentGroup,samples:r.samples,outputSamples:r.outputSamples,width:r.width,height:r.height,pipeline:r.tracePipeline,rect:r.info.experimentalRectLight,count:m.buffers.length,textures:m.textures.length};}
function intact(m,old,{staged=false}={}){
 const r=m.r;assert.equal(r.uniform,old.uniform);assert.equal(r._output,old.output);assert.equal(r.traceGroup,old.traceGroup);assert.equal(r.presentGroup,old.presentGroup);assert.equal(r.samples,old.samples);assert.equal(r.outputSamples,old.outputSamples);assert.equal(r.width,old.width);assert.equal(r.height,old.height);assert.equal(m.canvas.width,old.width);assert.equal(m.canvas.height,old.height);assert.equal(r.tracePipeline,old.pipeline);assert.equal(r.info.experimentalRectLight,old.rect);assert.equal(old.uniform.destroyCount,0);assert.equal(old.output.destroyCount,0);assert.equal(m.scopes.length,0);
 if(staged){assert(m.buffers.slice(old.count).every(b=>b.destroyCount===1));assert(m.textures.slice(old.textures).every(t=>t.destroyCount===1));}else{assert.equal(m.buffers.length,old.count);assert.equal(m.textures.length,old.textures);}
}
async function prior(m,mode='off'){await m.r.setFrame(fixture(mode),opts);await m.r.sample(1,{present:false});return receipt(m);}
function assertRectPack(r,f,groupSize){
 const scene=buildGpuScene(f),params=packGpuParams(f,opts.width,opts.height,scene.nodeCount);
 assert.equal(r.info.experimentalRectLight,true);assert.equal(r.info.rectUniformBytes,512);assert.equal(r.info.pointLightCount,0);assert.equal(r.info.triangleCount,14);assert.equal(r.uniform.size,512);assert.equal(r.tracePipeline.id,'Rect');assert.equal(r.traceGroup.entries.length,groupSize);assert.equal(r.presentGroup.entries.length,5);assert.equal(r.lightingUniform,null);assert.equal(r.atmosphereUniform,null);assert.equal(r._probeFrame,null);assert.equal(r.info.geometryReused,false);assert.equal(r.info.animationOptimized,false);assert.equal(r.info.animationWriteBytes,0);assert.equal(r.samples,0);assert.equal(r.outputSamples,0);assert.equal(r.supportsPreviewCancellation,false);
 eq(r.uniform.bytes,params.f32);eq(r.postUniform.bytes,params.postF32);eq(r._sceneBuffers.triangles.bytes,scene.triangles);eq(r._sceneBuffers.nodes.bytes,scene.nodes);eq(r._sceneBuffers.materials.bytes,scene.materials);
 assert.equal(Array.from(new Float32Array(r._sceneBuffers.triangles.bytes.buffer)).filter((v,i)=>i%24===7&&v===1).length,2);
 const compact=groupSize===8?r._expectedProbe.indices.length*16:0;assert.equal(r._guideBuffer.size,opts.width*opts.height*16+compact);assert.equal(r.info.frameStorageBytes,opts.width*opts.height*52+compact+64);
}
for(const [traversal,mobile,_base,groupSize,expectedSHA] of routes)test(`Rect actual host ${traversal}/${mobile}: lazy exact WGSL, ABI/bindings, ON/move/OFF fresh`,async()=>{
 const m=mock({traversal,mobile}),r=m.r;try{
  const old=await prior(m);assert.equal(m.modules.length,0);assert.equal(old.uniform.size,448);
  const f=fixture();await r.setFrame(f,opts);assert.equal(old.uniform.destroyCount,1);assert.equal(m.modules.length,1);assert.equal(sha(preC116PointShadowSource(m.modules[0].code)),expectedSHA);assertRectPack(r,f,groupSize);
  const p1=r.tracePipeline,rect=r.uniform;await r.sample(2,{present:false});assert.equal(r.samples,2);assert.equal(new Uint32Array(rect.bytes.buffer)[38],1);
  const moved=fixture('on',.4);await r.setFrame(moved,opts);assertRectPack(r,moved,groupSize);assert.equal(rect.destroyCount,1);assert.equal(r.tracePipeline,p1);assert.equal(m.modules.length,1);
  await assert.rejects(r.sample(1,{present:false,shouldCancel:()=>true}),/Preview cancellation/);
  const a=r.uniform;await r.setFrame(fixture('empty'),opts);assert.equal(a.destroyCount,1);assert.equal(r.info.experimentalRectLight,undefined);assert.equal(r.info.rectUniformBytes,undefined);assert.equal(r.info.triangleCount,12);assert.equal(r.uniform.size,448);assert.equal(r.tracePipeline.id,'Legacy');assert.equal(r.info.geometryReused,false);assert.equal(r.samples,0);
  await r.sample(1,{present:false});eq(r.uniform.bytes,packGpuParams(fixture('off'),opts.width,opts.height,buildGpuScene(fixture('off')).nodeCount).f32);
  await r.setFrame(fixture('off'),opts);assert.equal(r.info.geometryReused,false);await r.setFrame(fixture('off'),opts);assert.equal(r.info.geometryReused,true);assert.equal(m.modules.length,1);
 }finally{r.dispose();assert(m.buffers.every(b=>b.destroyCount===1));assert(m.textures.every(t=>t.destroyCount===1));}
});
test('Rect strict negative invocations preserve old verified frame without compile/alloc; getter not invoked',async()=>{
 const m=mock(),r=m.r,old=await prior(m);let accessed=0;
 const getter=fixture();Object.defineProperty(getter,'objects',{enumerable:true,get(){accessed++;throw Error('getter called')}});
 const fake=fixture('off');fake.objects[0][Symbol('study02a-rect-emitter')]=true;
 for(const f of [getter,fake,...[null,undefined,[{}],false,new Array(1)].map(areaLights=>({...fixture(),areaLights})),{...fixture(),lights:[spotLightAt({position:[0,2,0],target:[0,0,0],color:[1,1,1],intensity:3,innerDeg:12,outerDeg:35})]},{...fixture(),lights:[{position:[0,2,0],color:[1,1,1],intensity:1}]},{...fixture(),camera:{...fixture().camera,freeInspection:true}},{...fixture(),environment:{...fixture().environment,volumetricFog:{enabled:true}}},{...fixture(),environment:{...fixture().environment,bloom:{kernel:'gaussian',intensity:.3,threshold:.8,radius:1}}},{...fixture(),objects:[{...fixture().objects[0],material:{...fixture().objects[0].material,clearcoat:.4}}]}]){
  assert.throws(()=>packGpuParams(f,64,36,1),/Rectangle R/);
  await assert.rejects(r.setFrame(f,opts),/Rectangle R/);intact(m,old);assert.equal(m.modules.length,0);
 }assert.equal(accessed,0);r.dispose();
});
test('Rect explicitly rejects diagnostic, preview and guided renderer contexts, before allocation or compile',async()=>{
 for(const mode of [{diag:true},{preview:'split2'},{preview:'straight-water'},{guided:true}]){const m=mock(mode);await assert.rejects(m.r.setFrame(fixture(),opts),/ordinary full-frame R/);assert.equal(m.buffers.length,0);assert.equal(m.modules.length,0);m.r.dispose();}
});
test('Rect stale invocation, status callback, reentrant status microtask and first/cached pipeline await rejected',async()=>{
 for(const phase of ['invocation','status','microtask','compile','cached']){
  const f=fixture(),m=mock({status:e=>{if(e.state==='building'&&!m.r.info.experimentalRectLight){if(phase==='status'&&armed)f.areaLights[0].width+=.1;if(phase==='microtask'&&armed)queueMicrotask(()=>{f.objects[0].position[0]+=.1;});if(phase==='cached'&&armed)queueMicrotask(()=>queueMicrotask(()=>{f.environment.exposure=1.1;}));}}});let armed=false;
  if(phase==='cached'){await m.r.setFrame(fixture(),opts);await m.r.setFrame(fixture('off'),opts);}
  const old=await prior(m);armed=true;
  if(phase==='compile')m.hook(async label=>{if(label.includes('RectLight')){await Promise.resolve();f.camera.eye[0]+=.1;}});
  const action=m.r.setFrame(f,opts);
  if(phase==='invocation')f.areaLights[0].center[0]+=.2;
  await assert.rejects(action,/Rectangle R|RectLight/);intact(m,old);m.r.dispose();
 }
});
test('Rect WGSL compiler, pipeline creation and scoped compile failures retain prior frame; retry lazily succeeds',async()=>{
 for(const failure of ['WGSL','pipeline','scope']){
  const m=mock(),r=m.r,old=await prior(m);
  if(failure==='WGSL')m.module(l=>l.includes('RectLight')?[{type:'error',lineNum:83,linePos:19,message:'test unresolved value'}]:[]);
  if(failure==='pipeline')m.hook(l=>{if(l.includes('RectLight'))throw Error('test pipeline failure');});
  if(failure==='scope'){let once=true;m.pop(()=>{if(once){once=false;return {message:'test scope failure'};}});}
  await assert.rejects(r.setFrame(fixture(),opts),/test|RectLight/);intact(m,old);
  m.hook(null);m.module(null);m.pop(null);await r.setFrame(fixture(),opts);assertRectPack(r,fixture(),8);assert.equal(m.modules.length,2);assert.equal(old.uniform.destroyCount,1);r.dispose();
 }
});
test('Rect scoped storage, staged allocations & canvas failures preserve previous even on resize/cached pipeline',async()=>{
 for(const failure of ['uniform limit','storage limit','buffer','texture','binding','scope','configure','mutate-allocation','mutate-configure']){
  const m=mock(),r=m.r;await r.setFrame(fixture(),opts);await r.sample(1,{present:false});const old=receipt(m);let once=true;const f=fixture('on',.3);
  if(failure==='uniform limit')m.d.limits.maxUniformBufferBindingSize=511;
  if(failure==='storage limit')m.d.limits.maxStorageBufferBindingSize=1024;
  if(['buffer','texture','binding'].includes(failure))m.alloc(label=>{if((failure==='buffer'&&label==='materials')||(failure==='texture'&&label==='texture')||(failure==='binding'&&label==='bindGroup'))throw Error('test stage failure');});
  if(failure==='scope')m.pop(()=>{if(once){once=false;return {message:'test stage scope failure'};}});
  if(failure==='configure')m.config(()=>{if(once){once=false;throw Error('test canvas failure');}});
  if(failure==='mutate-allocation')m.pop(()=>{if(once){once=false;f.camera.eye[0]+=.05;}});
  if(failure==='mutate-configure')m.config(()=>{if(once){once=false;f.areaLights[0].radiance+=.1;}});
  await assert.rejects(r.setFrame(f,{...opts,width:80,height:45}),/RectLight|Rectangle R|test/);intact(m,old,{staged:true});r.dispose();
 }
});
test('Rect compile-time supersession/cancellation/device loss cannot commit stale frame',async()=>{
 for(const mode of ['supersede','cancel','lost']){
  const m=mock(),r=m.r,old=await prior(m);let entered,unblock;const gate=new Promise(res=>entered=res),hold=new Promise(res=>unblock=res);
  m.hook(async l=>{if(l.includes('RectLight')){entered();await hold;}});
  const pending=r.setFrame(fixture(),opts),rejection=assert.rejects(pending,/superseded|cancelled|lost/);await gate;
  let next;if(mode==='supersede')next=r.setFrame(fixture('off'),opts);else if(mode==='cancel')r.cancelFinitePreparation();else m.loss();
  unblock();await rejection;
  if(next){await next;assert.equal(r.uniform.size,448);assert.equal(r.info.experimentalRectLight,undefined);assert.equal(r.samples,0);assert.equal(old.uniform.destroyCount,1);}
  else if(mode==='cancel')intact(m,old);else assert.equal(r.isUsable,false);
  r.dispose();
 }
});
test('Rect compact and full sparse geometry verification require exact CPU/GPU hit mask',async()=>{
 for(const [traversal,mobile] of [['fast','auto'],['compat','safe'],['compat','balanced']]){
  const m=mock({traversal,mobile}),r=m.r;
  try{for(const mismatch of [true,false]){
   await r.setFrame(fixture(),opts);await r.sample(1,{present:false,filter:false});let g=new Float32Array(r._guideBuffer.bytes.buffer);const expect=r._expectedProbe;
   const start=r.traversal==='threaded-compat'?opts.width*opts.height*4:0;let changed=false;
   for(let i=0;i<expect.indices.length;i++){const hit=expect.hits[i],j=start+(r.traversal==='threaded-compat'?i:expect.indices[i])*4+3;g[j]=mismatch&&!changed&&hit?(changed=true,-1):hit?1:-1;}
   assert(!mismatch||changed);const proof=await r.verifyFrame();assert.equal(proof.maskStatus,mismatch?'mismatch':'match');assert.equal(proof.status,mismatch?'unavailable':'ok');assert.equal(proof.maskMatches,expect.indices.length-(mismatch?1:0));
  }}finally{r.dispose();}
 }
});
test('Rect full host animation OFF/ON/move/OFF uses fresh pack, never stale writes and late active rejected/rebuilt',async()=>{
 const m=mock({traversal:'fast',mobile:'auto'}),r=m.r;const frames=[fixture('off'),fixture(),fixture('on',.35),fixture('empty')];
 // Deliberately lying optimized plan to exercise renderer-side guard; only
 // OFF first pose may use the legitimate legacy plan's original buffers.
 const base=prepareGpuAnimation([frames[0],frames[0]]);let writes=0;
 const plan={...base,frame:i=>frames[i],update(i){writes++;if(i>0)throw Error('active/previous Rect must not use optimized writes');return base.update(0);}};
 for(let i=0;i<4;i++){await r.setAnimationFrame(plan,i,opts);assert.equal(r.uniform.size,[448,512,512,448][i]);assert.equal(r.info.triangleCount,[12,14,14,12][i]);assert.equal(r.samples,0);if(i>0){assert.equal(r.info.animationOptimized,false);assert.equal(r.info.animationWriteBytes,0);}}
 assert.equal(writes,1);const old=receipt(m);const pending=r.setAnimationFrame({...plan,frame:()=>fixture()},1,opts),next=r.setFrame(fixture('off'),opts);await assert.rejects(pending,/superseded/);await next;assert.equal(r.uniform.size,448);assert.equal(old.uniform.destroyCount,1);r.dispose();
});
function publicVariants(){
 const cone=extended.find(f=>f.id==='extended-local-spot-center').frame(2);
 const ext=extended.find(f=>f.id==='extended-local-9-on').frame(2);
 const shaft=fixture('off');shaft.environment.volumetricFog={enabled:true,density:.022,maxDistance:8,steps:8};shaft.lights=[{position:[0,2,0],color:[1,.8,.65],intensity:4}];
 const gaussian=fixture('off');gaussian.environment.bloom={kernel:'gaussian',intensity:.24,threshold:1.05,radius:1.2};
 const combined={...ext,environment:{...ext.environment,bloom:{...gaussian.environment.bloom}}};
 const coat=fixture('off');coat.objects[0].material={...coat.objects[0].material,clearcoat:.5,clearcoatRoughness:.1};
 const paired=fixture('off');paired.objects[0].material={...paired.objects[0].material,energySubstrate:'paired-fresnel'};
 const air=fixture('off');air.sun.angularRadius=0;air.sun.intensity=2;air.environment.atmosphere=earthAtmosphere;
 const fin=finite.find(f=>f.id==='c65-fog-combined-on').frame(2);
 return [
  ['Lighting',cone,448,['extendedLighting']],['Lighting',ext,448,['extendedLighting']],
  ['Lighting',shaft,448,['extendedLighting','experimentalShaftApproximation']],['Legacy',gaussian,448,['gaussianBloom']],
  ['Lighting',combined,448,['extendedLighting','gaussianBloom','combinedLightBloom']],['Coat',coat,448,['experimentalClearcoat']],
  ['Substrate',paired,448,['experimentalSubstrateEnergy']],['Atmo',air,448,['experimentalPhysicalAtmosphere']],['Finite',fin,512,['finiteVolume']]
 ];
}
function eqHostFrame(a,b){
 // After a hidden one-sample batch, compare the actual allocations, binding
 // identities by label+size, and all initialized geometry/parameter bytes.
 assert.equal(a.tracePipeline.id,b.tracePipeline.id);assert.equal(a.uniform.size,b.uniform.size);assert.equal(a.traceGroup.entries.length,b.traceGroup.entries.length);assert.equal(a.presentGroup.entries.length,b.presentGroup.entries.length);
 for(const field of ['uniform','postUniform','lightingUniform','atmosphereUniform']){
  assert.equal(!!a[field],!!b[field],field);if(a[field])eq(a[field].bytes,b[field].bytes);
 }
 for(const k of ['triangles','nodes','materials'])eq(a._sceneBuffers[k].bytes,b._sceneBuffers[k].bytes);
 for(const group of ['traceGroup','presentGroup'])assert.deepEqual(a[group].entries.map(x=>[x.binding,x.resource.buffer.label,x.resource.buffer.size]),b[group].entries.map(x=>[x.binding,x.resource.buffer.label,x.resource.buffer.size]));
 assert.equal(a.info.triangleCount,b.info.triangleCount);assert.equal(a.info.frameStorageBytes,b.info.frameStorageBytes);assert.equal(a.info.pointLightCount,b.info.pointLightCount);
}
test('Rect leaves and revisits all 9 distinct public routes incl old shafts and combined Gaussian; direct fresh host bytes agree',async()=>{
 const m=mock(),r=m.r;await r.setFrame(fixture(),opts);let rect=r.uniform;
 for(const [id,f,n,flags] of publicVariants()){
  await r.setFrame(f,opts);assert.equal(rect.destroyCount,1);assert.equal(r.tracePipeline.id,id);assert.equal(r.uniform.size,n);for(const flag of flags)assert(r.info[flag],flag);assert.equal(r.info.experimentalRectLight,undefined);assert.equal(r.info.rectUniformBytes,undefined);
  const direct=mock();await direct.r.setFrame(f,opts);await direct.r.sample(1,{present:false});await r.sample(1,{present:false});eqHostFrame(r,direct.r);direct.r.dispose();
  const old=r.uniform;await r.setFrame(fixture(),opts);assert.equal(old.destroyCount,1);assertRectPack(r,fixture(),8);for(const flag of flags)assert.equal(r.info[flag],undefined,flag);rect=r.uniform;
 }
 assert.equal(m.modules.filter(x=>x.label.includes('RectLight')).length,1);r.dispose();assert(m.buffers.every(b=>b.destroyCount===1));
});
test('Rect public static create compiles only stock modules; rectangle compile occurs only at active frame',async()=>{
 const m=mock({traversal:'compat',mobile:'balanced'});m.r.dispose();
 const navigatorDescriptor=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 const adapter={info:{},async requestDevice(){return m.d;}};
 const canvas={width:64,height:36,getContext(){return {configure:noop,unconfigure:noop,getCurrentTexture(){return {};}};}};
 const gpu={async requestAdapter(){return adapter;},getPreferredCanvasFormat(){return 'rgba8unorm';}};
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{gpu,userAgent:'test'}});let r;
 try{
  r=await WebGpuRenderer.create(canvas,{traversal:'compat',mobileMode:'balanced'});
  assert.equal(m.modules.length,2);assert(!m.modules.some(m=>m.label.includes('RectLight')));
  await r.setFrame(fixture('off'),opts);assert.equal(m.modules.length,2);
  await r.setFrame(fixture(),opts);assert.equal(m.modules.length,3);assert.equal(sha(preC116PointShadowSource(m.modules[2].code)),routes[2][4]);assertRectPack(r,fixture(),8);
 }finally{r?.dispose();if(navigatorDescriptor)Object.defineProperty(globalThis,'navigator',navigatorDescriptor);else delete globalThis.navigator;}
});
test('Rect low-level active animation captures original packed pose before queue, rejects synchronous mutation',async()=>{
 const m=mock(),r=m.r,old=await prior(m),f=fixture();
 const plan={frame:()=>f,update(){throw Error('must not use stale plan update');}};
 const action=r.setAnimationFrame(plan,0,opts);f.objects[0].position[0]+=.1;
 await assert.rejects(action,/Rectangle R|RectLight/);intact(m,old);r.dispose();
});
test('Rect good image survives a lazy material pipeline error on transition away from Rect',async()=>{
 const m=mock(),r=m.r,old=await prior(m,'on');
 const coat=fixture('off');coat.objects[0].material={...coat.objects[0].material,clearcoat:.5,clearcoatRoughness:.1};
 m.hook(l=>{if(l.includes('clearcoat'))throw Error('test departure compile fail');});
 await assert.rejects(r.setFrame(coat,opts),/test departure compile fail/);intact(m,old);
 m.hook(null);await r.setFrame(coat,opts);assert.equal(r.tracePipeline.id,'Coat');assert.equal(r.uniform.size,448);assert.equal(old.uniform.destroyCount,1);assert.equal(r.info.experimentalRectLight,undefined);r.dispose();
});

test('Public actual packGpuParams selects Rect, equals Stage A independent pure prefix + tail and refuses conflicts',()=>{
 const f=fixture(),s=buildGpuScene(f),p=packGpuParams(f,96,54,s.nodeCount),{areaLights,...raw}=f;
 const expected=appendRectLightParams(packGpuParams(raw,96,54,s.nodeCount),resolveRectLightRoute(f));
 eq(p.f32,expected.f32);eq(p.postF32,expected.postF32);assertRectLightPair(f,s,p,packGpuParams);
 for(const [_,other] of publicVariants())assert.throws(()=>packGpuParams({...other,areaLights:f.areaLights},96,54,1),/Rectangle R|RectLight/);
});
test('Public exclusive-route guards reject late Rect promotion from ordinary, extended, old shaft and Gaussian builds/compiles',async()=>{
 for(const kind of ['ordinary-status','extended-compile','shaft-compile','gaussian-status','combined-status']){
  const raw=kind.startsWith('ordinary')?fixture('off'):publicVariants()[kind.startsWith('extended')?1:kind.startsWith('shaft')?2:kind.startsWith('gaussian')?3:4][1];
  const f=structuredClone(raw);let armed=false;
  const m=mock({status:e=>{if(armed&&e.state==='building'&&kind.endsWith('-status'))queueMicrotask(()=>{f.areaLights=fixture().areaLights;});}}),r=m.r;
  const old=await prior(m);armed=true;
  if(kind.endsWith('-compile'))m.hook(async label=>{if(label.includes('extended lighting and volumetric')){await Promise.resolve();f.areaLights=fixture().areaLights;}});
  await assert.rejects(r.setFrame(f,{...opts,reuseKey:'new'}),/Rectangle R|RectLight|route changed during preparation/,kind);intact(m,old);r.dispose();
 }
});
test('Public previous verified Rect is preserved if its departure to old shaft pipeline fails',async()=>{
 const m=mock(),r=m.r,old=await prior(m,'on');const f=publicVariants()[2][1];
 m.hook(l=>{if(l.includes('extended lighting and volumetric'))throw Error('test shaft compile fail');});
 await assert.rejects(r.setFrame(f,opts),/test shaft compile fail/);intact(m,old);
 m.hook(null);await r.setFrame(f,opts);assert.equal(r.info.experimentalShaftApproximation,true);assert.equal(r.uniform.size,448);assert.equal(old.uniform.destroyCount,1);r.dispose();
});
test('Public renderer denies orphaned rectangle panel tags from forged ordinary animation pack even when marker stripped',async()=>{
 for(const strip of [false,true]){
  const m=mock({traversal:'fast',mobile:'auto'}),r=m.r,old=await prior(m);const f=fixture('off'),pack=buildGpuScene(fixture());if(strip)delete pack.rectLight;
  const plan={frame:()=>f,initialScene:pack,update:()=>({optimized:true,frame:f,writes:[],triangleCount:pack.triangleCount,nodeCount:pack.nodeCount,materialCount:pack.materialCount,buildMs:0})};
  await assert.rejects(r.setAnimationFrame(plan,0,opts),/RectLight packed scene without original active R route/);intact(m,old);r.dispose();
 }
});
test('Public existing extended and shaft pack admission still rejects object accessors without invoking them',()=>{
 let reads=0;
 for(const row of [publicVariants()[1],publicVariants()[2]]){const f={...row[1]};Object.defineProperty(f,'objects',{enumerable:true,get(){reads++;throw Error('getter executed')}});assert.throws(()=>packGpuParams(f,96,54,1),/Extended lighting/);}
 assert.equal(reads,0);
});
