import {test} from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {makeProgramsAsync,awaitProgramJob} from '../src/webgl-program-async.js';import {Renderer,rasterShaderSources} from '../src/renderer.js';import {box} from '../src/geometry.js';
const sha=s=>createHash('sha256').update(s).digest('hex');
function fakeGL({parallel=true,hdr=true,failLink=false,lost=false,completeAfter=3}={}){
 const events=[],programs=[],shaders=[],deleted=[],constants=new Map();let seq=1000,fail=failLink,lostNow=lost,draw=null;const api={
  createShader:k=>{const x={id:++seq,k,source:null};shaders.push(x);events.push(['createShader',x.id]);return x;},shaderSource:(s,src)=>{s.source=src;events.push(['shaderSource',s.id,sha(src)]);},compileShader:s=>events.push(['compile',s.id]),getShaderParameter:(s,k)=>{events.push(['shaderStatus',s.id,k]);return !fail;},getShaderInfoLog:()=> 'synthetic shader failure',deleteShader:s=>deleted.push(['shader',s.id]),
  createProgram:()=>{const p={id:++seq,attached:[],poll:0,complete:false};programs.push(p);events.push(['createProgram',p.id]);return p;},attachShader:(p,s)=>p.attached.push(s),linkProgram:p=>{events.push(['link',p.id]);p.linked=true;},getProgramParameter:(p,k)=>{events.push(['programStatus',p.id,k]);if(k===g.COMPLETION_STATUS_KHR){p.complete=++p.poll>=completeAfter;return p.complete;}if(k===g.LINK_STATUS){if(parallel)assert.equal(p.complete,true,'blocking status before KHR completion');return !fail;}if(k===g.ACTIVE_UNIFORMS)return 0;return true;},getProgramInfoLog:()=> 'synthetic linker failure',deleteProgram:p=>{deleted.push(['program',p.id]);},
  getExtension:name=>name==='KHR_parallel_shader_compile'&&parallel?{COMPLETION_STATUS_KHR:g.COMPLETION_STATUS_KHR}:name==='EXT_color_buffer_float'&&hdr?{}:null,
  getError:()=>0,isContextLost:()=>lostNow,createVertexArray:()=>({id:++seq}),deleteVertexArray:()=>{},createFramebuffer:()=>({id:++seq}),createTexture:()=>({id:++seq}),createRenderbuffer:()=>({id:++seq}),createBuffer:()=>({id:++seq}),bindFramebuffer:(t,f)=>{draw=f;},getParameter:k=>k===g.MAX_TEXTURE_SIZE?4096:k===g.DRAW_FRAMEBUFFER_BINDING||k===g.READ_FRAMEBUFFER_BINDING?draw:0,checkFramebufferStatus:()=>g.FRAMEBUFFER_COMPLETE,
  drawArrays:()=>events.push(['drawArrays']),drawElements:()=>events.push(['drawElements']),bufferData:()=>events.push(['bufferData']),texImage2D:()=>events.push(['texImage2D'])};
 const g=new Proxy(api,{get(t,k){if(k in t)return t[k];if(typeof k==='string'&&/^[A-Z_\d]+$/.test(k)){if(!constants.has(k))constants.set(k,++seq);return constants.get(k);}return ()=>{};}});constants.set('COMPLETION_STATUS_KHR',0x91b1);constants.set('NO_ERROR',0);for(let i=0;i<8;i++)constants.set('TEXTURE'+i,0x84c0+i);const canvas={width:192,height:108,getContext:name=>{assert.equal(name,'webgl2');return g;}};
 return {g,canvas,events,programs,shaders,deleted,fail:v=>{fail=v;},lose:v=>{lostNow=v;},yield:async ms=>{events.push(['yield',ms]);},shaderHashes:()=>shaders.map(x=>sha(x.source))};
}
const specs=[{key:'a',vs:'vs1',fs:'fs1'},{key:'b',vs:'vs2',fs:'fs2'}];
test('KHR async group does not query compile or blocking link status until complete, preserves exact source and yields',async()=>{
 const m=fakeGL(),statuses=[];const group=await makeProgramsAsync(m.g,specs,{yieldToMain:m.yield,onStatus:x=>statuses.push(x)});assert.deepEqual(Object.keys(group),['a','b']);assert.deepEqual(m.shaderHashes(),specs.flatMap(s=>[sha(s.vs),sha(s.fs)]));assert.equal(m.events.filter(e=>e[0]==='shaderStatus').length,0);assert.equal(m.events.filter(e=>e[0]==='programStatus'&&e[2]===m.g.COMPLETION_STATUS_KHR).length,6);assert.ok(m.events.filter(e=>e[0]==='yield').length>=7);assert.equal(statuses.at(-1).state,'ready');assert.equal(statuses.at(-1).parallel,true);assert.equal(m.deleted.filter(e=>e[0]==='shader').length,4);assert.equal(m.deleted.filter(e=>e[0]==='program').length,0);
});
test('no extension: yield before blocking link checks, no false parallel/compile query; errors clean every partial resource',async()=>{
 const m=fakeGL({parallel:false}),states=[];await makeProgramsAsync(m.g,specs,{yieldToMain:m.yield,onStatus:x=>states.push(x)});assert.equal(states.at(-1).parallel,false);const blocking=m.events.filter(e=>e[0]==='programStatus'&&e[2]===m.g.LINK_STATUS);assert.equal(blocking.length,2);for(let i=0;i<m.events.length;i++)if(m.events[i][0]==='programStatus'&&m.events[i][2]===m.g.LINK_STATUS)assert.equal(m.events[i-1][0],'yield');assert.equal(m.events.filter(e=>e[0]==='shaderStatus').length,0);
 const bad=fakeGL({parallel:true,failLink:true});await assert.rejects(makeProgramsAsync(bad.g,specs,{yieldToMain:bad.yield}),/synthetic linker failure/);assert.equal(bad.deleted.filter(e=>e[0]==='program').length,2);assert.equal(bad.deleted.filter(e=>e[0]==='shader').length,4);assert.ok(bad.events.some(e=>e[0]==='shaderStatus'));
});
test('abort, context loss and timeout prevent publication of incomplete groups, cleanup exact resources',async()=>{
 for(const how of ['abort','lost','timeout']){
  const m=fakeGL({completeAfter:999999});const ac=new AbortController();let tick=0;
  await assert.rejects(makeProgramsAsync(m.g,specs,{signal:ac.signal,yieldToMain:async ms=>{await m.yield(ms);if(ms===8){if(how==='abort')ac.abort();else if(how==='lost')m.lose(true);}tick+=100;},maxWaitMs:how==='timeout'?200:100000,now:()=>tick}),how==='abort'?/cancelada/:how==='lost'?/contexto perdido/:/sigue pendiente/);
  assert.equal(m.deleted.filter(e=>e[0]==='program').length,m.programs.length);assert.equal(m.deleted.filter(e=>e[0]==='shader').length,m.shaders.length);assert.ok(!m.events.some(e=>e[0]==='programStatus'&&e[2]===m.g.LINK_STATUS));
 }
 let release;const job=new Promise(r=>release=r),ac=new AbortController(),wait=awaitProgramJob(job,ac.signal);ac.abort();await assert.rejects(wait,{name:'AbortError'});release(1);assert.equal(await job,1);
});
const ordinary=()=>({time:0,camera:{eye:[0,2,6],target:[0,0,0],fov:40},sun:{direction:[.3,.8,.4],color:[1,.9,.8],intensity:2},environment:{skyTop:[.1,.2,.4],skyHorizon:[.4,.5,.6],fogColor:[.3,.35,.45],fogDensity:0,ambient:.3,exposure:1},objects:[{mesh:box(),material:{kind:'default',color:[.6,.6,.6],roughness:.5}}]});
test('Renderer.createAsync defers exact three base programs, no draw/upload; sync constructor byte-equivalent',async()=>{
 const sync=fakeGL({parallel:false}),s=new Renderer(sync.canvas);const async=fakeGL(),states=[];const promise=Renderer.createAsync(async.canvas,{yieldToMain:async.yield,onStatus:e=>states.push(e)});assert.equal(async.shaders.length,0);const r=await promise;assert.equal(async.shaders.length,6);assert.deepEqual(async.shaderHashes(),sync.shaderHashes());assert.ok(r.program&&r.sky&&r.depth);assert.ok(!async.events.some(e=>['drawArrays','drawElements','bufferData','texImage2D'].includes(e[0])));assert.equal(states[0].state,'initializing');assert.ok(states.some(e=>e.group==='base'&&e.state==='compiling'));assert.equal(states.at(-1).state,'ready');await r.prepareFrameAsync(ordinary(),{yieldToMain:async.yield});assert.equal(async.shaders.length,6);r.dispose();s.dispose();assert.equal(async.deleted.filter(e=>e[0]==='program').length,3);r.dispose();assert.equal(async.deleted.filter(e=>e[0]==='program').length,3);
});
test('prewarm selected HDR/water groups only and reuse across resize; no optional work on ordinary and no on unsupported float',async()=>{
 const m=fakeGL(),r=await Renderer.createAsync(m.canvas,{yieldToMain:m.yield});const f=ordinary();f.environment.bloom={intensity:.3,threshold:.8,radius:1};await Promise.all([r.prepareFrameAsync(f,{yieldToMain:m.yield}),r.prepareFrameAsync(f,{yieldToMain:m.yield})]);assert.equal(m.programs.length,6);assert.ok(r._bloomProgramBundle);assert.ok(!m.events.some(e=>['drawArrays','drawElements','bufferData','texImage2D'].includes(e[0])));assert.ok(r._ensureBloom(192,108));assert.equal(m.programs.length,6);assert.ok(r._ensureBloom(256,144));assert.equal(m.programs.length,6);
 const water=ordinary();water.objects[0].material={kind:'water-clear-pool',color:[.1,.5,.6],opacity:.6};await r.prepareFrameAsync(water,{aspect:16/9,yieldToMain:m.yield});assert.ok(r._waterPresentProgram);const num=m.programs.length;r._waterColorTarget('main-a');r.canvas.width=256;r._waterColorTarget('main-a');assert.equal(m.programs.length,num);r.dispose();assert.equal(m.deleted.filter(x=>x[0]==='program').length,m.programs.length);
 const no=fakeGL({hdr:false}),q=await Renderer.createAsync(no.canvas,{yieldToMain:no.yield});await q.prepareFrameAsync(f,{yieldToMain:no.yield});assert.equal(no.programs.length,3);q.dispose();
});

