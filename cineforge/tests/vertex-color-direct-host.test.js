import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {box} from '../src/geometry.js';
import {WebGpuRenderer,packGpuParams} from '../src/webgpu-renderer.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {prepareGpuAnimation} from '../src/gpu-animation.js';
import {traceWGSL,traceCompatibilityWGSL,traceDirectionalCompatibilityWGSL} from '../src/webgpu-shaders.js';
import {makeVertexColorMultiplierTraceWGSL} from '../src/vertex-color-multiplier-wgsl.js';
import {assertOrdinaryPackFrame} from '../src/gpu-preparation-core.js';
import {vertexColorOptIn} from '../src/vertex-color-entry.js';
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
  async createComputePipelineAsync(o){const l=o.compute.module.label;await compileHook?.(l);return pipe(l.includes('vertex RGB multiplier')?'Vertex':l.includes('RectLight')?'Rect':l.includes('Spotlight')?'Spot':l.includes('finite dry')?'Finite':l.includes('extended punctual')?'Ext':l.includes('paired-Fresnel')?'Substrate':l.includes('clearcoat')?'Coat':l.includes('spherical atmosphere')?'Atmo':l.includes('horizontal')?'H':'Trace')},
  async createRenderPipelineAsync(o){await compileHook?.(o.fragment.module.label);return pipe('Post');},
  createTexture(o){allocHook?.('texture');const t={...o,destroyCount:0,destroy(){this.destroyCount++;},createView(){return {};}};textures.push(t);return t;},
  createBindGroup(o){allocHook?.('bindGroup');const g={...o};groups.push(g);return g;},
  createCommandEncoder(){let commands=[];const pass=()=>{let id,group;return{setPipeline(p){id=p.id;},setBindGroup(_,g){group=g;},dispatchWorkgroups(){commands.push({id,group});},draw(){commands.push({id,group});},setScissorRect:noop,end:noop};};return{beginComputePass:pass,beginRenderPass:pass,copyTextureToTexture(){commands.push({id:'copy'});},copyBufferToBuffer(src,off,dst,to,n){dst.bytes.set(src.bytes.subarray(off,off+n),to);},finish(){return commands;}};},
  pushErrorScope(f){scopes.push(f);},async popErrorScope(){const f=scopes.pop();assert(f);return popHook?.(f)??null;},destroy:noop};
 const canvas={width:64,height:36};
 const r=new WebGpuRenderer(canvas,{info:{}},d,{configure(){configHook?.();},unconfigure:noop,getCurrentTexture(){return {}; }},'rgba8unorm',e=>status?.(e),traversal,mobile,{diagnostics:diag,previewOptics:preview,guidedEntrancePort:guided});
 r.tracePipeline=r._legacyTracePipeline=pipe('Legacy');r.presentPipeline=pipe('Post');r._baseClearcoatTrace=diag||preview||guided?null:r.traversalDetail==='directional-xz-ropes'?traceDirectionalCompatibilityWGSL:r.traversalDetail==='escape-left-first'?traceCompatibilityWGSL:traceWGSL;
 return {r,d,canvas,buffers,textures,groups,events,modules,scopes,loss:()=>loss({message:'lost test'}),hook:f=>compileHook=f,module:f=>moduleHook=f,alloc:f=>allocHook=f,pop:f=>popHook=f,config:f=>configHook=f};
}

