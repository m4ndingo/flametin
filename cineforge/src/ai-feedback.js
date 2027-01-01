/** Per-invocation AI feedback. Browser-safe structural validation; does not execute
 * evidence commands, verify model identity, or replace visual review. */
import {executionInventory,tokenFields} from './execution-records.js';

export const aiFeedbackSchemaVersion=1;
export const limitationOrigins=Object.freeze(['engine','host','workflow','unknown']);
export const limitationCategories=Object.freeze(['geometry','materials','lighting','camera','animation','physics','render','performance','api','workflow','validation','other']);
export const limitationSeverities=Object.freeze(['critical','high','medium','low']);
export const limitationPriorities=Object.freeze(['p0','p1','p2','p3']);
export const limitationStatuses=Object.freeze(['open','workaround','resolved','deferred']);
export const limitationVerifications=Object.freeze(['observed','hypothesis']);
const scopes=['project','study','engine','other'];
const selections=['explicit','inherited','unreported'];
const outcomes=['completed','partial','failed'];
const own=(o,k)=>Object.hasOwn(o,k);
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const id=v=>typeof v==='string'&&v.length<=120&&/^[a-z0-9][a-z0-9_-]*$/.test(v);
// Defense against common accidental leakage in curated, user-visible reports;
// content still needs manual privacy review. Errors never echo offending text.
const privatePattern=/(?:\bBearer\s+[A-Za-z0-9_\-.]{12,}|\bsk-[A-Za-z0-9_\-]{12,}|\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{8,}|(?:^|[\s"'=(])(?:file:\/\/|sandbox:|\/workspace\/|\/home\/|\/tmp\/|\/Users\/|\/root\/|[A-Za-z]:[\\/]))/i;
const text=v=>typeof v==='string'&&v.trim().length>0&&v.length<=4000&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v)&&!privatePattern.test(v);
export const feedbackPath=v=>typeof v==='string'&&v.length<=500&&v.split('/').every(p=>/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(p)&&p!=='.'&&p!=='..');
const textList=v=>Array.isArray(v)&&v.length<=64&&v.every(text);
const exact=(v,required,optional=[])=>obj(v)&&required.every(k=>own(v,k))&&Object.keys(v).every(k=>required.includes(k)||optional.includes(k));
const executionFields=['id','kind','actor','stage','requestedModel','actualModel','modelSource','effort','actualEffort','status','startedAt','finishedAt','elapsedSeconds','tokens','cost'];

export function validateAiRun(run){
 const errors=[],fail=(label,msg)=>errors.push(label+': '+msg),check=(condition,label,msg)=>{if(!condition)fail(label,msg);};
 const result=()=>({valid:errors.length===0,errors});
 if(!exact(run,['schemaVersion','id','recordType','modelSelection','scope','execution','outcome','summary','limitations'],['modelDeclaration'])){
  fail('run','campos obligatorios ausentes o campos no permitidos');return result();
 }
 check(run.schemaVersion===aiFeedbackSchemaVersion,'run','schemaVersion debe ser 1');
 check(id(run.id),'run','id inválido');
 check(['firsthand','historical'].includes(run.recordType),'run','recordType desconocido');
 check(selections.includes(run.modelSelection),'run','modelSelection desconocido');
 check(outcomes.includes(run.outcome),'run','outcome desconocido');
 check(text(run.summary),'run','summary debe ser texto curado no vacío');
 const s=run.scope;
 if(!exact(s,['kind','id','tested','notTested']))fail('scope','campos obligatorios ausentes o campos no permitidos');
 else{
  check(scopes.includes(s.kind),'scope','kind desconocido');check(id(s.id),'scope','id inválido');
  check(textList(s.tested),'scope','tested debe ser lista explícita de pruebas reales');
  check(textList(s.notTested),'scope','notTested debe ser lista explícita de alcance no probado');
  if(run.outcome==='completed'&&Array.isArray(s.tested))check(s.tested.length>0,'scope','completed requiere alcance realmente comprobado');
 }
 const e=run.execution;
 if(!exact(e,executionFields,['notes']))fail('execution','campos obligatorios ausentes o campos no permitidos (null cuando no hay telemetría)');
 else{
  check(e.kind==='agent','execution','un informe IA requiere kind agent');
  check(e.id===run.id,'execution','id debe coincidir con run.id');
  for(const key of ['actor','stage'])check(text(e[key]),'execution',key+' no válido');
  for(const key of ['requestedModel','actualModel','modelSource','effort','actualEffort','notes'])check(e[key]==null||text(e[key]),'execution',key+' no válido');
  check(run.modelSelection==='explicit'?text(e.requestedModel):e.requestedModel===null,'execution','requestedModel debe contener el ID solicitado explícitamente o null sin override conocido');
  if(e.status==='rejected')check(run.outcome==='failed','execution','solicitud rechazada requiere outcome failed');
  if(e.status!=='confirmed'&&e.modelSource!=null)check(text(e.modelSource),'execution','fuente del modelo no verificado no válida');
  if(e.tokens!==null){
   if(!exact(e.tokens,['source'],Object.keys(tokenFields)))fail('execution','tokens contiene campos no permitidos o falta source');
   else check(e.tokens.source===null||text(e.tokens.source),'execution','tokens.source no válido');
  }
  if(e.cost!==null){
   if(!exact(e.cost,['kind','amount','currency','source']))fail('execution','cost requiere kind, amount, currency y source explícitos');
   else check(e.cost.source===null||text(e.cost.source),'execution','cost.source no válido');
  }
  const legacy=executionInventory({executions:[e]});
  for(const error of legacy.errors)fail('execution',error);
 }
 if(own(run,'modelDeclaration')){
  const m=run.modelDeclaration;
  if(!exact(m,['id','source'])||!text(m.id)||!text(m.source))fail('modelDeclaration','la identificación declarada requiere id y fuente no vacíos');
  else if(obj(e)&&e.actualModel!=null&&m.id!==e.actualModel)fail('modelDeclaration','no debe contradecir el modelo efectivo confirmado');
 }
 if(!Array.isArray(run.limitations)||run.limitations.length>64){fail('limitations','debe ser una lista explícita (puede estar vacía)');return result();}
 const ids=new Set();
 for(const [index,l] of run.limitations.entries()){
  const label='limitation '+(index+1);
  if(!exact(l,['id','origin','category','description','severity','priority','verification','status','evidence','nextAction'],['affected','workaround'])){fail(label,'campos obligatorios ausentes o campos no permitidos');continue;}
  check(id(l.id)&&!ids.has(l.id),label,'id inválido o duplicado');ids.add(l.id);
  check(limitationOrigins.includes(l.origin),label,'origin desconocido: motor no equivale a entorno/proveedor');
  check(limitationCategories.includes(l.category),label,'category desconocida');
  check(limitationSeverities.includes(l.severity),label,'severity desconocida');
  check(limitationPriorities.includes(l.priority),label,'priority desconocida');
  check(limitationVerifications.includes(l.verification),label,'verification desconocida');
  check(limitationStatuses.includes(l.status),label,'status desconocido');
  check(text(l.description),label,'description no válida');
  check(text(l.nextAction),label,'nextAction no válida');
  if(own(l,'affected'))check(textList(l.affected)&&l.affected.length>0,label,'affected debe listar rutas/API conocidas o quedar omitido');
  if(own(l,'workaround'))check(text(l.workaround),label,'workaround no válido');
  if(l.status==='workaround')check(text(l.workaround),label,'workaround describe una solución provisional, no una corrección');
  if(l.status==='resolved')check(l.verification==='observed',label,'resolved requiere una comprobación observada');
  if(!Array.isArray(l.evidence)||l.evidence.length>16){fail(label,'evidence debe ser una lista');continue;}
  for(const [j,ev] of l.evidence.entries()){
   const el=label+' evidence '+(j+1);
   if(!exact(ev,['description'],['path','command'])){fail(el,'campos obligatorios ausentes o campos no permitidos');continue;}
   check(text(ev.description),el,'description no válida');
   if(own(ev,'path'))check(feedbackPath(ev.path),el,'path debe ser una ruta relativa segura del proyecto');
   if(own(ev,'command'))check(text(ev.command),el,'command debe ser reproducible, curado y sin credenciales/rutas privadas');
  }
  if(l.verification==='observed')check(l.evidence.some(ev=>obj(ev)&&(feedbackPath(ev.path)||text(ev.command))),label,'una observación real requiere evidencia reproducible (archivo o comando)');
 }
 return result();
}


/** Safe entry point for parsed JSON (not a JS object with getters/proxies).
 * A malformed record is invalid even if canonical telemetry coercion throws. */
export function validateLocalAiRun(run){
 try{return validateAiRun(run);}
 catch{return {valid:false,errors:['run: estructura JSON no válida']};}
}
