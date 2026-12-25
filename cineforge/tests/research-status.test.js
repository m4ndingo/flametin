import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {validateResearchStatus,localResearchCounts,researchScheduleView,formatRemaining,mountResearchStatus,researchStatusUrl} from '../src/research-status.js';
const actualSnapshot=JSON.parse(fs.readFileSync(new URL('../research-status.json',import.meta.url),'utf8'));
// Fixed test fixture; the hourly automation updates the actual JSON file.
const snapshot={version:1,timeZone:'Europe/Madrid',target:100,updatedAt:'2026-12-24T13:15:59.176926Z',manifestPublishedCount:2,manifestApprovedCount:0,lastCycle:{scheduledTime:'2026-12-24T13:00:00Z',completedTime:'2026-12-24T13:15:59.176926Z',outcome:'NOCTIS revisión 4: mejora de una escena existente; no se publicó una escena nueva.',kind:'refinement'},nextCycle:{scheduledTime:'2026-12-24T14:00:00Z',plannedAction:'Crear un escenario procedural nuevo y distinto',kind:'new-scene'},stopped:false};
const counts={published:2,approved:0};
test('real published schedule separates registered/approved and Madrid scheduled/completed times',()=>{
 assert.ok(validateResearchStatus(actualSnapshot));assert.ok(validateResearchStatus(snapshot));
 const before=researchScheduleView(snapshot,Date.parse('2026-12-24T13:30:00Z'),counts);
 assert.equal(before.state,'scheduled');assert.equal(before.countdown,'30:00');
 assert.equal(before.countsText,'2/100 publicados · 0/100 aprobados');
 assert.match(before.nextText,/15:00.*Nueva escena/);assert.match(before.lastText,/14:00.*14:15:59.*NOCTIS.*no se publicó una escena nueva/);
 assert.equal(formatRemaining(3601000),'01:00:01');
 const actualCounts=localResearchCounts();assert.equal(actualCounts.published,0); // code-only public gallery, no reference pairsassert.ok(actualCounts.approved<=actualCounts.published);
});
test('elapsed deadline is pending publication, not evidence that a new scene exists',()=>{
 for(const t of ['2026-12-24T14:00:00Z','2026-12-24T15:15:00Z']){
  const view=researchScheduleView(snapshot,Date.parse(t),counts);
  assert.equal(view.state,'pending');assert.equal(view.countdown,t.endsWith('14:00:00Z')?'01:00:00':'45:00');assert.match(view.headline,/estimado/);assert.match(view.nextText,/no es un ciclo confirmado/);
  assert.match(view.updatedText,/No se ha confirmado un nuevo resultado/);
 }
 const stale=researchScheduleView({...snapshot,manifestPublishedCount:3},Date.parse('2026-12-24T13:30:00Z'),counts);
 assert.match(stale.updatedText,/recarga/);assert.match(stale.countsText,/2\/100 publicados/);
 const complete=researchScheduleView(snapshot,Date.now(),{published:100,approved:100});assert.equal(complete.state,'complete');assert.equal(complete.countdown,'');
 const stopped=researchScheduleView({...snapshot,stopped:true,nextCycle:null},Date.now(),counts);assert.equal(stopped.state,'stopped');assert.equal(stopped.countdown,'');
});
test('schema rejects malformed times, counts and arbitrary kind; retry and completed safe',()=>{
 assert.equal(validateResearchStatus({...snapshot,updatedAt:'tomorrow'}),null);
 assert.equal(validateResearchStatus({...snapshot,nextCycle:{...snapshot.nextCycle,kind:'in-progress'}}),null);
 assert.equal(validateResearchStatus({...snapshot,manifestApprovedCount:3}),null);
 assert.equal(validateResearchStatus({...snapshot,stopped:true}),null);
 assert.ok(validateResearchStatus({...snapshot,nextCycle:{...snapshot.nextCycle,kind:'retry'}}));
 assert.ok(validateResearchStatus({...snapshot,lastCycle:{...snapshot.lastCycle,kind:'completed'},stopped:true,nextCycle:null}));
 assert.equal(researchScheduleView(null,Date.now(),counts).state,'unknown');
});
test('widget fetches public status no-store and displays only true local counts',async()=>{
 const oldDocument=globalThis.document,oldFetch=globalThis.fetch,oldWindow=globalThis.window;
 const elements=new Map(),get=id=>{if(!elements.has(id))elements.set(id,{textContent:'',hidden:false,dataset:{}});return elements.get(id)};
 let request,widget;
 try{
  globalThis.document={visibilityState:'visible',getElementById:get,addEventListener(){}};
  globalThis.window={addEventListener(){}};
  globalThis.fetch=async(url,options)=>{request={url,options};return {ok:true,json:async()=>snapshot}};
  widget=mountResearchStatus('fixture');await new Promise(r=>setTimeout(r,15));
  assert.match(request.url,/research-status\.json\?v=/);assert.equal(request.options.cache,'no-store');
  assert.match(get('fixture-counts').textContent,/publicados.*aprobados/);
  assert.match(get('fixture-next').textContent,/Nueva escena|no es un ciclo confirmado/);
 }finally{widget?.dispose();globalThis.document=oldDocument;globalThis.fetch=oldFetch;globalThis.window=oldWindow;}
});

test('current status URL stays at application root for immutable and nested deployments',()=>{
 const t=Date.parse('2026-12-24T17:20:00Z'),v=Math.floor(t/60000);
 for(const prefix of ['', '/cineforge']) {
  for(const path of ['/src/research-status.js','/releases/v0.5.19-aabb/src/research-status.js'])
    assert.equal(researchStatusUrl('https://example.test'+prefix+path,t),'https://example.test'+prefix+'/research-status.json?v='+v);
 }
});
