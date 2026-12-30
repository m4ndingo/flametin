import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import {WebGpuRenderer} from '../src/webgpu-renderer.js';

// Exercise the real GPU page host, with a deferred mock device, not a physical
// GPU/browser benchmark. Visible-state transitions and exact sample counts are
// asserted at the points an Android user would otherwise see a blank viewport.
const tick=ms=>new Promise(r=>setTimeout(r,ms));
const waitFor=async(fn,label)=>{for(let i=0;i<200;i++){if(fn())return;await tick(5);}throw Error('timed out: '+label);};
const gate=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject};};
class Elem{
 constructor(){this.value='';this.attrs={};this.children=[];this.dataset={};this.style={};this.classList={add(){},toggle(){}};this.hidden=false;this.textContent='';this.events={};}
 append(e){this.children.push(e)} addEventListener(name,fn){this.events[name]=fn} click(){return this.events.click?.({target:this})} removeEventListener(){} setAttribute(k,v){this.attrs[k]=String(v)} removeAttribute(k){delete this.attrs[k]} querySelector(){return new Elem()} pause(){} load(){} getContext(){return null} getBoundingClientRect(){return {width:854,height:480}}
}
const html=fs.readFileSync(new URL('../gpu.html',import.meta.url),'utf8');
test('mobile host retains preview through failed adapter, preparation, first sample and visible presentation',async()=>{
 const elements=new Map();const el=id=>{if(!elements.has(id))elements.set(id,new Elem());return elements.get(id)};
 for(const m of html.matchAll(/\bid="([^"]+)"/g))el(m[1]);
 for(const m of html.matchAll(/<select\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){const match=m[2].match(/<option\b[^>]*value="([^"]+)"[^>]*selected/)||m[2].match(/<option\b[^>]*value="([^"]+)"/);if(match)el(m[1]).value=match[1];}
 const layout=new Elem(),viewport=new Elem();
 globalThis.location={search:'?film=kinema&t=4'};
 globalThis.document={body:new Elem(),getElementById:id=>{const x=elements.get(id);assert.ok(x,'missing HTML id '+id);return x},querySelector:s=>s==='.gpu-layout'?layout:viewport,addEventListener(){},createElement:()=>new Elem()};
 globalThis.window={addEventListener(){}};globalThis.cancelAnimationFrame=()=>{};globalThis.requestAnimationFrame=()=>0;
 Object.defineProperty(globalThis,'navigator',{value:{gpu:{}},configurable:true});
 const first=gate(),second=gate(),prep=gate(),sample=gate(),presentation=gate();
 let createCalls=0,prepCalled=false,sampleCalled=false,presentCalled=false,latestStatus=null,verification={status:'ok',hitPixels:87,pixelCount:144,expectedHitPixels:87,maskStatus:'match',maskMatches:144,missingHitPixels:0,unexpectedHitPixels:0,traversal:'mock'};
 const fake={samples:0,isUsable:true,info:{adapter:{vendor:'mock'},buildMs:1,triangleCount:12345,startupTimings:{adapterMs:5,deviceMs:10,traceInfoMs:4,presentInfoMs:2,tracePipelineMs:17,presentPipelineMs:9}},dispose(){this.isUsable=false},
  async setFrame(_f,{width,height}){prepCalled=true;this.width=width;this.height=height;await prep.promise;this.samples=0;},
  async sample(n,{present=true}={}){if(!sampleCalled){sampleCalled=true;assert.equal(n,1);assert.equal(present,false);await sample.promise;}this.samples+=n;return this;},
  async present(){assert.equal(el('gpu-canvas').hidden,false);if(!presentCalled)assert.equal(el('gpu-live-canvas').hidden,false,'old image remains above first reveal');presentCalled=true;await presentation.promise;},
  async verifyFrame(){return verification;},
  async capture(){return new Blob(['mock'],{type:'image/png'});}};
 const original=WebGpuRenderer.create;
 const replacement={...fake,isUsable:true,samples:0};
 let safeSawRetained=false;const requests=[];
 const balanced={...fake,isUsable:true,samples:0,info:{...fake.info,mobileMode:'balanced',tileSize:256,tileBatch:2},async sample(n){
  if(this.samples>0)throw Error('mapAsync [Device] is lost');
  this.samples+=n;latestStatus({state:'sampling-progress',stage:'compute',sample:1,completedTiles:4,totalTiles:8});
  assert.match(el('gpu-status').textContent,/muestra 1\/4.*bloques 4\/8/);
 }};
 const safeDevice={...fake,isUsable:true,samples:0,info:{...fake.info,mobileMode:'safe',tileSize:128,tileBatch:1,totalTraceMs:3100,totalFilterMs:140,traversalDetail:'escape-left-first'},async setFrame(f,opts){
  safeSawRetained=!el('gpu-live-canvas').hidden||!el('gpu-preview-still').hidden;
  return fake.setFrame.call(this,f,opts);
 }};
 const optimized={...fake,isUsable:true,samples:0,outputSamples:0,info:{...fake.info,mobileMode:'balanced',tileSize:256,tileBatch:2},sampleCalls:[],filterCalls:0,failFilter:false,
  async setFrame(_f,{width,height}){this.width=width;this.height=height;this.samples=0;this.outputSamples=0;this.sampleCalls=[];this.filterCalls=0;},
  async sample(n,{filter=true,present=true}={}){this.sampleCalls.push({n,filter,present});this.samples+=n;if(filter)this.outputSamples=this.samples;},
  async filterAccumulation(){this.filterCalls++;if(this.failFilter)throw Error('mock filter failed');this.outputSamples=this.samples;},
  async capture(){assert.equal(this.outputSamples,this.samples);return new Blob(['mock'],{type:'image/png'});}
 };
 WebGpuRenderer.create=(_canvas,options)=>{latestStatus=options?.onStatus;requests.push(options);createCalls++;return createCalls===1?first.promise:createCalls===2?second.promise:Promise.resolve(createCalls===3?replacement:createCalls===4?balanced:createCalls===5?safeDevice:optimized);};
 try{
  await import('../src/gpu-player.js');await waitFor(()=>window.cineforgeGpu?.state.film,'initialization');
  const g=window.cineforgeGpu;el('gpu-samples').value='4';
  // Simulate an already-presented raster image; the mock intentionally has
  // no actual WebGL pixels, so snapshot returns null and the canvas is held.
  g.state.previewVisible='raster';el('gpu-live-canvas').hidden=false;el('gpu-canvas').hidden=true;el('gpu-empty').hidden=true;
  assert.equal(g.startStill(false),true);await waitFor(()=>createCalls===1,'adapter request');
  assert.equal(el('gpu-live-canvas').hidden,false);assert.equal(el('gpu-samples-stat').textContent,'0 / 4');
  first.reject(Error('No WebGPU adapter available on this device'));
  await waitFor(()=>!g.busy,'failed adapter');
  assert.equal(el('gpu-live-canvas').hidden,false);assert.match(el('gpu-status').textContent,/No se pudo completar WebGPU/);assert.equal(g.state.hasFrame,false);
  assert.equal(g.startStill(false),true);await waitFor(()=>createCalls===2,'second adapter request');
  second.resolve(fake);await waitFor(()=>prepCalled,'BVH preparation');
  assert.equal(el('gpu-live-canvas').hidden,false);assert.equal(el('gpu-canvas').hidden,true);
  prep.resolve();await waitFor(()=>sampleCalled,'first sample');
  assert.equal(el('gpu-live-canvas').hidden,false);assert.equal(el('gpu-canvas').hidden,true);
  sample.resolve();await waitFor(()=>presentCalled,'visible presentation');
  assert.equal(el('gpu-live-canvas').hidden,false,'retained until present resolves');
  presentation.resolve();await waitFor(()=>!g.busy,'render completion');
  assert.equal(el('gpu-live-canvas').hidden,true);assert.equal(el('gpu-canvas').hidden,false);
  assert.equal(el('gpu-samples-stat').textContent,'4 / 4');assert.match(el('gpu-badge').textContent,/FINAL 4\/4 spp/);assert.match(el('gpu-status').textContent,/Fotograma terminado/);
  assert.match(el('gpu-frame-check').textContent,/GPU 87\/144 impactos.*CPU esperaba 87 impactos.*Máscara CPU\/GPU 144\/144 concordantes/);assert.equal(el('gpu-readback-view').hidden,false);
 assert.equal(el('gpu-perf-summary').hidden,false);assert.match(el('gpu-perf-config').textContent,/854×480 · 4\/4 spp · Estándar · 12.345 triáng/);assert.match(el('gpu-perf-times').textContent,/Prep .*1ª visible .*GPU\/filtro .*verif\. .*total/);assert.match(el('gpu-perf-details-text').textContent,/1ª muestra GPU/);
 assert.match(el('gpu-perf-details-text').textContent,/nuevo dispositivo.*adaptador 5 ms.*dispositivo 10 ms.*pipelines trazado\/post 17 ms \/ 9 ms/);
  await el('gpu-readback-view').click();assert.equal(el('gpu-preview-still').hidden,false);assert.equal(el('gpu-canvas').hidden,true);assert.match(el('gpu-live-label').textContent,/FOTOGRAMA GPU LEÍDO/);
  // A new task has zero actual hits although the CPU expects geometry. It must
  // keep the previous image and never label the invalid result FINAL.
  verification={status:'empty-geometry',hitPixels:0,pixelCount:144,expectedHitPixels:98,reason:'mock mismatch'};
  assert.equal(g.startStill(false),true);await waitFor(()=>!g.busy,'invalid geometry');
  assert.equal(g.state.hasFrame,false);assert.equal(el('gpu-badge').hidden,true);assert.equal(el('gpu-download').disabled,true);
  assert.equal(el('gpu-preview-still').hidden,false);assert.match(el('gpu-status').textContent,/no detectó la geometría esperada/);
  assert.match(el('gpu-samples-stat').textContent,/1 \/ 4 · no válido/);assert.equal(el('gpu-frame-recovery').hidden,false);
  verification={status:'unavailable',reason:'mock readback failure'};
  assert.equal(g.startStill(false),true);await waitFor(()=>!g.busy,'unavailable geometry audit');
  assert.equal(g.state.hasFrame,false);assert.match(el('gpu-status').textContent,/No se pudo verificar el fotograma/);assert.equal(el('gpu-frame-detail-text').textContent,'mock readback failure');assert.doesNotMatch(el('gpu-status').textContent,/mock readback failure/);
  verification={status:'sky-only',hitPixels:0,pixelCount:144,expectedHitPixels:0};
  assert.equal(g.startStill(false),true);await waitFor(()=>!g.busy,'intentional sky');
  assert.equal(g.state.hasFrame,true);assert.match(el('gpu-badge').textContent,/FINAL 4\/4 spp/);assert.match(el('gpu-frame-check').textContent,/Cielo intencional/);
  assert.equal(createCalls,2,'Healthy matching-mode device is reused on repeated fresh stills');assert.equal(g.state.initMs,0);assert.match(el('gpu-perf-details-text').textContent,/Inicialización: dispositivo reutilizado/);assert.doesNotMatch(el('gpu-perf-details-text').textContent,/pipelines trazado/);
  await el('gpu-readback-view').click();assert.equal(el('gpu-preview-still').hidden,false);
  // mapAsync can reject before the device.lost Promise updates isUsable.
  verification={status:'unavailable',expectedHitPixels:138,pixelCount:144,traversal:'threaded-compat',reason:'GPU depth readback failed: mapAsync [Device] is lost'};
  assert.equal(fake.isUsable,true);
  assert.equal(g.startStill(false),true);await waitFor(()=>!g.busy,'loss during readback');
  assert.equal(fake.isUsable,false);assert.equal(g.state.renderer,null);assert.equal(g.state.hasFrame,false);
  assert.equal(el('gpu-preview-still').hidden,false);assert.equal(el('gpu-download').disabled,true);
  assert.match(el('gpu-status').textContent,/dispositivo WebGPU se perdió.*manteniendo resolución y muestras/);
  assert.match(el('gpu-frame-check').textContent,/138 impactos.*threaded-compat/);
  assert.equal(el('gpu-frame-detail-text').textContent,verification.reason);assert.doesNotMatch(el('gpu-status').textContent,/mapAsync/);
  assert.match(el('gpu-recovery-retry').textContent,/dispositivo nuevo/);
  assert.equal(el('gpu-resolution').value,'854x480');assert.equal(el('gpu-samples').value,'4');
  verification={status:'ok',expectedHitPixels:138,pixelCount:144,hitPixels:137,maskStatus:'mismatch',maskMatches:143,missingHitPixels:1,unexpectedHitPixels:0,traversal:'threaded-compat'};
  await el('gpu-recovery-retry').click();await waitFor(()=>!g.busy,'fresh device retry');
  assert.match(el('gpu-frame-check').textContent,/GPU 137\/144 impactos.*Máscara CPU\/GPU 143\/144 concordantes \(no concordante\)/);
  assert.equal(createCalls,3);assert.equal(g.state.renderer,replacement);assert.match(el('gpu-perf-details-text').textContent,/nuevo dispositivo/);assert.equal(replacement.width,854);assert.equal(replacement.height,480);assert.equal(replacement.samples,4);
  latestStatus({state:'device-lost',message:'mock delayed device loss'});
  assert.equal(g.state.renderer,null);assert.equal(replacement.isUsable,false);assert.equal(g.state.hasFrame,false);
  // Mobile balanced loses its device after a verified first sample. One
  // automatic safe attempt must preserve the old raster and exact request.
  g.state.previewVisible='raster';el('gpu-live-canvas').hidden=false;
  el('gpu-mobile-mode').value='auto';verification={status:'ok',expectedHitPixels:138,pixelCount:144,hitPixels:137};
  assert.equal(g.startStill(false),true);await waitFor(()=>!g.busy,'automatic safe retry');
  assert.equal(createCalls,5);assert.equal(balanced.isUsable,false);assert.equal(g.state.renderer,safeDevice);
  assert.match(el('gpu-perf-details-text').textContent,/nuevo dispositivo/);assert.equal(requests[3].mobileMode,'auto');assert.equal(requests[4].mobileMode,'safe');assert.equal(requests[4].traversal,'compat');
  assert.equal(safeSawRetained,true);assert.equal(safeDevice.width,854);assert.equal(safeDevice.height,480);assert.equal(safeDevice.samples,4);
  assert.equal(g.state.retryCount,1);assert.equal(el('gpu-mobile-mode').value,'safe');assert.match(el('gpu-mobile-mode-status').textContent,/Segura activa/);
  assert.match(el('gpu-status').textContent,/modo seguro tras recuperar dispositivo/);
 assert.match(el('gpu-perf-config').textContent,/854×480 · 4\/4 spp · Segura \(1 reintento\)/);assert.match(el('gpu-perf-times').textContent,/GPU 3.10 s · filtro 140 ms/);assert.match(el('gpu-perf-details-text').textContent,/escape-left-first/);
  // A safe-mode loss must not loop automatically a second time.
  verification={status:'unavailable',reason:'mapAsync [Device] is lost'};
  assert.equal(g.startStill(false),true);await waitFor(()=>!g.busy,'safe device lost');
  assert.equal(createCalls,5);assert.equal(g.state.renderer,null);assert.equal(g.state.hasFrame,false);
  // Balanced accumulation-only batches retain the first real filtered view,
  // and a pause filters the completed count without tracing another sample.
  verification={status:'ok',expectedHitPixels:138,pixelCount:144,hitPixels:137};
  el('gpu-mobile-mode').value='balanced';el('gpu-samples').value='16';
  assert.equal(g.startStill(false),true);
  await waitFor(()=>g.state.samples===5&&g.state.outputSamples===1,'accumulation-only view');
  assert.match(el('gpu-badge').textContent,/VISTA 1 spp · ACUMULADAS 5\/16/);
  assert.match(el('gpu-samples-stat').textContent,/5 \/ 16 · vista 1 spp/);
  assert.equal(el('gpu-download').disabled,true);
  g.pause();await waitFor(()=>!g.busy,'pause filters accumulated samples');
  assert.equal(g.state.mode,'paused');assert.equal(optimized.samples,5);assert.equal(optimized.outputSamples,5);
  assert.equal(optimized.filterCalls,1);assert.equal(g.state.outputSamples,5);assert.equal(el('gpu-download').disabled,false);
  assert.equal(g.startStill(true),true);await waitFor(()=>!g.busy,'resume sparse accumulation');
  assert.equal(optimized.samples,16);assert.equal(optimized.outputSamples,16);
  assert.equal(optimized.sampleCalls.reduce((n,x)=>n+x.n,0),16);
  assert.equal(optimized.sampleCalls[0].filter,true);assert.equal(optimized.sampleCalls.at(-1).filter,true);
  assert.ok(optimized.sampleCalls.some(x=>x.filter===false&&x.present===false));
  assert.match(el('gpu-badge').textContent,/FINAL 16\/16/);assert.equal(el('gpu-download').disabled,false);
  // A canceled accumulation-only batch also filters the completed samples.
  assert.equal(g.startStill(false),true);await waitFor(()=>g.state.samples===5&&g.state.outputSamples===1,'cancel accumulation');
  g.cancel();await waitFor(()=>!g.busy,'cancel filtered view');assert.equal(optimized.samples,5);assert.equal(optimized.outputSamples,5);
  // If the final retain-filter fails, the stale prior image is accurately
  // labelled and cannot be captured as if all samples had been filtered.
  optimized.failFilter=true;
  assert.equal(g.startStill(false),true);await waitFor(()=>g.state.samples===5&&g.state.outputSamples===1,'stale pause');
  g.pause();await waitFor(()=>!g.busy,'failed retain-filter');assert.equal(optimized.samples,5);
  assert.equal(g.state.outputSamples,1);assert.match(el('gpu-badge').textContent,/VISTA 1 spp/);assert.equal(el('gpu-download').disabled,true);assert.equal(el('gpu-readback-view').hidden,true);





 }finally{WebGpuRenderer.create=original;}
});

test('Android adapter preference can fall back to default native adapter selection',async()=>{
 const {requestWebGpuAdapter}=await import('../src/webgpu-renderer.js');
 const calls=[],adapter={info:{vendor:'mock native'}};
 assert.equal(await requestWebGpuAdapter({requestAdapter:async options=>{calls.push(options);return options?null:adapter;}}),adapter);
 assert.deepEqual(calls,[{powerPreference:'high-performance'},undefined]);
});