const still={width:64,height:36,vertexColorExperiment:true};
function dry(tag=null){
 const f=fixture('off'); f.objects[0].material.kind='sandstone'; delete f.environment.bloom;delete f.environment.reconstructionDetail;
 if(tag!==null)f.objects[0].vertexColorMultiplier=new Float32Array(f.objects[0].mesh.positions.length).fill(tag);
 return f;
}
function packed(r,f,enabled=false){
 const scene=buildGpuScene(f,enabled?{vertexColorExperiment:true}:{}),p=packGpuParams(f,64,36,scene.nodeCount);
 eq(r._sceneBuffers.triangles.bytes,scene.triangles);eq(r._sceneBuffers.nodes.bytes,scene.nodes);eq(r._sceneBuffers.materials.bytes,scene.materials);
 eq(r._params.f32,p.f32);eq(r._params.postF32,p.postF32);assert.equal(r.traceGroup.entries.length,7);assert.equal(r.uniform.size,448);assert.equal(r.lightingUniform,null);
 return scene;
}
test('Direct actual R host: neutral retains exact legacy pipeline/ABI, active exact frozen WGSL, transitions',async()=>{
 const m=mock({traversal:'fast'}),r=m.r;try{
  await r.setFrame(dry(),{width:64,height:36});const legacy=r.tracePipeline,base=packed(r,dry());assert.equal(m.modules.length,0);
  await r.setFrame(dry(1),still);const neutral=packed(r,dry(1),true);assert.equal(r.tracePipeline,legacy);assert.equal(r.info.vertexColorRoute,'validated-zero-stock');assert.equal(r.info.experimentalVertexColor,undefined);eq(neutral.triangles,base.triangles);assert.equal(m.modules.length,0);
  const a=dry(.7);a.objects[0].vertexColorMultiplier[0]=1.7;await r.setFrame(a,still);const active=packed(r,a,true);assert.equal(r.info.experimentalVertexColor,true);assert.equal(r.info.vertexColorRoute,'active-signed-delta-rgb8-f32-phase-v1');assert.equal(r.tracePipeline.id,'Vertex');assert.equal(m.modules.length,1);assert.equal(m.modules[0].code,makeVertexColorMultiplierTraceWGSL(active));assert.notDeepEqual(bytes(active.triangles),bytes(base.triangles));await r.sample(1,{present:false});assert.equal(r.samples,1);
  await r.setFrame(dry(1.001),still);packed(r,dry(1.001),true);assert.equal(r.tracePipeline,legacy);assert.equal(r.samples,0);assert.equal(m.modules.length,1);
  await r.setFrame(dry(),{width:64,height:36,reuseKey:'same'});packed(r,dry());assert.equal(r.info.vertexColorRoute,undefined);assert.equal(r.info.geometryReused,false);
  await r.setFrame(dry(),{width:64,height:36,reuseKey:'same'});assert.equal(r.info.geometryReused,false);await r.setFrame(dry(),{width:64,height:36,reuseKey:'same'});assert.equal(r.info.geometryReused,true);
  await r.setFrame(a,still);assert.equal(r.tracePipeline.id,'Vertex');assert.equal(m.modules.length,1);
 }finally{r.dispose();assert(m.buffers.every(b=>b.destroyCount===1));assert(m.textures.every(t=>t.destroyCount===1));}
});
test('Direct R rejects tags without opt-in, reuse/unsupported routes, malformed getter; ordinary prior untouched',async()=>{
 for(const mode of [{traversal:'fast'},{traversal:'compat'},{traversal:'fast',diag:true},{traversal:'fast',preview:'split2'}]){
  const m=mock(mode),r=m.r;try{
   if(mode.traversal==='fast'&&!mode.diag&&!mode.preview)await r.setFrame(dry(),{width:64,height:36});
   let accessed=0;const bad=dry(1);Object.defineProperty(bad.objects[0],'vertexColorMultiplier',{get(){accessed++;throw Error('getter called');},enumerable:true});
   const opt={width:64,height:36};Object.defineProperty(opt,'vertexColorExperiment',{get(){accessed++;return true;},enumerable:true});
   const before=[r.uniform,r.tracePipeline,m.modules.length,m.buffers.length];
   for(const [f,o] of [[dry(1),{}],[dry(1),{...still,reuseKey:'bad'}],[dry(1),{...still,extra:true}],[dry(1),{...still,width:{valueOf(){accessed++;return 64;}}}],[dry(1),{...still,height:36.5}],[bad,still],[dry(1),opt],[{...dry(1),areaLights:[]},still]])await assert.rejects(r.setFrame(f,o),/Vertex RGB multiplier/);
   if(mode.traversal!=='fast'||mode.diag||mode.preview)await assert.rejects(r.setFrame(dry(1),still),/stock-fast/);
   assert.deepEqual([r.uniform,r.tracePipeline,m.modules.length,m.buffers.length],before);assert.equal(accessed,0);
  }finally{r.dispose();}
 }
});
test('R captured owned invocation bytes, no status callback mutation; rejected compile retains previous frame; latest generation wins',async()=>{
 let original;const m=mock({traversal:'fast',status:e=>{if(e.state==='building'&&original){original.objects[0].vertexColorMultiplier.fill(1);original.camera.eye[0]+=7;}}}),r=m.r;
 try{
  await r.setFrame(dry(),{width:64,height:36});const old=r.uniform;
  m.module(()=>[{type:'error',lineNum:2,linePos:1,message:'fake compile error'}]);await assert.rejects(r.setFrame(dry(.8),still),/fake compile error/);assert.equal(r.uniform,old);assert.equal(old.destroyCount,0);
  m.module(null);const expected=dry(.8);original=dry(.8);await r.setFrame(original,still);packed(r,expected,true);assert.equal(r.tracePipeline.id,'Vertex');assert.equal(old.destroyCount,1);original=null;
  const stale=r.setFrame(dry(.5),still),latest=r.setFrame(dry(),{width:64,height:36});await assert.rejects(stale,/superseded/);await latest;packed(r,dry());assert.equal(r.info.vertexColorRoute,undefined);
 }finally{r.dispose();}
});
test('Unsupported ordinary Worker/animation fail closed; actual unflagged pack rejects even neutral',async()=>{
 const f=dry(1);assert.throws(()=>assertOrdinaryPackFrame(f),/Worker packed frame unsupported/);assert.throws(()=>prepareGpuAnimation({frames:[f]}),/animation unsupported/);assert.throws(()=>buildGpuScene(f),/explicit vertexColorExperiment/);
 const m=mock({traversal:'fast'});try{const plan=prepareGpuAnimation({frames:[dry()]});await m.r.setFrame(f,still);await assert.rejects(m.r.setAnimationFrame(plan,0,{width:64,height:36}),/animation unsupported/);}finally{m.r.dispose();}
});

test('Direct R active and neutral authored stills require exact verification mask, not presence alone',async()=>{
 const m=mock({traversal:'fast'}),r=m.r;
 try{for(const multiplier of [.75,1])for(const mismatch of [true,false]){
  await r.setFrame(dry(multiplier),still);await r.sample(1,{present:false,filter:false});
  const g=new Float32Array(r._guideBuffer.bytes.buffer),expect=r._expectedProbe;let changed=false;
  assert(expect.expectedHitPixels>1);
  expect.indices.forEach((pixel,i)=>{const hit=!!expect.hits[i];g[pixel*4+3]=hit?(mismatch&&!changed?(changed=true,-1):1):-1;});
  const proof=await r.verifyFrame();assert.equal(proof.maskStatus,mismatch?'mismatch':'match');assert.equal(proof.status,mismatch?'unavailable':'ok');assert.equal(proof.maskMatches,expect.indices.length-(mismatch?1:0));
 }}finally{r.dispose();}
});
