import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {WebGpuRenderer} from '../src/webgpu-renderer.js';
import {updateProjectParameter} from '../src/project-parameters.js';
const html=fs.readFileSync(new URL('../gpu.html',import.meta.url),'utf8');
class Elem{
 constructor(id){this.id=id;this.value='';this.attrs={};this.children=[];this.dataset={};this.events={};this.styles={};this.style={setProperty:(k,v)=>this.styles[k]=v};this.classList={add(){},toggle(){}};this.hidden=false;this.textContent='';}
 append(e){this.children.push(e)} addEventListener(name,fn){this.events[name]=fn} click(){return this.events.click?.({target:this})} removeEventListener(){} setAttribute(k,v){this.attrs[k]=String(v)} removeAttribute(k){delete this.attrs[k]} querySelector(){return new Elem()} pause(){} load(){} getContext(){return null} getBoundingClientRect(){return {left:0,width:854,height:480}} focus(){}
 async decode(){if(this.id==='ar-wipe-a'||this.id==='ar-wipe-r'){this.naturalWidth=384;this.naturalHeight=215;}}
}
test('real GPU entry A/R runs verified 1 spp per side on one quick renderer; edits cache A and final releases quick device',async()=>{
 const elements=new Map(),el=id=>{if(!elements.has(id))elements.set(id,new Elem(id));return elements.get(id)};
 for(const m of html.matchAll(/\bid="([^"]+)"/g))el(m[1]);
 for(const m of html.matchAll(/<select\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){const match=m[2].match(/<option\b[^>]*value="([^"]+)"[^>]*selected/)||m[2].match(/<option\b[^>]*value="([^"]+)"/);if(match)el(m[1]).value=match[1];}
 let callbacks=new Map(),nextId=0;
 const paint=()=>{const q=[...callbacks.values()];callbacks.clear();for(const f of q)f();};
 const waitFor=async(fn,label)=>{for(let i=0;i<200;i++){paint();if(fn())return;await new Promise(r=>setTimeout(r,5));}throw Error('timed out '+label);};
 globalThis.location={search:'?film=kinema&t=4'};
 globalThis.document={body:new Elem(),getElementById:id=>{const x=elements.get(id);assert.ok(x,'missing HTML id '+id);return x},querySelector:()=>new Elem(),addEventListener(){},createElement:()=>new Elem()};
 globalThis.window={addEventListener(){}};globalThis.cancelAnimationFrame=id=>callbacks.delete(id);globalThis.requestAnimationFrame=fn=>{callbacks.set(++nextId,fn);return nextId};
 Object.defineProperty(globalThis,'navigator',{value:{gpu:{}},configurable:true});
 let living=0,maxLiving=0,quickCalls=[],finalCalls=[],creations=[];
 const original=WebGpuRenderer.create;
 WebGpuRenderer.create=async(c)=>{
  const quick=c.id==='gpu-live-physical-canvas';creations.push(c.id);living++;maxLiving=Math.max(maxLiving,living);
  return {samples:0,outputSamples:0,isUsable:true,info:{adapter:{vendor:'mock'},buildMs:1,triangleCount:2000},
   async setFrame(frame,{width,height}){this.frame=frame;this.width=width;this.height=height;this.samples=0;this.outputSamples=0;},
   async sample(n){this.samples+=n;this.outputSamples=this.samples;(quick?quickCalls:finalCalls).push({n,width:this.width,height:this.height,sun:this.frame.sun?.intensity});},
   async verifyFrame(){return {status:'ok',hitPixels:100,pixelCount:144,expectedHitPixels:100};},
   async capture(){return new Blob(['verified sample '+this.frame.sun?.intensity],{type:'image/png'});},
   async present(){},dispose(){if(this.isUsable){this.isUsable=false;living--;}}
  };
 };
 try{
  await import('../src/gpu-player.js');await waitFor(()=>window.cineforgeGpu?.state.film,'initialization');
  const g=window.cineforgeGpu;
  assert.equal(g.setPhysicalCompareMode(true),true);await waitFor(()=>!el('ar-wipe').hidden,'first A/R pair');
  assert.equal(g.state.physicalCompareActive,true);assert.equal(quickCalls.length,2);assert.ok(quickCalls.every(c=>c.n===1));
  assert.equal(creations.length,1);assert.equal(creations[0],'gpu-live-physical-canvas');assert.equal(el('gpu-canvas').hidden,true);assert.match(el('ar-wipe-status').textContent,/1 spp por lado/);
  const old=quickCalls.length;el('ar-wipe-range').value='67';el('ar-wipe-range').events.input();assert.equal(el('ar-wipe-range').attrs['aria-valuetext'],'A 67 %, R 33 %');assert.equal(quickCalls.length,old);
  g.state.parameters=updateProjectParameter(g.state.parameters,'sunIntensity',.5);g.requestLivePreview({invalidateFinal:true});
  await waitFor(()=>quickCalls.length===3&&el('gpu-live-status').textContent.includes('A conservada'),'edited B only');
  assert.equal(quickCalls[2].sun,quickCalls[0].sun*.5);
  el('gpu-time').value='5';el('gpu-time').events.input();
  await waitFor(()=>quickCalls.length===5&&el('ar-wipe-status').textContent.includes('5.00 s'),'new cursor both sides');
  assert.equal(creations.length,1);
  // 1 spp final uses original selected resolution, releases quick device,
  // and does not relabel the lower-resolution comparison as a final.
  el('gpu-spp-1').click();assert.equal(el('gpu-samples').value,'1');assert.equal(g.state.target,1);assert.equal(g.exportPlan().samples,1);
  assert.equal(g.startStill(false),true);await waitFor(()=>!g.busy,'1-spp final');
  assert.equal(g.state.samples,1);assert.equal(finalCalls.length,1);assert.deepEqual(finalCalls.map(x=>[x.n,x.width,x.height]),[[1,854,480]]);
  assert.equal(el('ar-wipe').hidden,true);assert.equal(g.state.physicalCompareActive,false);assert.equal(maxLiving,1);assert.match(el('gpu-badge').textContent,/FINAL 1\/1 spp/);
 }finally{WebGpuRenderer.create=original;}
});
