import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const {films}=await import(pathToFileURL(root+'/examples/films.js'));
const {researchEntries}=await import(pathToFileURL(root+'/examples/research-catalog.js'));
const projectCount=new Set([...films,...researchEntries].map(f=>f.id)).size;
test('the actual main and GPU page modules select SÍLVAE, preserve the cursor and build local export plans (DOM harness)',async()=>{
const film=films.find(f=>f.id==='silvae');assert.ok(film,'SÍLVAE must be registered');
const t=film.duration*.314159265;
const elements=new Map();
class Elem {constructor(){this.value='';this.attrs={};this.children=[];this.dataset={};this.style={};this.classList={add(){},toggle(){}};this.hidden=false;} append(e){this.children.push(e)} addEventListener(k,f){(this.events??={})[k]=f} setAttribute(k,v){this.attrs[k]=String(v)} removeAttribute(k){delete this.attrs[k]} querySelector(){return new Elem()} pause(){} load(){} getContext(){return null}}
const el=id=>{if(!elements.has(id))elements.set(id,new Elem());return elements.get(id)};
function setup(html,search){
 elements.clear();for(const m of html.matchAll(/\bid="([^"]+)"/g))el(m[1]);
 if(elements.has('project-study-list'))el('project-study-list').replaceChildren=function(...children){this.children=children;};
 for(const m of html.matchAll(/<select\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){const match=m[2].match(/<option\b[^>]*value="([^"]+)"[^>]*selected/)||m[2].match(/<option\b[^>]*value="([^"]+)"/);if(match)el(m[1]).value=match[1];}
 globalThis.location={search};globalThis.document={body:new Elem(),getElementById:id=>{const x=elements.get(id);assert.ok(x,'missing HTML id '+id);return x},addEventListener(){},createElement:()=>new Elem()};
}
// The test exercises actual entry modules and real HTML element IDs. It does
// not claim a browser or graphics benchmark: WebGL/WebGPU are unavailable.
globalThis.window={addEventListener(){}};globalThis.cancelAnimationFrame=()=>{};globalThis.requestAnimationFrame=()=>0;
globalThis.BroadcastChannel=class{addEventListener(){}};
globalThis.Image=class{set src(s){this._src=s;queueMicrotask(()=>this.onerror?.())}get src(){return this._src}};
globalThis.fetch=async()=>({ok:false});
const query='?'+new URLSearchParams({film:film.id,t:String(t),ui:'0',w:'480',h:'640'});
setup(fs.readFileSync(root+'/index.html','utf8'),query);
const oldError=console.error;
try{console.error=(error)=>{if(!String(error).includes('WebGL2 is required'))oldError(error)};await import(pathToFileURL(root+'/src/player.js'));await new Promise(r=>setTimeout(r,20));}finally{console.error=oldError;}
const p=window.cineforge;assert.equal(p.state.film.id,film.id);assert.equal(p.state.projectCursor,t);assert.deepEqual(p.state.fixedResolution,[480,640]);
assert.equal(el('film-select').children.length,projectCount);
assert.ok(el('film-select').children.some(e=>e.value==='noctis'));assert.equal(p.films.some(f=>f.id==='noctis'),false);
assert.deepEqual(el('project-study-list').children.map(e=>new URL(e.href,'https://e.test/').searchParams.get('film')).sort(),researchEntries.map(e=>e.id).sort());
p.select('alta');assert.equal(p.state.film.id,'alta');await p.select('noctis');assert.equal(p.state.film.id,'noctis');assert.ok(p.films.some(f=>f.id==='noctis'));assert.equal(el('film-select').children.length,projectCount);
await p.select('cryos');p.setTime(4);assert.equal(p.state.film.id,'cryos');assert.match(el('project-study-link').textContent,/Ver estudio comparativo y referencia/);assert.equal(el('project-study-link').attrs.href,'./research.html?film=cryos');
p.select('alta');assert.equal(p.state.film.id,'alta');p.select('silvae');p.setTime(t);
assert.equal(el('project-study-link').attrs.href,'./research.html?film=silvae');
const experiment=researchEntries.flatMap(study=>(study.experiments??[]).map(ex=>({study,ex})))[0];
if(experiment){
 const {study,ex}=experiment, cursor=ex.time+0.01;
 assert.equal(p.films.some(f=>f.id===ex.filmId),false);
 await p.registerProjectModule(ex.moduleName);
 globalThis.Image=class{set src(s){this._src=s;queueMicrotask(()=>{this.naturalWidth=960;this.naturalHeight=540;this.onload?.()})}get src(){return this._src}};
 await p.select(ex.filmId);p.setTime(cursor);
 await new Promise(r=>setTimeout(r,20));
 assert.equal(p.state.time,ex.time);assert.equal(p.state.projectCursor,cursor);
 assert.ok(p.state.still.src.includes(ex.engineImage.replace(/^\.\//,'')));
 assert.equal(el('project-study-link').attrs.href,'./research.html?film='+study.id);
 assert.match(el('project-study-link').textContent,/Experimento/);
 assert.equal(+new URL(el('project-gpu-link').attrs.href,'https://e.test/').searchParams.get('t'),cursor);
 assert.equal(el('project-study-list').children.length,researchEntries.length);
 p.select('silvae');p.setTime(t);
}
const href=el('project-gpu-link').attrs.href;
assert.equal(new URL(href,'https://e.test/').searchParams.get('film'),film.id);
assert.equal(+new URL(href,'https://e.test/').searchParams.get('t'),t);assert.equal(new URL(href,'https://e.test/').searchParams.get('w'),'480');assert.equal(new URL(href,'https://e.test/').searchParams.get('h'),'640');
await new Promise(r=>setTimeout(r,20));
setup(fs.readFileSync(root+'/gpu.html','utf8'),new URL(href,'https://e.test/').search);
await import(pathToFileURL(root+'/src/gpu-player.js'));await new Promise(r=>setTimeout(r,20));
assert.equal(el('gpu-study-link').attrs.href,'./research.html?film=silvae');
const g=window.cineforgeGpu;assert.equal(g.state.film.id,film.id);assert.equal(g.state.time,t);assert.deepEqual([g.state.width,g.state.height],[480,640]);assert.deepEqual([g.exportPlan().width,g.exportPlan().height],[480,640]);el('gpu-resolution').value='640x480';el('gpu-resolution').events.change();assert.deepEqual([g.state.width,g.state.height],[640,480]);assert.deepEqual([g.exportPlan().width,g.exportPlan().height],[640,480]);assert.equal(el('gpu-film').children.length,projectCount);
assert.ok(el('gpu-film').children.some(e=>e.value==='noctis'));assert.equal(g.loadedFilms.some(f=>f.id==='noctis'),false);
// The ordinary GPU selector is deliberately metadata-only while the preview
// is off. It must still preserve the exact project, cursor and links, without
// executing the lazy module merely because the user navigates the catalogue.
assert.equal(g.state.previewMode,'off');assert.equal(el('gpu-live-toggle').checked,false);
g.changeScene('alta',2.8);assert.equal(g.state.film.id,'alta');
assert.equal(await g.changeScene('noctis',2.123),true);assert.equal(g.state.film.id,'noctis');assert.equal(g.state.time,2.123);
assert.equal(typeof g.state.film.frame,'undefined');assert.equal(g.loadedFilms.some(f=>f.id==='noctis'),false);assert.equal(g.busy,false);assert.equal(g.renderer,null);
const metadataLink=new URL(el('gpu-back-link').attrs.href,'https://e.test/').searchParams;
assert.equal(metadataLink.get('film'),'noctis');assert.equal(metadataLink.get('module'),'research-noctis-parity-active.js');assert.equal(Number(metadataLink.get('t')),2.123);
assert.deepEqual([metadataLink.get('w'),metadataLink.get('h')],['640','480']);assert.equal(el('gpu-film').children.length,projectCount);
// An explicitly active preview still loads a newly selected lazy module, and
// callers awaiting changeScene receive its actual readiness rather than an
// optimistic metadata-only completion. WebGL is intentionally not exercised.
g.changeScene('alta',2.8);assert.equal(g.setPreviewMode('raster'),true);
const requested=g.changeScene('noctis',2.123);assert.equal(typeof requested?.then,'function');assert.equal(g.busy,true);assert.equal(g.loadedFilms.some(f=>f.id==='noctis'),false);
assert.equal(await requested,true);assert.equal(g.busy,false);assert.equal(g.state.film.id,'noctis');assert.equal(g.state.time,2.123);
const actualNoctis=g.loadedFilms.find(f=>f.id==='noctis');assert.ok(actualNoctis);assert.equal(typeof actualNoctis.frame,'function');assert.equal(g.state.film,actualNoctis);assert.equal(actualNoctis,p.films.find(f=>f.id==='noctis'));
const actualPose=actualNoctis.frame(g.state.time);assert.equal(actualPose.time,2.123);assert.ok(actualPose.objects.length>0);assert.equal(el('gpu-film').children.length,projectCount);
assert.equal(new URL(el('gpu-back-link').attrs.href,'https://e.test/').searchParams.get('module'),'research-noctis-parity-active.js');
// Direct preview activation on an ordinary, already-selected lazy project
// uses the same real module load. It does not need a scene-change workaround.
g.setPreviewMode('off');assert.equal(g.changeScene('cryos',4),true);assert.equal(g.loadedFilms.some(f=>f.id==='cryos'),false);
assert.equal(g.setPreviewMode('raster'),true);assert.equal(g.busy,true);
for(let tries=0;g.busy&&tries<1000;tries++)await new Promise(r=>setTimeout(r,5));
assert.equal(g.busy,false);assert.equal(g.state.film.id,'cryos');assert.equal(g.state.time,4);assert.equal(g.state.film,g.loadedFilms.find(f=>f.id==='cryos'));assert.equal(typeof g.state.film.frame,'function');assert.equal(g.renderer,null);
g.setPreviewMode('off');g.changeScene('silvae',t);
el('gpu-export-mode').value='full';
assert.equal(g.exportPlan().count,Math.round(film.duration*g.exportPlan().fps));assert.equal(g.exportPlan().film.id,film.id);
el('gpu-export-mode').value='cursor';el('gpu-export-duration').value='1';
assert.equal(g.exportPlan().start,t);assert.equal(g.exportPlan().film.id,film.id);
assert.equal(g.state.renderer,null);assert.equal(g.busy,false);
assert.equal(new URL(el('gpu-back-link').attrs.href,'https://e.test/').searchParams.get('film'),film.id);
if(experiment){
 const {study,ex}=experiment;
 assert.equal(g.loadedFilms.some(f=>f.id===ex.filmId),false);
 await g.registerProjectModule(ex.moduleName);g.changeScene(ex.filmId,ex.time);
 assert.equal(el('gpu-study-link').attrs.href,'./research.html?film='+study.id);
 assert.match(el('gpu-study-link').textContent,/Experimento/);
 assert.equal(new URL(el('gpu-back-link').attrs.href,'https://e.test/').searchParams.get('film'),ex.filmId);
}
});
