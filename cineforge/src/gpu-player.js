import {denyVertexColorOffline} from './vertex-color-entry.js';
import {finiteDryAdvertised,assertFiniteDryFilmFrame} from './finite-dry-route.js';
import {rectLightAdvertised,assertRectLightFilmFrame,assertRectLightParameters,assertRectLightAdjustment,denyRectLightPreview,denyRectLightOffline,RECT_PREVIEW_UNAVAILABLE,RECT_OFFLINE_UNAVAILABLE} from './rect-light-entry.js';
import {hasRectLightDescriptor} from './rect-light-route.js';
import { createProjectCatalog, normalizeProjectTime, normalizeProjectResolution } from './project-catalog.js';
import {releasePageUrl} from './release.js';
import {researchProjectContext} from './research-validation.js';
import { attachABWipe, attachPreviewRenderWipe, attachPhysicalCompareWipe } from './ab-wipe.js';
import { saveLatestRender } from './local-renders.js';
import { createFramePreparation } from './frame-preparation.js';
import { createTripleAnalysisPanel, tripleReference } from './triple-analysis-panel.js';
import { createDiagnosticPanel } from './diagnostic-panel.js';
import { createParameterPanel } from './parameter-panel.js';
import { applyProjectParameters, parameterizedFilm, effectiveParameterValues, parameterSettingsKey, parameterMaterialKey, validateProjectParameters, loadParameterDraft, loadProjectParameters, saveParameterDraft } from './project-parameters.js';

const $=id=>document.getElementById(id);
const canvas=$('gpu-canvas');
const params=new URLSearchParams(location.search);
const catalog=createProjectCatalog();
const initialRect=(()=>{try{return rectLightAdvertised(catalog.describeQuery(params).film);}catch{return false;}})();
const explicitPreview=!initialRect&&(params.get('ui')==='0'||params.get('play')==='1'||params.get('preview')==='raster');
const hasInspectionQuery=q=>q.has('inspection')||q.has('guidedInspection')||q.getAll('view').includes('free');
// An explicitly requested legacy capture retains its initial preview contract.
// Ordinary entry resolves neither graphics module until the user asks for it.
const legacyPreviewModule=explicitPreview?await import('./live-preview.js'):null;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const finite=(v,f=0)=>Number.isFinite(Number(v))?Number(v):f;
const films=catalog.films;
const apiPresent=!!globalThis.navigator?.gpu;
const state={
  renderer:null,film:null,rectInspectionBlocked:false,time:2.8,width:1280,height:720,resolutionMode:null,target:32,
  samples:0,outputSamples:0,lastOutputAt:0,prepared:false,prepMs:0,computeMs:0,initMs:0,initKind:null,sampleMs:0,verificationMs:0,presentationMs:0,firstSampleMs:null,firstVisibleMs:null,actualWidth:null,actualHeight:null,frameTriangleCount:null,metricTask:null,taskStartMs:null,taskElapsedMs:0,mobileModeRequested:'auto',mobileModeActual:null,retryCount:0,retryMs:0,presentations:0,batchSize:0,sampleEstimateMs:0,
  info:null,adapterInfo:null,software:false,mode:'idle',ready:false,
  frameKey:null,frameTime:null,frameParameterMode:'A',hasFrame:false,autoScrub:false,error:null,parameters:null,previewMode:explicitPreview?'raster':'off',previewVisible:null,previewFailed:false,heldVisible:false,awaitingFirst:false,frameVerification:null,framePreparation:null,readbackVisible:false,compareActive:false,physicalCompareActive:false,diagnosticVisible:false,diagnosticStale:false
};
let persistedProjectId=null, parameterPanel=null, compareWipe=null, livePreview=null, pendingPreview=false,loadingProject=false,selectionEpoch=0;
let previewBuildRAF=null,previewBuildEpoch=0,previewBuildController=null,queryPending=null,modulePrepMs=0,moduleLoadedAt=0;
let projectLoadPromise=null,framePreparation=null,workerCompatibilitySelection=false,selectionWarning=null;
let packRetrySelection=null,packedFrame=null;
// Opt-in cold ordinary still only. Keep the two exact shipped modules;
// a local draft is eligible ONLY on a direct, exact persisted registration
// link. Never infer eligibility from newest-local fallback, arbitrary runtime
// registration, module-only/old/mismatched URL or the project dropdown.
const ordinaryPackModules=new Map([['transfer',''],['arcus','research-arcus-active.js']]);
const packSelectionId=()=>({id:state.film?.id,moduleName:catalog.moduleFor(state.film?.id)});
const packSelected=candidate=>candidate?.id===state.film?.id&&candidate?.moduleName===catalog.moduleFor(state.film?.id);
const ordinaryPackSelection=()=>{
 const {id,moduleName}=packSelectionId();
 if(catalog.isLocal(id))return !!moduleName&&catalog.localProject(id)?.moduleName===moduleName&&params.getAll('film').length===1&&params.get('film')===id&&params.getAll('module').length===1&&params.get('module')===moduleName;
 return ordinaryPackModules.has(id)&&ordinaryPackModules.get(id)===moduleName;
};
const protectedPackFilm=f=>rectLightAdvertised(f)||finiteDryAdvertised(f)||f?.hasVolumetricFog===true||f?.hasSpotLight===true;
const workerPackScope=()=>params.getAll('rpack').length===1&&params.get('rpack')==='worker'&&workerEligible()&&!queryPending&&!selectionWarning&&ordinaryPackSelection()&&!hasInspectionQuery(params)&&state.previewMode==='off'&&!state.previewVisible&&!state.previewFailed&&!state.compareActive&&!state.physicalCompareActive&&!state.diagnosticVisible&&!protectedPackFilm(state.film);
const markPackRetry=()=>{packRetrySelection=packSelectionId();};
const clearPackRetry=()=>{packRetrySelection=null;};
const gpuDefaultTime=f=>f.id==='alta'?2.8:f.duration/3;
const implicitLocalPending=()=>queryPending&&!queryPending.query.has('film')&&!queryPending.query.has('module')&&catalog.isLocal(queryPending.descriptor.film.id);
const workerEligible=()=>!rectLightAdvertised(state.film)&&params.get('worker')!=='off'&&!explicitPreview&&(!queryPending||implicitLocalPending())&&!workerCompatibilitySelection&&typeof globalThis.Worker==='function'&&typeof catalog.moduleFor(state.film?.id)==='string';
function pendingQuery(){
 if(!queryPending)return null;
 const {query,descriptor}=queryPending,q=new URLSearchParams(query);
 const untouchedDefault=implicitLocalPending()&&!q.has('t')&&state.time===descriptor.time;
 if(!untouchedDefault&&(!descriptor.unresolved||state.time!==descriptor.time))q.set('t',String(state.time));
 return q;
}
function currentFramePreparation(){
 const f=framePreparation;
 return f&&f.id===state.film?.id&&f.moduleName===catalog.moduleFor(f.id)&&f.loaded&&!f.client.closed?f:null;
}
function releaseFramePreparation(){
 const old=framePreparation;framePreparation=null;
 try{old?.client.dispose();}catch{}
}
const cancelled=()=>new DOMException('Cancelado','AbortError');
const rectNotice=()=>RECT_PREVIEW_UNAVAILABLE+(params.getAll('rpack').includes('worker')?' Worker R no disponible; la ruta rectangular usa preparación local completa.':'')+(state.rectInspectionBlocked?' Inspección no admitida. Selecciona de nuevo el proyecto para restaurar el plano original.':'');
function rejectRectAlternative(message=RECT_PREVIEW_UNAVAILABLE){
 if(!rectLightAdvertised(state.film))return false;
 $('gpu-live-status').textContent=rectNotice();announce(message,'error');return true;
}
function enterRectStill(){
 if(!rectLightAdvertised(state.film))return;
 state.autoScrub=false;state.previewMode='off';state.previewFailed=false;pendingPreview=false;pendingScrub=false;
 invalidatePreviewBuild();releaseFramePreparation();livePreview?.setMode('off');livePreview?.suspend({releasePhysical:true,releaseRaster:true});
 stopCompare();stopPhysicalCompare();hideLivePreview();$('gpu-live-toggle').checked=false;
 $('gpu-empty').querySelector('strong').textContent='RectLight R · fotograma experimental';
 $('gpu-empty').querySelector('p').textContent=rectNotice();$('gpu-live-status').textContent=rectNotice();
}
function markRectStale(message){
 state.autoScrub=false;clearTimeout(debounce);pendingScrub=false;pendingPreview=false;
 invalidatePB();state.prepared=false;state.frameKey=null;state.mode=operation?state.mode:'idle';
 if(operation){operation.abort();state.renderer?.cancelFinitePreparation?.();}
 if(state.hasFrame)updatePhysicalBadge();
 if(state.heldVisible){$('gpu-live-label').hidden=false;$('gpu-live-label').textContent='VISTA ANTERIOR · RECTÁNGULO R CAMBIADO';}
 $('gpu-live-status').textContent=rectNotice();refreshControls();refreshMetrics();
 announce(message+' Pulsa Iniciar para el nuevo fotograma.');
}

