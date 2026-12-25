import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {registerHooks} from 'node:module';
import {WebGpuRenderer} from '../src/webgpu-renderer.js';

const html=fs.readFileSync(new URL('../gpu.html',import.meta.url),'utf8');
const waitFor=async(fn,label)=>{for(let i=0;i<200;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}throw Error('timed out '+label);};
class Elem{
 constructor(id){this.id=id;this.value='';this.attrs={};this.children=[];this.dataset={};this.events={};this.styles={};this.style={setProperty:(k,v)=>this.styles[k]=v};this.classList={add(){},toggle(){}};this.hidden=false;this.textContent='';}
 append(...e){this.children.push(...e)} addEventListener(name,fn){this.events[name]=fn} click(){return this.events.click?.({target:this})} removeEventListener(){} setAttribute(k,v){this.attrs[k]=String(v)} removeAttribute(k){delete this.attrs[k]} querySelector(){return new Elem()} pause(){} load(){} getContext(){return this.tag==='canvas'?{drawImage(){},getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4).fill(100)})}:null} showModal(){this.open=true} close(){this.open=false} getBoundingClientRect(){return {left:0,width:854,height:480}} focus(){}
 async decode(){this.naturalWidth=480;this.naturalHeight=640;}
}
test('real GPU entry opens P/R/F from verified 1 spp and shares readback with P/B, invalidates on time change',async()=>{
 const elements=new Map();const el=id=>{if(!elements.has(id))elements.set(id,new Elem(id));return elements.get(id)};
 for(const m of html.matchAll(/\bid="([^"]+)"/g))el(m[1]);
 for(const id of ['gpu-triple-grid','gpu-triple-results','gpu-triple-region','gpu-triple-status'])el(id).replaceChildren=function(...items){this.children=items;};
 for(const m of html.matchAll(/<select\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){const match=m[2].match(/<option\b[^>]*value="([^"]+)"[^>]*selected/)||m[2].match(/<option\b[^>]*value="([^"]+)"/);if(match)el(m[1]).value=match[1];}
 const layout=new Elem(),viewport=new Elem();globalThis.location={search:'?film=grua&t=4&w=480&h=640'};
 globalThis.document={body:new Elem(),getElementById:id=>{const x=elements.get(id);assert.ok(x,'missing HTML id '+id);return x},querySelector:s=>s==='.gpu-layout'?layout:viewport,addEventListener(){},createTextNode:text=>({textContent:text}),createElement:tag=>Object.assign(new Elem(),{tag})};
 globalThis.window={addEventListener(){}};globalThis.cancelAnimationFrame=()=>{};globalThis.requestAnimationFrame=()=>0;
 Object.defineProperty(globalThis,'navigator',{value:{gpu:{}},configurable:true});
 let emit=true,recalculate=false,recalcs=0,previewRequests=0,previewSnapshots=0,captureCalls=0,renderSamples=0,verify={status:'ok',hitPixels:100,pixelCount:144,expectedHitPixels:100};
 globalThis.__pbMockPreview=({onStatus})=>({
  mode:'off',suspended:false,setMode(mode){this.mode=mode;},request(_frame,meta){previewRequests++;if(emit)onStatus({mode:'raster',state:'frame',width:480,height:640,elapsedMs:1,comparison:!!meta.comparison,...meta});},
  async captureRasterFrame(frame,opts){assert.equal(this.suspended,true);assert.ok(frame.objects.length>0);assert.equal(opts.projectKey,'grua');if(!recalculate)return null;recalcs++;return {blob:new Blob(['fresh exact pixels'],{type:'image/png'}),width:480,height:640};},
  suspend(){this.suspended=true;return Promise.resolve();},resume(){this.suspended=false;},dispose(){},snapshot(){previewSnapshots++;return Promise.resolve(new Blob(['raster preview pixels'],{type:'image/png'}));}
 });
 const hook=registerHooks({resolve(specifier,context,nextResolve){
  if(specifier==='./live-preview.js'&&context.parentURL?.endsWith('/src/gpu-player.js'))return {url:'data:text/javascript,'+encodeURIComponent('export const createLivePreview=(opts)=>globalThis.__pbMockPreview(opts)'),shortCircuit:true};
  return nextResolve(specifier,context);
 }});
 const original=WebGpuRenderer.create;
 const fake={samples:0,outputSamples:0,isUsable:true,info:{adapter:{vendor:'mock'},buildMs:1,triangleCount:1200},dispose(){this.isUsable=false},
  async setFrame(_f,{width,height}){this.width=width;this.height=height;this.samples=0;this.outputSamples=0;},
  async sample(n){this.samples+=n;this.outputSamples=this.samples;renderSamples+=n;},async present(){},async verifyFrame(){return verify;},
  async capture(){captureCalls++;return new Blob(['verified physical pixels'],{type:'image/png'});}
 };
 WebGpuRenderer.create=async()=>fake;
 try{
  await import('../src/gpu-player.js');hook.deregister();await waitFor(()=>window.cineforgeGpu?.state.film&&window.cineforgeGpu.state.time===4,'initialization');
  const g=window.cineforgeGpu;
  el('gpu-spp-1').click();assert.equal(g.startStill(false),true);await waitFor(()=>!g.busy,'verified 1 spp');
  assert.equal(g.state.samples,1);assert.equal(captureCalls,0);assert.equal(el('gpu-triple-toggle').hidden,false);
  assert.equal(await el('gpu-triple-toggle').click(),true);assert.equal(el('gpu-triple-dialog').open,true);assert.equal(el('gpu-triple-grid').children.length,3);assert.equal(captureCalls,1);
  el('gpu-triple-close').click();assert.equal(el('gpu-triple-dialog').open,false);
  assert.equal(await el('gpu-pb-toggle').click(),true);assert.equal(captureCalls,1);
  assert.equal(await el('gpu-triple-toggle').click(),true);assert.equal(captureCalls,1);assert.equal(renderSamples,1);
  el('gpu-time').value='5';el('gpu-time').events.input();
  assert.equal(el('gpu-triple-dialog').open,false);assert.equal(el('gpu-triple-toggle').hidden,true);
 }finally{hook.deregister();WebGpuRenderer.create=original;delete globalThis.__pbMockPreview;}
});