test('public extended artistic shafts retain exact synchronous source when prepared asynchronously',async()=>{
 const s=fakeGL({parallel:false}),legacy=new Renderer(s.canvas);legacy._ensureExtendedLightingProgram();
 const m=fakeGL(),asyncR=await Renderer.createAsync(m.canvas,{yieldToMain:m.yield});
 const source=asyncR._extendedLightingFragment();assert.match(source,/uVolumetricFlags/);assert.match(source,/volL/);
 assert.equal(sha(source),sha(legacy._extendedLightingFragment()));
 // Group preparation exercise uses the shaft route without unsupported combined cones.
 const frame=ordinary();frame.environment.volumetricFog={enabled:true,density:.02,scattering:.8,anisotropy:.1};
 await asyncR.prepareFrameAsync(frame,{yieldToMain:m.yield});assert.ok(asyncR.extendedLightingProgram);
 assert.deepEqual(m.shaderHashes(),s.shaderHashes());asyncR.dispose();legacy.dispose();
});


test('KHR elapsed status allows explicit bounded wait while preserving the strict 60s default',async()=>{
 const run=async(completeAfter,maxWaitMs)=>{
  const m=fakeGL({completeAfter}),statuses=[];let elapsed=0,error=null,group=null;
  try{group=await makeProgramsAsync(m.g,specs,{...(maxWaitMs===undefined?{}:{maxWaitMs}),now:()=>elapsed,
   yieldToMain:async ms=>{await m.yield(ms);if(ms===8)elapsed+=10000;},onStatus:e=>statuses.push(e)});}
  catch(e){error=e;}
  return {m,statuses,elapsed,error,group};
 };
 const old=await run(8);assert.match(old.error.message,/compilación GLSL sigue pendiente/);assert.equal(old.elapsed,60000);assert.equal(old.m.deleted.filter(e=>e[0]==='program').length,2);
 const slow=await run(8,240000);assert.equal(slow.error,null);assert.equal(slow.elapsed,70000);assert.ok(slow.statuses.some(e=>e.state==='compiling'&&e.parallel&&e.elapsedMs===60000&&e.completed===0));
 assert.equal(slow.statuses.at(-1).state,'ready');assert.equal(slow.m.programs.length,2);assert.equal(slow.m.deleted.filter(e=>e[0]==='program').length,0);
 const hard=await run(999999,240000);assert.match(hard.error.message,/sigue pendiente/);assert.equal(hard.elapsed,240000);assert.equal(hard.m.deleted.filter(e=>e[0]==='program').length,2);assert.ok(!hard.m.events.some(e=>e[0]==='programStatus'&&e[2]===hard.m.g.LINK_STATUS));
});