async function rendererModule(signal){
 if(signal?.aborted)throw cancelled();
 const result=await import('./webgpu-renderer.js');
 if(signal?.aborted)throw cancelled();
 return result;
}
function makeLivePreview(module){
 const result=module.createLivePreview({rasterCanvas:$('gpu-live-canvas'),physicalCanvas:$('gpu-live-physical-canvas'),onStatus:previewStatus});
 result.setMode(state.previewMode);return result;
}
async function workerRawFrame(preparation,time,signal){
 if(signal?.aborted||preparation!==currentFramePreparation())throw cancelled();
 preparation.packConsumed=true;
 if(preparation.raw&&preparation.time===time){
  const loadWallMs=preparation.loadWallMs;preparation.loadWallMs=null;
  return {raw:preparation.raw,preparation:{source:'worker',cached:loadWallMs===null,wallMs:loadWallMs??0,timings:preparation.timings}};
 }
 const start=localTime();perfMark('worker-frame-start');
 try{
  const result=await preparation.client.frame(time,{signal});
  if(signal?.aborted||preparation!==currentFramePreparation())throw cancelled();
  if(result.time!==time||!Array.isArray(result.raw?.objects))throw Error('El Worker devolvió otro fotograma.');
  preparation.raw=result.raw;preparation.time=result.time;preparation.timings=result.timings;
  perfMark('worker-frame-end');
  return {raw:result.raw,preparation:{source:'worker',cached:false,wallMs:localTime()-start,timings:result.timings}};
 }catch(error){perfMark(error?.name==='AbortError'?'worker-frame-cancelled':'worker-frame-error');throw error;}
}
function invalidatePreviewBuild({forgetIntent=true,preserveRasterInitialization=false}={}){
 ++previewBuildEpoch;
 previewBuildController?.abort();previewBuildController=null;
 if(previewBuildRAF!==null){cancelAnimationFrame(previewBuildRAF);previewBuildRAF=null;}
 if(forgetIntent)livePreview?.invalidateIntent?.(preserveRasterInitialization?{preserveRasterInitialization:true,projectKey:state.film?.id}:undefined);
}
const syncSelection=()=>typeof state.film?.frame==='function'&&!queryPending;
const loadedSelection=()=>workerEligible()?!!currentFramePreparation():syncSelection();
// Loading is demand-driven. Public implicit newest-local resolution retains
// the existing fallback-to-previous-valid-module semantics and its cursor.
function loadSelectedThen(action,{measure=false,requireSync=false,packCold=false}={}){
 if(!packCold)clearPackRetry();
 if(requireSync?syncSelection():loadedSelection())return action();
 packCold=packCold&&workerPackScope()&&!requireSync;
 if(loadingProject||operation||!state.film)return false;
 const epoch=++selectionEpoch,id=state.film.id,pending=pendingQuery(),implicit=!!implicitLocalPending(),time=state.time;
 const useWorker=!requireSync&&workerEligible();
 if(pending&&!implicit)workerCompatibilitySelection=true;
 if(requireSync){invalidatePreviewBuild();releaseFramePreparation();}
 loadingProject=true;refreshControls();announce('Cargando geometría procedural de '+state.film.title+(useWorker?' en segundo plano…':'…'));
 $('gpu-live-status').textContent=useWorker?'Preparando la escena en un Worker; puedes cancelar o elegir otro proyecto.':'Cargando módulo del proyecto en el hilo local de compatibilidad; puedes cancelar antes de calcular.';
 const start=localTime();
 projectLoadPromise=(async()=>{
  try{
   await nextPaint();if(epoch!==selectionEpoch)return false;
   const before=localTime();perfMark('module-load-start');
   let selected,film;
   if(useWorker){
    releaseFramePreparation();
    const client=createFramePreparation();if(!client)throw Error('Worker no disponible para preparar esta escena.');
    const moduleName=catalog.moduleFor(id),q=pending??new URLSearchParams({film:id,t:String(time)});
    if(!pending&&moduleName)q.set('module',moduleName);
    const owner=framePreparation={client,id,moduleName,loaded:false,raw:null,time:null,timings:null,loadWallMs:null,packCold,packConsumed:false};
    perfMark('worker-load-start');
    selected=await client.load(q,{defaultTime:'gpu',prepareFrame:!packCold});
    perfMark('worker-load-end');
    if(epoch!==selectionEpoch||framePreparation!==owner)return false;
    if(rectLightAdvertised(selected.film))throw Error('RectLight R: Worker no admitido');
    // A cold registered local is initially only catalogue metadata. If the
    // actual loaded Film advertises a protected route, reject here rather
    // than silently switch the explicit experimental request to raw packing.
    if(packCold&&protectedPackFilm(selected.film))throw Error('Worker R: el proyecto anuncia una ruta física no admitida. Abre el enlace normal sin rpack=worker.');
    const known=catalog.project(selected.film?.id),knownSource=catalog.moduleFor(known?.id);
    const expectedTime=known?normalizeProjectTime(q.get('t'),known,catalog.localProject(known.id)?.time??gpuDefaultTime(known)):null;
    // A public broken implicit latest-local may resolve to an earlier local or
    // the built-in default. No arbitrary module/ID/time becomes a selection.
    if(!known||typeof knownSource!=='string'||selected.moduleName!==knownSource||selected.film.duration!==known.duration||selected.film.fps!==known.fps||selected.time!==expectedTime||(packCold?selected.raw!==undefined:!Array.isArray(selected.raw?.objects))||(implicit&&selected.film.id!==id&&(!selected.warning||!catalog.isLocal(known.id)&&known.id!==catalog.films[0]?.id))||(!implicit&&(selected.warning||selected.film.id!==id||selected.moduleName!==moduleName||selected.time!==time)))throw Error(selected.warning||'El Worker no acredita la selección solicitada.');
    owner.id=selected.film.id;owner.moduleName=selected.moduleName;owner.loaded=true;owner.raw=packCold?null:selected.raw;owner.time=selected.time;owner.timings=selected.timings;owner.loadWallMs=localTime()-before;
    film=selected.film;
   }else{
    selected=pending?await catalog.fromQuery(pending,{defaultTime:gpuDefaultTime}):null;
    film=selected?.film??await catalog.ensure(id);
   }
   perfMark('module-load-end');if(epoch!==selectionEpoch)return false;
   modulePrepMs=measure?localTime()-before:0;moduleLoadedAt=measure?start:0;
   if(rectLightAdvertised(state.film)&&(film.id!==id||selected?.warning||!rectLightAdvertised(film)))throw Error(selected?.warning||'RectLight R: selección protegida no coincide');
   if(pending&&!implicit&&selected?.warning&&!catalog.find(id)&&film.id!==id)throw Error(selected.warning);
   for(const f of catalog.projects)addOption(f);
   queryPending=null;loadingProject=false;selectionWarning=selected?.warning??null;
   if(film.id!==id){changeSceneLoaded(film.id,selected?.time??time,{film,preview:false,blockedInspection:!!pending&&hasInspectionQuery(pending)});}
   else{
    state.film=film;
    if(rectLightAdvertised(film)){state.rectInspectionBlocked=state.rectInspectionBlocked||!!pending&&hasInspectionQuery(pending);enterRectStill();}
    $('gpu-desc').textContent=film.description||'Escena procedural.';
    $('gpu-time').max=String(film.duration);
    // A resolved same-ID implicit/default URL may have corrected exact bounds.
    if(selected&&Number.isFinite(selected.time))$('gpu-time').value=String(selected.time);
    parameterPanel?.setProject(film.id,state.parameters,{localLights:film.hasLocalLights===true,clouds:film.hasClouds===true,water:film.hasWater===true,rectOnly:rectLightAdvertised(film)});
    refreshSettings();refreshControls();
   }
   if(selectionWarning)console.warn(selectionWarning);
   if(epoch!==selectionEpoch)return false;
   return action();
  }catch(error){
   if(epoch!==selectionEpoch)return false;
   if(useWorker)releaseFramePreparation();
   loadingProject=false;refreshControls();
   announce('No se pudo cargar '+id+': '+(error?.message||error),'error');
   $('gpu-live-status').textContent='No se ha iniciado el render. Puedes reintentar o elegir otro proyecto.'+(useWorker?' Si tu navegador no admite Worker, añade worker=off a la URL para usar la ruta local (puede bloquear).':'');
   return false;
  }
 })();
 return true;
}
let active=null, desiredPause=false, operation=null, pendingScrub=false, debounce=0, downloadUrl=null,heldUrl=null,stageTimer=null,stageStart=0,stageMessage='',backupPreviewMode=null,rendererModeRequested=null;
const formatMs=ms=>Number.isFinite(ms)?(ms<1000?ms.toFixed(0)+' ms':(ms/1000).toFixed(2)+' s'):'—';
const localTime=()=>performance.now();
const perfMark=name=>{try{performance.mark?.('cineforge:gpu:'+name);}catch{}};
const benchmarkHistory=new Map(),lostNotices=new WeakMap();
const nextPaint=()=>new Promise(r=>setTimeout(r,16));
const key=()=>JSON.stringify([state.film?.id,state.time,state.width,state.height,parameterSettingsKey(state.parameters)]);
function exactAuthoredFrame(film,raw,context){
 return assertFiniteDryFilmFrame(film,assertRectLightFilmFrame(film,denyVertexColorOffline(raw,'Film GPU viewer'),context),context);
}
function adjustedProjectFrame(film,raw,parameters,context){
 const frame=exactAuthoredFrame(film,raw,context);assertRectLightParameters(film,parameters);
 return assertRectLightAdjustment(film,frame,exactAuthoredFrame(film,applyProjectParameters(frame,parameters),context),context);
}
function frameRequestSnapshot(){
 const worker=currentFramePreparation(),film=state.film,time=state.time;
 const parameters=validateProjectParameters(state.parameters,film.id);
 return {worker,film,parameters,time};
}
async function frameFromSnapshot(request,signal){
 if(signal?.aborted)throw cancelled();
 if(!request.worker)return {frame:adjustedProjectFrame(request.film,request.film.frame(request.time),request.parameters),preparation:{source:'main',cached:false}};
 const result=await workerRawFrame(request.worker,request.time,signal);
 if(signal?.aborted)throw cancelled();
 return {frame:adjustedProjectFrame(request.film,result.raw,request.parameters),preparation:result.preparation};
}
let triplePanel=null;
let lastPreviewFrame=null,pbPreview=null,pbFinal=null,pbWipe=null,pbReading=false,pbCaptureInFlight=false,pbFailure=null,pbGeneration=0;
function closePB(){
 pbWipe?.hide();$('gpu-pb-toggle').setAttribute('aria-pressed','false');
 $('gpu-pb-toggle').textContent='P|B · Comparar con render físico';
}
function invalidatePB({keepPreview=false}={}){
 triplePanel?.close();$('gpu-triple-toggle').hidden=true;
 ++pbGeneration;pbReading=false;pbFailure=null;pbFinal=null;pbWipe?.invalidate();closePB();
 if(!keepPreview)pbPreview=null;
 $('gpu-pb-toggle').hidden=true;$('gpu-pb-status').hidden=true;
}
function exactPBFinal(final=pbFinal){
 return !!final&&!operation&&!state.error&&state.renderer===final.renderer&&!final.renderer.lost&&final.renderer.isUsable!==false&&
  state.frameKey===final.frameKey&&key()===final.frameKey&&state.parameters?.mode===final.mode&&state.target===final.samples&&
  Number(final.renderer.samples)===final.samples&&outputExact()&&verificationValid(state.frameVerification);
}
function refreshPB(){
 if(rectLightAdvertised(state.film)){if(pbFinal||pbPreview)invalidatePB();$('gpu-pb-toggle').hidden=true;$('gpu-pb-status').hidden=true;$('gpu-triple-toggle').hidden=true;return;}
 // A real immutable pair can only be offered for the current exact frame.
 if(pbFinal&&!operation&&!exactPBFinal()){invalidatePB();return;}
 const triple=$('gpu-triple-toggle');
 triple.hidden=!pbFinal||!pbPreview||!currentTripleReference();triple.disabled=!!operation||pbCaptureInFlight;
 const button=$('gpu-pb-toggle'),label=$('gpu-pb-status');
 button.hidden=!pbFinal;label.hidden=!pbFinal;
 if(!pbFinal)return;
 button.disabled=!!operation||pbCaptureInFlight||!pbPreview;
 if(pbReading)label.textContent='Leyendo los píxeles físicos verificados…';
 else if(pbFailure)label.textContent=pbFailure;
 else if(!pbPreview)label.textContent='P|B no disponible: no había una vista raster del mismo instante y ajustes al iniciar.';
 else if(pbWipe?.active)label.textContent='Desliza P / B · mismo fotograma.';
 else label.hidden=true;
}
async function togglePB(){
 if(rejectRectAlternative())return false;
 if(pbWipe?.active){closePB();refreshPB();return true;}
 if(pbCaptureInFlight||!exactPBFinal()||!pbPreview)return false;
 const final=pbFinal,preview=pbPreview,generation=pbGeneration;
 const valid=()=>generation===pbGeneration&&final===pbFinal&&preview===pbPreview&&exactPBFinal(final);
 if(pbWipe?.ready){pbWipe.show();$('gpu-pb-toggle').setAttribute('aria-pressed','true');$('gpu-pb-toggle').textContent='Cerrar P|B · ver render físico';refreshPB();return true;}
 pbFailure=null;pbReading=true;pbCaptureInFlight=true;refreshControls();
 try{
  const physical=await capturePBPhysical(final,valid);
  if(!valid())return false;
  if(!pbWipe)pbWipe=attachPreviewRenderWipe($);
  const loaded=await pbWipe.prepare({preview:preview.blob,physical,width:final.width,height:final.height,time:final.time,mode:final.mode,samples:final.samples,previewWidth:preview.width,previewHeight:preview.height,valid});
  if(!loaded||!valid())throw Error('No se pudieron leer ambas imágenes reales de la comparación.');
  $('pb-wipe-p-label').textContent=preview.recalculated?'P · Previsualización recalculada':'P · Previsualización';
  $('pb-wipe-b-label').textContent='B · Render físico · '+final.mode+' · '+final.samples+' spp';
  pbWipe.show();$('gpu-pb-toggle').setAttribute('aria-pressed','true');$('gpu-pb-toggle').textContent='Cerrar P|B · ver render físico';return true;
 }catch(error){
  if(generation!==pbGeneration||final!==pbFinal)return false;
  if(isDeviceLoss(error?.message||error)||final.renderer.lost||final.renderer.isUsable===false){
   await holdBlob(preview.blob,'preview',()=>generation===pbGeneration&&final===pbFinal);
   if(generation===pbGeneration&&final===pbFinal){reportDeviceLoss(error?.message||error);refreshControls();refreshMetrics();}
  }else{
   pbWipe?.invalidate();pbFailure='Comparación no disponible: '+describeGpuError(error?.message||error)+'. El fotograma físico sigue visible.';
  }
  return false;
 }finally{pbCaptureInFlight=false;if(generation===pbGeneration)pbReading=false;refreshControls();}
}
function currentTripleReference(){
 const v=state.parameters?effectiveParameterValues(state.parameters):null;
 const cameraModified=!!v&&(v.fov!==0||v.cameraOffset.some(x=>x!==0)||v.targetOffset.some(x=>x!==0));
 return tripleReference(catalog.studies,{filmId:state.film?.id,time:state.time,width:state.width,height:state.height,moduleName:catalog.moduleFor(state.film?.id),cameraModified});
}
async function capturePBPhysical(final,valid){
 if(final.blob)return final.blob;
 const blob=await final.renderer.capture();
 if(!valid())return null;
 if(!(blob instanceof Blob)||!blob.size)throw Error('No se pudo leer el fotograma físico verificado');
 final.blob=blob;return blob;
}
async function openTripleAnalysis(){
 if(rejectRectAlternative())return false;
 const reference=currentTripleReference();
 if(pbCaptureInFlight||!exactPBFinal()||!pbPreview||!reference)return false;
 const final=pbFinal,preview=pbPreview,generation=pbGeneration;
 const valid=()=>generation===pbGeneration&&final===pbFinal&&preview===pbPreview&&exactPBFinal(final);
 pbCaptureInFlight=true;pbReading=true;refreshControls();
 try{
  const blob=await capturePBPhysical(final,valid);
  if(!valid()||!blob)return false;
  closePB();
  if(!triplePanel)triplePanel=createTripleAnalysisPanel($);
  return await triplePanel.open({P:preview,R:{...final,blob},reference,filmTitle:state.film.title,time:final.time,mode:final.mode,samples:final.samples,valid});
 }catch(error){
  if(generation!==pbGeneration||final!==pbFinal)return false;
  if(isDeviceLoss(error?.message||error)||final.renderer.lost||final.renderer.isUsable===false){
   await holdBlob(preview.blob,'preview',()=>generation===pbGeneration&&final===pbFinal);
   if(generation===pbGeneration&&final===pbFinal)reportDeviceLoss(error?.message||error);
  }else pbFailure='Análisis no disponible: '+describeGpuError(error?.message||error);
  return false;
 }finally{pbCaptureInFlight=false;if(generation===pbGeneration)pbReading=false;refreshControls();refreshMetrics();}
}
let arWipe=null,arRequest=null,arPair=null,arGeneration=0;
function invalidateAR(){
 ++arGeneration;arRequest=null;arPair=null;arWipe?.invalidate();
}
function stopPhysicalCompare(){
 state.physicalCompareActive=false;invalidateAR();
 $('gpu-live-ar').setAttribute('aria-pressed','false');$('gpu-live-ar').textContent='A|R · Física 1 spp';
}
function setPhysicalCompareMode(enabled){
 if(enabled&&rejectRectAlternative())return false;
 if(operation||loadingProject||pbCaptureInFlight||!apiPresent||!state.film)return false;
 if(!enabled){stopPhysicalCompare();return setPreviewMode('raster');}
 if(finiteDryAdvertised(state.film)){announce('Niebla finita: comparación física rápida no disponible; usa R normal Equilibrada.','error');return false;}
 if(state.diagnosticVisible)closeDiagnostic();
 try{
  if(!arWipe)arWipe=attachPhysicalCompareWipe($);
  stopCompare();invalidatePB();parameterPanel?.setVisible(true);
  // Quick comparison uses the one live-preview WebGPU context. Do not retain
  // an allocated final device/BVH while acquiring a second physical context.
  if(state.renderer){forgetDevice({preserveCount:false});clearCurrentFrame();}
  state.error=null;announce('Comparación A|R física rápida: dos capturas de 1 spp, no el render final.');
  state.physicalCompareActive=true;$('gpu-live-ar').setAttribute('aria-pressed','true');$('gpu-live-ar').textContent='Cerrar A|R';
  return setPreviewMode('physical',{keepPhysicalCompare:true});
 }catch(error){stopPhysicalCompare();announce('A|R no disponible: '+(error?.message||error),'error');return false;}
}
function physicalCompareRequest(raw){
 const a={...state.parameters,mode:'A'},b={...state.parameters,mode:'B'};
 const pose=JSON.stringify([state.film.id,catalog.moduleFor(state.film.id),state.time,state.width,state.height]);
 const aKey=pose+parameterSettingsKey(a),bKey=pose+parameterSettingsKey(b),identity=aKey,pairKey=JSON.stringify([aKey,bKey]);
 ++arGeneration;
 if(arPair&&arPair.identity!==identity){arPair=null;arWipe?.invalidate();$('gpu-empty').hidden=!!state.heldVisible||!$('gpu-live-canvas').hidden;}
 else if(arWipe?.active&&arPair?.pairKey!==pairKey)$('ar-wipe-status').textContent='A|R · actualizando R… vista anterior';
 arRequest={identity,pairKey};
 return {identity,pairKey,aKey,bKey,frameA:denyRectLightPreview(adjustedProjectFrame(state.film,raw,a),state.film),frameB:denyRectLightPreview(adjustedProjectFrame(state.film,raw,b),state.film),
  reuseA:JSON.stringify([pose,parameterMaterialKey(a)]),reuseB:JSON.stringify([pose,parameterMaterialKey(b)])};
}
async function showPhysicalComparison(event){
 if(!state.physicalCompareActive||event.superseded||event.pairKey!==arRequest?.pairKey||operation||!arWipe)return;
 const generation=arGeneration,valid=()=>generation===arGeneration&&state.physicalCompareActive&&event.pairKey===arRequest?.pairKey&&!operation;
 const ready=await arWipe.prepare({preview:event.a,physical:event.b,width:event.width,height:event.height,time:event.time,mode:'B',samples:1,previewWidth:event.width,previewHeight:event.height,valid});
 if(!valid())return;
 if(!ready){arPair=null;$('gpu-live-status').textContent='A|R no disponible: no se pudieron decodificar las dos capturas físicas.';return;}
 arPair={...event};
 setPresentingPhysical(false);setHolding(false);releaseHeld();state.previewFailed=false;state.previewVisible='physical';lastPreviewFrame=null;
 $('gpu-live-canvas').hidden=true;$('gpu-live-physical-canvas').hidden=true;canvas.hidden=true;
 $('gpu-empty').hidden=true;$('gpu-badge').hidden=true;$('gpu-live-label').hidden=true;
 arWipe.show();
 $('gpu-live-status').textContent='A|R · dos capturas físicas comprobadas, 1 spp por lado · '+event.width+' × '+event.height+' · '+formatMs(event.elapsedMs)+(event.reusedA?' · A conservada':'')+'. R usa ajustes B; no es el render final.';
}
let diagnosticPanel=null,diagnosticMeta=null,diagnosticGeneration=0,diagnosticProgress=0,diagnosticDevice=null;
const diagnosticFingerprint=()=>JSON.stringify([key(),state.parameters?.mode,catalog.moduleFor(state.film?.id)]);
function syncDiagnosticControls(){
 const calculating=!!operation&&state.mode==='diagnostic',visible=state.diagnosticVisible;
 $('gpu-diagnostic-toggle').textContent=calculating?'Cancelar diagnóstico':visible?'Recalcular diagnóstico':'Diagnóstico · 1 spp';
 $('gpu-diagnostic-toggle').disabled=!apiPresent||loadingProject||pbCaptureInFlight||!!operation&&!calculating;
 $('gpu-diagnostic-close').hidden=!visible&&!calculating;
 $('gpu-diagnostic-channel').hidden=!visible||!diagnosticPanel?.ready;
}
function closeDiagnostic({resume=false}={}){
 ++diagnosticGeneration;diagnosticPanel?.clear();diagnosticMeta=null;state.diagnosticVisible=false;state.diagnosticStale=false;
 $('gpu-diagnostic-view').hidden=true;$('gpu-diagnostic-label').hidden=true;
 if(state.heldVisible){$('gpu-preview-still').hidden=false;$('gpu-live-label').hidden=false;$('gpu-live-label').textContent='VISTA ANTERIOR CONSERVADA · NO ES UN RENDER NUEVO';$('gpu-empty').hidden=true;}
 else if(!state.hasFrame&&!state.previewVisible)$('gpu-empty').hidden=false;
 syncDiagnosticControls();
 if(resume&&!operation&&state.previewMode!=='off'){state.previewFailed=false;requestLivePreview();}
}
function markDiagnosticStale(message){
 if(!state.diagnosticVisible)return false;
 const stale=!!message||diagnosticMeta?.fingerprint!==diagnosticFingerprint();
 state.diagnosticStale=stale;diagnosticPanel?.showStale(stale,message);
 if(stale)$('gpu-live-status').textContent='Diagnóstico anterior · pulsa Recalcular para aplicar el instante o los ajustes actuales.';
 syncDiagnosticControls();return true;
}
function diagnosticSize(aspect){
 const a=Number.isFinite(aspect)&&aspect>0?Math.max(.25,Math.min(4,aspect)):16/9;
 return {width:Math.max(2,Math.floor(Math.min(384,216*a))),height:Math.max(2,Math.floor(Math.min(216,384/a)))};
}
function startDiagnostic(){
 if(rejectRectAlternative())return false;
 if(operation||loadingProject||pbCaptureInFlight||!apiPresent||!state.film)return false;
 if(finiteDryAdvertised(state.film)){announce('Niebla finita: diagnóstico no disponible; usa R normal en Equilibrada.','error');return false;}
 clearPackRetry();
 if(!loadedSelection())return loadSelectedThen(startDiagnostic);
 if(!diagnosticPanel)diagnosticPanel=createDiagnosticPanel({root:$('gpu-diagnostic-view'),grid:$('gpu-diagnostic-grid'),select:$('gpu-diagnostic-channel'),heading:$('gpu-diagnostic-heading'),detail:$('gpu-diagnostic-detail'),stats:$('gpu-diagnostic-stats'),stale:$('gpu-diagnostic-stale'),label:$('gpu-diagnostic-label')});
 refreshSettings();
 const snapshot=frameRequestSnapshot();
 const fingerprint=diagnosticFingerprint(),time=state.time,mode=state.parameters.mode,title=state.film.title,size=diagnosticSize(state.width/state.height),reuseKey=sceneReuseKey(),generation=++diagnosticGeneration;
 if(state.diagnosticVisible)markDiagnosticStale('Diagnóstico anterior · recalculando una muestra física…');
 diagnosticProgress=0;
 return runTask('diagnostic',async signal=>{
  const valid=()=>!signal.aborted&&generation===diagnosticGeneration&&fingerprint===diagnosticFingerprint();
  const check=()=>{if(!valid())throw new DOMException('Cancelado','AbortError');};
  const diagnosticFrame=exactAuthoredFrame(snapshot.film,(await frameFromSnapshot(snapshot,signal)).frame,{diagnostics:true});check();
  // runTask retained the preceding image and suspended the host preview. Release
  // all graphics devices before allocating the diagnostic-only device.
  await livePreview?.suspend({releasePhysical:true,releaseRaster:true});check();
  if(state.renderer)forgetDevice({preserveCount:false});
  if(state.previewVisible){state.previewVisible=null;$('gpu-live-canvas').hidden=true;$('gpu-live-physical-canvas').hidden=true;}
  if(!state.heldVisible)$('gpu-empty').hidden=state.diagnosticVisible;
  const {visualizeDiagnosticBuffers}=await import('./diagnostic-visualization.js');check();
  let r;
  try{
   announce('Preparando trazador de diagnóstico · '+size.width+' × '+size.height+' · 1 spp…');
   const requested=state.mobileModeRequested;
   const {WebGpuRenderer}=await rendererModule(signal);check();
   r=await WebGpuRenderer.create($('gpu-diagnostic-render-canvas'),{diagnostics:true,mobileMode:requested,traversal:requested==='auto'?'auto':'compat'});
   diagnosticDevice=r;check();
   await r.setFrame(diagnosticFrame,{...size,reuseKey});check();
   announce('Calculando una muestra física con canales de diagnóstico…');
   await r.sample(1,{present:false});check();
   if(Number(r.samples)!==1||r.outputSamples!=null&&Number(r.outputSamples)!==1)throw Error('El diagnóstico no contiene exactamente una muestra filtrada');
   diagnosticProgress=1;refreshMetrics();
   const verification=await r.verifyFrame();check();
   if(!verificationValid(verification))throw Error('No se pudo verificar el diagnóstico físico: '+(verification?.reason??verification?.status??'sin diagnóstico'));
   announce('Leyendo fotograma Lit y búferes físicos de la misma muestra…');
   const lit=await r.capture();check();
   const data=await r.captureDiagnosticBuffers();check();
   if(data?.width!==size.width||data?.height!==size.height||data?.samples!==1)throw Error('Búferes de diagnóstico discordantes');
   const visualization=visualizeDiagnosticBuffers(data);check();
   if(r.lost||r.isUsable===false)throw Error('Dispositivo WebGPU perdido durante el diagnóstico');
   // The viewer owns independent PNG/pixel copies; no device stays allocated
   // while the user changes mosaic channels.
   r.dispose();diagnosticDevice=null;r=null;
   const loaded=await diagnosticPanel.load({lit,visualization,time,mode,filmTitle:title,valid});
   if(!valid()){diagnosticPanel.clear();check();}
   if(!loaded)throw Error('No se pudieron presentar los canales de diagnóstico');
   diagnosticMeta={fingerprint,time,mode,...size};state.diagnosticVisible=true;state.diagnosticStale=false;
   $('gpu-live-label').hidden=true;$('gpu-badge').hidden=true;$('gpu-empty').hidden=true;canvas.hidden=true;
   announce('Diagnóstico físico comprobado · 1 spp · '+size.width+' × '+size.height+' · selecciona cualquier canal sin recalcular.','success');
   syncDiagnosticControls();
  }finally{if(r)try{r.dispose();}catch{}if(diagnosticDevice===r)diagnosticDevice=null;}
 });
}
const sceneReuseKey=()=>JSON.stringify([state.film?.id,catalog.moduleFor(state.film?.id),state.time,parameterMaterialKey(state.parameters)]);
function setPresentingPhysical(value){const viewport=document.querySelector?.('.gpu-viewport');if(viewport)viewport.dataset.presentingPhysical=String(!!value);}
function setHolding(value){const viewport=document.querySelector?.('.gpu-viewport');if(viewport)viewport.dataset.holding=String(!!value);}
function setOutputView(show){const layout=document.querySelector?.('.gpu-layout');if(layout)layout.dataset.viewOutput=String(!!show);}
function releaseHeld(){
  backupPreviewMode=null;state.readbackVisible=false;
  const img=$('gpu-preview-still');img.hidden=true;img.removeAttribute?.('src');
  if(heldUrl){URL.revokeObjectURL(heldUrl);heldUrl=null;}state.heldVisible=false;
}
function hasPreview(){return !!state.previewVisible||state.heldVisible;}
async function holdBlob(blob,kind,valid=()=>true){
  if(!(blob instanceof Blob)||blob.size<1)return false;
  const img=$('gpu-preview-still'),url=URL.createObjectURL(blob);
  try{img.src=url;if(typeof img.decode==='function')await img.decode();}
  catch{URL.revokeObjectURL(url);if(heldUrl)img.src=heldUrl;else img.removeAttribute?.('src');return false;}
  if(!valid()){URL.revokeObjectURL(url);if(img.src===url){if(heldUrl)img.src=heldUrl;else img.removeAttribute?.('src');}return false;}
  if(heldUrl)URL.revokeObjectURL(heldUrl);heldUrl=url;
  state.heldVisible=true;state.previewVisible=null;
  img.hidden=false;$('gpu-live-canvas').hidden=true;$('gpu-live-physical-canvas').hidden=true;canvas.hidden=true;
  $('gpu-empty').hidden=true;$('gpu-badge').hidden=true;$('gpu-live-label').hidden=false;
  $('gpu-live-label').textContent=kind==='final'?'FOTOGRAMA ANTERIOR · CONSERVADO':'VISTA PREVIA CONSERVADA · NO ES EL FINAL';
  return true;
}
async function pauseAndHoldPreview({preserveFinal=true,compareSnapshot=null,compareMode=null,matched=false,exactRaster=null,arWasActive=false,arSnapshot=null,arMode=null}={}){
  const kind=state.previewVisible;const previousFinal=preserveFinal&&state.hasFrame&&!canvas.hidden;
  if(kind||state.heldVisible||previousFinal)setHolding(true);
  if(kind||state.heldVisible)$('gpu-live-label').textContent='VISTA PREVIA CONSERVADA · NO ES EL FINAL';
  await livePreview?.suspend({releasePhysical:false,releaseRaster:false});
  let captured=false,pbBlob=null;
  try{
    const selected=arSnapshot||(compareSnapshot?await compareSnapshot:null);
    const blob=selected||(kind&&!(arWasActive&&kind==='physical')?await livePreview?.snapshot({mode:kind}):previousFinal?await state.renderer?.capture():null);
    if(matched&&(selected&&compareMode||!compareMode&&kind==='raster'))pbBlob=blob;
    if(blob){captured=await holdBlob(blob,selected||kind?'preview':'final');if(captured&&selected)$('gpu-live-label').textContent=arWasActive?'MUESTRA FÍSICA RÁPIDA '+arMode+' CONSERVADA · NO ES EL FINAL':'VISTA RASTER '+compareMode+' CONSERVADA · NO ES EL FINAL';}
  }catch{/* Keeping the visible surface is safe if a snapshot cannot be read. */}
  let recalculated=null;
  if(!pbBlob&&exactRaster){
   try{
    recalculated=await livePreview?.captureRasterFrame?.(await exactRaster.frame(),exactRaster.options);
    if(recalculated?.blob){const held=await holdBlob(recalculated.blob,'preview');captured=held||captured;if(held)$('gpu-live-label').textContent='VISTA RASTER RECALCULADA · MISMO INSTANTE · NO ES EL FINAL';}
   }catch{/* No matching raster can be retained; physical rendering may continue. */}
  }
  await livePreview?.suspend({releasePhysical:arWasActive||kind!=='physical'||captured,releaseRaster:kind!=='raster'||captured});
  return {blob:pbBlob||recalculated?.blob||null,recalculated};
}
function previewStatus(event){
  if(operation||event.mode!==state.previewMode)return;
  const label=$('gpu-live-status');
  if(event.state==='comparison-frame'){void showPhysicalComparison(event);return;}
  if(event.state==='frame'){
    if(event.superseded||event.frameFingerprint&&event.frameFingerprint!==key())return;
    lastPreviewFrame=event.superseded?null:event;perfMark('preview-displayed');
    setPresentingPhysical(false);setHolding(false);releaseHeld();state.previewFailed=false;state.previewVisible=event.mode;
    $('gpu-live-canvas').hidden=event.mode!=='raster';
    $('gpu-live-physical-canvas').hidden=event.mode!=='physical';
    canvas.hidden=true;$('gpu-empty').hidden=true;$('gpu-badge').hidden=true;
    $('gpu-live-label').hidden=false;
    const finitePreview=event.mode==='raster'&&(event.finiteVolumePreview==='unavailable'||finiteDryAdvertised(state.film));
    const directCones=event.mode==='raster'&&event.extendedLighting&&!event.experimentalShaftApproximation;
    const bloomNote=directCones?(event.bloomKernel==='legacy-preview-approximation'?' · bloom legacy aproximado (Gaussian solo R)':event.bloomKernel==='unavailable-preview'?' · bloom no disponible en P':''):'';
    if(event.comparison&&state.compareActive){$('gpu-live-label').hidden=true;label.textContent='Vista 3D aproximada · A / B · desliza el divisor.'+(finitePreview?' P SIN VOLUMEN.':'')+(directCones?' P sin sombras locales'+bloomNote+'.':'')+' El render final usa '+state.parameters.mode+'.';return;}
    $('gpu-live-label').textContent=event.mode==='raster'?(directCones?'RASTER · CONOS SIN SOMBRAS'+(event.bloomKernel==='legacy-preview-approximation'?' · BLOOM APROX.':''):state.film?.hasLocalLights?'RASTER · LUCES LOCALES SIN SOMBRAS':event.rasterLightingMode==='physical-approx'?'3D EN DIRECTO · RASTER CALIBRADO':'3D EN DIRECTO · RASTER APROXIMADO'):'LUZ FÍSICA RÁPIDA · '+event.samples+' SPP';
    label.textContent=(event.mode==='raster'?(directCones?'Vista raster aproximada · '+event.localLights+' luces con conos sin sombras propias'+bloomNote:state.film?.hasLocalLights?'Vista raster aproximada · luces locales sin sombras propias':event.rasterLightingMode==='physical-approx'?'Vista aproximada calibrada a luz física':'Vista aproximada en directo'):'Mismo trazador físico · '+event.samples+' spp')+' · '+event.width+' × '+event.height+' · '+formatMs(event.elapsedMs)+(event.geometryReused?' · BVH reutilizada':'')+' · A/B '+(event.parameterMode||state.parameters?.mode||'A')+(event.superseded?' · aplicando siguiente ajuste…':'')+(event.preparation?.source==='worker'?' · Escena '+(event.preparation.cached?'en caché':'Worker '+formatMs(event.preparation.wallMs)):'')+'. Render final con Iniciar.';
    if(finitePreview){$('gpu-live-label').textContent='RASTER · SIN VOLUMEN · CONOS SIN SOMBRAS';label.textContent+=' P no integra la niebla finita; usa R equilibrada.';}
  }else if(event.state==='error'){
    state.previewFailed=true;if(state.physicalCompareActive){
      label.textContent='A|R física no disponible: '+String(event.message||'error de WebGPU')+'. Pulsa Cerrar A|R para volver a la vista raster.';
      if(arWipe?.active)$('ar-wipe-status').textContent='A|R · vista anterior · actualización fallida';return;
    }if(state.compareActive){stopCompare();$('gpu-live-label').hidden=!hasPreview();if(hasPreview())$('gpu-live-label').textContent='VISTA ANTERIOR · COMPARACIÓN NO DISPONIBLE';label.textContent='Comparación A|B no disponible: '+String(event.message||'WebGL2 no disponible');return;}
    label.textContent='Vista previa no disponible: '+String(event.message||'Error gráfico').replace(/\.+$/,'')+'. '+(event.mode==='physical'?'Puedes volver al rasterizado aproximado.':'Puedes usar WebGPU si tu dispositivo lo admite.');
    setPresentingPhysical(false);
    if(event.mode==='physical'&&state.previewVisible==='raster'){$('gpu-live-physical-canvas').hidden=true;$('gpu-live-label').textContent='VISTA 3D ANTERIOR · PRUEBA FÍSICA NO COMPLETADA';}
    else if(!state.heldVisible)hideLivePreview();
  }else if(event.state==='presenting'&&event.mode==='physical'){
    setPresentingPhysical(true);$('gpu-live-physical-canvas').hidden=false;$('gpu-live-physical-canvas').getBoundingClientRect?.();label.textContent='Presentando la muestra física calculada…';
  }else if(event.state==='ready'){state.previewFailed=false;
  }else if(event.state==='initializing'||event.state==='rendering'){
    label.textContent=event.message||'Recalculando luz física rápida a baja resolución…';
  }
}
function hideLivePreview({preserveBackup=false}={}){
  setPresentingPhysical(false);setHolding(false);
  if(preserveBackup){if(state.previewVisible)backupPreviewMode=state.previewVisible;$('gpu-preview-still').hidden=true;state.heldVisible=false;state.readbackVisible=false;}else releaseHeld();
  state.previewVisible=null;$('gpu-live-canvas').hidden=true;$('gpu-live-physical-canvas').hidden=true;$('gpu-live-label').hidden=true;
  canvas.hidden=!state.hasFrame;$('gpu-badge').hidden=!state.hasFrame;$('gpu-empty').hidden=state.hasFrame;
}
function restoreRetainedPreview(){
  if(hasPreview())return;
  if(heldUrl){state.heldVisible=true;$('gpu-preview-still').hidden=false;}
  else if(backupPreviewMode){state.previewVisible=backupPreviewMode;$(backupPreviewMode==='raster'?'gpu-live-canvas':'gpu-live-physical-canvas').hidden=false;}
  if(hasPreview()){canvas.hidden=true;$('gpu-empty').hidden=true;$('gpu-live-label').hidden=false;$('gpu-live-label').textContent='VISTA ANTERIOR · RENDER NO COMPLETADO';}
}
function stopCompare(){state.compareActive=false;compareWipe?.invalidate();parameterPanel?.setCompare(false,{notify:false});}
function setCompareMode(enabled){
 if(enabled&&rejectRectAlternative())return false;
  if(!enabled){stopCompare();if(!operation&&state.previewMode==='raster'){$('gpu-live-label').hidden=!hasPreview();if(hasPreview())$('gpu-live-label').textContent='VISTA ANTERIOR · ACTUALIZANDO';requestLivePreview();}return true;}
  if(operation||!state.film)return false;
  invalidatePB();
  try{if(!compareWipe)compareWipe=attachABWipe($);state.compareActive=true;return setPreviewMode('raster');}
  catch(e){stopCompare();announce('Comparación A|B no disponible: '+(e?.message||e),'error');return false;}
}
function setPreviewMode(mode,{keepPhysicalCompare=false}={}){
 if(rectLightAdvertised(state.film)){if(mode==='off')return true;rejectRectAlternative();return false;}
  if(operation||pbCaptureInFlight)return false;
  // Preserve the synchronous invalid-mode error even before loading P.
  if(!['off','raster','physical'].includes(mode))throw Error('Invalid live preview mode: '+mode);
  clearPackRetry();invalidatePreviewBuild();
  if(mode==='physical'&&finiteDryAdvertised(state.film)){announce('Niebla finita: vista física rápida no disponible; usa R normal Equilibrada.','error');return false;}if(state.diagnosticVisible)closeDiagnostic();if(!keepPhysicalCompare&&state.physicalCompareActive)stopPhysicalCompare();invalidatePB();if(mode!=='raster'&&state.compareActive)stopCompare();
  setOutputView(false);setPresentingPhysical(false);if(mode!=='physical'&&state.previewVisible!=='physical')$('gpu-live-physical-canvas').hidden=true;state.previewMode=mode;state.previewFailed=false;state.autoScrub=false;clearTimeout(debounce);
  $('gpu-live-toggle').checked=mode==='raster';$('gpu-live-physical').setAttribute('aria-pressed',String(mode==='physical'));
  $('gpu-live-physical').textContent=mode==='physical'?'Volver a vista 3D':'Probar luz física rápida';
  livePreview?.setMode(mode);
  if(mode==='off'){if(loadingProject){++selectionEpoch;loadingProject=false;refreshControls();}releaseFramePreparation();livePreview?.suspend({releasePhysical:true,releaseRaster:true});hideLivePreview();$('gpu-live-status').textContent='Vista previa desactivada. Pulsa Iniciar para un render final.';return true;}
  perfMark('load-request');requestLivePreview();return true;
}
function requestLivePreview({invalidateFinal=false}={}){
 if(rejectRectAlternative())return false;
  if(state.diagnosticVisible&&!operation){markDiagnosticStale();return false;}
  if(state.previewMode==='off'||!state.film||state.previewFailed)return false;
  setOutputView(false);state.autoScrub=false;clearTimeout(debounce);
  if(operation){if(state.mode==='rendering'){pendingPreview=true;operation.abort();announce('Cambiando a vista previa al terminar la muestra actual…');}return false;}
  if(invalidateFinal){invalidatePB();clearCurrentFrame();}
  if(!loadedSelection())return loadingProject?true:loadSelectedThen(()=>requestLivePreview());
  if(state.previewMode==='physical'&&finiteDryAdvertised(state.film)){setPreviewMode('off');announce('Niebla finita: vista física rápida no disponible; usa R normal Equilibrada.','error');return false;}
  if(!livePreview){
    // Keep the existing public module/Worker selection and Promise boundary
    // above: only an explicit P request can prepare scene data. ESM evaluation
    // is uninterruptible; never create a controller for a superseded intent.
    invalidatePreviewBuild();const ticket=previewBuildEpoch,expected=key(),mode=state.previewMode;
    const current=()=>ticket===previewBuildEpoch&&key()===expected&&!operation&&!loadingProject&&loadedSelection()&&mode===state.previewMode&&!state.previewFailed;
    $('gpu-live-status').textContent='Cargando motor de vista previa bajo demanda…';refreshControls();
    perfMark('preview-module-start');
    import('./live-preview.js').then(module=>{
      if(!current())return;perfMark('preview-module-end');
      livePreview=makeLivePreview(module);requestLivePreview();
    }).catch(error=>{
      if(current()){perfMark('preview-module-error');previewStatus({state:'error',mode,message:error?.message||String(error)});}
    });
    return true;
  }
  // Retire the old frame before a deferred/Worker rebuild, without throwing
  // away submitted base programs for this exact raster project. Mode,
  // project, cancel, suspend and dispose paths retain hard invalidation.
  invalidatePreviewBuild({preserveRasterInitialization:state.previewMode==='raster'});
  const ticket=previewBuildEpoch, expected=key(), mode=state.previewMode;
  $('gpu-live-status').textContent=currentFramePreparation()?'Preparando vista solicitada en un Worker…':!explicitPreview?'Preparando vista local de compatibilidad; la carga puede bloquear momentáneamente…':'Preparando vista solicitada…';
  // Defer CPU procedural construction as well as GPU submission. Only the
  // latest slider edit in a paint interval may construct a frame.
  const build=()=>{
   previewBuildRAF=null;refreshControls();
   if(ticket!==previewBuildEpoch||key()!==expected||operation||loadingProject||mode!==state.previewMode||state.previewFailed)return;
   const preparation=currentFramePreparation();
   if(!preparation){buildLivePreview();return;}
   const controller=new AbortController();previewBuildController=controller;
   const current=()=>ticket===previewBuildEpoch&&key()===expected&&!operation&&!loadingProject&&mode===state.previewMode&&!state.previewFailed&&!controller.signal.aborted;
   perfMark('preview-frame-start');
   workerRawFrame(preparation,state.time,controller.signal).then(result=>{
    if(!current())return;
    buildLivePreview(result.raw,result.preparation);
   }).catch(error=>{
    if(!current()||error?.name==='AbortError')return;
    if(preparation.client.closed&&preparation===framePreparation)releaseFramePreparation();
    previewStatus({state:'error',mode,message:error?.message||String(error)});
   }).finally(()=>{if(previewBuildController===controller)previewBuildController=null;});
  };
  if(explicitPreview||typeof requestAnimationFrame!=='function')build();
  else{previewBuildRAF=requestAnimationFrame(build);refreshControls();}
  return true;
}
function buildLivePreview(preparedRaw=null,preparation=null){
  try{
    if(!preparedRaw)perfMark('preview-frame-start');
    const raw=exactAuthoredFrame(state.film,preparedRaw??state.film.frame(state.time)),frame=denyRectLightPreview(adjustedProjectFrame(state.film,raw,state.parameters),state.film);
    perfMark('preview-frame-end');
    let comparison=null,physicalComparison=null;
    if(state.compareActive&&state.previewMode==='raster'&&compareWipe){
      const a={...state.parameters,mode:'A'},b={...state.parameters,mode:'B'};
      const key=JSON.stringify([state.film.id,state.time,state.width/state.height]);
      // A same-frame pair stays visible and explicitly pending; a different
      // project/time never masquerades as the requested A/B comparison.
      if(!compareWipe.markPending(key)){$('gpu-live-label').hidden=!hasPreview();if(hasPreview())$('gpu-live-label').textContent='VISTA ANTERIOR · ACTUALIZANDO A/B';}
      comparison={frameA:denyRectLightPreview(adjustedProjectFrame(state.film,raw,a),state.film),frameB:denyRectLightPreview(adjustedProjectFrame(state.film,raw,b),state.film),aKey:key+parameterSettingsKey(a),bKey:key+parameterSettingsKey(b),identity:key,draw:pair=>state.compareActive?compareWipe.renderPair(pair):null};
    }
    if(state.physicalCompareActive&&state.previewMode==='physical')physicalComparison=physicalCompareRequest(raw);
    $('gpu-live-status').textContent=physicalComparison?'Calculando A|R física · 1 spp por lado…':comparison?'Actualizando comparación raster A|B…':state.previewMode==='raster'?'Actualizando vista 3D…':'Actualizando luz física rápida…';
    livePreview.request(frame,{reuseKey:sceneReuseKey(),aspect:state.width/state.height,projectKey:state.film.id,parameterMode:state.parameters?.mode||'A',frameFingerprint:key(),time:state.time,comparison,physicalComparison,preparation});
    if(livePreview.suspended)livePreview.resume();
    return true;
  }catch(error){previewStatus({state:'error',mode:state.previewMode,message:error?.message||String(error)});return false;}
}
function onParameterChange(next){
  const previous=key(),previousMode=state.parameters?.mode;state.parameters=next;saveParameterDraft(next);
  if(state.diagnosticVisible&&!operation){markDiagnosticStale();return;}
  if(previous!==key()||previousMode!==next.mode)invalidatePB();
  if(rectLightAdvertised(state.film)&&(previous!==key()||operation&&previousMode!==next.mode)){markRectStale('Ajustes de exposición modificados.');return;}
  if(state.compareActive||state.physicalCompareActive){requestLivePreview({invalidateFinal:true});return;}
  if(previous===key()){
    if(packedFrame&&previousMode!==next.mode){if(operation)operation.abort();else{clearCurrentFrame();state.mode='idle';refreshControls();}return;}
    if(state.hasFrame&&state.frameKey===key()){state.frameParameterMode=next.mode;updatePhysicalBadge();}return;
  }
  if(state.previewMode!=='off'&&!state.previewFailed){requestLivePreview({invalidateFinal:true});announce('Ajustes '+next.mode+' activos en la vista previa; pulsa Iniciar para el render final.');return;}
  clearTimeout(debounce);
  if(!state.autoScrub){clearCurrentFrame();refreshControls();announce('Ajustes '+next.mode+' preparados. Pulsa Iniciar para calcular con tu GPU.');return;}
  announce('Ajustes '+next.mode+' modificados; recalculando el fotograma local.');
  debounce=setTimeout(()=>{if(operation){if(state.mode==='rendering'){pendingScrub=true;operation.abort();}}else startStill(false);},220);
}
// Keep only the image, transport and active render status in the wide A/B
// left pane; the same actual diagnostic controls move to the right sidebar.
const workspaceMedia=globalThis.matchMedia?.('(min-width:1050px) and (min-height:600px)');
let workspaceExpanded=false;
function syncWorkspaceLayout(expanded=workspaceExpanded){
  workspaceExpanded=!!expanded;
  const details=$('gpu-diagnostics-extra');
  const destination=$(workspaceExpanded&&workspaceMedia?.matches?'gpu-workspace-diagnostics-home':'gpu-diagnostics-home');
  if(details&&destination&&details.parentElement!==destination)destination.append(details);
}
workspaceMedia?.addEventListener?.('change',()=>syncWorkspaceLayout());
function selectParameters(film){
  state.parameters=loadParameterDraft(film.id)||loadProjectParameters(film.id);
  const root=$('parameter-panel');if(!root?.replaceChildren)return;
  if(parameterPanel)parameterPanel.setProject(film.id,state.parameters,{localLights:film.hasLocalLights===true,clouds:film.hasClouds===true,water:film.hasWater===true,rectOnly:rectLightAdvertised(film)});
  else parameterPanel=createParameterPanel(root,{projectId:film.id,state:state.parameters,capabilities:{localLights:film.hasLocalLights===true,clouds:film.hasClouds===true,water:film.hasWater===true,rectOnly:rectLightAdvertised(film)},onChange:onParameterChange,onCompareChange:setCompareMode,onVisibilityChange:syncWorkspaceLayout});
}

