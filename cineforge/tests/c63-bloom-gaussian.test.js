import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bloomUniforms} from '../src/bloom.js';
import {DENSE_BLOOM_SIGMA,DENSE_BLOOM_MAX_SUPPORT,DENSE_BLOOM_PARAM_BYTES,DENSE_BLOOM_TILE_STORAGE,gaussianBloomWeights,packDenseBloom,denseBloomBudget,denseBloomComputeWGSL,denseBloomPresentWGSL,denseBloomDispatch,denseBloomRequested} from '../src/bloom-gaussian.js';
import {presentWGSL} from '../src/webgpu-post.js';
import {WebGpuRenderer,packGpuParams} from '../src/webgpu-renderer.js';
import {box} from '../src/geometry.js';
import {prepareGpuAnimation} from '../src/gpu-animation.js';
import {films as extendedFilms} from '../examples/extended-lighting-regression.js';
const radii=[.25,.5,1,1.35,2,3],approx=(a,b,tol=2e-7)=>assert.ok(Math.abs(a-b)<=tol,`${a} vs ${b}`);
const frame=(bloom=0,exposure=1)=>({objects:[{mesh:box(),position:[0,0,0]}],camera:{eye:[0,1,3],target:[0,0,0]},environment:{bloom,exposure}});
const gaussian=(radius=1.35,intensity=.3,threshold=1.05)=>({kernel:'gaussian',radius,intensity,threshold});
// Independent direct discrete PSF oracle, not the compute shader or test of GPU.
function oracle(r){const sigma=4.5/Math.sqrt(.48)*r,R=Math.ceil(3*sigma),raw=[];for(let i=-R;i<=R;i++)raw.push(Math.exp(-i*i/(2*sigma*sigma)));const z=raw.reduce((a,b)=>a+b,0);return {R,sigma,k:raw.map(w=>w/z)};}
function kernelAt(weights,x,y){const R=weights.length-1;return Math.abs(x)>R||Math.abs(y)>R?0:weights[Math.abs(x)]*weights[Math.abs(y)];}

