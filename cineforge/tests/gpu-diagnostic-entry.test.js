import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {WebGpuRenderer} from '../src/webgpu-renderer.js';
const html=fs.readFileSync(new URL('../gpu.html',import.meta.url),'utf8');
class Elem{
 constructor(id,tag){this.id=id;this.tag=tag;this.value='';this.attrs={};this.children=[];this.dataset={};this.events={};this.style={setProperty(){}};this.classList={add(){},toggle(){}};this.hidden=false;this.textContent='';}
 append(...nodes){this.children.push(...nodes)} addEventListener(name,fn){this.events[name]=fn} click(){return this.events.click?.({target:this})} removeEventListener(){} setAttribute(k,v){this.attrs[k]=String(v)} removeAttribute(k){delete this.attrs[k]} querySelector(){return new Elem()} pause(){} load(){} getBoundingClientRect(){return {left:0,width:854,height:480}} focus(){}
 getContext(type){return this.tag==='canvas'&&type==='2d'?{putImageData:data=>{this.pixels=data.data;}}:null;}
 async decode(){if(this.tag==='img'){this.naturalWidth=384;this.naturalHeight=215;}}
}
const waitFor=async(fn,label)=>{for(let i=0;i<200;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}throw Error('timed out '+label);};
test('real GPU entry diagnostic shares one device, uses one actual readback sample, switches mosaic channels without rendering, detects stale and failed refresh',async()=>{
 const nodes=new Map(),el=id=>{if(!nodes.has(id))nodes.set(id,new Elem(id));return nodes.get(id)};
 for(const m of html.matchAll(/\bid="([^"]+)"/g))el(m[1]);
 for(const id of ['gpu-diagnostic-grid','gpu-diagnostic-channel'])el(id).replaceChildren=function(...items){this.children=items;};
 for(const m of html.matchAll(/<select\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){const match=m[2].match(/<option\b[^>]*value="([^"]+)"[^>]*selected/)||m[2].match(/<option\b[^>]*value="([^"]+)"/);if(match)el(m[1]).value=match[1];}
 globalThis.location={search:'?film=kinema&t=4'};
 globalThis.document={body:new Elem(),getElementById:id=>{const x=nodes.get(id);assert.ok(x,'missing HTML id '+id);return x},querySelector:()=>new Elem(),addEventListener(){},createElement:tag=>new Elem(undefined,tag)};
 globalThis.window={addEventListener(){}};globalThis.cancelAnimationFrame=()=>{};globalThis.requestAnimationFrame=()=>0;
 globalThis.ImageData=class{constructor(data,width,height){this.data=data;this.width=width;this.height=height}};
 Object.defineProperty(globalThis,'navigator',{value:{gpu:{}},configurable:true});
 let living=0,maxLiving=0,diagnosticSamples=0,normalSamples=0,diagnosticCreates=0,bufferCaptures=0,litCaptures=0,invalid=false,sampleGate=null;
 const original=WebGpuRenderer.create;
 WebGpuRenderer.create=async(c,opts={})=>{
  const diagnostic=opts.diagnostics===true;
  if(diagnostic){assert.equal(c.id,'gpu-diagnostic-render-canvas');diagnosticCreates++;}
  else assert.equal(c.id,'gpu-canvas');
  living++;maxLiving=Math.max(maxLiving,living);
  return {samples:0,outputSamples:0,isUsable:true,info:{adapter:{vendor:'mock'},buildMs:1,triangleCount:2000},
   async setFrame(_f,{width,height}){this.width=width;this.height=height;this.samples=0;this.outputSamples=0;},
   async sample(n,opts){this.samples+=n;this.outputSamples=this.samples;if(diagnostic){assert.equal(n,1);assert.equal(opts.present,false);diagnosticSamples+=n;if(sampleGate)await sampleGate;}else normalSamples+=n;},
   async verifyFrame(){return diagnostic&&invalid?{status:'empty-geometry',reason:'invalid test guide'}:{status:'ok',hitPixels:100,pixelCount:144,expectedHitPixels:100};},
   async capture(){if(diagnostic)litCaptures++;return new Blob(['mock retained image'],{type:'image/png'});},
   async captureDiagnosticBuffers(){
    assert(diagnostic);bufferCaptures++;const n=this.width*this.height*4,guides=new Float32Array(n),aux=new Float32Array(n*6);
    for(let i=0;i<n;i+=4){guides[i+3]=1;aux[2*n+i+2]=2;aux[2*n+i+3]=3;aux[3*n+i+3]=4;aux[0+i]=.2;aux[n+i+3]=.5;}
    return {width:this.width,height:this.height,samples:1,guides,aux};
   },
   async present(){assert(!diagnostic)},dispose(){if(this.isUsable){this.isUsable=false;living--;}}
  };
 };
 try{
  await import('../src/gpu-player.js');await waitFor(()=>window.cineforgeGpu?.state.film,'initialization');
  const g=window.cineforgeGpu;el('gpu-spp-1').click();assert.equal(g.startStill(false),true);await waitFor(()=>!g.busy,'prior final');assert.equal(living,1);assert.equal(normalSamples,1);
  assert.equal(g.startDiagnostic(),true);await waitFor(()=>!g.busy&&g.state.diagnosticVisible,'diagnostic');
  assert.equal(diagnosticSamples,1);assert.equal(bufferCaptures,1);assert.equal(litCaptures,1);assert.equal(living,0);assert.equal(maxLiving,1);
  assert.equal(el('gpu-diagnostic-view').hidden,false);assert.equal(el('gpu-diagnostic-grid').children.length,9);assert.equal(el('gpu-diagnostic-channel').children.length,13);
  assert.match(el('gpu-diagnostic-heading').textContent,/4.00 s.*384×215.*1 spp/);assert.match(el('gpu-diagnostic-stats').textContent,/Impactos 100%.*no ms/);assert.match(el('gpu-samples-stat').textContent,/1 \/ 1 · diagnóstico/);
  el('gpu-diagnostic-channel').value='mosaic-1';el('gpu-diagnostic-channel').events.change();assert.equal(el('gpu-diagnostic-grid').children.length,2);
  el('gpu-diagnostic-channel').value='normal';el('gpu-diagnostic-channel').events.change();assert.equal(el('gpu-diagnostic-grid').children.length,1);assert.equal(el('gpu-diagnostic-grid').dataset.single,'true');assert.equal(diagnosticSamples,1);
  el('gpu-time').value='5';el('gpu-time').events.input();assert.equal(g.state.diagnosticStale,true);assert.equal(el('gpu-diagnostic-stale').hidden,false);assert.equal(diagnosticSamples,1);
  assert.equal(g.startDiagnostic(),true);await waitFor(()=>!g.busy&&!g.state.diagnosticStale,'refresh');assert.equal(diagnosticSamples,2);assert.match(el('gpu-diagnostic-heading').textContent,/5.00 s/);
  invalid=true;assert.equal(g.startDiagnostic(),true);await waitFor(()=>!g.busy,'invalid diagnostic');assert.equal(g.state.diagnosticVisible,true);assert.equal(g.state.diagnosticStale,true);assert.equal(bufferCaptures,2);assert.equal(litCaptures,2);assert.equal(living,0);assert.equal(maxLiving,1);
  el('gpu-diagnostic-close').click();assert.equal(g.state.diagnosticVisible,false);assert.equal(el('gpu-diagnostic-view').hidden,true);assert.equal(el('gpu-diagnostic-channel').hidden,true);
  invalid=false;let releaseGate;sampleGate=new Promise(r=>{releaseGate=r;});
  assert.equal(g.startDiagnostic(),true);await waitFor(()=>diagnosticSamples===4,'cancel in-flight diagnostic');
  el('gpu-diagnostic-close').click();releaseGate();await waitFor(()=>!g.busy,'cancelled diagnostic released');
  assert.equal(g.state.diagnosticVisible,false);assert.equal(living,0);assert.equal(bufferCaptures,2);assert.equal(litCaptures,2);assert.equal(maxLiving,1);

 }finally{WebGpuRenderer.create=original;delete globalThis.ImageData;}
});