const isDeviceLoss=raw=>/\bdevice\b[\]\s:.-]*(?:(?:is|was)\s+)?lost\b|\bdevice-lost\b|dispositivo[^.]{0,20}perdid[oa]|context lost/i.test(String(raw||''));
function describeGpuError(raw){const message=String(raw||'Error gráfico').replace(/\.+$/,'');if(isDeviceLoss(message))return 'El dispositivo WebGPU se perdió';if(/no hay adaptador|no WebGPU adapter/i.test(message))return 'El navegador no ha proporcionado un adaptador WebGPU';if(/WebGPU unavailable/i.test(message))return 'WebGPU no está disponible en este navegador';return message;}
function announce(text,level='') {
  stageMessage=String(text);stageStart=localTime();$('gpu-status').textContent=stageMessage;$('gpu-status').dataset.level=level;
}
const finiteMaskConcordant=report=>report?.maskStatus==='match'&&Number.isInteger(report.pixelCount)&&report.pixelCount>0&&report.maskMatches===report.pixelCount;
const verificationValid=report=>(report?.status==='ok'||report?.status==='sky-only')&&(!(state.renderer?.info?.finiteVolume||state.renderer?.info?.experimentalRectLight||rectLightAdvertised(state.film)||packedFrame)||finiteMaskConcordant(report));
const canDeferFilter=r=>r?.info?.mobileMode==='balanced'&&Number.isInteger(r.outputSamples)&&typeof r.filterAccumulation==='function';
const actualOutputSamples=r=>Number.isInteger(r?.outputSamples)?r.outputSamples:Number(r?.samples)||0;
const outputExact=()=>!!state.renderer&&state.hasFrame&&(!rectLightAdvertised(state.film)||state.frameKey===key())&&state.outputSamples===Number(state.renderer.samples)&&actualOutputSamples(state.renderer)===Number(state.renderer.samples);
function clearFrameVerification(){
  state.frameVerification=null;state.readbackVisible=false;
  $('gpu-frame-check').hidden=true;$('gpu-frame-detail').hidden=true;$('gpu-frame-detail-text').textContent='';$('gpu-frame-recovery').hidden=true;$('gpu-readback-view').hidden=true;
}
function verificationDetails(report){
  let detail=report.status==='ok'?'Geometría detectada':report.status==='sky-only'?'Cielo intencional (la cámara no cruza geometría)':report.status==='empty-geometry'?'La GPU no detectó la geometría esperada':'No se pudo verificar el fotograma';
  // Hit count is not mask agreement: unobstructed sky rays can be valid.
  if(Number.isFinite(report.hitPixels)&&Number.isFinite(report.pixelCount))detail+=' · GPU '+report.hitPixels+'/'+report.pixelCount+' impactos en rayos de prueba';
  if(Number.isFinite(report.expectedHitPixels))detail+=' · CPU esperaba '+report.expectedHitPixels+' impactos';
  if(Number.isFinite(report.maskMatches)&&Number.isFinite(report.pixelCount)){
    detail+=' · Máscara CPU/GPU '+report.maskMatches+'/'+report.pixelCount+' concordantes';
    if(report.maskStatus==='mismatch')detail+=' (no concordante)';
  }else if(Number.isFinite(report.pixelCount)&&report.pixelCount>0)detail+=' · Máscara CPU/GPU sin comparar';
  if(report.traversal)detail+=' · '+report.traversal;
  return detail;
}
function recordVerification(report){
  state.frameVerification=report;
  const label=$('gpu-frame-check');label.hidden=false;label.dataset.valid=String(verificationValid(report));label.textContent=verificationDetails(report);
  const detail=$('gpu-frame-detail');detail.hidden=verificationValid(report)||!report.reason;detail.open=false;$('gpu-frame-detail-text').textContent=detail.hidden?'':String(report.reason);
  $('gpu-frame-recovery').hidden=verificationValid(report);
  $('gpu-readback-view').hidden=true;
}
async function verifyStill(r,guard=()=>{}){
  let report;
  try{
    report=typeof r.verifyFrame==='function'?await r.verifyFrame():{status:'unavailable',reason:'El motor no ofrece comprobación de geometría'};
  }catch(error){report={status:'unavailable',reason:error?.message||String(error)};}
  if(!report||!['ok','sky-only','empty-geometry','unavailable'].includes(report.status))report={status:'unavailable',reason:'Resultado de comprobación no reconocido'};
  guard();
  if(packedFrame&&!finiteMaskConcordant(report))report={...report,status:'unavailable',reason:report.reason||'Máscara compacta CPU/GPU no concordante para Worker R.'};
  recordVerification(report);
  if(!verificationValid(report)){
    const error=new Error(report.reason||verificationDetails(report));error.name='FrameVerificationError';throw error;
  }
  return report;
}
function invalidateUnverifiedFrame(){
  invalidatePB({keepPreview:true});
  state.samples=Number(state.renderer?.samples)||state.samples;
  state.prepared=false;state.hasFrame=false;state.frameKey=null;state.autoScrub=false;state.awaitingFirst=false;
  canvas.hidden=true;$('gpu-badge').hidden=true;$('gpu-empty').hidden=hasPreview();
  $('gpu-readback-view').hidden=true;$('gpu-frame-recovery').hidden=false;
}
function forgetDevice({preserveCount=true}={}){
  packedFrame=null;
  invalidatePB({keepPreview:true});
  const r=state.renderer;
  if(r&&preserveCount)state.samples=Math.max(Number(r.samples)||0,state.samples||0);
  if(r?.info)state.info=r.info;
  state.renderer=null;rendererModeRequested=null;state.ready=false;state.prepared=false;state.hasFrame=false;state.frameKey=null;state.autoScrub=false;
  if(r)try{r.dispose();}catch{}
  canvas.hidden=true;$('gpu-badge').hidden=true;$('gpu-empty').hidden=hasPreview();
  if(hasPreview()){$('gpu-live-label').hidden=false;$('gpu-live-label').textContent='VISTA ANTERIOR · RENDER NO COMPLETADO';}
}
function reportDeviceLoss(reason){
  restoreRetainedPreview();
  if(!state.frameVerification||verificationValid(state.frameVerification))recordVerification({...state.frameVerification,status:'unavailable',reason:String(reason||'WebGPU device lost')});
  else {$('gpu-frame-detail').hidden=false;$('gpu-frame-detail-text').textContent=String(reason||'WebGPU device lost');}
  forgetDevice();state.awaitingFirst=false;
  $('gpu-frame-recovery').hidden=false;$('gpu-compat').textContent='WebGPU · dispositivo perdido';
  $('gpu-recovery-retry').textContent='Reintentar con dispositivo nuevo';
  announce('El dispositivo WebGPU se perdió. No hay fotograma final válido. Reintentar solicita otro dispositivo manteniendo resolución y muestras.','error');
}
function startStageClock(){clearInterval(stageTimer);stageTimer=setInterval(()=>{if(operation){refreshMetrics();if(localTime()-stageStart>1800){const seconds=Math.floor((localTime()-stageStart)/1000);$('gpu-status').textContent=stageMessage+' · '+seconds+' s en esta etapa';}}},1000);}
function stopStageClock(){clearInterval(stageTimer);stageTimer=null;$('gpu-status').textContent=stageMessage;}
function refreshProjectBackLinks() {
  const href=catalog.link('./index.html',state.film,state.time,state.resolutionMode?[state.width,state.height]:null);
  // Only a known ordinary selection can advertise the independent P viewer.
  // P remains demand-only; the current R framing and original back link stay
  // intact. Never turn a protected, unresolved or warned selection into P.
  const explore=$('gpu-explore-link');
  const exploreHref=!queryPending&&!selectionWarning&&!protectedPackFilm(state.film)&&!hasInspectionQuery(params)&&params.get('ui')!=='0'
    ?catalog.link('./index.html',state.film,state.time,[state.width,state.height]):null;
  explore.hidden=!exploreHref;
  if(exploreHref)explore.setAttribute('href',exploreHref+'&view=free&quality=draft');
  else explore.removeAttribute('href');
  const {study,experiment}=researchProjectContext(catalog.studies,state.film?.id);
  $('gpu-study-link').setAttribute('href',releasePageUrl('./research.html',state.film?{film:study?.id??state.film.id}:null));
  $('gpu-study-link').textContent=catalog.isLocal(state.film?.id)?'Ver borrador local en el catálogo ↗':experiment?'Experimento · volver a la comparación del estudio '+study.title+' ↗':'Ver estudio comparativo de este proyecto ↗';
  for(const id of ['gpu-back-link','gpu-brand-link']){
    const link=$(id);
    if(href)link.setAttribute('href',href);
    else link.removeAttribute('href');
    if(href&&downloadUrl&&persistedProjectId!==state.film.id){link.setAttribute('target','_blank');link.setAttribute('rel','noopener');}
    else link.removeAttribute('target');
  }
  for(const id of ['gpu-research-nav','gpu-study-link']){const link=$(id);if(downloadUrl&&persistedProjectId!==state.film.id){link.setAttribute('target','_blank');link.setAttribute('rel','noopener');}else link.removeAttribute('target');}
  $('gpu-catalog-info').textContent='Catálogo compartido con la página principal: '+catalog.projects.length+' proyectos disponibles ('+catalog.studies.length+' estudios registrados; '+catalog.locals.length+' borradores locales). '+(experiment?'El seleccionado es un experimento, no un estudio nuevo.':'Los nuevos proyectos se incorporan como módulos de escena.')+(selectionWarning?' '+selectionWarning:'');
}
function applyResolution(r,mode='study'){
  r=normalizeProjectResolution(r?.[0],r?.[1],4096);if(!r)return false;
  const el=$('gpu-resolution'),value=r.join('x');
  if(!Array.from(el.options??el.children??[]).some(o=>o.value===value)){const option=document.createElement('option');option.value=value;option.textContent=r.join(' × ')+' · Encuadre del estudio';el.append(option);}
  el.value=value;state.resolutionMode=mode;return true;
}
function refreshSettings() {
  const size=$('gpu-resolution').value.split('x').map(Number);
  [state.width,state.height]=size;
  state.target=Number($('gpu-samples').value);
  state.mobileModeRequested=['auto','balanced','safe'].includes($('gpu-mobile-mode').value)?$('gpu-mobile-mode').value:'auto';
  state.time=clamp(finite($('gpu-time').value),0,state.film.duration);
  $('gpu-time-label').textContent=state.time.toFixed(2)+' / '+state.film.duration.toFixed(2)+' s';
  refreshProjectBackLinks();refreshExportPlan();
}
function exportPlan() {
  const film=state.film;
  const mode=$('gpu-export-mode').value;
  const fps=Number($('gpu-export-fps').value);
  if(!film || rectLightAdvertised(film) || !Number.isFinite(fps)||fps<=0)return null;
  let start=0,requested=film.duration;
  if(mode==='interval'){start=clamp(finite($('gpu-export-start').value),0,film.duration);requested=finite($('gpu-export-duration').value,1);}
  else if(mode==='cursor'){start=clamp(state.time,0,film.duration);requested=finite($('gpu-export-duration').value,1);}
  const remaining=Math.max(0,film.duration-start);
  const maxFrames=Math.floor(remaining*fps+1e-8);
  const count=Math.max(0,Math.min(maxFrames,Math.round(requested*fps)));
  if(count<1)return null;
  return {film,start,duration:count/fps,requested,count,fps,width:state.width,height:state.height,samples:state.target,mode};
}
function refreshExportPlan() {
  if(!state.film)return;
  const mode=$('gpu-export-mode').value,busy=!!operation||loadingProject;
  if(mode==='full'){$('gpu-export-start').value='0';$('gpu-export-duration').value=String(state.film.duration);}
  if(mode==='cursor')$('gpu-export-start').value=state.time.toFixed(2);
  $('gpu-export-start').max=String(state.film.duration);
  $('gpu-export-duration').max=String(Math.max(0,state.film.duration-finite($('gpu-export-start').value)));
  $('gpu-export-start').disabled=busy||mode!=='interval';
  $('gpu-export-duration').disabled=busy||mode==='full';
  const p=exportPlan(), el=$('gpu-export-spec');
  el.dataset.invalid=String(!p);
  el.textContent=p?`${p.start.toFixed(2)}–${(p.start+p.duration).toFixed(2)} s de escena · clip ${p.duration.toFixed(3).replace(/\.?0+$/,'')} s · ${p.count} fotogramas · ${p.width} × ${p.height} · ${p.fps} FPS · ${p.samples} muestras/fotograma`:rectLightAdvertised(state.film)?RECT_OFFLINE_UNAVAILABLE:'No hay fotogramas en este intervalo. Cambia el inicio o la duración.';
  $('gpu-export').disabled=busy||!apiPresent||!p;
  $('gpu-export').textContent=mode==='full'?'▶ Renderizar todo y ver':'▶ Renderizar clip y ver';
}
const perfTime=ms=>Number.isFinite(ms)&&ms>=0?formatMs(ms):'—';
const perfCount=n=>Number.isFinite(n)&&n>=0?Math.round(n).toLocaleString('es-ES'):'—';
function renderPerformanceSummary(shown){
 const box=$('gpu-perf-summary');
 const applicable=['rendering','benchmark'].includes(state.metricTask)&&(!!operation||state.actualWidth!==null);
 box.hidden=!applicable;if(!applicable)return;
 const info=state.renderer?.info||state.info||{};
 const actual=state.actualWidth!==null&&state.actualHeight!==null;
 const mode=actual?(state.mobileModeActual==='balanced'?'Equilibrada':state.mobileModeActual==='safe'?'Segura':'Estándar'):'pendiente';
 const dimensions=actual?state.actualWidth+'×'+state.actualHeight:'solicitado '+state.width+'×'+state.height;
 const triangles=state.frameTriangleCount;
 const elapsed=state.taskStartMs!==null&&operation?localTime()-state.taskStartMs:state.taskElapsedMs;
 const trace=Number.isFinite(info.totalTraceMs)?info.totalTraceMs:Number.isFinite(info.traceMs)?info.traceMs:null;
 const filter=Number.isFinite(info.totalFilterMs)?info.totalFilterMs:Number.isFinite(info.filterMs)?info.filterMs:null;
 const measured=state.actualWidth!==null&&state.firstSampleMs!==null;
 const split=measured&&trace!==null&&filter!==null;
 const config=dimensions+' · '+shown+'/'+state.target+' spp · '+mode+(state.retryCount?' (1 reintento)':'')+' · '+perfCount(triangles)+' triáng.'+(state.hasFrame&&state.outputSamples<shown?' · vista '+state.outputSamples+' spp':'');
 const times='Prep '+perfTime(actual?state.prepMs:null)+' · 1ª visible '+perfTime(state.firstVisibleMs)+' · '+(split?'GPU '+perfTime(trace)+' · filtro '+perfTime(filter):'GPU/filtro '+perfTime(measured?state.sampleMs:null))+' · verif. '+perfTime(measured?state.verificationMs:null)+' · total '+perfTime(elapsed);
 const prep=state.framePreparation;
 const worker=prep?.source==='worker-pack'?' · Escena/BVH Worker '+perfTime(prep.wallMs)+' (carga '+perfTime(prep.loadWallMs)+'; cálculo escena '+perfTime(prep.timings?.frameMs)+'; ajustes '+perfTime(prep.timings?.adjustMs)+'; BVH '+perfTime(prep.timings?.buildMs)+'; parámetros/ropes/sondas '+perfTime(prep.timings?.paramsMs+prep.timings?.escapesMs+prep.timings?.probeMs)+'; pack/subida/esperas '+perfTime(prep.packUploadWallMs)+')':prep?.source==='worker'?' · Escena Worker '+(prep.cached?'en caché':perfTime(prep.wallMs))+(prep.timings?.frameMs!==undefined?' ('+(prep.cached?'cálculo CPU previo ':'cálculo CPU ')+perfTime(prep.timings.frameMs)+')':''):'';
 const startup=state.initKind==='new'?info.startupTimings:null;
 const init=state.initKind==='reused'?'dispositivo reutilizado':state.initKind==='new'?'nuevo dispositivo '+perfTime(state.initMs):perfTime(null);
 const stages=startup?' (adaptador '+perfTime(startup.adapterMs)+'; dispositivo '+perfTime(startup.deviceMs)+'; info WGSL trazado/post '+perfTime(startup.traceInfoMs)+' / '+perfTime(startup.presentInfoMs)+'; pipelines trazado/post '+perfTime(startup.tracePipelineMs)+' / '+perfTime(startup.presentPipelineMs)+')':'';
 const details='Inicialización: '+init+stages+worker+' · BVH CPU '+perfTime(actual?info.buildMs:null)+' · 1ª muestra GPU '+perfTime(state.firstSampleMs)+' · presentación extra '+perfTime(state.presentationMs||null)+' · '+state.presentations+' presentaciones'+(Number.isFinite(info.tileSize)?' · bloques '+info.tileSize+' px'+(info.tileBatch?' × '+info.tileBatch+' por espera':''):'')+(state.retryMs?' · intento equilibrado fallido '+perfTime(state.retryMs):'')+(info.traversalDetail?' · '+info.traversalDetail:'')+'. Los tiempos de traza y filtro incluyen esperas de la GPU; 1ª visible y total son tiempo transcurrido.';
 $('gpu-perf-config').textContent=config;$('gpu-perf-times').textContent=times;$('gpu-perf-details-text').textContent=details;
}
function refreshMetrics() {
  const shown=state.awaitingFirst?0:state.prepared && state.renderer ? (Number(state.renderer.samples)||0) : state.samples;
  $('gpu-samples-stat').textContent=(shown>state.target?shown+' completadas (meta '+state.target+')':shown+' / '+state.target)+(state.frameVerification&&!verificationValid(state.frameVerification)?' · no válido':'')+(state.hasFrame&&state.outputSamples<shown?' · vista '+state.outputSamples+' spp':'');
  $('gpu-progress').max=Math.max(1,state.target);$('gpu-progress').value=Math.min(shown,state.target);
  renderPerformanceSummary(shown);
  $('gpu-elapsed').textContent=state.taskStartMs!==null&&operation?formatMs(localTime()-state.taskStartMs):state.taskElapsedMs>0?formatMs(state.taskElapsedMs):state.prepared?formatMs(state.initMs+state.prepMs+state.computeMs):'—';
  $('gpu-res-stat').textContent=state.prepared&&state.renderer?state.renderer.width+' × '+state.renderer.height:'—';
  $('gpu-rate').textContent=state.computeMs>0&&shown>0?(shown*1000/state.computeMs).toFixed(2)+' muestras/s':'—';
  const report=state.renderer?.info||{};
  $('gpu-timing').textContent='Preparación escena/BVH y subida: '+(state.prepared?formatMs(state.prepMs):'—')+
    (state.prepared&&Number.isFinite(report.buildMs)?(report.geometryReused?' · BVH reutilizada':' · BVH CPU: '+formatMs(report.buildMs)):'')+
    ' · Traza/filtro GPU: '+(state.sampleMs>0?formatMs(state.sampleMs):'—')+' · Verificación: '+(state.verificationMs>0?formatMs(state.verificationMs):'—')+' · Presentación: '+(state.presentationMs>0?formatMs(state.presentationMs):'—')+
    (state.initKind==='new'?' · Inicialización: '+formatMs(state.initMs):state.initKind==='reused'?' · Dispositivo reutilizado':'')+
    (state.presentations?' · '+state.presentations+' presentaciones · último lote '+state.batchSize+' spp':'')+
    (state.retryMs?' · intento equilibrado fallido: '+formatMs(state.retryMs):'');
  const remaining=Math.max(0,state.target-shown);
  const sameFrame=state.frameKey===key() || state.mode==='benchmark';
  $('gpu-still-estimate').textContent=state.prepared&&sameFrame&&state.sampleEstimateMs>0&&state.presentations>=2
    ? remaining===0?'Muestras objetivo alcanzadas.':(state.mode==='paused'?'Al reanudar, aprox. ':'Restante aprox. ')+formatMs(remaining*state.sampleEstimateMs)+' de cálculo (estimación, puede variar).'
    : 'Estimación: disponible cuando se midan las primeras muestras.';
  if(operation&&state.mode==='diagnostic'||state.diagnosticVisible&&!operation){const count=operation?diagnosticProgress:1;$('gpu-samples-stat').textContent=count+' / 1 · diagnóstico';$('gpu-progress').max=1;$('gpu-progress').value=count;if(!operation&&diagnosticMeta)$('gpu-res-stat').textContent=diagnosticMeta.width+' × '+diagnosticMeta.height+' (diagnóstico)';}
}
function refreshControls() {
  refreshPB();syncDiagnosticControls();
  const busy=!!operation||loadingProject||pbCaptureInFlight;
  const stillBusy=busy&&state.mode==='rendering';
  const canGpu=apiPresent;
  parameterPanel?.setDisabled(busy&&!stillBusy);
  $('gpu-live-toggle').disabled=busy;$('gpu-live-physical').disabled=busy||!apiPresent;$('gpu-live-ar').disabled=busy||!apiPresent;
  const same=state.frameKey===key();
  $('gpu-start').disabled=!canGpu||busy;
  $('gpu-start').textContent=state.mode==='paused'&&same?'▶ Reanudar':state.hasFrame&&same?'↻ Reiniciar':'▶ Iniciar';
  $('gpu-pause').disabled=!stillBusy||desiredPause;
  $('gpu-cancel').disabled=!busy&&previewBuildRAF===null&&state.previewMode==='off';
  $('gpu-download').disabled=busy||!outputExact()||!verificationValid(state.frameVerification);
  $('gpu-recovery-raster').disabled=busy;$('gpu-recovery-retry').disabled=busy||!canGpu;$('gpu-recovery-quick').disabled=busy||!canGpu;
  $('gpu-readback-view').hidden=busy||!outputExact()||!verificationValid(state.frameVerification);
  $('gpu-film').disabled=!!operation||pbCaptureInFlight;
  $('gpu-resolution').disabled=busy;
  $('gpu-samples').disabled=busy;$('gpu-mobile-mode').disabled=busy||!canGpu;
  for(const n of [1,8,16,32]){const btn=$('gpu-spp-'+n);btn.disabled=busy;btn.setAttribute('aria-pressed',String(state.target===n));}
  $('gpu-bench-config').textContent=state.film?`${state.film.title} · ${state.time.toFixed(2)} s · ${state.width}×${state.height} · ${state.target} spp`:'—';
  // Time scrub may cancel a still after its current compute submission.
  $('gpu-time').disabled=busy&&!stillBusy;
  $('gpu-adapter-test').disabled=!canGpu||busy;
  $('gpu-benchmark').disabled=!canGpu||busy;
  $('gpu-export').disabled=!canGpu||busy;
  $('gpu-export-fps').disabled=busy;
  $('gpu-export-mode').disabled=busy;
  $('gpu-export-cancel').disabled=!busy||state.mode!=='export';
  for(const id of ['gpu-preset-1','gpu-preset-2','gpu-preset-5','gpu-preset-all'])$(id).disabled=busy;
  refreshExportPlan();
  // Only the final still route is enabled. No point substitute, no live
  // rendering, local/physical comparisons, diagnostics or automatic play.
  if(rectLightAdvertised(state.film)){
    for(const id of ['gpu-live-toggle','gpu-live-physical','gpu-live-ar','gpu-diagnostic-toggle','gpu-adapter-test','gpu-benchmark','gpu-export','gpu-export-fps','gpu-export-mode','gpu-export-start','gpu-export-duration','gpu-preset-1','gpu-preset-2','gpu-preset-5','gpu-preset-all','gpu-recovery-raster','gpu-recovery-quick'])$(id).disabled=true;
    $('gpu-live-toggle').checked=false;$('gpu-start').disabled=!canGpu||busy||state.rectInspectionBlocked;
    $('gpu-pause').disabled=true;$('gpu-pb-toggle').hidden=true;$('gpu-triple-toggle').hidden=true;
  }
}
function readAdapterInfo(value) {
  // Native GPUAdapter.info or renderer metadata (may be privacy-redacted).
  if(!value)return;
  const fields=value.adapterInfo || value.adapter || value.info || value;
  const names=['vendor','architecture','device','description']
    .map(k=>typeof fields?.[k]==='string'?fields[k].trim():'').filter(Boolean);
  const fallback=fields?.isFallbackAdapter===true||value.isFallbackAdapter===true;
  const identifiable=names.join(' / ');
  const software=fallback||/swiftshader|llvmpipe|lavapipe|software raster|warp/i.test(identifiable);
  state.software=software;state.adapterInfo=fields;
  $('gpu-adapter').textContent=(identifiable||'Identidad no revelada por el navegador')+
    (software?' · Adaptador software/fallback; no es prueba de una GPU física.':' · Adaptador WebGPU local. El navegador no certifica el hardware real.');
  $('gpu-compat').textContent=software?'WebGPU · software/fallback':'WebGPU · adaptador disponible';
  if(state.ready)$('gpu-badge').textContent=software?'WEBGPU · SOFTWARE':'WEBGPU · ADAPTADOR LOCAL';
}
async function ensureRenderer(signal) {
  const finiteVolume=finiteDryAdvertised(state.film);
  if(finiteVolume&&state.mobileModeRequested==='safe')throw Error('Niebla finita requiere modo Equilibrada (o Auto); Segura no está verificada.');
  const requested=finiteVolume?'balanced':state.mobileModeRequested;
  if(state.renderer?.isUsable!==false&&state.renderer&&rendererModeRequested===requested){
    if(state.initKind===null)state.initKind='reused';
    return state.renderer;
  }
  if(state.renderer)forgetDevice({preserveCount:false});
  announce('Solicitando el adaptador y compilando el motor WebGPU…');
  const begin=localTime();
  let created=null,creationLoss=null;
  const {WebGpuRenderer}=await rendererModule(signal);
  const r=await WebGpuRenderer.create(canvas,{mobileMode:requested,traversal:requested==='auto'?'auto':'compat',onStatus:m=>{
    const text=typeof m==='string'?m:m?.message||m?.phase;
    if(m?.state==='device-lost'||isDeviceLoss(text)){
      creationLoss=text||'WebGPU device lost';
      if(created){lostNotices.set(created,creationLoss);if(state.renderer===created&&!operation){state.error=creationLoss;reportDeviceLoss(creationLoss);refreshControls();refreshMetrics();}}
      return;
    }
    if(operation&&!operation.signal.aborted&&m?.state==='sampling-progress'){
      const phase=m.stage==='post'?'Filtro final del lote':'Traza GPU';
      const progress=phase+' · '+(m.stage==='compute'?'muestra '+m.sample+'/'+state.target+' · ':'')+'bloques '+m.completedTiles+'/'+m.totalTiles;
      stageMessage=progress;$('gpu-status').textContent=progress;
      return;
    }
    if(text&&operation&&!operation.signal.aborted)announce(text);
  }});
  created=r;state.renderer=r;rendererModeRequested=requested;state.ready=true;state.initMs=localTime()-begin;state.initKind='new';
  state.mobileModeActual=r.info?.mobileMode||null;
  $('gpu-mobile-mode-status').textContent=state.mobileModeActual?(finiteVolume?'Niebla finita requiere compat-direccional · ':'')+(state.mobileModeActual==='safe'?'Segura':'Equilibrada')+' activa · '+(r.info?.tileSize||'—')+' px por bloque'+(r.info?.tileBatch?' · '+r.info.tileBatch+' bloques por espera':'')+'. Misma resolución y muestras.':'Ruta de dispositivo estándar; no se cambia la calidad.';
  if(creationLoss||r.lost){const reason=creationLoss||r.lost;lostNotices.set(r,reason);throw Error('WebGPU device lost: '+reason);}
  state.info=r.info;readAdapterInfo(r.info);
  if(signal.aborted)throw new DOMException('Cancelado','AbortError');
  return r;
}
function clearCurrentFrame() {
  packedFrame=null;
  if(!operation)invalidatePB();
  clearFrameVerification();$('gpu-recovery-retry').textContent='Reintentar WebGPU';
  state.prepared=false; state.frameKey=null;state.frameTime=null;state.hasFrame=false;state.samples=0;state.outputSamples=0;state.lastOutputAt=0;state.prepMs=0;state.computeMs=0;state.sampleMs=0;state.verificationMs=0;state.presentationMs=0;state.firstSampleMs=null;state.firstVisibleMs=null;state.actualWidth=null;state.actualHeight=null;state.frameTriangleCount=null;state.presentations=0;state.batchSize=0;state.sampleEstimateMs=0;
  canvas.hidden=true;$('gpu-empty').hidden=hasPreview();$('gpu-badge').hidden=true;
  refreshMetrics();
}
function updatePhysicalBadge(){
  if(!state.hasFrame)return;
  if(rectLightAdvertised(state.film)&&state.frameKey!==key()){$('gpu-badge').textContent='VISTA ANTERIOR · RECTÁNGULO R CAMBIADO';return;}
  const done=state.samples===state.target&&outputExact()&&verificationValid(state.frameVerification);
  const stale=state.outputSamples<state.samples;
  $('gpu-badge').textContent=(state.software?'WEBGPU SOFTWARE':'WEBGPU LOCAL')+(state.renderer?.info?.experimentalRectLight?' · RECTÁNGULO R EXPERIMENTAL':rectLightAdvertised(state.film)?' · RECTÁNGULO OFF':state.renderer?.info?.finiteVolume?' · NIEBLA FINITA R · '+state.renderer.info.pointLightCount+' LUCES CON SOMBRAS'+(state.renderer.info.combinedLightBloom?' · BLOOM GAUSSIANO R':''):state.renderer?.info?.combinedLightBloom?' · '+state.renderer.info.combinedLightBloom.pointLights+' LUCES CON SOMBRAS · BLOOM GAUSSIANO R':'')+' · '+(done?'FINAL ':state.renderer?.info?.finiteVolume&&state.samples===state.target&&!finiteMaskConcordant(state.frameVerification)?'NO VERIFICADO ':stale?'VISTA '+state.outputSamples+' spp · ACUMULADAS ':'PROGRESIVO ')+state.samples+'/'+state.target+' spp · '+state.frameParameterMode;
}
function showFrame() {
  state.awaitingFirst=false;state.hasFrame=true;state.samples=state.renderer.samples;state.outputSamples=actualOutputSamples(state.renderer);state.lastOutputAt=localTime();
  hideLivePreview({preserveBackup:true});
  canvas.hidden=false;$('gpu-empty').hidden=true;$('gpu-badge').hidden=false;
  updatePhysicalBadge();refreshMetrics();
}
function requirePackSelection(options,signal){
  if(signal.aborted||!workerPackScope()||selectionEpoch!==options.pack.epoch||!packSelected(options.pack)||key()!==options.frameKey||state.time!==options.time||state.width!==options.width||state.height!==options.height||state.parameters?.mode!==options.parameterMode)throw cancelled();
}
function packTraversal(r){
  const info=r?.info,detail=info?.traversalDetail;
  return info?.traversal==='threaded-compat'&&((info.mobileMode==='balanced'&&detail==='directional-xz-ropes')||(info.mobileMode==='safe'&&detail==='escape-left-first'))?detail:null;
}
function packReceiptMatches(r,options,generation){
  const p=r?.getOrdinaryWorkerReceipt?.();
  return !!p&&Number.isSafeInteger(generation)&&generation>0&&p.generation===generation&&p.projectId===options.pack.id&&p.moduleName===options.pack.moduleName&&p.time===options.time&&p.parameterMode===options.parameterMode&&p.parameterKey===parameterSettingsKey(options.parameters)&&p.width===options.width&&p.height===options.height&&p.traversalDetail===packTraversal(r)&&r.width===options.width&&r.height===options.height&&r===state.renderer;
}
function requirePackedFrame(binding,r,signal){
  if(!binding)return;
  if(r?.lost||lostNotices.has(r))throw Error('WebGPU device lost: '+(r.lost||lostNotices.get(r)));
  requirePackSelection(binding.options,signal);
  if(packedFrame!==binding||state.frameKey!==binding.options.frameKey||state.frameParameterMode!==binding.options.parameterMode||r.isUsable===false||!packReceiptMatches(r,binding.options,binding.generation))throw Error('El fotograma Worker R no conserva la generación y selección acreditadas.');
}
async function reopenPackOwner(options,signal){
  requirePackSelection(options,signal);
  const old=currentFramePreparation();
  if(old)return old;
  releaseFramePreparation();
  const client=createFramePreparation();if(!client)throw Error('Worker R no disponible para reintentar la preparación.');
  const {id,moduleName}=options.pack;
  const owner=framePreparation={client,id,moduleName,loaded:false,raw:null,time:null,timings:null,loadWallMs:null,packCold:true,packConsumed:false};
  const query=new URLSearchParams({film:id,t:String(options.time)});if(moduleName)query.set('module',moduleName);
  const start=localTime();
  try{
    const found=await client.load(query,{defaultTime:options.time,prepareFrame:false,signal});
    requirePackSelection(options,signal);
    if(framePreparation!==owner||found.warning||found.film?.id!==id||found.moduleName!==moduleName||found.time!==options.time||found.film.duration!==options.film.duration||found.film.fps!==options.film.fps||found.raw!==undefined||protectedPackFilm(found.film))throw Error(found.warning||'El reintento Worker no acredita la selección original.');
    owner.loaded=true;owner.time=found.time;owner.timings=found.timings;owner.loadWallMs=localTime()-start;return owner;
  }catch(error){if(framePreparation===owner)releaseFramePreparation();throw error;}
}
function requireRectStill(options,r=null){
 if(!options.rectScope)return;
 if(!rectLightAdvertised(state.film)||!rectLightAdvertised(options.film)||state.rectInspectionBlocked||state.previewMode!=='off'||options.worker||options.pack||key()!==options.frameKey||state.parameters?.mode!==options.parameterMode)throw Error('RectLight R: encuadre o ajustes modificados');
 assertRectLightParameters(options.film,options.parameters);
 if(r&&(r.width!==options.width||r.height!==options.height||!!r.info?.experimentalRectLight!==options.rectActive||options.rectActive&&r.info?.rectUniformBytes!==512))throw Error('RectLight R: el motor no acredita la ruta física y el uniforme correctos');
}
async function prepareFrame(options,signal) {
  requireRectStill(options);clearCurrentFrame();
  announce(options.pack?'Preparando R con geometría y BVH en el mismo Worker…':options.worker?'Preparando el fotograma en un Worker. El BVH y la GPU se preparan después.':'Preparando geometría y BVH en la ruta local. La cancelación se aplicará cuando termine esta etapa.');
  await nextPaint();
  if(signal.aborted)throw cancelled();
  let r=null,packUsed=false,packWallMs=0;
  if(options.pack){
    requirePackSelection(options,signal);
    r=await ensureRenderer(signal);
    requirePackSelection(options,signal);
    if(packTraversal(r)&&typeof r.setOrdinaryWorkerFrame==='function'&&typeof r.getOrdinaryWorkerReceipt==='function'&&r.supportsPreviewCancellation===true){
      // A retry never performs a second raw preparation. If the owner was
      // closed by failure/loss, load the exact metadata again inside this job.
      const owner=await reopenPackOwner(options,signal);
      requirePackSelection(options,signal);
      options.pack.attempted=true;owner.packConsumed=true;markPackRetry();
      const begin=localTime();perfMark('render-worker-pack-start');
      const priorGeneration=r.getOrdinaryWorkerReceipt()?.generation??0;
      await r.setOrdinaryWorkerFrame(owner.client,{time:options.time,parameters:options.parameters,width:options.width,height:options.height,signal});
      requirePackSelection(options,signal);
      const receipt=r.getOrdinaryWorkerReceipt();
      if(!packReceiptMatches(r,options,receipt?.generation)||receipt.generation<=priorGeneration||r.samples!==0||actualOutputSamples(r)!==0)throw Error('El motor no acredita la preparación Worker R exacta.');
      const loadWallMs=owner.loadWallMs??0;owner.loadWallMs=null;
      const packUploadWallMs=localTime()-begin;
      packWallMs=packUploadWallMs+loadWallMs;
      state.framePreparation={source:'worker-pack',cached:false,wallMs:packWallMs,timings:receipt.timings,loadWallMs,packUploadWallMs,receipt:{...receipt}};
      packedFrame={options,generation:receipt.generation};packUsed=true;perfMark('render-worker-pack-end');
    }else{
      // The sole permitted fallback boundary is actual preflight before an
      // attempt. Once a pack was attempted, retry must continue that route.
      if(options.pack.attempted||options.pack.retry)throw Error('El reintento Worker R exige una ruta compatible segura o equilibrada.');
      clearPackRetry();
      if(options.worker)options.worker.packConsumed=true;
      options.pack=null;
    }
  }
  const frameStart=localTime();perfMark('render-frame-start');
  const ordinary=packUsed?null:await frameFromSnapshot(options,signal),ordinaryFrame=ordinary?.frame??null;
  if(options.rectScope)options.rectActive=hasRectLightDescriptor(ordinaryFrame);requireRectStill(options);
  if(!packUsed)state.framePreparation=ordinary?.preparation??null;
  const frameMs=localTime()-frameStart;perfMark('render-frame-end');
  if(signal.aborted)throw cancelled();
  if(!r)r=await ensureRenderer(signal);
  requireRectStill(options);
  const start=localTime();
  // Frame computation, BVH build and upload measured together.
  if(!packUsed)await r.setFrame(ordinaryFrame,{width:options.width,height:options.height,reuseKey:options.rectScope?null:options.reuseKey});
  requireRectStill(options,r);
  // The cold module load is in packWallMs; do not count modulePrepMs twice.
  state.prepMs=localTime()-start+frameMs+(packUsed?packWallMs:(options.modulePrepMs||0));state.prepared=true;state.actualWidth=Number(r.width)||options.width;state.actualHeight=Number(r.height)||options.height;state.frameTriangleCount=Number.isFinite(r.info?.triangleCount)?r.info.triangleCount:null;
  state.frameKey=options.frameKey;state.frameTime=options.time;state.frameParameterMode=options.parameterMode;state.samples=Number(r.samples)||0;
  state.info=r.info;
  refreshMetrics();
  if(signal.aborted)throw cancelled();
  if(packUsed)requirePackedFrame(packedFrame,r,signal);
  return r;
}
function getStillOptions({allowPack=false}={}) {
  const snapshot=frameRequestSnapshot(),retry=packSelected(packRetrySelection);
  const cold=allowPack&&workerPackScope()&&(retry||snapshot.worker?.packCold&&!snapshot.worker.packConsumed);
  const pack=cold?{...packSelectionId(),epoch:selectionEpoch,retry,attempted:false}:null;
  return{...snapshot,rectScope:rectLightAdvertised(state.film),width:state.width,height:state.height,target:state.target,frameKey:key(),reuseKey:sceneReuseKey(),parameterMode:state.parameters.mode,modulePrepMs,pack};
}
function runTask(mode,fn,{resume=false}={}) {
  if(mode!=='rendering'&&rejectRectAlternative())return false;
  if(operation||loadingProject||pbCaptureInFlight||!apiPresent)return false;
  invalidatePreviewBuild({forgetIntent:true});
  if(mode!=='diagnostic'&&state.diagnosticVisible)closeDiagnostic();
  const compareMode=state.compareActive?state.parameters?.mode:null,compareSnapshot=compareMode?compareWipe?.snapshot(compareMode):null;
  const arWasActive=state.physicalCompareActive,arMode=state.parameters?.mode,arSnapshot=arWasActive&&arPair&&arRequest&&arPair.pairKey===arRequest.pairKey?(arMode==='A'?arPair.a:arPair.b):null;
  const previewFrame=lastPreviewFrame;
  const requestedKey=key(),requestedMode=state.parameters?.mode;
  const matched=mode==='rendering'&&state.previewVisible==='raster'&&previewFrame?.mode==='raster'&&
    previewFrame.frameFingerprint===requestedKey&&previewFrame.projectKey===state.film?.id&&previewFrame.time===state.time&&
    previewFrame.parameterMode===requestedMode&&!!previewFrame.comparison===!!compareMode;
  const preserved=mode==='rendering'&&pbPreview?.frameKey===requestedKey&&pbPreview?.mode===requestedMode;
  const exactRaster=mode==='rendering'&&state.previewMode==='raster'&&!preserved&&!!previewFrame?{
   frame:async()=>{if(controller.signal.aborted)throw cancelled();return (await frameFromSnapshot(frozenFrame,controller.signal)).frame;},options:{aspect:state.width/state.height,projectKey:state.film?.id}
  }:null;
  const frozenFrame=exactRaster?frameRequestSnapshot():null;
  invalidatePB({keepPreview:preserved});
  if(state.compareActive)stopCompare();if(arWasActive)stopPhysicalCompare();
  const controller=new AbortController();operation=controller;desiredPause=false;state.mode=mode;state.metricTask=mode;state.error=null;state.taskStartMs=(moduleLoadedAt||localTime())-(resume?state.taskElapsedMs:0);moduleLoadedAt=0;modulePrepMs=0;if(!resume){state.taskElapsedMs=0;state.retryCount=0;state.retryMs=0;state.initMs=0;state.initKind=null;state.actualWidth=null;state.actualHeight=null;state.frameTriangleCount=null;state.firstVisibleMs=null;state.firstSampleMs=null;state.framePreparation=null;}
  setOutputView(false);
  const restorePreview=mode==='checking'&&hasPreview();
  state.awaitingFirst=mode!=='checking'&&!resume;
  $('gpu-live-status').textContent='Conservando la vista anterior hasta recibir un fotograma WebGPU.';
  announce(mode==='checking'?'Comprobando compatibilidad WebGPU…':mode==='diagnostic'?'Preparando diagnóstico físico de una muestra…':'Preparando render '+state.width+' × '+state.height+' · '+state.target+' spp. Manteniendo imagen anterior.');
  startStageClock();refreshControls();refreshMetrics();
  active=(async()=>{
    try {
      const previewCapture=await pauseAndHoldPreview({preserveFinal:mode!=='checking'&&!resume,compareSnapshot,compareMode,matched,exactRaster,arWasActive,arSnapshot,arMode});
      if(previewCapture.blob instanceof Blob&&previewCapture.blob.size>0&&key()===requestedKey&&state.parameters?.mode===requestedMode&&!controller.signal.aborted){
        const info=previewCapture.recalculated??previewFrame;
        pbPreview={blob:previewCapture.blob,frameKey:requestedKey,mode:requestedMode,width:info.width,height:info.height,recalculated:!!previewCapture.recalculated};
      }
      if(mode!=='checking'&&!resume)clearCurrentFrame();
      if(controller.signal.aborted)throw new DOMException('Cancelado','AbortError');
      await fn(controller.signal);
      if(state.renderer&&(state.renderer.lost||lostNotices.has(state.renderer)))throw Error('WebGPU device lost: '+(state.renderer.lost||lostNotices.get(state.renderer)));
      if(controller.signal.aborted)throw new DOMException('Cancelado','AbortError');
      if(state.mode!=='paused')state.mode='idle';
    } catch(e) {
      if(e?.name==='AbortError'||controller.signal.aborted){
        if(rectLightAdvertised(state.film)){
          state.prepared=false;state.frameKey=null;state.mode='idle';if(state.hasFrame)updatePhysicalBadge();
          if(state.heldVisible)$('gpu-live-label').textContent='VISTA ANTERIOR · RECTÁNGULO R CANCELADO';
          announce('Fotograma rectangular cancelado. Pulsa Iniciar para un render completo nuevo.');
        }else{
        state.mode=state.prepared?'paused':'idle';
        if(mode==='export'){
          $('gpu-export-result').textContent='Exportación cancelada. No se creó un archivo completo.';
          announce('Exportación cancelada. El resultado anterior, si existe, sigue disponible.');
        }else if(mode==='diagnostic')announce('Diagnóstico cancelado. No se publica una captura parcial.');
        else if(mode==='rendering'&&packSelected(packRetrySelection))announce('Render Worker R detenido. No se conserva una acumulación incompleta; puedes pulsar Iniciar para reintentar sin pasar por la ruta raw.');
        else announce('Trabajo detenido. Las muestras ya completadas no se han descartado.'+(state.hasFrame&&state.outputSamples<state.samples?' La imagen visible conserva '+state.outputSamples+' spp; pulsa Reanudar para continuar.':''));
        }
      }else{
        state.mode='idle';state.autoScrub=false;state.error=String(e?.message||e);
        if(e?.name==='FrameVerificationError'){invalidateUnverifiedFrame();if(mode==='benchmark')$('gpu-bench-result').textContent='Medición no válida: '+state.error;}
        if(state.renderer&&state.renderer.samples===0&&state.hasFrame)clearCurrentFrame();
        const lostReason=state.renderer?.lost||(state.renderer&&lostNotices.get(state.renderer));
        const loss=isDeviceLoss(state.error)||!!lostReason;
        if(loss)reportDeviceLoss(isDeviceLoss(state.error)?state.error:lostReason);else if(state.renderer?.isUsable===false)forgetDevice();
        if(hasPreview()){canvas.hidden=true;$('gpu-badge').hidden=true;$('gpu-empty').hidden=true;$('gpu-live-label').hidden=false;$('gpu-live-label').textContent='VISTA ANTERIOR · RENDER NO COMPLETADO';}
        if(/no hay adaptador|no WebGPU adapter/i.test(state.error)){ $('gpu-compat').textContent='WebGPU API disponible · sin adaptador'; $('gpu-adapter').textContent='No hay adaptador WebGPU disponible en este navegador. Comprueba la aceleración gráfica o abre el sitio en tu navegador físico.'; }
        if(mode==='export')$('gpu-export-result').textContent='Error en exportación: '+state.error;
        if(mode==='diagnostic'&&state.diagnosticVisible)markDiagnosticStale('Diagnóstico anterior · actualización no completada');
        const advice=rectLightAdvertised(state.film)?' Ruta R sin P ni sustitución puntual. Reintenta con los ajustes originales.':e?.name==='FrameVerificationError'?' No se ha aceptado como final. Vuelve a la vista 3D o prueba de nuevo WebGPU.':/memory|memoria|storage|buffer limit|device lost|out.of.memory|allocation/i.test(state.error)?' Prueba una escena más ligera como KINEMA y resolución 480p; vuelve a pulsar Iniciar.':' Si no hay adaptador, prueba Chrome con WebGPU compatible. Puedes mantener la vista 3D.';
        if(!loss){const reason=e?.name==='FrameVerificationError'?verificationDetails(state.frameVerification||{status:'unavailable'}):describeGpuError(state.error);announce('No se pudo completar WebGPU: '+reason+'.'+advice,'error');}
      }
    } finally {
      state.taskElapsedMs=localTime()-state.taskStartMs;state.taskStartMs=null;
      operation=null;active=null;state.awaitingFirst=false;
      if(state.renderer&&(state.renderer.lost||lostNotices.has(state.renderer))){state.error=state.renderer.lost||lostNotices.get(state.renderer);reportDeviceLoss(state.error);}
      if(!state.error&&state.mode!=='paused'&&state.hasFrame&&!state.heldVisible)releaseHeld();
      stopStageClock();refreshControls();refreshMetrics();
      if(rectLightAdvertised(state.film)){pendingPreview=false;pendingScrub=false;$('gpu-live-status').textContent=rectNotice();}
      else if(pendingPreview||restorePreview){const invalidateFinal=pendingPreview;pendingPreview=false;pendingScrub=false;requestLivePreview({invalidateFinal});}
      else if(pendingScrub){pendingScrub=false;setTimeout(()=>{if(!operation&&state.autoScrub)startStill(false)},0);}
      else if(mode==='diagnostic')$('gpu-live-status').textContent=state.diagnosticVisible?(state.diagnosticStale?'Diagnóstico anterior conservado.':'Diagnóstico visual disponible · elige un canal.'):'Diagnóstico no completado · vista anterior conservada si estaba disponible.';
      else if(state.previewMode!=='off')$('gpu-live-status').textContent=state.error?(hasPreview()?'No se ha sustituido la vista anterior. Puedes editarla o reintentar el render.':'El dispositivo no completó WebGPU. Puedes volver a la vista 3D.'):(hasPreview()?'Vista anterior conservada. Pulsa Iniciar para continuar.':'Render WebGPU separado. Al editar un parámetro se reactiva la vista previa.');
    }
  })();
  return true;
}
function chooseSampleBatch(completed,target,msPerSample,mobileMode=null) {
  const remaining=target-completed;
  if(remaining<=0)return 0;
  if(completed===0)return 1; // first completed picture is visible as soon as possible
  // Bound compute submissions. Aim for roughly 160ms between presentations
  // with 1–8 samples (except the final one). This reduces repeated postfilter
  // work without changing the user-requested sample or resolution budget.
  if(mobileMode==='balanced'||mobileMode==='safe')return Math.min(remaining,mobileMode==='safe'||msPerSample>=1000?2:4);
  const adapt=msPerSample>0?Math.floor(160/msPerSample):2;
  return Math.min(remaining,clamp(adapt,1,8));
}
async function sampleLoop(r,target,signal,onStep,rectOptions=null) {
  const guardRect=()=>{if(rectOptions){if(signal.aborted)throw cancelled();requireRectStill(rectOptions,r);}};
  const binding=packedFrame,deferred=!rectOptions&&canDeferFilter(r);
  guardRect();
  requirePackedFrame(binding,r,signal);
  for(let i=Number(r.samples)||0;i<target;) {
    if(signal.aborted||desiredPause)break;
    guardRect();
    const count=chooseSampleBatch(i,target,state.sampleEstimateMs,r.info?.mobileMode);
    const before=localTime(),previous=i,next=i+count;
    const reveal=canvas.hidden||!state.hasFrame,firstReveal=state.firstVisibleMs===null;
    // Exact accumulation never changes the requested sample count or pixels.
    // Balanced mobile only: keep first/final and at least every eight spp;
    // after a long gap, present once four or more fresh spp are accumulated.
    const delta=next-actualOutputSamples(r);
    const filter=!deferred||reveal||previous===0||next===target||delta>=8||(delta>=4&&before-state.lastOutputAt>=8000);
    announce('Calculando muestras '+(previous+1)+'–'+next+' de '+target+(filter?'…':' · conservando la vista de '+state.outputSamples+' spp…'));
    if(binding){
      requirePackedFrame(binding,r,signal);
      // No stale batch may commit before its exact binding is rechecked.
      await r.sample(count,{filter,present:false,shouldCancel:()=>{try{requirePackedFrame(binding,r,signal);return false;}catch{return true;}}});
      requirePackedFrame(binding,r,signal);
    }else if(rectOptions){await r.sample(count,{filter,present:false});guardRect();}
    else await r.sample(count,{filter,present:filter&&!reveal});
    const sampleElapsed=localTime()-before;state.sampleMs+=sampleElapsed;if(previous===0)state.firstSampleMs=sampleElapsed;
    i=Number(r.samples)||0;if(i!==next)throw Error('El motor no confirmó exactamente las '+count+' muestras del lote.');
    if(rectOptions||previous===0||binding&&i===target||!verificationValid(state.frameVerification)){announce('Comprobando que el fotograma contiene la geometría esperada…');const checkStart=localTime();await verifyStill(r,()=>{requirePackedFrame(binding,r,signal);guardRect();});requirePackedFrame(binding,r,signal);guardRect();state.verificationMs+=localTime()-checkStart;}
    if(filter&&actualOutputSamples(r)!==i)throw Error('La imagen filtrada no contiene todas las muestras calculadas.');
    if(rectOptions&&filter){
      guardRect();const presentStart=localTime();canvas.hidden=false;canvas.getBoundingClientRect?.();await nextPaint();guardRect();await r.present();guardRect();
      state.presentationMs+=localTime()-presentStart;if(state.firstVisibleMs===null&&state.taskStartMs!==null)state.firstVisibleMs=localTime()-state.taskStartMs;
    }else if(binding&&filter){
      requirePackedFrame(binding,r,signal);const presentStart=localTime();canvas.hidden=false;canvas.getBoundingClientRect?.();await nextPaint();
      requirePackedFrame(binding,r,signal);await r.present();requirePackedFrame(binding,r,signal);
      state.presentationMs+=localTime()-presentStart;if(state.firstVisibleMs===null&&state.taskStartMs!==null)state.firstVisibleMs=localTime()-state.taskStartMs;
    }else if(reveal&&filter){announce('Presentando primer fotograma verificado…');const presentStart=localTime();canvas.hidden=false;canvas.getBoundingClientRect?.();await nextPaint();await r.present();state.presentationMs+=localTime()-presentStart;if(state.firstVisibleMs===null&&state.taskStartMs!==null)state.firstVisibleMs=localTime()-state.taskStartMs;}
    if(!binding&&!rectOptions&&i===target){const checkStart=localTime();requirePackedFrame(binding,r,signal);await verifyStill(r,()=>{requirePackedFrame(binding,r,signal);guardRect();});requirePackedFrame(binding,r,signal);guardRect();state.verificationMs+=localTime()-checkStart;}
    const batchMs=localTime()-before;state.computeMs+=batchMs;
    state.batchSize=count;
    const measured=batchMs/count;
    state.sampleEstimateMs=state.sampleEstimateMs>0?state.sampleEstimateMs*.35+measured*.65:measured;
    if(filter){state.presentations++;showFrame();if(reveal&&firstReveal&&!signal.aborted&&verificationValid(state.frameVerification))perfMark('render-first-visible');}
    else {state.samples=i;updatePhysicalBadge();refreshMetrics();}
    if(onStep)onStep(i);
    if(signal.aborted||desiredPause)break;
    if(i<target){await nextPaint();requirePackedFrame(binding,r,signal);guardRect();}
  }
  // Pause/cancel after a fully computed accumulation-only batch: do not trace
  // any more samples. Filter just once so the retained image matches progress,
  // unless the user already changed scene/parameters or the device was lost.
  if(deferred&&r.samples>0&&actualOutputSamples(r)!==r.samples&&(desiredPause||signal.aborted)&&(!binding||!signal.aborted)&&!pendingPreview&&!pendingScrub&&r.isUsable!==false&&!r.lost&&!lostNotices.has(r)){
    const completed=r.samples,begin=localTime();
    announce('Conservando las '+completed+' muestras completadas: filtrando sin trazar nuevas muestras…');
    try{
      requirePackedFrame(binding,r,signal);
      await r.filterAccumulation({present:!binding});
      requirePackedFrame(binding,r,signal);
      if(binding){await verifyStill(r,()=>requirePackedFrame(binding,r,signal));requirePackedFrame(binding,r,signal);await r.present();requirePackedFrame(binding,r,signal);}
      if(r.samples!==completed||actualOutputSamples(r)!==completed)throw Error('La imagen retenida no coincide con las muestras completadas.');
      state.presentations++;showFrame();
    }catch(error){
      // A stale image is never promoted to FINAL or made capturable. If the
      // device is still valid, retain the previous presented view and count.
      if(binding||isDeviceLoss(error?.message||error)||r.lost||r.isUsable===false)throw error;
      state.samples=Number(r.samples)||completed;updatePhysicalBadge();refreshMetrics();
    }finally{
      const elapsed=localTime()-begin;state.sampleMs+=elapsed;state.computeMs+=elapsed;
    }
  }
}
function startStill(resume=false,{continuation=false}={}) {
  if(rectLightAdvertised(state.film)&&state.rectInspectionBlocked){rejectRectAlternative('RectLight R: inspección no admitida. Selecciona de nuevo la escena.');return false;}
  if(rectLightAdvertised(state.film))resume=false;
  if(operation||loadingProject||pbCaptureInFlight||!apiPresent)return false;
  if(!continuation)perfMark('load-request');
  if(!loadedSelection()){invalidatePreviewBuild();return loadSelectedThen(()=>startStill(resume,{continuation:true}),{measure:true,packCold:workerPackScope()});}
  refreshSettings();state.autoScrub=!rectLightAdvertised(state.film);
  const opts=getStillOptions({allowPack:true});
  // Retain original exact options on a paused packed accumulation, not a
  // later mutable parameter snapshot. A fresh prepare may use the retry marker.
  if(resume&&packedFrame&&state.prepared&&state.frameKey===opts.frameKey)opts.pack=packedFrame.options.pack;
  return runTask('rendering',async signal=>{
    let r;
    for(;;){
      try{
        if(resume&&state.prepared&&state.frameKey===opts.frameKey&&state.renderer&&state.renderer.samples<opts.target){r=state.renderer;requirePackedFrame(packedFrame,r,signal);}
        else r=await prepareFrame(opts,signal);
        announce('Calculando y acumulando muestras WebGPU…');
        await sampleLoop(r,opts.target,signal,null,opts.rectScope?opts:null);
        if(signal.aborted)throw cancelled();
        requirePackedFrame(packedFrame,r,signal);requireRectStill(opts,r);
        if(r.lost||lostNotices.has(r))throw Error('WebGPU device lost: '+(r.lost||lostNotices.get(r)));
        if(desiredPause&&r.samples<opts.target){state.mode='paused';announce('Render pausado: '+r.samples+' de '+opts.target+' muestras.'+(state.outputSamples<r.samples?' Vista de '+state.outputSamples+' spp.':'')+' Reanuda para acumular más.');}
        else if(!outputExact())throw Error('No hay imagen final filtrada con todas las muestras solicitadas.');
        else {
          if(packedFrame)clearPackRetry();
          if(!opts.rectScope&&r.samples===opts.target&&verificationValid(state.frameVerification)&&state.frameKey===opts.frameKey&&key()===opts.frameKey&&state.parameters?.mode===opts.parameterMode){
            if(pbPreview?.frameKey!==opts.frameKey||pbPreview?.mode!==opts.parameterMode)pbPreview=null;
            pbFinal={renderer:r,frameKey:opts.frameKey,time:opts.time,mode:opts.parameterMode,samples:r.samples,width:r.width,height:r.height};
          }
          announce('Fotograma terminado y comprobado: '+r.samples+' muestras · '+formatMs(localTime()-state.taskStartMs)+' total'+(state.retryCount?' · modo seguro tras recuperar dispositivo':'')+' · '+state.presentations+' presentaciones.','success');
        }
        break;
      }catch(error){
        const reason=error?.message||String(error),actual=r?.info?.mobileMode||state.renderer?.info?.mobileMode;
        const loss=isDeviceLoss(reason)||!!state.renderer?.lost||!!(state.renderer&&lostNotices.has(state.renderer));
        if(opts.rectScope||finiteDryAdvertised(state.film)||!loss||actual!=='balanced'||state.retryCount!==0||signal.aborted||desiredPause||pendingPreview||pendingScrub){
          // An attempted but failed/cancelled pack cannot leave partial/stale
          // pixels or an accumulation eligible for resume. The retry marker
          // survives until another explicit R or deliberate nonpack action.
          if(opts.pack?.attempted){if(packSelected(opts.pack))markPackRetry();const verification=error?.name==='FrameVerificationError'?state.frameVerification:null;clearCurrentFrame();if(!loss)forgetDevice({preserveCount:false});if(verification)recordVerification(verification);}
          throw error;
        }
        state.retryCount=1;state.retryMs=localTime()-state.taskStartMs;restoreRetainedPreview();forgetDevice();clearCurrentFrame();state.awaitingFirst=true;state.initMs=0;state.initKind=null;
        state.mobileModeRequested='safe';$('gpu-mobile-mode').value='safe';state.mobileModeActual=null;
        $('gpu-mobile-mode-status').textContent='La carga equilibrada perdió el dispositivo. Reintento único seguro con la misma calidad.';
        announce('La GPU perdió el dispositivo en equilibrada. Reintentando una vez en modo seguro · '+opts.width+' × '+opts.height+' · '+opts.target+' spp.');
        refreshControls();refreshMetrics();await nextPaint();
        if(signal.aborted)throw new DOMException('Cancelado','AbortError');
        r=null;
      }
    }
  },{resume:resume&&state.prepared&&state.frameKey===opts.frameKey&&state.renderer?.samples<opts.target});
}
function changeScene(id,time=null) {
  if(operation||pbCaptureInFlight)return false;
  const film=catalog.find(id)??catalog.project(id);if(!film)return false;
  clearPackRetry();++selectionEpoch;loadingProject=false;queryPending=null;modulePrepMs=0;moduleLoadedAt=0;projectLoadPromise=null;workerCompatibilitySelection=false;selectionWarning=null;
  invalidatePreviewBuild();releaseFramePreparation();if(state.previewMode!=='off')perfMark('load-request');
  changeSceneLoaded(id,time,{film});
  return loadingProject&&projectLoadPromise?projectLoadPromise:true;
}
function changeSceneLoaded(id,time=null,{film=catalog.find(id)??catalog.project(id),preview=true,blockedInspection=false}={}) {
  invalidatePreviewBuild();
  if(!film)return;
  if(state.film&&state.film.id!==id&&state.resolutionMode!=='manual'){const r=catalog.preferredResolution(id);if(!applyResolution(r)&&state.resolutionMode==='study')applyResolution([854,480],null);}
  const rectWas=rectLightAdvertised(state.film);state.rectInspectionBlocked=rectLightAdvertised(film)&&blockedInspection;
  setOutputView(false);closeDiagnostic();invalidatePB();lastPreviewFrame=null;stopCompare();invalidateAR();hideLivePreview();state.film=film;selectParameters(film);
  $('gpu-film').value=id;
  $('gpu-desc').textContent=film.description||'Escena procedural.';
  $('gpu-time').max=String(film.duration);
  $('gpu-time').value=String(normalizeProjectTime(time,film,id==='alta'?2.8:film.duration/3));
  $('gpu-export-start').max=String(film.duration);$('gpu-export-start').value='0';
  $('gpu-export-duration').max=String(film.duration);
  $('gpu-export-duration').value=String(Math.min(1,film.duration));
  $('gpu-export-fps').value=String([12,24,25,30].includes(film.fps)?film.fps:24);
  refreshSettings();
  state.mode='idle';clearCurrentFrame();
  if(rectLightAdvertised(film))enterRectStill();
  else if(rectWas){$('gpu-empty').querySelector('strong').textContent='Render bajo demanda';$('gpu-empty').querySelector('p').textContent='Elige escena, resolución y muestras. Pulsa Iniciar para usar el adaptador local.';$('gpu-live-status').textContent='Vista 3D bajo demanda. Actívala para explorar o pulsa Iniciar.';}
  refreshControls();if(preview&&state.previewMode!=='off')requestLivePreview();
}
async function checkAdapterOnly() {
 if(rejectRectAlternative())return false;
  return runTask('checking',async signal=>{
    announce('Comprobando un adaptador WebGPU sin iniciar un render.');
    const {requestWebGpuAdapter}=await rendererModule(signal);
    const adapter=await requestWebGpuAdapter(navigator.gpu);
    if(signal.aborted)throw new DOMException('Cancelado','AbortError');
    if(!adapter)throw Error('No hay adaptador WebGPU disponible');
    let info=adapter.info||{};
    if(!adapter.info&&typeof adapter.requestAdapterInfo==='function')try{info=await adapter.requestAdapterInfo();}catch{}
    readAdapterInfo({...info,isFallbackAdapter:adapter.isFallbackAdapter===true||info.isFallbackAdapter===true});
    announce(state.software?'Se detectó un adaptador software/fallback. No se ha comprobado una GPU física.':'Adaptador disponible. Aún no se ha ejecutado ninguna muestra. Pulsa Iniciar o Medir.','success');
  });
}
function runBenchmark() {
 if(rejectRectAlternative())return false;
  if(loadingProject||operation)return false;
  clearPackRetry();
  if(!loadedSelection())return loadSelectedThen(runBenchmark,{measure:true});
  refreshSettings();
  const opts=getStillOptions();
  return runTask('benchmark',async signal=>{
    const start=localTime();
    const r=await prepareFrame(opts,signal);
    const benchmarkKey=[opts.frameKey,opts.target,r.info?.mobileMode||'standard'].join('|');
    announce(`Medición real: ${opts.width}×${opts.height}, ${opts.target} spp, ${opts.time.toFixed(2)} s. Espera o cancela.`);
    await sampleLoop(r,opts.target,signal);
    if(signal.aborted)throw new DOMException('Cancelado','AbortError');
    const totalMs=localTime()-start;
    const previous=benchmarkHistory.get(benchmarkKey);
    benchmarkHistory.set(benchmarkKey,{totalMs,computeMs:state.computeMs,presentations:state.presentations});
    $('gpu-bench-result').textContent=
      `${opts.film.title} · ${opts.time.toFixed(2)} s · ${opts.width} × ${opts.height} · ${r.samples} spp · ${state.presentations} presentaciones · preparación ${formatMs(state.prepMs)} · cálculo/presentación ${formatMs(state.computeMs)} · total ${formatMs(totalMs)}`+
      (state.software?' · fallback software':'')+
      (previous?' · medición anterior de la misma configuración: '+formatMs(previous.totalMs)+' total, '+formatMs(previous.computeMs)+' cálculo. La inicialización, caché y carga del dispositivo pueden variar.':'');
    announce('Medición terminada de la configuración exacta. No es una promesa de rendimiento para otras escenas.','success');
    state.autoScrub=true;
  });
}
function presentExport(result,plan) {
  const video=$('gpu-output-video');
  video.pause();video.removeAttribute('src');video.load();
  if(downloadUrl)URL.revokeObjectURL(downloadUrl);
  downloadUrl=URL.createObjectURL(result.blob);
  const link=$('gpu-output-download');link.href=downloadUrl;link.download=result.filename;
  link.textContent=result.format==='webm'?'Descargar WebM ↓':'Descargar ZIP de PNG ↓';
  const isVideo=result.format==='webm';
  $('gpu-output-title').textContent=plan.film.title+' · '+(isVideo?'película WebGPU':'secuencia de fotogramas');
  $('gpu-output-summary').textContent=`${result.start.toFixed(2)}–${(result.start+result.duration).toFixed(2)} s de escena · ${result.duration.toFixed(3).replace(/\.?0+$/,'')} s de clip · ${result.frameCount} fotogramas · ${result.width} × ${result.height} · ${result.fps} FPS · ${result.samples} muestras/fotograma · cálculo total ${formatMs(result.elapsedMs)} · parámetros ${plan.parameterMode||'A'}`;
  $('gpu-output-video-controls').hidden=!isVideo;
  $('gpu-output-zip').hidden=isVideo;$('gpu-output-error').hidden=true;
  video.hidden=!isVideo;
  $('gpu-output').hidden=false;setOutputView(true);persistedProjectId=null;$('gpu-output-main-link').hidden=true;refreshProjectBackLinks();
  if(isVideo){video.loop=$('gpu-output-loop').checked;video.src=downloadUrl;video.load();}
  $('gpu-output').scrollIntoView?.({behavior:'smooth',block:'start'});
}
function runExport() {
  if(rejectRectAlternative(RECT_OFFLINE_UNAVAILABLE))return false;
  if(loadingProject||operation)return false;
  if(finiteDryAdvertised(state.film)){announce('Niebla finita: exportación de animación no disponible.','error');return false;}
  clearPackRetry();
  if(!syncSelection())return loadSelectedThen(runExport,{measure:true,requireSync:true});
  refreshSettings();
  const plan=exportPlan();
  if(!plan){announce('El intervalo no contiene fotogramas. Cambia la duración o el inicio.','error');return false;}
  const exportParameters=state.parameters;
  return runTask('export',async signal=>{
    const {film,start,duration,count,fps,width,height,samples}=plan;
    const r=await ensureRenderer(signal);
    clearCurrentFrame();state.autoScrub=false;
    const progress=$('gpu-export-progress');progress.hidden=false;progress.value=0;
    announce('Exportación iniciada. Calculando fotogramas localmente…');
    const spec=`${duration.toFixed(3).replace(/\.?0+$/,'')} s · ${width} × ${height} · ${fps} FPS · ${samples} spp`;
    $('gpu-export-result').textContent='Preparando '+count+' fotogramas · '+spec;
    const {exportGpuClip}=await import('./gpu-export.js');
    let previousFrame=0,previousElapsed=0; const timing=[];
    const result=await exportGpuClip({renderer:r,film:{...film,frame:t=>denyRectLightOffline(adjustedProjectFrame(film,film.frame(t),exportParameters),film)},start,duration,fps,width,height,samples,signal,onProgress:p=>{
      const fraction=Number.isFinite(p?.fraction)?clamp(p.fraction,0,1):0;progress.value=fraction;
      const frame=Number(p?.frame)||0,total=Number(p?.frameCount)||count;
      const elapsed=Number(p?.elapsedMs)||0;
      if(p.phase==='render'&&frame>previousFrame){
        if(previousFrame>0)timing.push((elapsed-previousElapsed)/(frame-previousFrame));
        if(timing.length>8)timing.shift();
        previousFrame=frame;previousElapsed=elapsed;
      }
      const avg=timing.length>=3?timing.reduce((a,b)=>a+b,0)/timing.length:0;
      const remaining=avg&&frame<total?formatMs(avg*(total-frame)):null;
      const phase={setup:'Preparación',render:'Renderizando',finalize:'Codificando y cerrando',done:'Terminado'}[p.phase]||'Renderizando';
      $('gpu-export-result').textContent=`${phase} · ${frame}/${total} fotogramas (${Math.round(fraction*100)}%) · ${spec} · ${formatMs(elapsed)} transcurridos`+(remaining?' · aprox. '+remaining+' restantes':frame<total?' · calculando estimación…':'')+(p.optimizedFrames>0?' · BVH reutilizada en '+p.optimizedFrames+' fotogramas':'');
      if(Number(r.samples)>0){state.previewVisible=null;releaseHeld();setHolding(false);setPresentingPhysical(false);$('gpu-live-canvas').hidden=true;$('gpu-live-physical-canvas').hidden=true;$('gpu-live-label').hidden=true;state.awaitingFirst=false;canvas.hidden=false;$('gpu-empty').hidden=true;$('gpu-badge').hidden=false;$('gpu-badge').textContent='WEBGPU · EXPORTACIÓN · '+frame+'/'+total+' fotogramas';}
    }});
    if(signal.aborted)throw new DOMException('Cancelado','AbortError');
    progress.value=1;
    $('gpu-export-result').textContent=`Terminado · ${result.format==='png-zip'?'secuencia PNG (ZIP)':'vídeo WebM'} · ${result.frameCount} fotogramas · ${spec} · ${formatMs(result.elapsedMs)}`+(result.optimizedFrames>0?' · BVH reutilizada en '+result.optimizedFrames+'/'+result.frameCount+' fotogramas':'');
    presentExport(result,{...plan,parameterMode:exportParameters.mode});
    announce(result.format==='webm'?'Película local terminada. Pulsa reproducir en el vídeo de resultado.':'Secuencia PNG terminada. No es un vídeo; descarga el ZIP.','success');
    if(result.format==='webm'){
      $('gpu-output-storage').textContent='Guardando una copia local para verla desde la aplicación principal…';
      try {
        await saveLatestRender(film.id,result);
        persistedProjectId=film.id;
        const href=catalog.link('./index.html',film,state.time,state.resolutionMode?[state.width,state.height]:null);
        if(href){$('gpu-output-main-link').href=href+'&rendered=1';$('gpu-output-main-link').hidden=false;}
        $('gpu-output-storage').textContent='Vídeo guardado en este navegador. Puedes verlo desde la aplicación principal sin descargarlo. No se sincroniza con otros dispositivos.';
        try{const c=new BroadcastChannel('cineforge-local-renders');c.postMessage({projectId:film.id});c.close();}catch{}
        refreshProjectBackLinks();
      }catch(e){
        $('gpu-output-storage').textContent='El vídeo se puede ver aquí, pero no se pudo guardar una copia persistente: '+(e?.message||e)+'. Si sales de esta página, conserva el archivo mediante la descarga opcional.';
      }
    } else {
      $('gpu-output-storage').textContent='La secuencia ZIP no se guarda como película local; puedes descargarla si la necesitas.';
    }
    state.frameKey=null;state.prepared=false;state.hasFrame=false;state.samples=0;
  });
}
function preset(seconds) {
  if(seconds===null){$('gpu-export-mode').value='full';}
  else{
    if($('gpu-export-mode').value==='full')$('gpu-export-mode').value='interval';
    $('gpu-export-duration').value=String(seconds);
  }
  refreshExportPlan();
}
for(const [id,duration] of [['gpu-preset-1',1],['gpu-preset-2',2],['gpu-preset-5',5],['gpu-preset-all',null]])$(id).addEventListener('click',()=>preset(duration));
for(const id of ['gpu-export-mode','gpu-export-start','gpu-export-duration','gpu-export-fps'])$(id).addEventListener('input',refreshExportPlan);
$('gpu-output-loop').addEventListener('change',()=>{$('gpu-output-video').loop=$('gpu-output-loop').checked;});
$('gpu-output-video').addEventListener('error',()=>{if(!$('gpu-output-video').hidden)$('gpu-output-error').hidden=false;});
$('gpu-export-cancel').addEventListener('click',()=>$('gpu-cancel').click());

