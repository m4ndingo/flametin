/** Optional, provenance-aware execution telemetry. No inferred model, token
 * count, price, elapsed time or aggregate of parallel agents. */
const filled=v=>typeof v==='string'&&v.trim().length>0;
const safeId=v=>typeof v==='string'&&/^[a-z0-9_-]+$/.test(v);
const timeUTC=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|\+00:00)$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,19)===v.slice(0,19);
const maybeText=v=>v==null||filled(v);
const nonnegativeInt=v=>v==null||Number.isSafeInteger(v)&&v>=0;
export const tokenFields=Object.freeze({input:'Entrada',output:'Salida',reasoning:'Razonamiento',cached:'Caché',total:'Total informado'});
export const executionKinds=Object.freeze({agent:'Agente',render:'Render',other:'Otra etapa'});
export const confirmationLabels=Object.freeze({confirmed:'Confirmado', 'inherited-unverified':'Heredado · no verificado',rejected:'Solicitud rechazada'});
export function measuredSeconds(record){
 if(!timeUTC(record?.startedAt)||!timeUTC(record?.finishedAt))return null;
 const seconds=(Date.parse(record.finishedAt)-Date.parse(record.startedAt))/1000;
 return seconds>=0?seconds:null;
}
export function executionInventory(entry){
 const source=entry?.executions,errors=[],ids=new Set(),records=[];
 const fail=(label,message)=>errors.push(label+': '+message);
 if(source!=null&&!Array.isArray(source))fail('executions','debe ser una lista');
 for(const [index,r] of (Array.isArray(source)?source:[]).entries()){
  const label='execution '+(index+1);
  if(!r||typeof r!=='object'||Array.isArray(r)){fail(label,'registro inválido');continue;}
  if(!safeId(r.id)||ids.has(r.id))fail(label,'id inválido o duplicado');else ids.add(r.id);
  for(const field of ['stage','actor'])if(!filled(r[field]))fail(label,'falta '+field);
  const kind=r.kind??'agent';
  if(!Object.hasOwn(executionKinds,kind))fail(label,'kind desconocido');
  if(!Object.hasOwn(confirmationLabels,r.status))fail(label,'status desconocido');
  for(const field of ['requestedModel','actualModel','effort','actualEffort','modelSource','notes'])if(!maybeText(r[field]))fail(label,field+' no válido');
  if(kind==='agent'&&r.status==='confirmed'&&(!filled(r.actualModel)||!filled(r.modelSource)))fail(label,'modelo confirmado requiere actualModel y modelSource');
  if(r.status!=='confirmed'&&(r.actualModel!=null||r.actualEffort!=null))fail(label,'modelo/esfuerzo efectivo no puede afirmarse sin confirmación');
  if(kind==='render'&&(r.requestedModel!=null||r.actualModel!=null||r.effort!=null||r.actualEffort!=null))fail(label,'render debe registrar duración del motor, no modelo AI');
  const absent=r.startedAt==null&&r.finishedAt==null&&r.elapsedSeconds==null;
  const seconds=measuredSeconds(r);
  if(!absent&&(seconds===null||typeof r.elapsedSeconds!=='number'||!Number.isFinite(r.elapsedSeconds)||r.elapsedSeconds<0||Math.abs(r.elapsedSeconds-seconds)>.010000001))fail(label,'duración requiere inicio y fin UTC válidos y elapsedSeconds coincidente (±0,01 s)');
  const tokens=r.tokens;
  if(tokens!=null){
   if(typeof tokens!=='object'||Array.isArray(tokens)||!Object.keys(tokenFields).every(k=>nonnegativeInt(tokens[k]))||!maybeText(tokens.source))fail(label,'tokens inválidos: contadores enteros no negativos o null');
   else{
    const reported=Object.keys(tokenFields).some(k=>tokens[k]!=null);
    if(reported&&!filled(tokens.source))fail(label,'tokens informados requieren fuente');
    if(reported&&r.status==='rejected')fail(label,'solicitud rechazada no tiene consumo de agente ejecutado');
    if(reported&&kind==='render')fail(label,'tokens AI no aplican a un render');
   }
  }
  const cost=r.cost;
  if(cost!=null){
   if(typeof cost!=='object'||Array.isArray(cost)||!['no-paid-api','metered','unknown'].includes(cost.kind)||!maybeText(cost.source))fail(label,'cost inválido');
   else if(cost.kind==='metered'){
    if(typeof cost.amount!=='number'||!Number.isFinite(cost.amount)||cost.amount<0||typeof cost.currency!=='string'||!/^[A-Z]{3}$/.test(cost.currency)||!filled(cost.source))fail(label,'coste medido requiere importe no negativo, moneda ISO y fuente');
   }else if(cost.kind==='no-paid-api'){
    if(cost.amount!=null&&cost.amount!==0||cost.currency!=null&&!/^[A-Z]{3}$/.test(cost.currency)||!filled(cost.source))fail(label,'sin API de pago requiere fuente y ningún importe positivo');
   }else if(cost.amount!=null||cost.currency!=null)fail(label,'coste desconocido no puede incluir importe o moneda');
  }
  records.push({...r,kind,measuredSeconds:absent?null:seconds});
 }
 for(const [index,review] of (Array.isArray(entry?.reviews)?entry.reviews:[]).entries()){
  if(review?.executionIds==null)continue;
  const refs=review.executionIds,label='review '+(index+1);
  if(!Array.isArray(refs)||new Set(refs).size!==refs.length||!refs.every(id=>safeId(id)&&ids.has(id)))fail(label,'executionIds deben apuntar a registros distintos existentes del estudio');
 }
 return {present:source!=null,valid:errors.length===0,records:errors.length?[]:records,errors};
}
