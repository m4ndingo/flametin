import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
test('public viewer never requests absent historical artifacts; ALTA legacy URL and local preview fallbacks remain explicit',async t=>{
 const html=await fs.readFile(path.join(root,'index.html'),'utf8');
 const playerSource=await fs.readFile(path.join(root,'src/player.js'),'utf8');
 for(const page of ['index.html','gpu.html','research.html','modelkit.html']){
  const markup=await fs.readFile(path.join(root,page),'utf8');
  assert.doesNotMatch(markup,/(?:src|href|poster)="[^"]*proof\//,page);
 }
 const gpuHtml=await fs.readFile(path.join(root,'gpu.html'),'utf8');
 assert.match(gpuHtml,/capturas históricas de CPU software/);
 for(const id of ['gpu-live-toggle','gpu-live-physical','gpu-live-ar','gpu-diagnostic-toggle','gpu-adapter-test','gpu-benchmark'])assert.ok(gpuHtml.includes('id="'+id+'"'),id);

 assert.doesNotMatch(playerSource,/["'`][.]?\/?proof\//);
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'cineforge-public-media-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 for(const p of ['src','examples','package.json'])await fs.cp(path.join(root,p),path.join(dir,p),{recursive:true});
 const sha='a'.repeat(64),preview='./media/local-projects/'+sha+'.png';
 const entry={id:'local-media-test',title:'Local media test',moduleName:'local-media-test.js',duration:1,fps:24,time:.5,status:'draft',preview:{path:preview,sha256:sha,bytes:100,status:'local-image-unverified',time:.5}};
 await fs.writeFile(path.join(dir,'examples/local-projects.js'),'export const localProjects = '+JSON.stringify([entry])+';\n');
 await fs.writeFile(path.join(dir,'examples/local-media-test.js'),`import {Film,box,material} from '../src/engine.js';const f=new Film({id:'local-media-test',title:'Local media test',duration:1,fps:24});f.world.add(box(1,1,1),material('#969696'));f.shot(0,1,{eye:[0,1,3],target:[0,0,0],fov:48});export const film=f.descriptor();`);
 const elems=new Map(),assets=[],requests=[];
 class Elem {constructor(){this.value='';this.attrs={};this.children=[];this.dataset={};this.style={};this.classList={add(){},toggle(){}};this.hidden=false;} append(e){this.children.push(e)} addEventListener(k,f){(this.events??={})[k]=f} setAttribute(k,v){this.attrs[k]=String(v)} getAttribute(k){return this.attrs[k]??null} removeAttribute(k){delete this.attrs[k]} querySelector(){return new Elem()} pause(){} load(){} getContext(){return null}}
 const el=id=>{if(!elems.has(id))elems.set(id,new Elem());return elems.get(id)};
 for(const m of html.matchAll(/\bid="([^"]+)"/g))el(m[1]);
 for(const m of html.matchAll(/<select\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){const match=m[2].match(/<option\b[^>]*value="([^"]+)"[^>]*selected/)||m[2].match(/<option\b[^>]*value="([^"]+)"/);if(match)el(m[1]).value=match[1];}
 globalThis.location={search:'?film=alta&t=2.8&mode=physical',protocol:'http:',href:'http://127.0.0.1:8000/index.html'};
 globalThis.document={body:new Elem(),baseURI:location.href,getElementById:id=>{const x=elems.get(id);assert.ok(x,'missing HTML id '+id);return x},addEventListener(){},createElement:()=>new Elem()};
 globalThis.window={addEventListener(){}};globalThis.cancelAnimationFrame=()=>{};globalThis.requestAnimationFrame=()=>0;
 globalThis.BroadcastChannel=class{addEventListener(){}};
 globalThis.Image=class{set src(s){this._src=s;assets.push(String(s));queueMicrotask(()=>{this.naturalWidth=960;this.naturalHeight=540;this.onload?.()})}get src(){return this._src}};
 globalThis.fetch=async (url)=>{requests.push(String(url));return {ok:false}};
 const oldError=console.error;console.error=()=>{};
 try{
  await import(pathToFileURL(path.join(dir,'src/player.js')));
  await new Promise(r=>setTimeout(r,20));
  const p=window.cineforge;
  assert.equal(p.state.film.id,'alta');assert.equal(p.state.time,2.8);assert.equal(p.state.mode,'pending');assert.equal(p.renderer,null);
  assert.match(p.state.error,/capturas históricas/);
  for(const id of ['proof-panel','watch-render','watch-physical','watch-physical-fixed','mode-physical'])assert.equal(el(id).hidden,true,id);
  assert.equal(p.setMode('physical'),false);assert.equal(p.state.mode,'pending');
  assert.deepEqual(assets,[]);assert.ok(requests.every(x=>!x.includes('/proof/')));
  // Explicit local live load attempts real authored frame; no WebGL in harness,
  // so its registered user-supplied image remains available via the fallback.
  await p.select(entry.id);await new Promise(r=>setTimeout(r,20));
  assert.equal(p.state.film.id,entry.id);assert.equal(p.state.mode,'fallback');
  assert.equal(p.state.still?.local,true);assert.equal(p.state.still?.src,preview);assert.equal(el('offline-preview').hidden,false);
  assert.deepEqual(assets,[preview]);assert.ok(requests.every(x=>!x.includes('/proof/')));
  assert.equal(el('proof-panel').hidden,true);
 } finally {console.error=oldError;}
});
