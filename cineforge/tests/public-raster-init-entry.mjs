/** Actual Mi GPU entry and actual Renderer.createAsync + real source. The DOM,
 * KHR/WebGL device, RAF and user events are deterministic local test doubles.
 * No native browser or hardware; no graphics quality/performance claim. */
import assert from 'node:assert/strict';import fs from 'node:fs';import {pathToFileURL} from 'node:url';import {resolve} from 'node:path';import {fakeGL} from './public-raster-init-gl.mjs';
const root=resolve(process.argv[2]),mode=process.argv[3];assert.ok(['baseline','candidate'].includes(mode));
const {Renderer}=await import(pathToFileURL(root+'/src/renderer.js'));
const useWorker=process.argv[4]!=='main';if(useWorker){const {NodeFrameWorker}=await import('./frame-preparation-node-adapter.mjs');globalThis.Worker=NodeFrameWorker;}else delete globalThis.Worker;
const m=fakeGL(),calls=[],frames=[],disposes=[],prep=[];let webgpuCalls=0;
const originalCreate=Renderer.createAsync,originalRender=Renderer.prototype.render,originalDispose=Renderer.prototype.dispose,originalPrepare=Renderer.prototype.prepareFrameAsync;
Renderer.createAsync=async function(canvas,opts={}){const rec={index:calls.length+1,signal:opts.signal,state:'pending'};calls.push(rec);try{const r=await originalCreate.call(this,canvas,opts);rec.state='resolved';return r;}catch(e){rec.state=e?.name==='AbortError'?'aborted':'failed';rec.error=e?.message;throw e;}};
Renderer.prototype.prepareFrameAsync=async function(f,opts){prep.push({time:f.time,aspect:opts.aspect,quality:opts.quality});return originalPrepare.call(this,f,opts);};
Renderer.prototype.render=function(f,opts){const r=originalRender.call(this,f,opts);frames.push({time:f.time,eye:f.camera.eye?.slice(),target:f.camera.target?.slice(),quality:opts.quality,aspect:opts.aspect,width:this.canvas.width,height:this.canvas.height,objects:f.objects.length});return r;};
Renderer.prototype.dispose=function(){disposes.push(this.gl===m.g);return originalDispose.call(this);};
class Elem{
 constructor(id){this.id=id;this.value='';this.attrs={};this.children=[];this.dataset={};this.events={};this.style={setProperty(){}};this.classList={add(){},toggle(){}};this.hidden=false;this.checked=false;this.textContent='';this.width=300;this.height=150;}
 append(e){this.children.push(e)} addEventListener(name,fn){this.events[name]=fn} click(){return this.events.click?.({target:this})} removeEventListener(){} setAttribute(k,v){this.attrs[k]=String(v)} removeAttribute(k){delete this.attrs[k]} querySelector(){return new Elem()} pause(){} load(){} getContext(name){assert.equal(this.id,'gpu-live-canvas','Unexpected graphic context');return m.canvas.getContext(name)} getBoundingClientRect(){return {left:0,width:854,height:480}} focus(){}
}
const html=fs.readFileSync(root+'/gpu.html','utf8'),elems=new Map(),el=id=>{if(!elems.has(id))elems.set(id,new Elem(id));return elems.get(id)};
for(const x of html.matchAll(/\bid="([^"]+)"/g))el(x[1]);
for(const x of html.matchAll(/<select\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){const match=x[2].match(/<option\b[^>]*value="([^"]+)"[^>]*selected/)||x[2].match(/<option\b[^>]*value="([^"]+)"/);if(match)el(x[1]).value=match[1];}
globalThis.location={search:'?film=kinema&t=4&w=854&h=480',href:'https://example.test/gpu.html?film=kinema&t=4&w=854&h=480'};
globalThis.document={body:new Elem(),getElementById:id=>{const x=elems.get(id);assert.ok(x,'missing HTML id '+id);return x},querySelector:()=>new Elem(),addEventListener(){},createElement:()=>new Elem()};
const callbacks=new Map();let serial=0;const windowEvents={};globalThis.window={addEventListener(name,fn){windowEvents[name]=fn;}};globalThis.cancelAnimationFrame=id=>callbacks.delete(id);globalThis.requestAnimationFrame=fn=>{callbacks.set(++serial,fn);return serial};
Object.defineProperty(globalThis,'navigator',{value:{gpu:{requestAdapter(){webgpuCalls++;throw Error('Unexpected WebGPU request')}}},configurable:true});
const paint=()=>{const q=[...callbacks.values()];callbacks.clear();for(const f of q)f()};
const tick=ms=>new Promise(r=>setTimeout(r,ms));const mark=name=>performance.getEntriesByName('cineforge:gpu:'+name,'mark').length;
async function waitFor(fn,label){for(let i=0;i<3000;i++){if(fn())return;paint();await tick(4)}throw Error('timed out '+label+' '+JSON.stringify({calls:calls.map(x=>x.state),m:m.snapshot(),frames,preview:el('gpu-live-status').textContent}));}
try{
 await import(pathToFileURL(root+'/src/gpu-player.js'));await waitFor(()=>mark('shell-ready')>0,'shell');const g=window.cineforgeGpu;
 assert.equal(g.state.previewMode,'off');assert.equal(calls.length,0);assert.equal(m.snapshot().linkStatus,0);
 assert.equal(g.setPreviewMode('raster'),true);await waitFor(()=>calls.length===1&&m.snapshot().links===3&&m.events.some(e=>e[0]==='programStatus'&&e[2]===m.g.COMPLETION_STATUS_KHR),'initial links pending');
 const edits=[4.1,4.2,4.3,4.4],steps=[];
 for(const [i,t] of edits.entries()){
  const previous=mark('preview-frame-end');el('gpu-time').value=String(t);el('gpu-time').events.input();
  await waitFor(()=>mark('preview-frame-end')>previous,'host frame '+t);
  if(mode==='baseline')await waitFor(()=>calls.length===i+2&&m.snapshot().links===3*(i+2),'restarted base '+i);
  else{for(let k=0;k<8;k++){paint();await tick(4)}assert.equal(calls.length,1);}
  assert.equal(frames.length,0);assert.equal(m.snapshot().draws,0);assert.equal(m.snapshot().linkStatus,0);
  steps.push({t,started:calls.length,aborted:calls.filter(x=>x.signal?.aborted).length,...m.snapshot()});
 }
 if(useWorker)assert.ok(mark('worker-load-end')===1&&mark('worker-frame-end')>=4,'actual worker frame results absent: '+JSON.stringify({load:mark('worker-load-end'),frames:mark('worker-frame-end')}));else assert.equal(mark('worker-load-end'),0);const cold=m.snapshot();assert.equal(cold.links,mode==='baseline'?15:3);assert.equal(calls.filter(x=>x.signal?.aborted).length,mode==='baseline'?4:0);
 m.complete(true);await waitFor(()=>mark('preview-displayed')===1,'latest display');assert.equal(g.state.time,edits.at(-1));assert.equal(frames.length,1);assert.equal(frames[0].time,edits.at(-1));assert.equal(frames[0].quality,'draft');assert.equal(webgpuCalls,0);assert.equal(prep.length,1);assert.equal(el('gpu-live-canvas').hidden,false);const after=m.snapshot();
 assert.ok(after.draws>0&&after.uploads>0&&after.linkStatus>=3);assert.equal(calls.filter(x=>x.state==='resolved').length,1);assert.equal(calls.filter(x=>x.state==='aborted').length,mode==='baseline'?4:0);
 const shaderGroups=[];for(let i=0;i<cold.shaders;i+=6)shaderGroups.push(m.shaderHashes().slice(i,i+6));assert.ok(shaderGroups.every(x=>JSON.stringify(x)===JSON.stringify(shaderGroups[0])),'base source bytes differ');
 g.setPreviewMode('off');await waitFor(()=>m.snapshot().deletedPrograms===m.snapshot().programs&&m.snapshot().deletedShaders===m.snapshot().shaders,'cleanup complete');assert.equal(frames.length,1);assert.equal(webgpuCalls,0);assert.equal(new Set(m.deleted.map(x=>x.join('|'))).size,m.deleted.length,'duplicate deletion');
 console.log(JSON.stringify({ok:true,mode,scope:'actual public gpu-player, actual Renderer, Node Worker='+useWorker+'; fake DOM/KHR only; no physical/browser timings',workerFrames:mark('worker-frame-end'),source:{baseShaderHashes:shaderGroups[0]},edits,steps,cold,after,final:m.snapshot(),calls:calls.map(({index,state,signal})=>({index,state,aborted:signal?.aborted===true})),disposes:disposes.length,frames,prep,webgpuCalls},null,2));
}finally{windowEvents.pagehide?.();Renderer.createAsync=originalCreate;Renderer.prototype.render=originalRender;Renderer.prototype.dispose=originalDispose;Renderer.prototype.prepareFrameAsync=originalPrepare;}