test('gaussian kernel matches independent direct PSF, constant normalization, positive dense support and monotonic second moment',()=>{
 let last=-1;
 for(const r of radii){const {sigma,support,weights}=gaussianBloomWeights(r),o=oracle(r);assert.equal(support,o.R);approx(sigma,o.sigma,1e-14);assert.ok(support<=DENSE_BLOOM_MAX_SUPPORT);let sum=0,moment=0;
  for(let y=-support;y<=support;y++)for(let x=-support;x<=support;x++){
   const k=kernelAt(weights,x,y);assert.ok(k>0);approx(k,o.k[x+support]*o.k[y+support]);sum+=k;moment+=k*(x*x+y*y);
   approx(k,kernelAt(weights,-x,y));approx(k,kernelAt(weights,y,-x));
  }
  approx(sum,1,2e-6);assert.ok(moment>last);last=moment;
  assert.equal(kernelAt(weights,support+1,0),0);assert.equal(kernelAt(weights,0,-support-1),0);
  for(const [a,b,c,d] of [[5,0,3,4],[10,0,6,8],[13,0,5,12]])if(a<=support)approx(kernelAt(weights,a,b)/kernelAt(weights,c,d),1,2e-6);
 }
 assert.equal(DENSE_BLOOM_TILE_STORAGE,182);
});
test('interior 4×4 integer translations same halo and energy, line orientation and boundary crop are explicit',()=>{
 for(const r of radii){const {support:R,weights:w}=gaussianBloomWeights(r);const n=2*R+9,center=R+2;
  const impulse=(cx,cy)=>{const a=new Float64Array(n*n);for(let y=0;y<n;y++)for(let x=0;x<n;x++)a[y*n+x]=kernelAt(w,x-cx,y-cy);return a;};
  const ref=impulse(center,center);
  for(let iy=0;iy<4;iy++)for(let ix=0;ix<4;ix++){const k=impulse(center+ix,center+iy);approx(k.reduce((a,b)=>a+b,0),1,2e-6);for(let y=-R;y<=R;y++)for(let x=-R;x<=R;x++)assert.equal(k[(center+iy+y)*n+center+ix+x],ref[(center+y)*n+center+x]);}
  const corner=impulse(0,0),s=w.reduce((a,b)=>a+b,0);approx(corner.reduce((a,b)=>a+b,0),s*s,2e-6);assert.ok(s*s<1);
  // Sum each axis through a long horizontal/vertical line. Width profiles
  // are transposes, and full interior constant input is flat.
  for(let d=-R;d<=R;d++){let h=0,v=0;for(let i=-R;i<=R;i++){h+=kernelAt(w,i,d);v+=kernelAt(w,d,i);}approx(h,v);approx(h,w[Math.abs(d)]);}
 }
});
test('new explicit route selection and inactive config keep exact existing ABI and post source anchors',()=>{
 assert.equal(denseBloomRequested(),null);assert.equal(denseBloomRequested({bloom:{kernel:'gaussian',intensity:0}}),null);
 assert.equal(denseBloomRequested({bloom:{kernel:'legacy',intensity:.3}}),null);assert.equal(denseBloomRequested({bloom:gaussian(1,Number.MIN_VALUE)}),null);assert.ok(denseBloomRequested({bloom:gaussian()}));
 assert.throws(()=>bloomUniforms({bloom:{kernel:'wrong'}}),/kernel/);
 const a=packGpuParams(frame(0),137,139,3),b=packGpuParams(frame(gaussian(1,0)),137,139,3);
 assert.deepEqual(a.f32,b.f32);assert.deepEqual(a.postF32,b.postF32);assert.equal(a.f32.byteLength,448);assert.equal(a.postF32.byteLength,16);
 const p=packDenseBloom(denseBloomRequested({bloom:gaussian()}),137,139,1.25);
 assert.equal(p.f32.byteLength,DENSE_BLOOM_PARAM_BYTES);assert.deepEqual(Array.from(new Uint32Array(p.f32.buffer).slice(0,4)),[137,139,p.support,0]);approx(p.f32[4],1.25);approx(p.f32[5],1.05);
 assert.deepEqual(p.f32.slice(8,9+p.support),gaussianBloomWeights(1.35).weights);assert.ok(p.f32.slice(9+p.support).every(v=>v===0));
 const g=denseBloomPresentWGSL(presentWGSL);assert.match(g,/denseHalo\[idx\].xyz\*bloom.x/);assert.doesNotMatch(g,/bloomSum|var by=-3/);
 const oldStart=presentWGSL.indexOf(' // Optional linear-HDR isotropic optical bloom PSF'),oldEnd=presentWGSL.indexOf(' let uv=(pos.xy/');
 const newStart=g.indexOf(' // Dense normalized halo'),newEnd=g.indexOf(' let uv=(pos.xy/');
 assert.equal(g.slice(0,newStart).replace('\n@group(0) @binding(5) var<storage,read> denseHalo:array<vec4f>;',''),presentWGSL.slice(0,oldStart));assert.equal(g.slice(newEnd),presentWGSL.slice(oldEnd));
 assert.throws(()=>denseBloomPresentWGSL(presentWGSL.replace('bloom:vec4f','wrong:vec4f')),/anchors/);
});
test('budget guards and dispatch shapes: bounded scratch, non-multiple and typed limits',()=>{
 assert.equal(denseBloomBudget(1920,1080).extraBytes,1920*1080*32+272);
 assert.throws(()=>denseBloomBudget(3840,2160),/at most/);assert.throws(()=>denseBloomBudget(0,128),/at most/);
 assert.throws(()=>denseBloomBudget(64,64,{maxBufferSize:10,maxStorageBufferBindingSize:10}),/scratch storage/);
 assert.throws(()=>denseBloomBudget(64,64,{maxBufferSize:1e6,maxStorageBufferBindingSize:1e6,maxComputeWorkgroupSizeX:32}),/workgroup/);
 assert.throws(()=>packDenseBloom(gaussian(),64,64,Infinity),/exposure/);
 for(const r of [0,.24,3.01,NaN])assert.throws(()=>gaussianBloomWeights(r),/radius/);
 assert.deepEqual(denseBloomDispatch(137,139,'horizontal'),[3,139]);assert.deepEqual(denseBloomDispatch(137,139,'vertical'),[3,137]);
 for(const axis of ['horizontal','vertical']){const wgsl=denseBloomComputeWGSL(axis);assert.match(wgsl,/array<vec4f,182>/);assert.match(wgsl,/workgroupBarrier\(\)/);assert.doesNotMatch(wgsl,/round\(|Bayer|fract\(/);assert.match(wgsl,/if\(any\(q<vec2i\(0\)\)\|\|any\(q>=vec2i\(p.dimsSupport.xy\)\)\)/);}
});

// Renderer entrypoint host contract mock. It knows pipeline IDs, storage
// identities, ordered submission boundaries and errors, never claims GPU.
function mock(traversal='auto',mobileMode='auto',options={}){
 globalThis.GPUTextureUsage={COPY_DST:2,RENDER_ATTACHMENT:16,COPY_SRC:1};
 globalThis.GPUBufferUsage={STORAGE:128,COPY_DST:8,COPY_SRC:4,UNIFORM:64,MAP_READ:1};
 const allocations=[],groups=[],events=[],scopes=[],modules=[];let wait=0,hook=null,fail=null,compileError=false,allocFail=false,compileHook=null,statusHook=null;
 const noop=()=>{},pipeline=id=>({id,getBindGroupLayout(){return id;}});
 const dev={limits:{maxBufferSize:2**28,maxStorageBufferBindingSize:2**27,maxStorageBuffersPerShaderStage:8,maxTextureDimension2D:4096,maxComputeWorkgroupsPerDimension:65535,maxComputeWorkgroupSizeX:256,maxComputeWorkgroupStorageSize:16384,maxComputeInvocationsPerWorkgroup:256,maxUniformBufferBindingSize:65536,...options.limits},lost:new Promise(()=>{}),
  queue:{writeBuffer(buffer,offset,data){const bytes=new Uint8Array(data.buffer,data.byteOffset,data.byteLength);buffer.bytes.set(bytes,offset);events.push({kind:'write',id:buffer.label});},submit(commands){events.push({kind:'submit',commands});},async onSubmittedWorkDone(){wait++;events.push({kind:'wait',wait});hook?.(wait);}},
  createBuffer(o){if(allocFail&&o.label==='Gaussian bloom vertical HDR')throw Error('dense scratch failure');const b={...o,bytes:new Uint8Array(o.size),destroy(){this.destroyed=true;}};allocations.push(b);return b;},
  createTexture(){return {createView(){return {};},destroy:noop};},createBindGroup(o){const g={...o};groups.push(g);return g;},
  createShaderModule(o){modules.push(o);return {...o,getCompilationInfo:async()=>({messages:compileError?[{type:'error',lineNum:1,linePos:1,message:'Gaussian compile fail'}]:[]})};},
  async createComputePipelineAsync(o){const h=compileHook;compileHook=null;h?.(o.compute.module.label);return pipeline(o.compute.module.label.includes('horizontal')?'H':'V');},async createRenderPipelineAsync(){return pipeline('G');},
  createCommandEncoder(){const commands=[];const pass=kind=>{let id,group;return {setPipeline(p){id=p.id;},setBindGroup(_,g){group=g;},dispatchWorkgroups(x,y){commands.push({kind,id,group,xy:[x,y]});},draw(){commands.push({kind,id,group});},setScissorRect:noop,end:noop};};return {beginComputePass(){return pass('compute');},beginRenderPass(){return pass('render');},copyTextureToTexture(){commands.push({kind:'copy'});},finish(){return commands;}};},
  pushErrorScope(f){scopes.push(f);},async popErrorScope(){const f=scopes.pop();if(fail?.f===f){const e={message:fail.msg};fail=null;return e;}return null;},destroy:noop
 };
 const context={configure:noop,unconfigure:noop,getCurrentTexture(){return {};}};
 const r=new WebGpuRenderer({width:137,height:139},{info:{}},dev,context,'rgba8unorm',e=>{events.push({kind:'status',state:e.state});if(e.state==='building'&&statusHook){const h=statusHook;statusHook=null;h();}},traversal,mobileMode,options);
 r.tracePipeline=pipeline('trace');r.presentPipeline=pipeline('legacy');
 return {r,allocations,groups,events,scopes,modules,cmds:()=>events.filter(e=>e.kind==='submit').flatMap(e=>e.commands.flat()),phase:()=>events.filter(e=>e.kind==='submit').flatMap(e=>e.commands.flat()).map(c=>c.id??c.kind),wait:()=>wait,hook:f=>{hook=f;},fail:(f,msg)=>{fail={f,msg};},compileFail:()=>{compileError=true;},allocFail:()=>{allocFail=true;},compileHook:f=>{compileHook=f;},statusHook:f=>{statusHook=f;}};
}
const lastUniform=m=>m.allocations.filter(x=>x.label==='Gaussian bloom coefficients').at(-1);
const buffers=m=>m.allocations.filter(x=>x.label.startsWith('Gaussian bloom'));
const config={width:137,height:139,reuseKey:'same'};
test('real renderer stack OFF exact route, opt-in lazy groups, one H+V after trace, hidden present',async()=>{
 const m=mock(),{r}=m;
 await r.setFrame(frame(gaussian(1,0)),config);await r.sample(1);assert.deepEqual(m.phase(),['trace','legacy','copy']);assert.equal(buffers(m).length,0);assert.equal(m.modules.length,0);assert.equal(r.info.gaussianBloom,undefined);
 await r.setFrame(frame(gaussian()),config);assert.equal(m.modules.length,3);assert.equal(buffers(m).length,3);assert.equal(r.info.gaussianBloom.extraBytes,137*139*32+272);assert.equal(r.info.geometryReused,false);
 const before=m.phase().length;await r.sample(2,{present:false,filter:false});assert.deepEqual(m.phase().slice(before),['trace','trace']);assert.equal(r.outputSamples,0);assert.equal(r.info.lastDenseBloomPasses,0);
 await r.filterAccumulation({present:false});assert.deepEqual(m.phase().slice(before),['trace','trace','H','V','G']);assert.equal(r.outputSamples,2);assert.equal(r.info.lastDenseBloomPasses,2);
 const [h,v,g]=m.cmds().filter(c=>['H','V','G'].includes(c.id));assert.deepEqual(h.xy,[3,139]);assert.deepEqual(v.xy,[3,137]);assert.equal(h.group.entries[2].resource.buffer,v.group.entries[1].resource.buffer);assert.equal(v.group.entries[2].resource.buffer,g.group.entries[5].resource.buffer);
 assert.equal(h.group.entries[1].resource.buffer.label,'accumulation');assert.equal(g.group.entries.length,6);
 await r.present();assert.equal(m.phase().at(-1),'copy');assert.equal(r.samples,2);
 const old=buffers(m);await r.setFrame(frame(0),config);assert.ok(old.every(x=>x.destroyed));assert.equal(r.info.gaussianBloom,undefined);await r.sample(1);assert.deepEqual(m.phase().slice(-3),['trace','legacy','copy']);assert.equal(m.modules.length,3);r.dispose();assert.equal(m.scopes.length,0);
});
test('same-route keyed reuse updates threshold/exposure/radius without rebuilding, stack final sample only',async()=>{
 const m=mock(),{r}=m;await r.setFrame(frame(gaussian(.25)),config);const count=m.allocations.length;await r.sample(2,{present:false});assert.deepEqual(m.phase(),['trace','trace','H','V','G']);
 await r.setFrame(frame(gaussian(3,.8,2),1.25),config);assert.equal(m.allocations.length,count);assert.equal(r.info.geometryReused,true);assert.equal(r.samples,0);assert.equal(r.outputSamples,0);await r.sample(3,{present:false});assert.deepEqual(m.phase().slice(-6),['trace','trace','trace','H','V','G']);
 const u=lastUniform(m).bytes;assert.deepEqual(Array.from(new Uint32Array(u.buffer).slice(0,3)),[137,139,59]);approx(new Float32Array(u.buffer)[4],1.25);approx(new Float32Array(u.buffer)[5],2);r.dispose();
});
for(const mobileMode of ['safe','balanced'])test(`compat ${mobileMode}: trace tiles complete, one whole H/V before scissored presentation`,async()=>{
 const m=mock('compat',mobileMode),{r}=m;const config={width:270,height:137,reuseKey:'same'};await r.setFrame(frame(gaussian()),config);await r.sample(2,{present:false});const phase=m.phase(),trace=phase.filter(x=>x==='trace').length;
 assert.equal(trace,mobileMode==='safe'?12:4);assert.deepEqual(phase.slice(0,trace),Array(trace).fill('trace'));assert.deepEqual(phase.slice(trace,trace+2),['H','V']);assert.ok(phase.slice(trace+2).every(x=>x==='G'));assert.equal(r.info.lastDenseBloomPasses,2);assert.equal(r.info.lastDenseBloomWaits,2);assert.equal(r.outputSamples,2);r.dispose();
});
test('compat cancellation after H and V remains hidden, resets sample; retry recomputes both',async()=>{
 for(const stopAfter of ['H','V']){const m=mock('compat','safe'),{r}=m;await r.setFrame(frame(gaussian()),config);let cancelled=false;m.hook(()=>{if(m.phase().at(-1)===stopAfter)cancelled=true;});await r.sample(1,{present:false,shouldCancel:()=>cancelled});assert.equal(r.samples,0);assert.equal(r.outputSamples,0);assert.equal(m.phase().at(-1),stopAfter);assert.ok(!m.phase().includes('G')&&!m.phase().includes('copy'));assert.equal(r._reuseKey,'same');assert.equal(m.scopes.length,0);
  m.hook(null);await r.sample(1,{present:false});assert.deepEqual(m.phase().filter(x=>['H','V','G'].includes(x)).slice(stopAfter==='H'?1:2),['H','V','G','G','G','G']);assert.equal(r.outputSamples,1);r.dispose();}
});
test('route allocation, compilation and async validation fail closed; scope and scratch cleanup',async()=>{
 const bad=mock('auto','auto',{limits:{maxComputeWorkgroupSizeX:32}});await assert.rejects(bad.r.setFrame(frame(gaussian()),config),/workgroup/);assert.equal(bad.allocations.length,0);assert.equal(bad.modules.length,0);bad.r.dispose();
 const m=mock();await m.r.setFrame(frame(0),config);await m.r.sample(1,{present:false});m.compileFail();await assert.rejects(m.r.setFrame(frame(gaussian()),config),/Gaussian compile fail/);assert.equal(m.modules.length,3);assert.equal(m.scopes.length,0);assert.equal(buffers(m).length,0);assert.equal(m.r.outputSamples,1);m.r.dispose();
 const alloc=mock();alloc.allocFail();await assert.rejects(alloc.r.setFrame(frame(gaussian()),config),/dense scratch failure/);assert.ok(buffers(alloc).every(b=>b.destroyed));assert.equal(alloc.scopes.length,0);assert.equal(alloc.r.outputSamples,0);alloc.r.dispose();
 const v=mock();await v.r.setFrame(frame(gaussian()),config);v.fail('validation','dense validation failure');await assert.rejects(v.r.sample(1,{present:false}),/dense validation failure/);assert.equal(v.r.outputSamples,0);assert.equal(v.r.samples,0);assert.equal(v.scopes.length,0);v.r.dispose();
});
test('nonzero Gaussian unsupported diagnostics and optimized animation cleanly falls back without stale bindings',async()=>{
 const diag=mock('auto','auto',{diagnostics:true});await assert.rejects(diag.r.setFrame(frame(gaussian()),config),/outside scope/);assert.equal(diag.modules.length,0);diag.r.dispose();
 const m=mock(),{r}=m,plan=prepareGpuAnimation([frame(gaussian()),frame(0)]);await r.setAnimationFrame(plan,0,{width:64,height:32});assert.equal(r.info.animationOptimized,false);await r.sample();assert.ok(m.phase().includes('G'));await r.setAnimationFrame(plan,1,{width:64,height:32});await r.sample();assert.deepEqual(m.phase().slice(-3),['trace','legacy','copy']);assert.ok(buffers(m).every(b=>b.destroyed));r.dispose();
});

test('active Gaussian to failed upload clears released route metadata, no stale final',async()=>{
 const m=mock(),{r}=m;await r.setFrame(frame(gaussian()),config);await r.sample(1,{present:false});assert.equal(r.outputSamples,1);const old=buffers(m);m.allocFail();
 await assert.rejects(r.setFrame(frame(gaussian(2)),{...config,reuseKey:'new'}),/dense scratch failure/);
 assert.equal(r.info.gaussianBloom,undefined);assert.equal(r.info.lastDenseBloomPasses,undefined);assert.equal(r.info.frameStorageBytes,0);assert.equal(r.outputSamples,0);assert.ok(old.every(b=>b.destroyed));assert.ok(buffers(m).every(b=>b.destroyed));assert.equal(m.scopes.length,0);r.dispose();
});

test('optional A/B/C procedural emitter study: identical geometry/camera/scene except bloom',async()=>{
 const {films}=await import('../examples/c63-bloom-gaussian-coupon.js');const {buildGpuScene}=await import('../src/gpu-scene.js');
 assert.equal(films.length,3);for(const t of [0,1.5,3]){
  const [off,legacy,active]=films.map(f=>f.frame(t));const aside=x=>{const y={...x,environment:{...x.environment}};delete y.environment.bloom;return y;};
  assert.deepEqual(aside(off),aside(legacy));assert.deepEqual(aside(off),aside(active));assert.equal(denseBloomRequested(off.environment),null);assert.equal(denseBloomRequested(legacy.environment),null);assert.ok(denseBloomRequested(active.environment));
  const s=await buildGpuScene(active);assert.ok(s.triangleCount>0);assert.equal(s.materialFloatStride??8,8);
 }
});

const extendedFrame=(id='legacy8')=>{const f=extendedFilms.find(x=>x.id==='extended-local-'+id).frame(2);return {...f,environment:{...f.environment},lights:f.lights.map(l=>({...l,position:[...l.position],color:[...l.color],...(l.direction?{direction:[...l.direction]}:{})})),objects:f.objects.map(o=>({...o,position:[...o.position],material:{...o.material}}))};};
const ninth=()=>({position:[0,2,0],color:[1,1,1],intensity:1});
const fogConfig=()=>({density:.03,scattering:1.2,steps:12});
const activeGaussian=()=>{const f=extendedFrame();f.environment.bloom=gaussian();return f;};
test('PR7 extended and standalone fog still pack separately; only explicit punctual Gaussian accepted, other mixed requests denied',async()=>{
 const m=mock(),{r}=m;const fog=extendedFrame();fog.environment.volumetricFog=fogConfig();
 const fp=packGpuParams(fog,64,32,1);assert.equal(fp.f32.byteLength,448);assert.equal(fp.lightingF32.byteLength,816);assert.ok(new Uint32Array(fp.lightingF32.buffer)[1]>0);
 const spot=extendedFrame('spot-center'),sp=packGpuParams(spot,64,32,1);assert.equal(sp.f32.byteLength,448);assert.equal(sp.lightingF32.byteLength,816);
 const nine=extendedFrame('9-on');for(const valid of [spot,nine]){
  const f={...valid,environment:{...valid.environment,fogDensity:0,bloom:gaussian()}};const p=packGpuParams(f,64,32,1);assert.equal(p.f32.byteLength,448);assert.equal(p.lightingF32.byteLength,816);assert.equal(new Uint32Array(p.lightingF32.buffer)[1],0);assert.ok(denseBloomRequested(f.environment));assert.equal(prepareGpuAnimation([f,f]).optimized,false);
 }
 for(const f of [{...fog,environment:{...fog.environment,bloom:gaussian()}},{...spot,environment:{...spot.environment,bloom:{intensity:.3,radius:1.35}}},{...nine,environment:{...nine.environment,fogDensity:.01,bloom:gaussian()}}]){
  assert.throws(()=>packGpuParams(f,64,32,1),/Extended lighting/);await assert.rejects(r.setFrame(f,{width:64,height:32}),/Extended lighting/);
  assert.throws(()=>prepareGpuAnimation([f,f]),/Extended lighting/);const plan={frame:()=>f,update:async()=>({optimized:false,frame:f})};await assert.rejects(r.setAnimationFrame(plan,0,{width:64,height:32}),/Extended lighting/);
  assert.equal(m.allocations.length,0);assert.equal(m.modules.length,0);
 }r.dispose();
});
test('combined cold Gaussian compilation rejects a late ninth light or a complete route change before releasing old frame',async()=>{
 for(const mutate of [f=>f.lights.push(ninth()),f=>{f.lights.push(ninth());f.environment.bloom=0;}]){
  const m=mock(),{r}=m;await r.setFrame(extendedFrame(),{width:64,height:32});await r.sample(1,{present:false});const prior=r.uniform,oldAllocations=m.allocations.length;
  const f=activeGaussian();m.compileHook(()=>mutate(f));await assert.rejects(r.setFrame(f,{width:64,height:32,reuseKey:'new'}),/changed during preparation|active bloom/);
  assert.equal(r.uniform,prior);assert.equal(prior.destroyed,undefined);assert.equal(r.outputSamples,1);assert.equal(m.allocations.length,oldAllocations);assert.equal(m.scopes.length,0);
  await r.setFrame(activeGaussian(),{width:64,height:32});assert.ok(r.info.gaussianBloom);assert.equal(prior.destroyed,true);r.dispose();
 }
});
test('combined cached Gaussian and initial awaited ordinary/extended preparation reject route or geometry mutations',async()=>{
 const m=mock(),{r}=m;await r.setFrame(activeGaussian(),{width:64,height:32});await r.sample(1,{present:false});const prior=r.uniform,oldAllocations=m.allocations.length;
 for(const [f,mutate] of [[activeGaussian(),v=>{v.objects[0].position[0]+=.1;}],[activeGaussian(),v=>{v.environment.bloom=0;v.lights.push(ninth());}],[extendedFrame(),v=>{v.environment.bloom=gaussian();}],[extendedFrame(),v=>{v.lights.push(ninth());}],[extendedFrame('9-on'),v=>{v.lights=v.lights.slice(0,8);v.environment.bloom=gaussian();}]]){
  m.statusHook(()=>queueMicrotask(()=>mutate(f)));await assert.rejects(r.setFrame(f,{width:64,height:32,reuseKey:'other'}),/changed during preparation/);
  assert.equal(r.uniform,prior);assert.equal(prior.destroyed,undefined);assert.equal(r.outputSamples,1);assert.equal(m.allocations.length,oldAllocations);assert.equal(m.scopes.length,0);
 }r.dispose();
});


test('combined synchronous status callback cannot alter selected guarded route or active packed geometry',async()=>{
 const m=mock(),{r}=m;await r.setFrame(activeGaussian(),{width:64,height:32});await r.sample(1,{present:false});const prior=r.uniform,oldAllocations=m.allocations.length;
 for(const [f,mutate] of [[activeGaussian(),v=>{v.environment.bloom=0;v.lights.push(ninth());}],[activeGaussian(),v=>{v.objects[0].position[0]+=.2;}],[extendedFrame(),v=>{v.environment.bloom=gaussian();}],[extendedFrame('9-on'),v=>{v.lights=v.lights.slice(0,8);v.environment.bloom=gaussian();}]]){
  m.statusHook(()=>mutate(f));await assert.rejects(r.setFrame(f,{width:64,height:32,reuseKey:'other'}),/changed during preparation/);
  assert.equal(r.uniform,prior);assert.equal(prior.destroyed,undefined);assert.equal(r.outputSamples,1);assert.equal(m.allocations.length,oldAllocations);
 }r.dispose();
});