$('gpu-live-toggle').addEventListener('change',()=>setPreviewMode($('gpu-live-toggle').checked?'raster':'off'));
$('gpu-pb-toggle').addEventListener('click',togglePB);
$('gpu-triple-toggle').addEventListener('click',openTripleAnalysis);
$('gpu-diagnostic-toggle').addEventListener('click',()=>{if(operation&&state.mode==='diagnostic'){operation.abort();releaseFramePreparation();announce('Cancelando diagnóstico…');return;}return startDiagnostic();});
$('gpu-diagnostic-close').addEventListener('click',()=>{if(operation&&state.mode==='diagnostic'){operation.abort();releaseFramePreparation();pendingPreview=true;}closeDiagnostic({resume:true});if(!operation){refreshMetrics();refreshControls();}});
$('gpu-live-ar').addEventListener('click',()=>setPhysicalCompareMode(!state.physicalCompareActive));
$('gpu-live-physical').addEventListener('click',()=>setPreviewMode(state.previewMode==='physical'?'raster':'physical'));
$('gpu-start').addEventListener('click',()=>startStill(state.mode==='paused'));
$('gpu-recovery-raster').addEventListener('click',()=>{if(rejectRectAlternative())return false;clearFrameVerification();state.samples=0;refreshMetrics();setPreviewMode('raster');announce('Vista 3D aproximada solicitada. No es el render físico final.');});
$('gpu-recovery-retry').addEventListener('click',()=>startStill(false));
$('gpu-recovery-quick').addEventListener('click',()=>{if(rejectRectAlternative())return false;setPreviewMode('physical');announce('Prueba física rápida solicitada, a menor resolución y una muestra. No sustituye tu render final.');});
$('gpu-readback-view').addEventListener('click',async()=>{
  closePB();
  if(operation||!outputExact()||!verificationValid(state.frameVerification))return;
  const frameKey=state.frameKey,renderer=state.renderer,button=$('gpu-readback-view');
  button.disabled=true;
  try{
    const blob=await renderer.capture();
    if(operation||frameKey!==state.frameKey||renderer!==state.renderer)return;
    if(!(blob instanceof Blob)||blob.size<1)throw Error('No se pudo leer la imagen GPU');
    const same=()=>!operation&&frameKey===state.frameKey&&renderer===state.renderer;
    if(!await holdBlob(blob,'final',same)){if(!same())return;throw Error('No se pudo mostrar la imagen GPU leída');}
    // This is the verified current output, not the prior preview. Keep the
    // image retained when starting the next task.
    state.readbackVisible=true;
    $('gpu-live-label').textContent='FOTOGRAMA GPU LEÍDO · '+state.samples+'/'+state.target+' spp';
    $('gpu-live-status').textContent='Imagen leída del render WebGPU, sin depender de la presentación del canvas.';
    button.textContent='Ver imagen GPU leída ↗';
    announce('Imagen del fotograma WebGPU leída del buffer de salida.','success');
  }catch(error){if(!operation&&frameKey===state.frameKey){if(isDeviceLoss(error?.message||error)||renderer.lost){reportDeviceLoss(error?.message||error);refreshControls();refreshMetrics();}else{$('gpu-frame-recovery').hidden=false;announce('No se pudo leer la imagen GPU: '+describeGpuError(error?.message||error)+'. Puedes volver a la vista 3D.','error');}}}
  finally{button.disabled=false;}
});

