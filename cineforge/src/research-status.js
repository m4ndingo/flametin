/** Public, data-only snapshot of the hourly research schedule. Status is a
 * published plan, not a live job monitor. Counts reflect this tab's manifest. */
import {researchEntries} from '../examples/research-catalog.js';
import {validResearchEntries,reviewState} from './research-validation.js';
const isoTime=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
const text=v=>typeof v==='string'&&v.trim().length>0&&v.length<=1000;
const count=v=>Number.isInteger(v)&&v>=0;
const kind=v=>['new-scene','refinement','retry','completed'].includes(v);
export function validateResearchStatus(value){
 if(!value||value.version!==1||value.timeZone!=='Europe/Madrid'||!Number.isInteger(value.target)||value.target<1||value.target>1000||typeof value.stopped!=='boolean'||!isoTime(value.updatedAt))return null;
 const last=value.lastCycle,next=value.nextCycle;
 if(last!==null&&(!last||!isoTime(last.scheduledTime)||!isoTime(last.completedTime)||Date.parse(last.completedTime)<Date.parse(last.scheduledTime)||Date.parse(value.updatedAt)<Date.parse(last.completedTime)||!text(last.outcome)||!kind(last.kind)))return null;
 if(next!==null&&(!next||!isoTime(next.scheduledTime)||!text(next.plannedAction)||!kind(next.kind)||last&&Date.parse(next.scheduledTime)<=Date.parse(last.scheduledTime)))return null;
 if(value.stopped&&next!==null)return null;
 if(!value.stopped&&next===null)return null;
 for(const k of ['manifestPublishedCount','manifestApprovedCount'])if(value[k]!=null&&!count(value[k]))return null;
 if(value.manifestPublishedCount!=null&&value.manifestApprovedCount!=null&&value.manifestApprovedCount>value.manifestPublishedCount)return null;
 return value;
}
export function localResearchCounts(entries=researchEntries){
 const valid=validResearchEntries(entries);
 return {published:valid.length,approved:valid.filter(e=>reviewState(e).approved).length};
}
const madridFormat=new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const madridCompletionFormat=new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const localTime=(iso,seconds=false)=>(seconds?madridCompletionFormat:madridFormat).format(new Date(iso))+' (Madrid)';
export function formatRemaining(ms){
 const sec=Math.max(0,Math.ceil(ms/1000)),h=Math.floor(sec/3600),m=Math.floor(sec/60)%60,s=sec%60;
 return (h?String(h).padStart(2,'0')+':':'')+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');
}
function kindLabel(kind){return kind==='new-scene'?'Nueva escena':kind==='refinement'?'Revisión de una escena existente':kind==='retry'?'Reintento de un ciclo':kind==='completed'?'Cierre del laboratorio':'Ciclo de investigación';}
export function researchScheduleView(snapshot,now=Date.now(),counts=localResearchCounts()){
 const valid=validateResearchStatus(snapshot),target=valid?.target||100;
 const countsText=counts.published+'/'+target+' publicados · '+counts.approved+'/'+target+' aprobados';
 if(counts.approved>=target)return {state:'complete',headline:'Objetivo alcanzado',countdown:'',countsText,nextText:'No hay más ciclos previstos.',lastText:'',updatedText:''};
 if(!valid)return {state:'unknown',headline:'Horario pendiente de actualización',countdown:'',countsText,nextText:'No se dispone de un calendario de ciclos publicado.',lastText:'',updatedText:''};
 const last=valid.lastCycle;
 const lastText=last?'Último ciclo previsto '+localTime(last.scheduledTime)+' · finalizado '+localTime(last.completedTime,true)+' · '+last.outcome:'Todavía no hay un ciclo completado publicado.';
 let updatedText='Estado actualizado '+localTime(valid.updatedAt,true)+'.';
 if((valid.manifestPublishedCount!=null&&valid.manifestPublishedCount!==counts.published)||(valid.manifestApprovedCount!=null&&valid.manifestApprovedCount!==counts.approved))updatedText+=' Hay una publicación distinta en esta pestaña; recarga para ver los últimos estudios.';
 if(valid.stopped)return {state:'stopped',headline:'Automatización detenida',countdown:'',countsText,nextText:'No hay más ciclos programados.',lastText,updatedText};
 const next=valid.nextCycle,remaining=Date.parse(next.scheduledTime)-now;
 const nextText='Previsto '+localTime(next.scheduledTime)+' · '+kindLabel(next.kind)+': '+next.plannedAction+'.';
 if(remaining<=0){
  // The published schedule is hourly. Keep a projected clock visible while
  // a result is overdue, without treating projected runs as confirmed jobs.
  const hour=3600000,due=Date.parse(next.scheduledTime);
  const projected=due+(Math.floor((now-due)/hour)+1)*hour;
  return {state:'pending',headline:'Próximo horario estimado en',countdown:formatRemaining(projected-now),countsText,nextText:'Estimación '+localTime(new Date(projected).toISOString())+' · Cadencia horaria; no es un ciclo confirmado.',lastText,updatedText:updatedText+' Sigue pendiente confirmar el ciclo previsto '+localTime(next.scheduledTime)+'. No se ha confirmado un nuevo resultado.'};
 }
 return {state:'scheduled',headline:'Próximo ciclo en',countdown:formatRemaining(remaining),countsText,nextText,lastText,updatedText};
}
/** A small clock and periodic fetch; a passed deadline is never proof a job
 * started or completed. No GPU work, credentials, or service endpoints. */