test('completed program group fails closed on a queued GL query error before install or scene upload',async()=>{
 const m=fakeGL(),query=m.g.getProgramParameter;let glError=0,checks=0;
 m.g.getError=()=>{checks++;const result=glError;glError=0;return result;};
 m.g.getProgramParameter=(p,k)=>{const v=query(p,k);if(k===m.g.ACTIVE_UNIFORMS)glError=0x0501;return v;};
 await assert.rejects(Renderer.createAsync(m.canvas,{yieldToMain:m.yield}),/preparación de programas WebGL2: GL_INVALID_VALUE/);
 assert.equal(m.programs.length,3);assert.equal(m.deleted.filter(e=>e[0]==='program').length,3);assert.equal(m.deleted.filter(e=>e[0]==='shader').length,6);
 assert.ok(!m.events.some(e=>['drawArrays','drawElements','bufferData','texImage2D'].includes(e[0])));assert.equal(checks,3);
});

test('startup owner abandons halfway through submission, closes just the started link and waits for KHR completion',async()=>{
 const m=fakeGL({completeAfter:4}),owner=new AbortController();let sawPartial=false;
 const job=makeProgramsAsync(m.g,specs,{abandonSignal:owner.signal,yieldToMain:async ms=>{
  await m.yield(ms);if(!sawPartial&&m.shaders.length===1){sawPartial=true;owner.abort();}
  assert.equal(m.deleted.length,0,'native job must drain before JS cleanup');
 }});
 await assert.rejects(job,{name:'AbortError'});
 assert.ok(sawPartial);assert.equal(m.shaders.length,2);assert.equal(m.programs.length,1);assert.equal(m.programs[0].complete,true);
 assert.equal(m.deleted.filter(e=>e[0]==='program').length,1);assert.equal(m.deleted.filter(e=>e[0]==='shader').length,2);
 assert.ok(m.events.some(e=>e[0]==='yield'&&e[1]===50));
 assert.ok(!m.events.some(e=>e[0]==='programStatus'&&e[2]===m.g.LINK_STATUS));
});
test('startup UI deadline is reported once, but native group remains held until every link completes',async()=>{
 const m=fakeGL({completeAfter:6}),owner=new AbortController();let clock=0;const states=[];
 const job=makeProgramsAsync(m.g,specs,{abandonSignal:owner.signal,maxWaitMs:200,now:()=>clock,onStatus:e=>{
  states.push(e.state);if(e.state==='deadline')owner.abort();
 },yieldToMain:async ms=>{await m.yield(ms);clock+=100;assert.equal(m.deleted.length,0);}});
 await assert.rejects(job,{name:'AbortError'});assert.equal(states.filter(s=>s==='deadline').length,1);
 assert.equal(m.programs.length,2);assert.ok(m.programs.every(p=>p.complete));assert.equal(m.deleted.filter(e=>e[0]==='program').length,2);
 assert.ok(m.events.some(e=>e[0]==='yield'&&e[1]===50));
});
test('startup without KHR drains all submitted link statuses rather than relying on deletion',async()=>{
 const m=fakeGL({parallel:false}),owner=new AbortController();
 await assert.rejects(makeProgramsAsync(m.g,specs,{abandonSignal:owner.signal,yieldToMain:async ms=>{
  await m.yield(ms);if(m.shaders.length===1)owner.abort();
 }}),{name:'AbortError'});
 assert.equal(m.programs.length,1);assert.equal(m.events.filter(e=>e[0]==='programStatus'&&e[2]===m.g.LINK_STATUS).length,1);
});
test('startup loss or unexpected native submission error before completion cannot certify quiescence',async()=>{
 const m=fakeGL({completeAfter:1000}),owner=new AbortController();
 await assert.rejects(makeProgramsAsync(m.g,specs,{abandonSignal:owner.signal,yieldToMain:async ms=>{
  if(ms===8)m.lose(true);
 }}),e=>e.nativeCompilationUncertain===true&&/contexto perdido/.test(e.message));
 assert.ok(m.programs.some(p=>!p.complete));
 const n=fakeGL(),init=new AbortController();n.g.createProgram=()=>{throw Error('native allocation failure');};
 await assert.rejects(makeProgramsAsync(n.g,specs,{abandonSignal:init.signal,yieldToMain:n.yield}),e=>e.nativeCompilationUncertain===true&&/allocation/.test(e.message));
 const before=fakeGL();before.lose(true);
 await assert.rejects(makeProgramsAsync(before.g,specs,{abandonSignal:new AbortController().signal,yieldToMain:before.yield}),e=>!e.nativeCompilationUncertain&&/contexto perdido/.test(e.message));
});
