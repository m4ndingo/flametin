import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProjectCatalog,validModuleName,normalizeProjectTime} from '../src/project-catalog.js';
test('main/GPU catalogue share project and exact cursor',async()=>{
 const main=createProjectCatalog(),gpu=createProjectCatalog();
 const selected=await main.fromQuery(new URLSearchParams('film=kinema&t=3.123456789'));
 assert.equal(selected.film.id,'kinema');assert.equal(selected.time,3.123456789);
 const href=main.link('./gpu.html',selected.film,selected.time);
 const transfer=await gpu.fromQuery(new URL(href,'https://example.test/').searchParams);
 assert.equal(transfer.film.id,selected.film.id);assert.equal(transfer.time,selected.time);
 assert.equal(gpu.link('./index.html',transfer.film,transfer.time),'./index.html?film=kinema&t=3.123456789');
});
test('catalogue validates module names and clamps malformed query safely',async()=>{
 for(const x of ['../foo.js','https://x/a.js','a/b.js','%2E%2E.js','films.js','x.js?foo=1'])assert.equal(validModuleName(x),false);
 assert.equal(validModuleName('project-01.js'),true);
 const cat=createProjectCatalog(),missing=await cat.fromQuery(new URLSearchParams('film=not-found&t=-120'));
 assert.equal(missing.film.id,'alta');assert.equal(missing.time,0);assert.ok(missing.warning);
 const blocked=await cat.fromQuery(new URLSearchParams('module=../foo.js&film=alta&t=999'));
 assert.equal(blocked.time,blocked.film.duration);assert.ok(blocked.warning);
 assert.equal(normalizeProjectTime('NaN',blocked.film,2.8),2.8);
});
test('registered local module links retain the module; runtime-only projects do not create broken links',()=>{
 const c=createProjectCatalog(),film={id:'nuevo & uno',title:'Nuevo',duration:2,fps:24,frame:()=>({})};
 c.register(film,{moduleName:'nuevo-uno.js'});const url=c.link('./gpu.html',film,1.25);
 let p=new URL(url,'https://example.test').searchParams;
 assert.equal(p.get('film'),film.id);assert.equal(p.get('module'),'nuevo-uno.js');assert.equal(p.get('t'),'1.25');
 assert.throws(()=>c.register(film),/duplicado/);const transient={...film,id:'transient'};c.register(transient);assert.equal(c.link('./gpu.html',transient,0),null);
});

test('every built-in project is reachable from both player entry points and retains its exact export cursor',async()=>{
 const main=createProjectCatalog(),gpu=createProjectCatalog();
 assert.equal(new Set(main.films.map(f=>f.id)).size,main.films.length,'unique project IDs');
 for(const film of main.films){
  const t=film.duration*.314159265;
  const selected=await main.fromQuery(new URLSearchParams({film:film.id,t:String(t)}));
  assert.equal(selected.film,film);
  const selectedGpu=await gpu.fromQuery(new URL(main.link('./gpu.html',film,t),'https://example.test/').searchParams);
  assert.equal(selectedGpu.film,film);assert.equal(selectedGpu.time,t);assert.equal(selectedGpu.warning,null);
  assert.equal(gpu.moduleFor(film.id),'','built-in projects require no module query');
  assert.equal(gpu.link('./index.html',film,t),main.link('./index.html',film,t));
 }
});

test('registered NOCTIS metadata is enumerable without importing geometry and can be selected by film ID alone',async()=>{
 const cat=createProjectCatalog();
 const available=cat.projects.find(f=>f.id==='noctis');
 assert.ok(available);assert.equal(available.lazy,true);assert.equal(typeof available.frame,'undefined');assert.equal(cat.find('noctis'),undefined);
 assert.ok(cat.studies.some(s=>s.id==='silvae'));assert.ok(cat.studies.some(s=>s.id==='noctis'));
 const selected=await cat.fromQuery(new URLSearchParams('film=noctis&t=3.123456789'));
 assert.equal(selected.film.id,'noctis');assert.equal(selected.time,3.123456789);assert.equal(typeof selected.film.frame,'function');
 assert.equal(cat.projects.filter(f=>f.id==='noctis').length,1);assert.equal(cat.films.filter(f=>f.id==='noctis').length,1);
 assert.equal(cat.moduleFor('noctis'),'research-noctis-parity-active.js');
 assert.equal(await cat.ensure('noctis'),selected.film);
 const back=cat.link('./gpu.html',selected.film,selected.time);
 assert.equal(new URL(back,'https://e.test/').searchParams.get('module'),'research-noctis-parity-active.js');
});
