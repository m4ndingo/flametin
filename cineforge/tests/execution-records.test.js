import test from 'node:test';
import assert from 'node:assert/strict';
import {executionInventory,measuredSeconds} from '../src/execution-records.js';
import {executionPanel} from '../src/research-player.js';

const record={id:'geometry',kind:'agent',actor:'Geometry agent',stage:'Construcción',requestedModel:'requested-model',actualModel:'accepted-model',modelSource:'Accepted runtime identity',effort:'high',actualEffort:'high',status:'confirmed',startedAt:'2026-12-24T17:00:00.250Z',finishedAt:'2026-12-24T17:00:20.555Z',elapsedSeconds:20.305,tokens:{input:120,output:40,reasoning:20,cached:80,total:160,source:'Provider usage'},cost:{kind:'metered',amount:.02,currency:'EUR',source:'Invoice'}};
const rejected={id:'rejected',kind:'agent',actor:'Requested builder',stage:'Intento de arranque',requestedModel:'unavailable-model',actualModel:null,effort:'high',status:'rejected',startedAt:null,finishedAt:null,elapsedSeconds:null,tokens:null,cost:null};
const inherited={...rejected,id:'inherited',status:'inherited-unverified',requestedModel:null,notes:'No identity returned'};
const render={id:'render',kind:'render',actor:'WGSL',stage:'Render físico',requestedModel:null,actualModel:null,effort:null,status:'confirmed',startedAt:'2026-12-24T17:00:00Z',finishedAt:'2026-12-24T17:01:00Z',elapsedSeconds:60,tokens:null,cost:{kind:'no-paid-api',amount:null,currency:null,source:'Local adapter'}};
test('execution logs require actual identity provenance; rejected and inherited identity remain unknown',()=>{
 assert.equal(executionInventory({}).present,false);
 const inventory=executionInventory({executions:[record,rejected,inherited,render],reviews:[{executionIds:['geometry','render']}]});
 assert(inventory.valid,inventory.errors.join('\n'));assert.equal(inventory.records.length,4);assert.equal(inventory.records[0].measuredSeconds,20.305);assert.equal(inventory.records[1].measuredSeconds,null);assert.equal(inventory.records[3].kind,'render');
 assert.equal(measuredSeconds({...record,finishedAt:'2026-12-24T17:00:00Z'}),null);
 for(const patch of [{actualModel:null},{modelSource:null},{status:'inherited-unverified'},{status:'rejected'},{elapsedSeconds:30},{finishedAt:'2026-12-24T18:00:20+01:00'},{startedAt:'2026-02-30T12:00:00Z'},{startedAt:null},{tokens:{input:1.2,source:'test'}},{tokens:{input:30,source:null}},{cost:{kind:'unknown',amount:1}},{cost:{kind:'metered',amount:1,currency:'EUR',source:null}},{kind:'render'}]){
  assert.equal(executionInventory({executions:[{...record,...patch}]}).valid,false,JSON.stringify(patch));
 }
 assert.equal(executionInventory({executions:[record,record]}).valid,false);
 assert.equal(executionInventory({executions:[record],reviews:[{executionIds:['unknown']}]}).valid,false);
 assert.equal(executionInventory({executions:[record],reviews:[{executionIds:['geometry','geometry']}]}).valid,false);
 assert.equal(executionInventory({executions:[{...rejected,tokens:{total:0,source:'not actual'}}]}).valid,false);
});
test('execution panel displays exact metadata, separately labels render and unavailable telemetry, never sums parallel runs',()=>{
 class Element {constructor(){this.children=[];this.textContent='';}append(...items){this.children.push(...items)}}
 globalThis.document={createElement:()=>new Element()};
 const text=n=>[n.textContent,...n.children.flatMap(text)].join(' ');
 try{
  const result=text(executionPanel({id:'test',executions:[record,rejected,inherited,render]}));
  assert.match(result,/4 registros/);assert.match(result,/Modelo solicitado: requested-model Modelo efectivo: accepted-model/);assert.match(result,/Esfuerzo solicitado: high · Esfuerzo efectivo: high/);
  assert.match(result,/Duración: 20,305 s/);assert.match(result,/Total informado: 160/);assert.match(result,/Coste medido: 0,02 EUR/);
  assert.match(result,/Solicitud rechazada/);assert.match(result,/Modelo solicitado: unavailable-model Modelo efectivo: no confirmado/);assert.match(result,/Duración: sin registro medido/);assert.match(result,/Tokens: sin telemetría disponible/);
  assert.match(result,/Heredado · no verificado/);assert.match(result,/Tiempo del motor de render/);assert.match(result,/Duración: 60 s/);assert.match(result,/Tokens IA: no aplican/);assert.match(result,/no se suman como duración de la escena/);
  assert.match(text(executionPanel({})),/Sin registro/);assert.match(text(executionPanel({executions:[{...record,actualModel:null}]})),/Registro no válido/);
 }finally{delete globalThis.document;}
});
