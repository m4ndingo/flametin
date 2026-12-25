import {researchEntries} from '../examples/research-catalog.js';
import {releasePageUrl,releaseAssetUrl} from './release.js';
import {createProjectCatalog,framingResolution} from './project-catalog.js';

import {validResearchEntry,validResearchEntries,reviewState,reviewAxes,axisKeys,proofPath,validExperiment,validExperiments,elementInventory,elementStatuses,validAdditionalView,validAdditionalViews,viewReferenceLabel} from './research-validation.js';
import {executionInventory,executionKinds,confirmationLabels,tokenFields} from './execution-records.js';
import {mountResearchStatus} from './research-status.js';
export {validResearchEntry,reviewState,reviewAxes} from './research-validation.js';

export function normalizeSearch(value){return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();}
export function filterStudies(entries,{search='',id='',sort='recent'}={}){
 const q=normalizeSearch(search),result=entries.filter(e=>(!id||e.id===id)&&(!q||normalizeSearch([e.id,e.title,e.prompt,e.backend,e.notes].join(' ')).includes(q)));
 return result.sort((a,b)=>sort==='title'?a.title.localeCompare(b.title,'es'):sort==='oldest'?String(a.date??'').localeCompare(String(b.date??'')):String(b.date??'').localeCompare(String(a.date??'')));
}
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
function image(entry,key,caption){
 const fig=el('figure'),a=el('a'),img=el('img');
 a.href=releaseAssetUrl(entry[key]);a.target='_blank';a.rel='noopener';a.title='Abrir imagen original';
 if(Number.isFinite(entry.width)&&entry.width>0&&Number.isFinite(entry.height)&&entry.height>0)a.style?.setProperty?.('--proof-aspect',String(entry.width/entry.height));
 img.src=releaseAssetUrl(entry[key]);img.alt=entry.title+' · '+caption;img.loading='lazy';img.decoding='async';
 img.addEventListener('error',()=>{a.removeAttribute('href');a.removeAttribute('target');img.replaceWith(el('span','missing','Imagen no disponible. No se puede verificar visualmente.'));});
 a.append(img);fig.append(a,el('figcaption','',caption));return fig;
}
// Future studies point to an on-demand module; this gallery never imports them.
export function studyLink(path,entry,catalog){
 if(!validResearchEntry(entry)||!['./index.html','./gpu.html'].includes(path))return null;
 const existing=catalog.find(entry.id),r=framingResolution(entry.width,entry.height);
 if(existing)return entry.time<=existing.duration?catalog.link(path,existing,entry.time,r):null;
 if(!entry.moduleName)return null;
 return releasePageUrl(path,{module:entry.moduleName,film:entry.id,t:String(entry.time),...(r?{w:String(r[0]),h:String(r[1])}:{})});
}
function associatedExecution(entry,review){
 const inventory=executionInventory(entry);
 if(!inventory.valid||!review?.executionIds?.length)return 'Ejecución de esta revisión: sin registro asociado.';
 const labels=review.executionIds.map(id=>inventory.records.find(r=>r.id===id)).filter(Boolean).map(r=>r.stage+' · '+r.actor);
 return 'Ejecución asociada: '+labels.join(' / ');
}
function qualityPanel(entry,assessment){
 const panel=el('section','research-quality');
 const statusLabel={unreviewed:'Sin evaluar',improving:'En mejora',approved:'Objetivo alcanzado'}[assessment.status];
 const heading=el('div','review-heading'),badge=el('span','review-badge '+assessment.status,statusLabel);
 heading.append(el('h3','','Evaluación visual'),badge);panel.append(heading);
 if(!assessment.latest){panel.append(el('p','research-meta','No hay una evaluación completa registrada. No se asigna ninguna puntuación.'));return panel;}
 const {baseline,latest,reviews,passed,restored,activeIndex}=assessment;
 if(restored)panel.append(el('p','review-badge improving','Versión restaurada · revisión '+(activeIndex+1)),el('p','research-meta',entry.activeReviewReason));
 panel.append(el('p','research-meta',passed+' de 6 criterios ≥ 7/10 · '+reviews.length+' '+(reviews.length===1?'evaluación':'evaluaciones')+' · juicio visual subjetivo, no medición física.'));
 const scores=el('div','review-score-grid');
 for(const k of axisKeys){
  const n=el('div','review-score'),meter=el('progress');meter.max=10;meter.value=latest.scores[k];meter.setAttribute('aria-label',reviewAxes[k]+': '+latest.scores[k]+' de 10');
  const current=el('strong','score-value '+(latest.scores[k]>=7?'pass':'pending'),latest.scores[k]+'/10');
  const delta=latest.scores[k]-baseline.scores[k];
  n.append(el('span','',reviewAxes[k]),current,meter);
  if(reviews.length>1)n.append(el('small','research-meta','Inicial '+baseline.scores[k]+'/10 · '+(delta>0?'+':'')+delta));
  scores.append(n);
 }
 panel.append(scores);
 const evidence=el('details');evidence.append(el('summary','','Observaciones de los seis criterios'));
 for(const k of axisKeys)evidence.append(el('p','',reviewAxes[k]+': '+latest.notes[k]));
 evidence.append(el('p','research-meta','Evaluador: '+latest.evaluator+' · '+latest.date),el('p','','Cambios: '+latest.change),el('p','research-meta',associatedExecution(entry,latest)));
 panel.append(evidence);
 if(reviews.length>1){
  const history=el('details');history.append(el('summary','','Historial de revisiones ('+reviews.length+' evaluaciones)'));
  const items=el('div','review-history');
  for(const [index,review] of reviews.entries()){
   const row=el('div','review-history-item');
   const shot=image({...entry,reviewImage:review.image},'reviewImage','Evaluación '+(index+1)+(index===activeIndex?' · activa':''));
   row.append(shot,el('p','',review.change),el('p','research-meta',axisKeys.map(k=>reviewAxes[k]+' '+review.scores[k]+'/10').join(' · ')),el('p','research-meta',review.evaluator+' · '+review.date),el('p','research-meta',associatedExecution(entry,review)));
   items.append(row);
  }
  history.append(items);panel.append(history);
 }
 return panel;
}
export function experimentLink(path,ex,entry){
 if(!validExperiment(ex,entry)||!['./index.html','./gpu.html'].includes(path))return null;
 const r=framingResolution(ex.width,ex.height);
 return releasePageUrl(path,{module:ex.moduleName,film:ex.filmId,t:String(ex.time),...(r?{w:String(r[0]),h:String(r[1])}:{})});
}
function experimentPanel(entry,ex){
 const panel=el('section','research-quality research-experiment'),heading=el('div','review-heading');
 heading.append(el('h3','','Experimento · '+ex.title),el('span','review-badge improving','No sustituye la versión activa'));
 panel.append(heading,el('p','research-meta','Propuesta separada · no cuenta como estudio nuevo ni cambia la evaluación oficial.'),el('p','',ex.description));
 const pair=el('div','research-pair');
 pair.append(image({...entry,officialImage:ex.officialImage??entry.engineImage},'officialImage','A · Versión oficial'),image({...ex},'engineImage','B · Experimento no publicado como versión activa'));
 panel.append(pair,el('p','research-meta','Comparación a '+ex.time.toFixed(2)+' s'+(ex.backend?' · '+ex.backend:'')+(ex.width&&ex.height?' · '+ex.width+' × '+ex.height:'')+(ex.samples?' · '+ex.samples+' spp':'')));
 const actions=el('div','research-actions');
 for(const [path,label] of [['./index.html','Probar experimento en 3D ↗'],['./gpu.html','Renderizar experimento con mi GPU ↗']]){
  const a=el('a','',label);a.href=experimentLink(path,ex,entry);actions.append(a);
 }
 for(const [path,label] of [[ex.officialRenderReport,'Datos técnicos A'],[ex.renderReport,'Datos técnicos B']])if(path){const a=el('a','',label);a.href=releaseAssetUrl(path);a.target='_blank';a.rel='noopener';actions.append(a);}
 panel.append(actions);return panel;
}
function elementCard(item){
 const details=el('details','research-element'),heading=el('summary','element-heading');
 const hasEvidence=!!(item.comparison||item.evidenceImage);
 const state=hasEvidence?elementStatuses[item.status]:'Pendiente de evidencia individual';
 heading.append(el('strong','',item.title),el('span','research-meta',item.type+' · '+item.count+' '+(item.count===1?'instancia':'instancias')),
  el('span','review-badge '+(item.status==='approved'?'approved':hasEvidence&&item.status==='reviewed'?'':'improving'),state));
 details.append(heading);
 const inner=el('div','element-inner');
 inner.append(el('p','research-meta','ID: '+item.id+(item.phase?' · Fase: '+item.phase:'')),
  el('p','','Generador: '+item.generator),el('p','',item.notes));
 if(item.diagnostic)inner.append(el('p','','Diagnóstico: '+item.diagnostic));
 if(Number.isInteger(item.score))inner.append(el('p','element-score','Realismo individual · '+item.score+'/10 (juicio visual subjetivo)'));
 if(item.instanceIds?.length){const list=el('details','element-instance-list');list.append(el('summary','','IDs de las '+item.instanceIds.length+' instancias'),el('p','element-ids',item.instanceIds.join(' · ')));inner.append(list);}
 if(item.comparison){
  const pair=el('div','research-pair');
  pair.append(image({...item,...item.comparison},'beforeImage','Antes · captura individual'),image({...item,...item.comparison},'afterImage','Después · captura individual'));
  inner.append(pair,el('p','research-meta',(Number.isFinite(item.comparison.time)?item.comparison.time.toFixed(2)+' s · ':'')+item.comparison.notes));
 }
 if(item.evidenceImage){
  const pair=el('div','research-pair'+(item.referenceImage?'':' element-single'));
  pair.append(image(item,'evidenceImage','Captura individual del motor'));
  if(item.referenceImage)pair.append(image(item,'referenceImage','Referencia individual independiente'));
  inner.append(pair);
 }
 if(!hasEvidence)inner.append(el('p','research-meta','Sin captura individual registrada. El estado del conjunto no demuestra el realismo de este elemento.'));
 if(item.diagnosticReport){const a=el('a','element-report','Ver diagnóstico técnico ↗');a.href=releaseAssetUrl(item.diagnosticReport);a.target='_blank';a.rel='noopener';inner.append(a);}
 if(item.children?.length){
  const childList=el('div','element-children');childList.append(...item.children.map(elementCard));inner.append(el('p','research-meta','Partes / elementos hijos ('+item.children.length+')'),childList);
 }
 details.append(inner);return details;
}
export function elementPanel(entry){
 const inventory=elementInventory(entry);
 if(!inventory.present)return null;
 const panel=el('section','research-quality research-elements'),heading=el('div','review-heading');
 heading.append(el('h3','','Despiece y realismo por elemento'),el('span','review-badge','Separado de la escena'));
 panel.append(heading);
 if(!inventory.valid){panel.append(el('p','research-meta','Inventario no válido. No se asigna ninguna puntuación individual.'));return panel;}
 panel.append(el('p','research-meta',inventory.flat.length+' elementos / grupos · '+inventory.reviewed+' con revisión y evidencia · '+inventory.pending+' pendientes · '+inventory.approved+' aprobados.'));
 panel.append(el('p','research-meta','Las cantidades corresponden a cada elemento o grupo, no se suman entre niveles. La evidencia de un grupo no aprueba automáticamente sus componentes.'));
 const list=el('div','element-list');list.append(...inventory.elements.map(elementCard));panel.append(list);
 return panel;
}
function executionRecordCard(record){
 const panel=el('section','execution-record'),header=el('div','review-heading');
 header.append(el('strong','',record.stage+' · '+record.actor),el('span','review-badge '+(record.status==='confirmed'?'approved':'improving'),confirmationLabels[record.status]));
 panel.append(header,el('p','research-meta',executionKinds[record.kind]+' · ID: '+record.id));
 if(record.kind==='agent'){
  panel.append(el('p','','Modelo solicitado: '+(record.requestedModel??'sin registro')),
   el('p','','Modelo efectivo: '+(record.status==='confirmed'&&record.actualModel?record.actualModel:'no confirmado')),
   el('p','','Esfuerzo solicitado: '+(record.effort??'sin registro')+' · Esfuerzo efectivo: '+(record.status==='confirmed'&&record.actualEffort?record.actualEffort:'no confirmado')));
  if(record.modelSource)panel.append(el('p','research-meta','Fuente de la confirmación: '+record.modelSource));
 }else if(record.kind==='render')panel.append(el('p','research-meta','Tiempo del motor de render; modelo de IA y esfuerzo no aplican.'));
 else if(record.actualModel||record.requestedModel)panel.append(el('p','','Modelo solicitado: '+(record.requestedModel??'sin registro')+' · Efectivo: '+(record.actualModel??'no confirmado')));
 if(record.measuredSeconds===null)panel.append(el('p','execution-duration','Duración: sin registro medido.'));
 else panel.append(el('p','execution-duration','Duración: '+record.measuredSeconds.toLocaleString('es-ES',{maximumFractionDigits:3})+' s'),
  el('p','research-meta','Inicio UTC: '+record.startedAt+' · Fin UTC: '+record.finishedAt));
 if(record.kind==='render')panel.append(el('p','research-meta','Tokens IA: no aplican al render.'));
 else{
  const tokens=record.tokens,known=tokens&&Object.keys(tokenFields).some(key=>tokens[key]!=null);
  if(!known)panel.append(el('p','research-meta','Tokens: sin telemetría disponible.'));
  else{
   const counts=el('div','execution-token-grid');
   for(const [key,label] of Object.entries(tokenFields))counts.append(el('p','',label+': '+(tokens[key]==null?'sin registro':tokens[key].toLocaleString('es-ES'))));
   panel.append(counts,el('p','research-meta','Fuente de tokens: '+tokens.source+'. No se suman caché ni razonamiento al total informado.'));
  }
 }
 const cost=record.cost;
 if(cost?.kind==='metered')panel.append(el('p','','Coste medido: '+cost.amount.toLocaleString('es-ES',{maximumFractionDigits:6})+' '+cost.currency),el('p','research-meta','Fuente de coste: '+cost.source));
 else if(cost?.kind==='no-paid-api')panel.append(el('p','research-meta','Sin cargo de API de pago registrado; no equivale a coste total cero. Fuente: '+cost.source));
 else panel.append(el('p','research-meta','Coste monetario: sin registro (desconocido).'));
 if(record.notes)panel.append(el('p','research-meta',record.notes));
 return panel;
}
export function executionPanel(entry){
 const inventory=executionInventory(entry),details=el('details','research-quality research-execution');
 details.append(el('summary','','Registro de ejecución · '+(inventory.valid?(inventory.records.length?inventory.records.length+' '+(inventory.records.length===1?'registro':'registros'):'Sin registro'):'Registro no válido')));
 if(!inventory.valid){details.append(el('p','research-meta','Metadatos no válidos; no se afirma modelo, duración, tokens ni coste.'));return details;}
 if(!inventory.records.length){details.append(el('p','research-meta','No hay telemetría histórica registrada de modelo, esfuerzo, tiempos de agentes ni consumo. No se estiman valores.'));return details;}
 details.append(el('p','research-meta','Duraciones por registro, medidas entre las marcas UTC. Los agentes pueden trabajar en paralelo: no se suman como duración de la escena. El tiempo de render se identifica por separado.'));
 for(const record of inventory.records){const box=executionRecordCard(record);box.id='execution-'+entry.id+'-'+record.id;details.append(box);}
 return details;
}
export function studySummary(entry){
 const assessment=reviewState(entry),scores=assessment.active?.scores;
 if(!scores)return {assessment,total:null,priority:'Evaluación pendiente'};
 const total=axisKeys.reduce((n,k)=>n+scores[k],0),min=Math.min(...axisKeys.map(k=>scores[k]));
 const weak=axisKeys.filter(k=>scores[k]===min).map(k=>reviewAxes[k]);
 const priority=min<7?'Prioridad visual: '+weak.slice(0,2).join(' y ')+(weak.length>2?' +'+(weak.length-2):'')+' ('+min+'/10)':assessment.approved?'Objetivo alcanzado':'Pendiente de aprobación';
 return {assessment,total,priority};
}
export function executiveSummary(entries){
 const summaries=validResearchEntries(entries).map(studySummary),scored=summaries.filter(s=>s.total!==null);
 return {published:summaries.length,approved:summaries.filter(s=>s.assessment.approved).length,reviewed:scored.length,
  average:scored.length?scored.reduce((sum,s)=>sum+s.total,0)/scored.length:null};
}
export function additionalViewLink(path,view,entry,catalog){
 if(!validResearchEntry(entry)||!validAdditionalView(view,entry)||!['./index.html','./gpu.html'].includes(path))return null;
 const filmId=view.filmId??entry.id,moduleName=view.moduleName??entry.moduleName;
 const existing=catalog.find(filmId);
 if(existing&&view.time>existing.duration)return null;
 if(!existing&&!moduleName)return null;
 const query={film:filmId,t:String(view.time),w:String(view.width),h:String(view.height)};if(moduleName)query.module=moduleName;
 return releasePageUrl(path,query);
}
export function additionalViewsPanel(entry,catalog){
 const views=validAdditionalViews(entry);if(!views.length)return null;
 const panel=el('section','research-quality research-additional-views'),heading=el('div','review-heading');
 heading.append(el('h3','','Otros encuadres ('+views.length+')'),el('span','review-badge','Mismo estudio'));
 panel.append(heading,el('p','research-meta','Pares de encuadres para comparar el motor con la referencia; no certifican una reproducción exacta de la foto ni cuentan como nuevos estudios.'));
 for(const view of views){
  const block=el('section','research-view'),pair=el('div','research-pair'),actions=el('div','research-actions');
  block.append(el('h4','',view.title));
  pair.append(image(view,'engineImage','Render procedural'),image(view,'referenceImage',viewReferenceLabel(view,entry)));block.append(pair);
  block.append(el('p','research-meta',view.time.toFixed(2)+' s · '+view.width+' × '+view.height));
  for(const [path,label] of [['./index.html','Ver este encuadre en 3D ↗'],['./gpu.html','Renderizar este encuadre con mi GPU ↗']]){
   const href=additionalViewLink(path,view,entry,catalog);if(href){const a=el('a','',label);a.href=href;actions.append(a);}
  }
  const report=el('a','','Datos técnicos ↗');report.href=releaseAssetUrl(view.renderReport);report.target='_blank';report.rel='noopener';actions.append(report);
  block.append(actions);panel.append(block);
 }
 return panel;
}
export function analysisReportPanel(entry){
 const safe=(path,ext)=>typeof path==='string'&&new RegExp('^\\./proof/research/[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*\\.'+ext+'$').test(path);
 const reports=(Array.isArray(entry.analysisReports)?entry.analysisReports:[]).filter(r=>r&&typeof r.title==='string'&&typeof r.summary==='string'&&safe(r.comparison,'(?:jpg|png|webp)')&&safe(r.metrics,'json')&&(!r.page||safe(r.page,'html')));
 if(!reports.length)return null;
 const panel=el('details','research-quality');panel.append(el('summary','','Análisis y pruebas comparativas · '+reports.length+' pruebas'),el('p','research-meta','P = raster real; R = render físico real; F = referencia visual. Las regiones son aproximadas y no implican registro píxel a píxel. Las pruebas de reconstrucción comparan únicamente salidas de R.'));
 for(const r of reports){const card=el('section','execution-record');card.append(el('h3','',r.title),el('p','',r.summary));
  const links=el('div','research-actions');for(const [url,label] of [[r.comparison,r.kind==='reconstruction'?'Ver comparación de reconstrucción ↗':r.kind==='diagnostic'?'Ver atlas de diagnóstico ↗':'Ver comparativa P/R/F ↗'],[r.metrics,'Métricas y recomendaciones ↗'],[r.page,'Abrir estudio POC ↗']])if(url){const a=el('a','',label);a.href=releaseAssetUrl(url);a.target='_blank';a.rel='noopener';links.append(a);}
  card.append(links);panel.append(card);}
 return panel;
}
function studyDetails(entry,assessment,catalog){
 const body=el('div','research-study-body'),changed=assessment.baseline&&proofPath(assessment.baseline.image)!==proofPath(entry.engineImage);
 const pair=el('div','research-pair'+(changed?' research-triptych':''));
 if(changed)pair.append(image(entry,'baselineImage','01 · Render inicial'));
 pair.append(image(entry,'engineImage',changed?(assessment.restored?'02 · Render restaurado':'02 · Render revisado'):assessment.restored?'01 · Render inicial restaurado':assessment.latest?'01 · Render inicial / actual':'01 · Render real del motor'),image(entry,'referenceImage',(changed?'03':'02')+' · '+viewReferenceLabel(entry)));body.append(pair);
 body.append(el('p','research-meta',entry.backend+' · '+entry.time.toFixed(2)+' s · '+entry.width+' × '+entry.height+(entry.samples===null?' · spp no aplicables':' · '+entry.samples+' spp')+(entry.duration&&entry.fps?' · película '+entry.duration+' s / '+entry.fps+' FPS':'')));
 const views=additionalViewsPanel(entry,catalog);if(views)body.append(views);
 body.append(qualityPanel(entry,assessment),executionPanel(entry));
 const analysis=analysisReportPanel(entry);if(analysis)body.append(analysis);
 const elements=elementPanel(entry);if(elements)body.append(elements);
 for(const ex of validExperiments(entry))body.append(experimentPanel(entry,ex));
 const details=el('details');details.append(el('summary','','Prompt y observaciones'),el('p','',entry.prompt));if(entry.notes)details.append(el('p','',String(entry.notes)));body.append(details);
 return body;
}
export function compactStudyCard(entry,catalog,{open=false}={}){
 const n=el('article','research-card');n.id='study-'+entry.id;
 const {assessment,total,priority}=studySummary(entry),head=el('div','research-card-head');
 const thumbs=el('div','research-thumbs');
 for(const [key,label] of [['engineImage','Motor'],['referenceImage',viewReferenceLabel(entry,null,{short:true})]]){
  const thumb=image(entry,key,label);thumb.className='research-thumb';thumbs.append(thumb);
 }
 head.append(thumbs);
 const info=el('div','research-card-info'),title=el('h2','',entry.title),badgeRow=el('div','research-card-badges');
 const stateLabel={unreviewed:'Sin evaluar',improving:'En mejora',approved:'Aprobado'}[assessment.status];
 badgeRow.append(el('strong','research-card-score'+(total===null?' unscored':''),total===null?'Sin nota':total+'/60'),el('span','review-badge '+assessment.status,stateLabel));
 if(assessment.restored)badgeRow.append(el('span','review-badge','Restaurada'));
 info.append(title,badgeRow,el('p','research-card-priority',priority),el('p','research-meta',assessment.latest?(assessment.reviews.length+' rev. · '+assessment.passed+'/6 criterios ≥7'):'Sin evaluación registrada'));
 head.append(info);n.append(head);
 const actions=el('div','research-actions research-card-actions');
 for(const [path,label] of [['./index.html','Abrir en 3D ↗'],['./gpu.html','Mi GPU ↗']]){
  const href=studyLink(path,entry,catalog);if(href){const a=el('a','',label);a.href=href;actions.append(a);}
 }
 if(!actions.childElementCount)actions.append(el('p','research-meta','Proyecto todavía no disponible en el reproductor.'));
 n.append(actions);
 const details=el('details','research-study-details'),summary=el('summary','','Ampliar estudio');
 details.setAttribute('name','cineforge-study');details.append(summary);let built=false;
 function fill(){if(details.open&&!built){built=true;details.append(studyDetails(entry,assessment,catalog));}summary.textContent=details.open?'Cerrar estudio':'Ampliar estudio';}
 details.addEventListener('toggle',fill);details.open=!!open;fill();n.append(details);return n;
}
export function paginateStudies(entries,page=1,size=12){
 const pages=Math.max(1,Math.ceil(entries.length/size)),current=Math.min(pages,Math.max(1,Math.floor(Number(page)||1)));
 return {page:current,pages,items:entries.slice((current-1)*size,current*size)};
}
export function initializeResearch(){
 const $=id=>document.getElementById(id),catalog=createProjectCatalog();
 const entries=validResearchEntries(researchEntries);
 const overview=executiveSummary(entries),total=overview.published;let id=new URLSearchParams(location.search).get('film')||'',page=1;
 $('research-count').textContent=total+' / 100';$('research-progress').value=Math.min(total,100);
 const approved=overview.approved;
 $('research-approved-count').textContent=approved+' / 100';$('research-approved-progress').value=Math.min(approved,100);
 $('research-average-score').textContent=(overview.average===null?'—':overview.average.toLocaleString('es-ES',{maximumFractionDigits:1}))+' / 60';
 $('research-average-note').textContent=overview.reviewed+' de '+total+' estudios evaluados';
 function render(){
  const search=$('research-search').value;
  const result=filterStudies(entries,{search,sort:$('research-sort').value});
  const selected=result.find(e=>e.id===id);
  if(selected&&!search){result.splice(result.indexOf(selected),1);result.unshift(selected);}
  const view=paginateStudies(result,page);page=view.page;
  $('research-pagination').hidden=view.pages<=1;$('research-previous').disabled=page===1;$('research-next').disabled=page===view.pages;
  $('research-page-count').textContent='Página '+page+' de '+view.pages+' · '+result.length+' estudios';
  $('research-grid').replaceChildren(...view.items.map(e=>{const n=compactStudyCard(e,catalog,{open:e.id===id&&!search});if(e.id===id){n.className+=' research-selected';n.setAttribute('aria-current','true');n.prepend(el('p','research-selected-label','PROYECTO SELECCIONADO'));}return n;}));
  $('research-clear').hidden=!id&&!search;
  const summary=result.length?result.length+' estudio'+(result.length===1?' disponible':'s disponibles')+(result.length!==total?' de '+total:'')+'.':total?'No hay estudios que coincidan.':'Todavía no hay comparaciones registradas. Aquí solo aparecerán pares de renders del motor y referencias visuales.';
  $('research-status').textContent=summary+(selected?(!search?(view.pages>1?' Mostrando todos los estudios por páginas; ':' Mostrando todos los estudios; '):' ')+selected.title+' destacado.':id&&!search?' El proyecto solicitado aún no tiene un estudio registrado. Se muestran los demás.':'');
 }
 $('research-search').addEventListener('input',()=>{id='';page=1;render();});
 $('research-sort').addEventListener('change',()=>{page=1;render();});
 $('research-clear').addEventListener('click',()=>{id='';page=1;$('research-search').value='';history.replaceState(null,'',location.pathname);render();});
 const go=delta=>{page+=delta;render();$('research-grid').scrollIntoView?.({block:'start'});};
 $('research-previous').addEventListener('click',()=>go(-1));$('research-next').addEventListener('click',()=>go(1));
 render();mountResearchStatus('research-cycle');
}
if(typeof document!=='undefined')initializeResearch();