export function researchStatusUrl(moduleUrl=import.meta.url,now=Date.now()){
 const module=new URL(moduleUrl),release=/\/releases\/[A-Za-z0-9._-]+\/src\/research-status\.js$/.test(module.pathname);
 const url=new URL(release?'../../../research-status.json':'../research-status.json',module);
 url.searchParams.set('v',String(Math.floor(now/60000)));
 return url.href;
}
export function mountResearchStatus(prefix){
 if(typeof document==='undefined'||typeof document.visibilityState!=='string')return null;
 const get=part=>document.getElementById(prefix+'-'+part),root=get('box');
 if(!root)return null;
 const nodes=Object.fromEntries(['headline','countdown','counts','next','last','updated'].map(k=>[k,get(k)]));
 const counts=localResearchCounts();let snapshot=null,fetchFailed=false,busy=false,closed=false,firstFetch=true;
 function render(){
  const view=researchScheduleView(snapshot,Date.now(),counts);
  root.dataset.state=view.state;
  for(const [key,value] of [['headline',view.headline],['countdown',view.countdown],['counts',view.countsText],['next',view.nextText],['last',view.lastText],['updated',view.updatedText+(fetchFailed?' No se pudo actualizar el estado.':'')]]){
   const el=nodes[key];if(el&&el.textContent!==value)el.textContent=value;if(el)el.hidden=!value;
  }
 }
 async function refresh(){
  if(closed||busy||document.visibilityState==='hidden')return;
  busy=true;
  try{
   const response=await fetch(researchStatusUrl(),{cache:'no-store'});
   if(!response.ok)throw Error('HTTP '+response.status);
   const next=validateResearchStatus(await response.json());
   if(!next)throw Error('Invalid schedule');
   if(closed)return;if(!snapshot||Date.parse(next.updatedAt)>=Date.parse(snapshot.updatedAt))snapshot=next;fetchFailed=false;
  }catch{if(!closed)fetchFailed=true;}
  finally{busy=false;firstFetch=false;if(!closed)render();}
 }
 render();refresh();
 const timer=setInterval(()=>{if(!closed&&document.visibilityState!=='hidden'&&!firstFetch)render();},1000);
 const poll=setInterval(refresh,60000);
 timer?.unref?.();poll?.unref?.();
 const dispose=()=>{closed=true;clearInterval(timer);clearInterval(poll);};
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='hidden'){render();refresh();}});
 globalThis.window?.addEventListener?.('pagehide',dispose,{once:true});
 return {dispose,refresh};
}
