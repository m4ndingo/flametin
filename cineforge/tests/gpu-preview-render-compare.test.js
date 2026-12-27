import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {registerHooks} from 'node:module';
import {WebGpuRenderer} from '../src/webgpu-renderer.js';

const html=fs.readFileSync(new URL('../gpu.html',import.meta.url),'utf8');
const waitFor=async(fn,label)=>{for(let i=0;i<200;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}throw Error('timed out '+label);};
class Elem{
 constructor(id){this.id=id;this.value='';this.attrs={};this.children=[];this.dataset={};this.events={};this.styles={};this.style={setProperty:(k,v)=>this.styles[k]=v};this.classList={add(){},toggle(){}};this.hidden=false;this.textContent='';}
 append(e){this.children.push(e)} addEventListener(name,fn){this.events[name]=fn} click(){return this.events.click?.({target:this})} removeEventListener(){} setAttribute(k,v){this.attrs[k]=String(v)} removeAttribute(k){delete this.attrs[k]} querySelector(){return new Elem()} pause(){} load(){} getContext(){return null} getBoundingClientRect(){return {left:0,width:854,height:480}} focus(){}
 async decode(){if(this.id==='pb-wipe-p'){this.naturalWidth=768;this.naturalHeight=431;}else if(this.id==='pb-wipe-b'){this.naturalWidth=854;this.naturalHeight=480;}}
}
test('real GPU entry P/B compares exact matched preview with final, no capture until requested, no stale/failure pair',async()=>{
 const elements=new Map();const el=id=>{if(!elements.has(id))elements.set(id,new Elem(id));return elements.get(id)};
 for(const m of html.matchAll(/\bid="([^"]+)"/g))el(m[1]);
 for(const m of html.matchAll(/<select\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){const match=m[2].match(/<option\b[^>]*value="([^"]+)"[^>]*selected/)||m[2].match(/<option\b[^>]*value="([^"]+)"/);if(match)el(m[1]).value=match[1];}
 const layout=new Elem(),viewport=new Elem();globalThis.location={search:'?film=kinema&t=4&preview=raster'};
 globalThis.document={body:new Elem(),getElementById:id=>{const x=elements.get(id);assert.ok(x,'missing HTML id '+id);return x},querySelector:s=>s==='.gpu-layout'?layout:viewport,addEventListener(){},createElement:()=>new Elem()};
 globalThis.window={addEventListener(){}};globalThis.cancelAnimationFrame=()=>{};globalThis.requestAnimationFrame=()=>0;
 Object.defineProperty(globalThis,'navigator',{value:{gpu:{}},configurable:true});
 let emit=true,recalculate=false,recalcs=0,previewRequests=0,previewSnapshots=0,captureCalls=0,renderSamples=0,verify={status:'ok',hitPixels:100,pixelCount:144,expectedHitPixels:100};
 globalThis.__pbMockPreview=({onStatus})=>({
  mode:'off',suspended:false,setMode(mode){this.mode=mode;},request(_frame,meta){previewRequests++;if(emit)onStatus({mode:'raster',state:'frame',width:768,height:431,elapsedMs:1,comparison:!!meta.comparison,...meta});},
  async captureRasterFrame(frame,opts){assert.equal(this.suspended,true);assert.ok(frame.objects.length>0);assert.equal(opts.projectKey,'kinema');if(!recalculate)return null;recalcs++;return {blob:new Blob(['fresh exact pixels'],{type:'image/png'}),width:768,height:431};},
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
  await import('../src/gpu-player.js');hook.deregister();await waitFor(()=>window.cineforgeGpu?.state.film,'initialization');
  const g=window.cineforgeGpu;el('gpu-samples').value='4';assert.ok(previewRequests>0);
  assert.equal(g.startStill(false),true);await waitFor(()=>!g.busy,'first verified final');assert.equal(g.state.samples,4);
  assert.equal(previewSnapshots,1);assert.equal(captureCalls,0);assert.equal(el('gpu-pb-toggle').hidden,false);assert.equal(el('gpu-pb-toggle').disabled,false);
  assert.equal(await el('gpu-pb-toggle').click(),true);assert.equal(el('pb-wipe').hidden,false);assert.equal(captureCalls,1);assert.match(el('pb-wipe-status').textContent,/4.00 s.*854×480.*4 spp/);
  const oldRenderSamples=renderSamples;
  el('pb-wipe-range').value='73';el('pb-wipe-range').events.input();assert.equal(el('pb-wipe-stage').styles['--wipe-position'],'73%');assert.equal(el('pb-wipe-range').attrs['aria-valuetext'],'P 73 %, B 27 %');
  await el('gpu-pb-toggle').click();assert.equal(el('pb-wipe').hidden,true);await el('gpu-pb-toggle').click();assert.equal(el('pb-wipe').hidden,false);assert.equal(captureCalls,1);assert.equal(renderSamples,oldRenderSamples);
  // A changed time, with an old or pending raster, cannot reuse the old pair.
  emit=false;el('gpu-time').value='5';el('gpu-time').events.input();assert.equal(el('pb-wipe').hidden,true);assert.equal(el('gpu-pb-toggle').hidden,true);
  assert.equal(g.startStill(false),true);await waitFor(()=>!g.busy,'final without exact preview');assert.equal(el('gpu-pb-toggle').hidden,false);assert.equal(el('gpu-pb-toggle').disabled,true);assert.match(el('gpu-pb-status').textContent,/no había una vista raster/);
  assert.equal(captureCalls,1);
  // A pending raster can be recalculated once, using the frozen current pose.
  recalculate=true;el('gpu-time').value='6';el('gpu-time').events.input();
  assert.equal(g.startStill(false),true);await waitFor(()=>!g.busy,'fresh exact draft');
  assert.equal(recalcs,1);assert.equal(captureCalls,1);assert.equal(await el('gpu-pb-toggle').click(),true);assert.match(el('pb-wipe-p-label').textContent,/recalculada/);assert.match(el('pb-wipe-status').textContent,/6.00 s/);
  assert.equal(captureCalls,2);
  // A spp-only change invalidates B but reuses the exact preserved P.
  el('gpu-samples').value='8';el('gpu-samples').events.change();
  assert.equal(el('pb-wipe').hidden,true);assert.equal(g.startStill(false),true);await waitFor(()=>!g.busy,'higher spp final');assert.equal(recalcs,1);
  const beforeCompare=captureCalls;assert.equal(el('gpu-pb-toggle').disabled,false);assert.equal(await el('gpu-pb-toggle').click(),true);assert.match(el('pb-wipe-status').textContent,/8 spp/);assert.equal(captureCalls,beforeCompare+1);
  // Matching new raster exists, but an invalid geometry audit cannot offer a final.
  const beforeFailure=captureCalls;emit=true;g.setPreviewMode('raster');verify={status:'empty-geometry',expectedHitPixels:100,hitPixels:0,pixelCount:144};
  assert.equal(g.startStill(false),true);await waitFor(()=>!g.busy,'failed physical verification');
  assert.equal(el('gpu-pb-toggle').hidden,true);assert.equal(el('pb-wipe').hidden,true);assert.equal(g.state.hasFrame,false);assert.equal(el('gpu-preview-still').hidden,false);assert.equal(captureCalls,beforeFailure);
 }finally{hook.deregister();WebGpuRenderer.create=original;delete globalThis.__pbMockPreview;}
});