$('gpu-pause').addEventListener('click',()=>{if(operation&&state.mode==='rendering'){desiredPause=true;announce('Pausa solicitada; espera la muestra o etapa actual.');refreshControls();}});
$('gpu-cancel').addEventListener('click',()=>{
 pendingPreview=false;pendingScrub=false;clearTimeout(debounce);
 if(operation){operation.abort();releaseFramePreparation();state.renderer?.cancelFinitePreparation?.();state.renderer?.cancelOrdinaryWorkerPreparation?.();announce('Cancelación solicitada. Esperando la etapa actual…');}
 else if(loadingProject||previewBuildRAF!==null||state.previewMode!=='off'){if(framePreparation?.packCold)releaseFramePreparation();++selectionEpoch;loadingProject=false;modulePrepMs=0;moduleLoadedAt=0;invalidatePreviewBuild();setPreviewMode('off');refreshControls();announce('Carga cancelada. El proyecto sigue seleccionado; puedes iniciar de nuevo.');}
});
$('gpu-adapter-test').addEventListener('click',checkAdapterOnly);
$('gpu-benchmark').addEventListener('click',runBenchmark);
$('gpu-export').addEventListener('click',runExport);
$('gpu-film').addEventListener('change',e=>changeScene(e.target.value));
function settingsChanged(){
  const previous=state.frameKey;refreshSettings();invalidatePB({keepPreview:pbPreview?.frameKey===key()&&pbPreview?.mode===state.parameters?.mode});
  if(rectLightAdvertised(state.film)&&(previous!==key()||state.hasFrame&&state.samples!==state.target)){markRectStale('Resolución o ajustes modificados.');return;}
  if(previous!==key()){clearCurrentFrame();state.mode='idle';}
  else if(state.prepared&&state.renderer?.samples<state.target)state.mode='paused';
  else if(state.prepared&&state.renderer?.samples>state.target){
    state.mode='idle';announce('La imagen actual conserva '+state.renderer.samples+' spp. Inicia de nuevo para renderizar exactamente '+state.target+' spp.');
  }
  refreshMetrics();refreshControls();if(state.diagnosticVisible){markDiagnosticStale();return;}if(state.previewMode!=='off')requestLivePreview();
}
$('gpu-resolution').addEventListener('change',()=>{state.resolutionMode='manual';settingsChanged();});
$('gpu-samples').addEventListener('change',settingsChanged);
$('gpu-mobile-mode').addEventListener('change',()=>{if(operation)return;refreshSettings();if(rectLightAdvertised(state.film)){state.mobileModeActual=null;markRectStale('Modo de carga modificado.');return;}invalidatePB({keepPreview:pbPreview?.frameKey===key()&&pbPreview?.mode===state.parameters?.mode});state.mobileModeActual=null;state.prepared=false;state.frameKey=null;state.mode='idle';$('gpu-mobile-mode-status').textContent='Modo de carga seleccionado para el próximo render; mantiene resolución y muestras.';refreshControls();announce('Modo de carga preparado. Pulsa Iniciar para usarlo.');});
for(const n of [1,8,16,32])$('gpu-spp-'+n).addEventListener('click',()=>{$('gpu-samples').value=String(n);settingsChanged();});
$('gpu-time').addEventListener('input',()=>{
  refreshSettings();if(rectLightAdvertised(state.film)){markRectStale('Instante modificado.');return;}invalidatePB();clearTimeout(debounce);
  if(state.diagnosticVisible){markDiagnosticStale();return;}
  if(state.previewMode!=='off'&&!state.previewFailed){requestLivePreview({invalidateFinal:true});return;}
  if(!state.autoScrub){state.mode='idle';clearCurrentFrame();refreshControls();return;}
  debounce=setTimeout(()=>{
    if(operation){
      if(state.mode==='rendering'){pendingScrub=true;operation.abort();announce('Cambiando instante cuando termine la muestra…');}
    }else startStill(false);
  },220);
});
$('gpu-download').addEventListener('click',async ()=>{
  if(!outputExact()||!verificationValid(state.frameVerification)||operation)return;
  try {
    const frameKey=state.frameKey,owner=state.renderer,rect=rectLightAdvertised(state.film);const blob=await owner.capture();
    if(rect&&(operation||owner!==state.renderer||frameKey!==state.frameKey||!outputExact()))return;
    if(!blob)throw Error('No se pudo capturar el fotograma');
    const link=document.createElement('a'),url=URL.createObjectURL(blob);
    link.href=url;link.download='cineforge-'+state.film.id+'-'+state.frameTime.toFixed(2)+'s.png';
    link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
  }catch(e){announce(e.message||e,'error');}
});
window.addEventListener('pagehide',()=>{
  operation?.abort();++selectionEpoch;invalidatePreviewBuild();releaseFramePreparation();++diagnosticGeneration;diagnosticPanel?.dispose();try{diagnosticDevice?.dispose();}catch{}invalidatePB();pbWipe?.dispose();invalidateAR();arWipe?.dispose();stopStageClock();releaseHeld();livePreview?.dispose();state.renderer?.dispose();if(downloadUrl)URL.revokeObjectURL(downloadUrl);
});
const projectOptions=new Set();
function addOption(film){
  if(projectOptions.has(film.id))return;projectOptions.add(film.id);
  const option=document.createElement('option');option.value=film.id;option.textContent=film.title+(rectLightAdvertised(film)?' · RectLight solo R':'')+(catalog.isLocal(film.id)?' · Borrador local':catalog.isStudy(film.id)?' · Estudio':researchProjectContext(catalog.studies,film.id).experiment?' · Experimento':'');$('gpu-film').append(option);
}
async function registerProjectModule(name){
  const before=new Set(films.map(f=>f.id));
  const entries=await catalog.loadModule(name);
  for(const f of entries)if(!before.has(f.id))addOption(f);
  refreshProjectBackLinks();
  return entries;
}
async function initialize() {
  const selected=explicitPreview?await catalog.fromQuery(params,{defaultTime:gpuDefaultTime}):catalog.describeQuery(params,{defaultTime:gpuDefaultTime});
  for(const f of catalog.projects)addOption(f);
  if(legacyPreviewModule)livePreview=makeLivePreview(legacyPreviewModule);
  $('gpu-live-toggle').checked=state.previewMode==='raster';
  if(state.previewMode==='off')$('gpu-live-status').textContent='Vista 3D bajo demanda. Actívala para explorar o pulsa Iniciar para un render final sin preparar una vista raster.';
  if(!explicitPreview&&(selected.requiresModule||!params.has('film')&&!params.has('module')&&catalog.isLocal(selected.film.id)))queryPending={query:new URLSearchParams(params),descriptor:selected};
  if(selected.unresolved)addOption(selected.film);
  const resolutionUnavailable=selected.resolution&&!applyResolution(selected.resolution,catalog.preferredResolution(selected.film.id)?'study':'manual');
  selectionWarning=selected.warning??null;
  changeSceneLoaded(selected.film.id,selected.time,{film:selected.film,blockedInspection:hasInspectionQuery(params)});
  if(resolutionUnavailable)announce('La resolución solicitada no es compatible (máximo 4096 por lado); elige otra.');
  if(apiPresent){
    $('gpu-compat').textContent='WebGPU API disponible · pendiente de prueba';
  }else{
    $('gpu-compat').textContent='WebGPU no disponible';
    $('gpu-empty').querySelector('strong').textContent='WebGPU no disponible en este navegador.';
    $('gpu-empty').querySelector('p').textContent='Abre esta página en un navegador compatible y con aceleración gráfica. El render físico WebGPU no está disponible; puedes usar la vista 3D si WebGL2 funciona.';
    announce('No se puede iniciar WebGPU aquí. Si WebGL2 está disponible, utiliza la vista 3D para ajustar la luz.','error');
    if(rectLightAdvertised(state.film)){$('gpu-live-status').textContent=rectNotice();$('gpu-empty').querySelector('p').textContent='WebGPU no disponible; la iluminación rectangular no implementada en P. Abre este enlace en un navegador compatible.';announce('RectLight R necesita WebGPU; no existe sustitución raster.','error');}
  }
  if(selectionWarning)console.warn(selectionWarning);
  refreshControls();refreshMetrics();perfMark('shell-ready');
}
for(const id of ['gpu-back-link','gpu-brand-link','gpu-research-nav','gpu-study-link','gpu-explore-link'])$(id).addEventListener('click',e=>{
  if(id==='gpu-explore-link'&&$('gpu-explore-link').hidden){e.preventDefault();return;}
  if(operation){e.preventDefault();announce('Cancela o termina el trabajo activo antes de volver al proyecto.');}
});
window.cineforgeGpu={state,projects:catalog.projects,loadedFilms:films,startStill,pause:()=>$('gpu-pause').click(),cancel:()=>$('gpu-cancel').click(),runBenchmark,runExport,checkAdapterOnly,get renderer(){return state.renderer;},get busy(){return !!operation||loadingProject;},get parameterPanel(){return parameterPanel;},setPreviewMode,setCompareMode,setPhysicalCompareMode,startDiagnostic,closeDiagnostic,openTripleAnalysis,requestLivePreview,exportPlan,changeScene,registerProjectModule,chooseSampleBatch};
initialize().catch(e=>{announce('No se pudo cargar el catálogo: '+(e.message||e),'error');});
