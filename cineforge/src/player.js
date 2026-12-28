import {denyVertexColorOffline} from './vertex-color-entry.js';
import {finiteDryAdvertised,assertFiniteDryFilmFrame} from './finite-dry-route.js';
import {rectLightAdvertised,assertRectLightFilmFrame,denyRectLightPreview,RECT_PREVIEW_UNAVAILABLE} from './rect-light-entry.js';
const ordinaryPreviewFrame=(film,frame)=>denyRectLightPreview(assertFiniteDryFilmFrame(film,assertRectLightFilmFrame(film,denyVertexColorOffline(frame,'Film preview'))),film);
import { Renderer } from './renderer.js';
import {releasePageUrl,releaseAssetUrl} from './release.js';
import { attachABWipe } from './ab-wipe.js';
import { mountResearchStatus } from './research-status.js';
import { researchProjectContext } from './research-validation.js';
import {researchStillCandidates} from './research-still.js';
import { createProjectCatalog, normalizeProjectTime, validModuleName } from './project-catalog.js';
import {createFramePreparation} from './frame-preparation.js';
import { getLatestRenderMetadata, getLatestRender, deleteLatestRender } from './local-renders.js';
import { createParameterPanel } from './parameter-panel.js';
import { applyProjectParameters, parameterSettingsKey, parameterInteraction, loadParameterDraft, loadProjectParameters, saveParameterDraft, createProjectParameters } from './project-parameters.js';

const $ = id => document.getElementById(id);
const canvas = $('canvas');
const viewport = $('viewport');
const params = new URLSearchParams(location.search);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const allowedQualities = ['draft', 'auto', 'cine'];
const exportMode=params.get('ui')==='0';
let startupInitialShell=false;
const startupMark=name=>{try{performance.mark('cineforge:p:'+name);}catch{}};
const startupMeasure=(name,start,end)=>{try{performance.measure('cineforge:p:'+name,'cineforge:p:'+start,'cineforge:p:'+end);}catch{}};
startupMark('entry');

const catalog=createProjectCatalog();
const library=catalog.films;
const state = {
  film: null, time: 0, projectCursor:0, playing: false, quality: 'cine', mesh: false, formula: false,
  captions: true, language: 'es', fps: 0, targetFps: 60, scale: 1,
  orbit: { yaw: 0, pitch: 0, zoom: 1 }, ready: false, error: null,
  fixedResolution: null, resolutionMode:null, stats: null, mode:'live', parameters:null,liveFailure:null,compareActive:false,
  cpuPreparation:{mode:'none',pending:false,timings:null,displayedTime:null}
};
let localRenderRequest=0,localRenderUrl=null,localRenderKey=null,localRenderLoading=null,localRenderDeleting=null,localRenderSuspended=false;
let renderer = null, raf = 0, last = 0, lastDraw = 0, fpsSamples = [], lastAdapt = 0;
let parameterPanel=null,compareWipe=null;
let framePreparation=null,preparedRaw=null,frameRequest=null;
function stopCompare(){state.compareActive=false;compareWipe?.invalidate();parameterPanel?.setCompare(false,{notify:false});}
function setCompareMode(enabled){
  if(rectLightAdvertised(state.film)){if(enabled)error(RECT_PREVIEW_UNAVAILABLE);return false;}
  if(!enabled){stopCompare();if(state.ready&&state.mode==='live')render();return true;}
  if(!renderer||!state.ready||state.mode!=='live'){error('Comparación A|B no disponible: se requiere WebGL2 en directo.');return false;}
  try{if(!compareWipe)compareWipe=attachABWipe($);state.compareActive=true;pause();return render();}
  catch(e){stopCompare();error('Comparación A|B no disponible: '+(e?.message||e));return false;}
}
function selectParameters(film){
  const initial=params.get('ui')==='0'?createProjectParameters(film.id):loadParameterDraft(film.id)||loadProjectParameters(film.id);
  state.parameters=initial;
  const root=$('parameter-panel');
  if(params.get('ui')==='0'||!root?.replaceChildren)return;
  root.hidden=false;
  if(parameterPanel){parameterPanel.setProject(film.id,initial,{localLights:film.hasLocalLights===true,clouds:film.hasClouds===true,water:film.hasWater===true});return;}
  parameterPanel=createParameterPanel(root,{projectId:film.id,state:initial,capabilities:{localLights:film.hasLocalLights===true,clouds:film.hasClouds===true,water:film.hasWater===true},onCompareChange:setCompareMode,onChange(next){
    state.parameters=next;saveParameterDraft(next);if(!state.playing)schedulePausedRender();
  }});
}
let savedLiveTime = 0, imageRequest = 0, physicalMotionAvailable = false, physicalFixedAvailable = false;
let effectiveQuality = 'cine', contextLost = false, autoScale = 1, passiveRenderScheduled = false;

if (params.get('ui') === '0') document.body.classList.add('export-mode');
function error(message) {
  state.error = message;
  $('status').textContent = message;
  $('status').hidden = !message;
}
function makeRenderer() {
  try {
    renderer = new Renderer(canvas);
    state.ready = true; state.mode='live';state.liveFailure=null;
    $('engine-status').textContent = 'WEBGL 2 · RASTER EN DIRECTO';
    $('offline-preview').hidden = true; $('offline-label').hidden = true;
    for (const id of ['play','scrub','quality','reset-camera','mesh-toggle','caption-toggle','lang','formula-toggle']) $(id).disabled=false;
    error('');
  } catch (e) {
    state.ready = false; state.mode='fallback';state.liveFailure=e?.message||String(e);
    renderer = null;
    $('engine-status').textContent = 'WEBGL 2 NO DISPONIBLE';
    error('Este navegador no tiene WebGL2. La reproducción interactiva necesita aceleración gráfica.');
    for (const id of ['play','scrub','quality','reset-camera','mesh-toggle','caption-toggle','lang','formula-toggle']) $(id).disabled=true;
    console.error(e);
  }
}
function syncModeControls() {
  const live=state.ready && state.mode==='live',pending=state.mode==='pending',loading=state.mode==='loading';if(!live&&state.compareActive)stopCompare();
  for (const id of ['play','scrub','quality','reset-camera','mesh-toggle','caption-toggle','lang','formula-toggle']) $(id).disabled=!live;
  viewport.classList.toggle('offline-mode',!live);
  $('transport').hidden=!live&&!pending&&!loading; $('static-info').hidden=live;$('retry-live').hidden=!pending&&!loading&&state.mode!=='fallback';
  $('retry-live').textContent=loading?'Cancelar carga':pending?'Cargar vista 3D':'Reintentar vista 3D';
  if(pending){$('scrub').disabled=false;$('quality').disabled=false;}
  $('retry-live').disabled=false;
  $('mode-live').disabled=!state.ready;
  $('mode-live').setAttribute('aria-pressed',String(live));
  $('mode-physical').setAttribute('aria-pressed',String(state.mode==='physical'));
  $('mode-live').hidden=state.film?.id!=='alta'||pending||loading;
  $('mode-physical').hidden=state.film?.id!=='alta'||pending||loading;
}
function showRectUnavailable(){
 ++imageRequest;++localRenderRequest;releaseLocalRender();disposeFramePreparation();
 try{renderer?.dispose();}catch{}renderer=null;
 state.ready=false;state.mode='rect-unavailable';state.stats=null;state.still=null;
 $('parameter-panel').hidden=true;$('offline-preview').hidden=true;$('offline-label').hidden=true;$('open-still').hidden=true;
 $('static-title').textContent='RectLight experimental · P no disponible';
 $('static-details').textContent=RECT_PREVIEW_UNAVAILABLE;
 $('engine-status').textContent='RECTLIGHT · SOLO R';
 $('stats').textContent='Sin cálculo de raster ni WebGPU automático.';
 syncModeControls();updateLabels();error(RECT_PREVIEW_UNAVAILABLE);return false;
}
function showStill(physical=false) {
  if(rectLightAdvertised(state.film))return showRectUnavailable();
  const film=state.film, image=$('offline-preview'), req=++imageRequest;
  const {study,experiment}=researchProjectContext(catalog.studies,film.id);
  image.hidden=true; $('offline-label').hidden=true; $('open-still').hidden=true;
  $('static-title').textContent='Cargando fotograma';
  $('static-details').textContent='Imagen fija, no es una reproducción interactiva.';
  const valid=()=>req===imageRequest && state.film===film && state.mode!=='live';
  // Decode each candidate in an independent Image: a stale request cannot
  // invoke the callbacks or display a different film after a selection change.
  const display=(asset,isPhysical,revised,captureTime)=>{
    if(!valid())return;
    state.time=Number.isFinite(captureTime)?captureTime:(({alta:2.8,kinema:4,transfer:.3})[film.id]??0);
    state.still={src:asset.src,width:asset.naturalWidth,height:asset.naturalHeight,physical:isPhysical,revised};
    updateLabels();
    $('quality-badge').textContent='CAPTURA';
    $('offline-label').textContent=(isPhysical?'CINE FÍSICO OFFLINE':'FOTOGRAMA PROCEDURAL')+' · '+state.time.toFixed(2)+' s · IMAGEN FIJA';
    $('engine-status').textContent=isPhysical?'CINE FÍSICO OFFLINE':'CAPTURA · NO INTERACTIVA';
    const dims=asset.naturalWidth+' × '+asset.naturalHeight;
    $('static-title').textContent=state.mode==='fallback'?'Vista previa estática · no es un render nuevo':isPhysical?'ALTA · fotograma físico '+(revised?'revisado':'anterior'):'Fotograma procedural exportado';
    $('static-details').textContent=state.time.toFixed(2)+' s de escena · '+dims+' píxeles · Captura guardada, no cambia al ajustar'+(experiment?' · Experimento no sustituye la versión activa':'')+(Math.abs(state.projectCursor-state.time)>1e-8?' · Cursor pedido '+state.projectCursor.toFixed(2)+' s; captura más cercana disponible':'')+(state.fixedResolution&&(asset.naturalWidth!==state.fixedResolution[0]||asset.naturalHeight!==state.fixedResolution[1])?' · Resolución de captura distinta de la solicitada':'')+(state.mode==='fallback'?' · Vista 3D no disponible en este navegador: '+(state.liveFailure||'sin contexto WebGL2'):'');
    $('stats').textContent=`Imagen fija · ${dims} · tiempo de escena ${state.time.toFixed(2)} s`;
    image.alt=(isPhysical?'Render físico procedural':'Fotograma procedural')+' de '+film.title+' a '+state.time.toFixed(2)+' segundos';
    image.style.maxWidth=asset.naturalWidth+'px';image.style.maxHeight=asset.naturalHeight+'px';
    image.src=asset.src;
    $('open-still').href=asset.src;$('open-still').hidden=false;
    image.hidden=false; $('offline-label').hidden=false;error('');
  };
  const failed=()=>{
    if(!valid())return;
    state.still=null;image.hidden=true;$('offline-label').hidden=true;
    $('static-title').textContent='Fotograma no disponible';$('static-details').textContent=(state.liveFailure?'Vista 3D no disponible: '+state.liveFailure+'. ':'')+'Prueba otra escena o reintenta la vista 3D.';
    error('No está disponible el fotograma de prueba para esta escena.');
  };
  if(catalog.isLocal(film.id)){
    const preview=catalog.localProject(film.id)?.preview;
    if(!preview){failed();$('static-title').textContent='Borrador local sin imagen guardada';return;}
    const asset=new Image();asset.onload=()=>{
      if(!valid())return;if(!(asset.naturalWidth>0&&asset.naturalHeight>0)){failed();return;}
      state.still={src:asset.src,width:asset.naturalWidth,height:asset.naturalHeight,physical:false,local:true};
      image.src=asset.src;image.alt='Imagen local aportada de '+film.title;image.hidden=false;$('offline-label').hidden=false;
      $('offline-label').textContent='IMAGEN LOCAL APORTADA · NO VERIFICADA';$('engine-status').textContent='BORRADOR LOCAL · IMAGEN FIJA';$('quality-badge').textContent='IMAGEN LOCAL';
      $('static-title').textContent='Imagen local aportada';$('static-details').textContent=asset.naturalWidth+' × '+asset.naturalHeight+' píxeles · No se ha comprobado su origen ni instante de escena; no es un render nuevo.';
      $('stats').textContent='Imagen local fija · '+asset.naturalWidth+' × '+asset.naturalHeight;$('open-still').href=asset.src;$('open-still').hidden=false;error('');
    };asset.onerror=failed;asset.src=preview.path;return;
  }
  const proofs=researchStillCandidates(catalog.studies,film.id,{time:state.projectCursor,resolution:state.fixedResolution});
  const candidates=physical&&film.id==='alta' ? [
    ['./proof/alta-physical-fixed.png',true,true],
    ['./proof/alta-cycles.png',true,false],
    ['./proof/alta-fullhd.png',false,false],
    ['./proof/alta.png',false,false]
  ] : [...proofs.map(proof=>[proof.engineImage,/WGSL|Cycles|físico|path.trac/i.test(proof.backend||''),true,proof.time]),...(experiment?[]:[['./proof/'+film.id+'.png',false,false]])];
  function tryNext(index) {
    if(!valid())return;
    if(index>=candidates.length){failed();return;}
    const [src,isPhysical,revised,captureTime]=candidates[index];
    const asset=new Image();
    asset.onload=()=>{if(asset.naturalWidth>0&&asset.naturalHeight>0)display(asset,isPhysical,revised,captureTime);else tryNext(index+1);};
    asset.onerror=()=>tryNext(index+1);
    asset.src=releaseAssetUrl(src);
  }
  tryNext(0);
}
function refreshPhysicalComparison() {
  const asset=new Image();
  asset.onload=()=>{
    if(!asset.naturalWidth)return;
    $('physical-comparison').src=asset.src;
    $('physical-comparison-label').textContent='Cycles · imagen fija revisada · 2,8 s · '+asset.naturalWidth+' × '+asset.naturalHeight;
  };
  asset.src=releaseAssetUrl('./proof/alta-physical-fixed.png');
}
function setMode(mode) {
  if(!state.film)return false;
  if(mode==='physical'&&state.film.id!=='alta')return false;
  if(mode==='live'&& !state.ready)return false;
  pause();
  if(state.mode==='live'){savedLiveTime=state.time;state.projectCursor=state.time;}
  state.mode=mode; state.still=null; syncModeControls(); updateLabels();
  if(mode==='live'){
    ++imageRequest;$('offline-preview').hidden=true;$('offline-label').hidden=true;
    $('engine-status').textContent='WEBGL 2 · RASTER EN DIRECTO';state.time=savedLiveTime;error('');return render();
  }
  showStill(state.film.id==='alta');
  return false;
}
function framebufferDimensions() {
  if (state.fixedResolution) {
    const [w,h]=state.fixedResolution;return {w,h,factor:null};
  }
  const rect = viewport.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, state.quality === 'cine' ? 2 : 1.5);
  const factor = state.quality === 'draft' ? 0.62 : state.quality === 'auto' ? autoScale : 1;
  const maxW = state.quality === 'cine' ? 1920 : 1600;
  let w = Math.max(2, Math.round(rect.width * dpr * factor)), h = Math.max(2, Math.round(rect.height * dpr * factor));
  if (w > maxW) { h = Math.max(2, Math.round(h * maxW / w)); w = maxW; }
  if (h > 1920) { w = Math.max(2, Math.round(w * 1920 / h)); h = 1920; }
  // Even dimensions simplify H.264 export.
  w = Math.max(2, w - w % 2); h = Math.max(2, h - h % 2);
  return {w,h,factor};
}
function resizeFramebuffer() {
  const {w,h,factor}=framebufferDimensions();
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  if(factor!==null)state.scale=factor;
}
function inspectCamera(camera) {
  const {yaw, pitch, zoom} = state.orbit;
  if (yaw === 0 && pitch === 0 && zoom === 1) return camera;
  const target = camera.target;
  const dx = camera.eye[0] - target[0], dy = camera.eye[1] - target[1], dz = camera.eye[2] - target[2];
  const r = Math.max(.001, Math.hypot(dx, dy, dz));
  const az = Math.atan2(dx, dz) + yaw;
  const el = clamp(Math.asin(clamp(dy/r, -1, 1)) + pitch, -1.51, 1.51);
  const dist = r * zoom;
  return { ...camera, eye: [target[0] + dist*Math.sin(az)*Math.cos(el), target[1] + dist*Math.sin(el), target[2] + dist*Math.cos(az)*Math.cos(el)] };
}
function formatTime(t) {
  return t.toFixed(2).padStart(5, '0');
}
function releaseLocalRender(){
  const video=$('local-render-video');
  // No media reset when the ordinary shell never attached a payload.
  if(localRenderUrl){video.pause();video.removeAttribute('src');video.load();URL.revokeObjectURL(localRenderUrl);localRenderUrl=null;}
  video.hidden=true;localRenderKey=null;
  const download=$('local-render-download');download.hidden=true;download.removeAttribute('href');
  $('local-render-watch').hidden=false;$('local-render-watch').disabled=false;$('local-render-delete').disabled=false;
  $('local-render-panel').hidden=true;$('local-render-status').hidden=true;
}
async function refreshLocalRender({load=false}={}){
  const film=state.film;if(localRenderSuspended||!film||rectLightAdvertised(film)||params.get('ui')==='0')return;
  // No focus/notification lookup can overtake a current explicit read/delete.
  // Coalesce the notifications into one refresh when that ticket settles.
  const pending=[localRenderLoading,localRenderDeleting].find(t=>t?.request===localRenderRequest);
  if(pending){if(!load)pending.refresh=true;return;}
  const request=++localRenderRequest,ticket={request,refresh:false};
  const active=()=>request===localRenderRequest&&state.film===film;
  const wantsPayload=load||params.get('rendered')==='1';
  if(wantsPayload){localRenderLoading=ticket;$('local-render-watch').disabled=true;$('local-render-delete').disabled=true;}
  try {
    let m=await getLatestRenderMetadata(film.id),record=null;
    if(!active())return;
    $('local-render-status').hidden=true;
    if(!m){if(localRenderKey)releaseLocalRender();return;}
    const tagOf=meta=>film.id+'|'+meta.createdAt+'|'+meta.size;
    let tag=tagOf(m);
    // Focus and same-project notifications never materialize an unchanged
    // payload. Normal scene links expose the saved clip as metadata first.
    if(tag===localRenderKey&&(localRenderUrl||!wantsPayload))return;
    if(wantsPayload){
      record=await getLatestRender(film.id);
      if(!active())return;
      if(!record){if(localRenderKey)releaseLocalRender();return;}
      // Use metadata from the same atomic record as the payload, not the
      // earlier lookup (another tab may have replaced the clip meanwhile).
      m=record.metadata;tag=tagOf(m);
    }
    releaseLocalRender();
    $('local-render-title').textContent=film.title+' · vídeo de mi GPU';
    $('local-render-meta').textContent=`${m.start.toFixed(2)}–${(m.start+m.duration).toFixed(2)} s de escena · clip ${m.duration.toFixed(3).replace(/\.?0+$/,'')} s · ${m.width} × ${m.height} · ${m.fps} FPS · ${m.samples} muestras/fotograma`;
    const video=$('local-render-video'),download=$('local-render-download');
    if(record){
      localRenderUrl=URL.createObjectURL(record.blob);video.src=localRenderUrl;video.loop=$('local-render-loop').checked;
      video.hidden=false;download.href=localRenderUrl;download.download=m.filename;download.hidden=false;
      $('local-render-watch').hidden=true;video.load();
    }
    localRenderKey=tag;$('local-render-error').hidden=true;$('local-render-panel').hidden=false;
    if(params.get('rendered')==='1'&&!state.localRenderFocused){state.localRenderFocused=true;$('local-render-panel').scrollIntoView?.({behavior:'smooth',block:'start'});}
  } catch(e) {
    if(!active())return;
    $('local-render-status').textContent='No se pudo consultar la biblioteca local de vídeo. '+(e?.message||e);
    $('local-render-status').hidden=false;
  } finally{
    if(localRenderLoading===ticket){
      localRenderLoading=null;
      if(active()){$('local-render-watch').disabled=false;$('local-render-delete').disabled=false;if(ticket.refresh)refreshLocalRender();}
    }
  }
}
$('local-render-watch').addEventListener('click',()=>refreshLocalRender({load:true}));
$('local-render-video').addEventListener('play',pause);
$('local-render-video').addEventListener('error',()=>{
  if(localRenderUrl){$('local-render-error').textContent='No se pudo reproducir este archivo WebM. Puedes descargarlo y abrirlo en otro reproductor.';$('local-render-error').hidden=false;}
});
$('local-render-loop').addEventListener('change',()=>{$('local-render-video').loop=$('local-render-loop').checked;});
$('local-render-delete').addEventListener('click',async ()=>{
  const film=state.film;
  if(localRenderSuspended||!film||!localRenderKey||[localRenderLoading,localRenderDeleting].some(t=>t?.request===localRenderRequest)||!confirm('¿Eliminar el último vídeo guardado localmente de este proyecto?'))return;
  const ticket={request:++localRenderRequest,refresh:false};localRenderDeleting=ticket;
  const active=()=>localRenderDeleting===ticket&&ticket.request===localRenderRequest&&state.film===film&&!localRenderSuspended;
  $('local-render-watch').disabled=true;$('local-render-delete').disabled=true;
  let deleted=false;
  try{
    // The explicitly confirmed transaction completes even if the user
    // navigates elsewhere. Only its UI continuation is generation-bound.
    await deleteLatestRender(film.id);deleted=true;
  }catch(e){
    if(active()){$('local-render-error').textContent=e?.message||String(e);$('local-render-error').hidden=false;}
  }finally{
    const current=active();
    if(localRenderDeleting===ticket)localRenderDeleting=null;
    if(current){
      if(deleted)releaseLocalRender();
      $('local-render-watch').disabled=false;$('local-render-delete').disabled=false;
      if(deleted||ticket.refresh)await refreshLocalRender();
    }
  }
});
window.addEventListener('focus',refreshLocalRender);
window.addEventListener('pagehide',()=>{localRenderSuspended=true;abortPreviewLoad();++localRenderRequest;releaseLocalRender();});
window.addEventListener('pageshow',e=>{if(e.persisted&&localRenderSuspended){localRenderSuspended=false;refreshLocalRender();}});
try{
  const channel=new BroadcastChannel('cineforge-local-renders');
  channel.addEventListener('message',e=>{if(e.data?.projectId===state.film?.id)refreshLocalRender();});
}catch{}
function updateProjectLinks() {
  const film=state.film;if(!film)return;
  // Do not mistake a static capture's timestamp for a user's selected cursor.
  if(state.mode==='live')state.projectCursor=state.time;
  let href=catalog.link('./gpu.html',film,state.projectCursor,state.fixedResolution);
  if(pendingSelection?.descriptor?.requiresModule&&validModuleName(pendingSelection.descriptor.requestedModule)){
    const q=new URLSearchParams({module:pendingSelection.descriptor.requestedModule,t:String(state.projectCursor)});
    const id=pendingSelection.query.get('film');if(id)q.set('film',id);
    if(state.fixedResolution){q.set('w',String(state.fixedResolution[0]));q.set('h',String(state.fixedResolution[1]));}
    href=releasePageUrl('./gpu.html',q);
  }
  const {study,experiment}=researchProjectContext(catalog.studies,film.id),studyLink=$('project-study-link');
  studyLink.setAttribute('href',releasePageUrl('./research.html',{film:study?.id??film.id}));
  const physical=!!(experiment??study)&&/WGSL|Cycles|físico|path.trac/i.test((experiment??study).backend||'');
  studyLink.dataset.physical=String(physical);
  studyLink.textContent=catalog.isLocal(film.id)?'Ver borrador local en el catálogo ↗':experiment?'Experimento · volver a la comparación del estudio '+study.title+' ↗':physical?'Ver render físico y referencia · '+study.time.toFixed(2)+' s ↗':study?'Ver estudio comparativo y referencia ↗':'Buscar comparaciones del proyecto ↗';
  for(const id of ['gpu-nav','project-gpu-link']){
    const link=$(id);
    if(href){link.setAttribute('href',href);link.setAttribute('aria-disabled','false');}
    else{link.removeAttribute('href');link.setAttribute('aria-disabled','true');}
  }
  $('project-gpu-link').textContent=rectLightAdvertised(film)?'◈ Renderizar fotograma R rectangular con mi GPU':'◈ Renderizar este proyecto con mi GPU';
  $('project-link-info').textContent=rectLightAdvertised(film)?RECT_PREVIEW_UNAVAILABLE:href
    ? (catalog.isLocal(film.id)?'Borrador local no registrado como estudio · ':experiment?'Experimento no registrado como estudio · ':'Proyecto ')+film.title+' · cursor '+state.projectCursor.toFixed(2)+' s. Esta vista 3D es rasterizada; el render físico GPU empieza al iniciarlo.'
    : 'Guarda y registra este proyecto como módulo en examples/ para abrirlo en el renderizador GPU.';
}
function updateLabels() {
  const film = state.film;
  if (!film) return;
  const live=state.ready && state.mode==='live';
  updateProjectLinks();
  $('time').textContent = formatTime(state.time);
  $('duration').textContent = formatTime(film.duration);
  $('scrub').value = String(state.time);
  $('play').textContent = state.playing ? 'Ⅱ' : '▶';
  $('play').setAttribute('aria-label', state.playing ? 'Pausar' : 'Reproducir');
  $('quality-badge').textContent = rectLightAdvertised(film)?'P NO IMPLEMENTADA · SOLO R':state.mode==='pending'?'SIN CARGAR':state.mode==='loading'?'PREPARANDO':!live ? 'CAPTURA' : state.cpuPreparation.pending?'RASTER · VISTA ANTERIOR' : state.stats?.finiteVolumePreview==='unavailable'||finiteDryAdvertised(film)?'RASTER · SIN VOLUMEN · CONOS SIN SOMBRAS':state.stats?.extendedLighting&&!state.stats?.experimentalShaftApproximation?'RASTER · CONOS SIN SOMBRAS'+(state.stats.bloomKernel==='legacy-preview-approximation'?' · BLOOM APROX.':''):state.quality === 'auto' ? 'RASTER AUTO · ' + state.targetFps : state.quality === 'cine' ? 'RASTER · ALTA' : 'RASTER · BORRADOR';
  $('fps-badge').textContent = (state.playing && state.fps ? state.fps.toFixed(1) : '—') + ' FPS';
  $('inspect-badge').hidden = !(state.orbit.yaw || state.orbit.pitch || state.orbit.zoom !== 1);
  // A cue at the exact end has the same semantics as its last displayed frame.
  const cueTime = state.time === film.duration ? film.duration - 1e-6 : state.time;
  const cue = (film.cues || []).find(c => cueTime >= c.start && cueTime < c.end);
  $('caption').textContent = cue ? (cue[state.language] || cue.es || cue.en || '') : '';
  $('captions-panel').hidden = !live || !state.captions || !cue;
  $('formula').textContent = cue?.formula || 't = fotograma / FPS\nMalla: vértices, normales e índices';
  $('formula-panel').hidden = !live || !state.formula;
  $('caption-toggle').setAttribute('aria-pressed', String(state.captions));
  $('formula-toggle').setAttribute('aria-pressed', String(state.formula));
  $('mesh-toggle').setAttribute('aria-pressed', String(state.mesh));
  $('lang').textContent = state.language.toUpperCase();
  $('quality').value = state.quality;
}
// The selected worker remains attached only to its own project. Camera and
// parameter edits at an unchanged time reuse exact authored geometry; only
// the latest different timeline cursor is accepted as a current frame.
function disposeFramePreparation({retainTelemetry=false}={}){
  const old=framePreparation;framePreparation=null;preparedRaw=null;
  const req=frameRequest;frameRequest=null;req?.controller.abort();old?.dispose();
  state.cpuPreparation=retainTelemetry?{...state.cpuPreparation,pending:false}:{mode:'none',pending:false,timings:null,displayedTime:null};
}
function requestWorkerFrame(time){
  const session=framePreparation;if(!session)return null;
  if(frameRequest?.time===time)return frameRequest.promise;
  if(frameRequest)frameRequest.controller.abort();
  const controller=new AbortController(),req={session,time,controller,promise:null};
  frameRequest=req;state.cpuPreparation={...state.cpuPreparation,pending:true};
  $('stats').textContent='Preparando fotograma '+time.toFixed(2)+' s en trabajador CPU · vista anterior hasta terminar';
  updateLabels();
  const current=()=>frameRequest===req&&framePreparation===session&&!controller.signal.aborted;
  req.promise=session.frame(time,{signal:controller.signal}).then(result=>{
    if(!current())return false;
    frameRequest=null;state.cpuPreparation={...state.cpuPreparation,pending:false,timings:result.timings};
    if(state.time!==result.time||!state.ready||state.mode!=='live')return false;
    preparedRaw={session,time:result.time,raw:result.raw};
    return render({raw:result.raw});
  }).catch(e=>{
    if(!current())return false;
    frameRequest=null;disposeFramePreparation({retainTelemetry:true});
    pause();stopCompare();state.liveFailure=e?.message||String(e);state.ready=false;state.mode='fallback';
    try{renderer?.dispose();}catch{}renderer=null;syncModeControls();
    error('No se pudo preparar el fotograma en el trabajador: '+state.liveFailure);
    if(state.film)showStill(state.film.id==='alta');console.error(e);return false;
  });
  return req.promise;
}
function render(precomputed=null) {
  if(rectLightAdvertised(state.film))return showRectUnavailable();
  if (!renderer || !state.film || contextLost || state.mode!=='live') return false;
  try {
    resizeFramebuffer();
    if(framePreparation&&!precomputed?.raw){
      if(preparedRaw?.session!==framePreparation||preparedRaw.time!==state.time){requestWorkerFrame(state.time);return true;}
      if(frameRequest){frameRequest.controller.abort();frameRequest=null;state.cpuPreparation={...state.cpuPreparation,pending:false};}
      precomputed={raw:preparedRaw.raw};
    }
    const raw=ordinaryPreviewFrame(state.film,precomputed?.raw??state.film.frame(state.time)),frame=ordinaryPreviewFrame(state.film,precomputed?.frame??applyProjectParameters(raw,state.parameters));
    const options={quality:effectiveQuality,mesh:state.mesh,aspect:canvas.width/canvas.height};
    let result;
    if(state.compareActive&&compareWipe){
      const a={...state.parameters,mode:'A'},b={...state.parameters,mode:'B'};
      const key=JSON.stringify([state.film.id,state.time,state.orbit,effectiveQuality,state.mesh,canvas.width,canvas.height]);
      const draw=parameters=>{const f=ordinaryPreviewFrame(state.film,applyProjectParameters(raw,parameters));return renderer.render({...f,camera:inspectCamera(f.camera)},options);};
      const pair=compareWipe.renderPair({source:canvas,width:canvas.width,height:canvas.height,aKey:key+parameterSettingsKey(a),bKey:key+parameterSettingsKey(b),renderA:()=>draw(a),renderB:()=>draw(b),time:state.time,identity:key});
      result=pair.result||renderer.stats;
    }else{
      const camera=inspectCamera(frame.camera);result=renderer.render({...frame,camera},options);
    }
    state.stats = result || renderer.stats || null;
    if(framePreparation)state.cpuPreparation={...state.cpuPreparation,pending:false,displayedTime:state.time};
    $('stats').textContent = `${state.film.duration} s · ${state.film.fps} FPS de película · ${canvas.width} × ${canvas.height} · ${frame.objects.length} instancias${state.stats?.extendedLighting&&!state.stats?.experimentalShaftApproximation?' · '+state.stats.localLights+' luces P · conos aproximados, sin sombras propias'+(state.stats.bloomKernel==='legacy-preview-approximation'?' · bloom legacy aproximado (Gaussian solo R)':state.stats.bloomKernel==='unavailable-preview'?' · bloom no disponible en P':''):state.film.hasLocalLights?' · luces locales aproximadas, sin sombras propias':''}${state.stats?.finiteVolumePreview==='unavailable'||finiteDryAdvertised(state.film)?' · P SIN VOLUMEN (niebla finita solo R)':''}`;
    updateLabels();
    return true;
  } catch (e) {
    if(state.compareActive){stopCompare();const ok=render();error('Comparación A|B no disponible: '+(e?.message||e));return false;}
    pause();state.liveFailure=e?.message||String(e);state.ready=false;state.mode='fallback';
    disposeFramePreparation({retainTelemetry:true});try{renderer?.dispose();}catch{}renderer=null;syncModeControls();
    error('La escena no se pudo renderizar: ' + state.liveFailure);
    if(state.film)showStill(state.film.id==='alta');
    console.error(e);
    return false;
  }
}
function schedulePausedRender() {
  if (!state.playing && !passiveRenderScheduled) {
    passiveRenderScheduled = true;
    requestAnimationFrame(() => { passiveRenderScheduled = false; if (!state.playing) render(); });
  }
}
function pause() {
  state.playing = false;
  cancelAnimationFrame(raf);
  raf = 0;
  last = 0;
  updateLabels();
}
function resetCamera() {
  state.orbit = {yaw:0,pitch:0,zoom:1};
  schedulePausedRender();
}
function frameLoop(now) {
  if (!state.playing || document.hidden) { last = 0; raf = 0; return; }
  // One ordinary playback pose in flight; don't supersede all heavy frames.
  if(framePreparation&&frameRequest){raf=requestAnimationFrame(frameLoop);return;}
  const delta = last ? (now - last) / 1000 : 0;
  last = now;
  const t = state.time + Math.max(0, delta);
  state.time = Math.min(t, state.film.duration);
  if (lastDraw) {
    fpsSamples.push(now-lastDraw);
    if (fpsSamples.length > 40) fpsSamples.shift();
    const avg = fpsSamples.reduce((a,b)=>a+b,0)/fpsSamples.length;
    state.fps = 1000 / avg;
    if (state.quality === 'auto' && now-lastAdapt > 1100 && fpsSamples.length > 8) {
      // Adaptive target reflects observed cadence; it is not an FPS guarantee.
      state.targetFps = state.fps >= 105 ? 120 : 60;
      if (state.fps < 47) autoScale = clamp(autoScale * .85,.38,1);
      else if (state.fps > 58) autoScale = clamp(autoScale * 1.06,.38,1);
      effectiveQuality = state.fps < 32 ? 'draft' : 'auto';
      lastAdapt = now;
    }
  }
  lastDraw = now;
  if (!render()) return;
  if (state.time >= state.film.duration) { pause(); return; }
  raf = requestAnimationFrame(frameLoop);
}
function play() {
  if (!state.ready || state.mode!=='live' || state.playing || !state.film) return;
  if (state.time >= state.film.duration) state.time = 0;
  $('rendered-video').pause(); $('physical-video').pause(); $('physical-fixed-video').pause();$('local-render-video').pause();
  state.playing = true; last = 0; lastDraw = 0; fpsSamples = []; state.fps = 0;
  updateLabels();
  raf = requestAnimationFrame(frameLoop);
}
function setTime(t) {
  if(!state.film)return false;
  const cursor=normalizeProjectTime(t,state.film);
  if(!state.ready||state.mode!=='live'){if(state.mode==='loading')return false;state.projectCursor=cursor;savedLiveTime=cursor;if(state.mode==='pending'||state.mode==='rect-unavailable'){state.time=cursor;updateLabels();}else updateProjectLinks();if(state.mode==='fallback')showStill(state.film.id==='alta');return false;}
  pause();state.time=cursor;state.projectCursor=cursor;
  const ok=render();return framePreparation&&frameRequest?.time===cursor?frameRequest.promise:ok;
}
let selectionEpoch=0,previewLoad=null,pendingSelection=null;
const yieldStartup=()=>new Promise(resolve=>setTimeout(resolve,0));
function abortPreviewLoad(){
  ++selectionEpoch;
  if(previewLoad){previewLoad.controller.abort();previewLoad=null;}
  disposeFramePreparation();
}
function selectionParams(id,t=0){
  const q=new URLSearchParams({film:id,t:String(t)});
  const source=catalog.moduleFor(id);if(source)q.set('module',source);
  if(state.fixedResolution){q.set('w',String(state.fixedResolution[0]));q.set('h',String(state.fixedResolution[1]));}
  return q;
}
function showPending(query,descriptor,{keepResolution=false}={}){
  startupMark('shell-start');abortPreviewLoad();
  pause();stopCompare();
  try{renderer?.dispose();}catch{}renderer=null;contextLost=false;
  ++imageRequest;++localRenderRequest;releaseLocalRender();
  state.film=descriptor.film;state.time=descriptor.time;state.projectCursor=descriptor.time;savedLiveTime=descriptor.time;
  if(!keepResolution){state.fixedResolution=descriptor.resolution;state.resolutionMode=descriptor.resolution?(query.has('w')&&query.has('h')?'manual':'study'):null;}
  state.mode='pending';state.ready=false;state.stats=null;state.error=null;state.liveFailure=null;state.still=null;
  state.orbit={yaw:0,pitch:0,zoom:1};state.fps=0;
  pendingSelection={query:new URLSearchParams(query),descriptor};
  const film=state.film;for(const entry of catalog.projects)addOption(entry);
  $('film-select').value=catalog.project(film.id)?film.id:'';$('film-title').textContent=film.title;$('film-desc').textContent=film.description||'Proyecto procedural · la geometría se carga bajo demanda.';
  $('scrub').max=String(film.duration);$('parameter-panel').hidden=true;
  $('proof-panel').hidden=true;$('watch-render').hidden=true;$('watch-physical').hidden=true;$('watch-physical-fixed').hidden=true;
  for(const [panel,button,video] of [['recorded-film','watch-render','rendered-video'],['physical-film','watch-physical','physical-video'],['physical-fixed-film','watch-physical-fixed','physical-fixed-video']]){$(panel).hidden=true;$(button).setAttribute('aria-expanded','false');$(video).pause();}
  $('offline-preview').hidden=true;$('offline-label').hidden=true;$('open-still').hidden=true;$('static-title').textContent='Vista 3D sin cargar';
  $('static-details').textContent='La escena y los programas gráficos se prepararán al pulsar Cargar vista 3D. Puedes elegir otro proyecto, calidad o tiempo antes.';
  $('engine-status').textContent='VISTA 3D · SIN CARGAR';$('stats').textContent='Sin cálculo de geometría ni WebGL2';
  if(rectLightAdvertised(film)){showRectUnavailable();refreshStudyStrip();}
  else{syncModeControls();updateLabels();refreshStudyStrip();refreshLocalRender();error(descriptor.warning||'');}
  startupMark('shell-ready');if(!startupInitialShell){startupInitialShell=true;startupMeasure('entry-to-shell','entry','shell-ready');}else startupMeasure('switch-to-shell','shell-start','shell-ready');
  return true;
}
function queueProject(id){
  if(!catalog.project(id))throw new RangeError('Escena desconocida: '+id);
  if(state.film?.id!==id&&state.resolutionMode!=='manual'){const r=catalog.preferredResolution(id);state.fixedResolution=r;state.resolutionMode=r?'study':null;}
  const q=selectionParams(id);return showPending(q,catalog.describeQuery(q),{keepResolution:true});
}
function cancelPreview(){
  if(!previewLoad)return false;
  const {query,descriptor}=pendingSelection;const cursor=state.projectCursor;
  return showPending(query,{...descriptor,time:cursor},{keepResolution:true});
}
async function loadPreview(){
  if(rectLightAdvertised(state.film))return showRectUnavailable();
  if(exportMode||state.mode==='loading')return false;
  if(!pendingSelection){if(!state.film)return false;const q=selectionParams(state.film.id,state.projectCursor);showPending(q,catalog.describeQuery(q),{keepResolution:true});}
  const current=pendingSelection;
  const q=new URLSearchParams(current.query),handoffQuery=new URLSearchParams(current.query);
  // A metadata-only unknown module may have only provisional bounds. Preserve
  // its original exact query unless the user deliberately changed the cursor.
  {
    const implicitLocalDefault=!q.has('film')&&!q.has('module')&&!q.has('t')&&catalog.isLocal(current.descriptor.film.id)&&state.projectCursor===current.descriptor.time;
    if(!implicitLocalDefault&&(!current.descriptor.unresolved||state.projectCursor!==current.descriptor.time))q.set('t',String(state.projectCursor));
    if(state.fixedResolution){q.set('w',String(state.fixedResolution[0]));q.set('h',String(state.fixedResolution[1]));}else{q.delete('w');q.delete('h');}
  }
  const epoch=++selectionEpoch,controller=new AbortController();previewLoad={epoch,controller};
  const signal=controller.signal,active=()=>!signal.aborted&&epoch===selectionEpoch;
  const stage=(message)=>{if(!active())return;$('static-title').textContent='Preparando vista 3D';$('static-details').textContent=message;$('stats').textContent=message;$('engine-status').textContent='VISTA 3D · PREPARANDO';};
  startupMark('load-request');state.ready=false;state.mode='loading';state.stats=null;error('');syncModeControls();updateLabels();
  stage('Cargando el módulo procedural…');
  let candidate=null,selected=null,raw=null,frame=null;
  try{
    await yieldStartup();if(!active())return false;
    // Keep explicit module discovery, runtime JS registrations, and export
    // compatibility on their original route. All ordinary known catalogue
    // scenes, including built-ins, prepare in a dedicated module worker.
    const d=current.descriptor,source=catalog.moduleFor(d.film.id);
    const implicitDefault=!q.has('film')&&!q.has('module');
    // Keep dynamic modules registered by JS on their original local route.
    // The static public registry and official catalogue can be resolved again
    // inside the dedicated Worker (including newest-working local fallback).
    const registeredOnly=source!==''&&!catalog.isLocal(d.film.id)&&!catalog.isStudy(d.film.id)&&!!catalog.find(d.film.id);
    const workerEligible=!rectLightAdvertised(d.film)&&!d.unresolved&&!d.requiresModule&&!registeredOnly&&source!==null&&source!==undefined;
    framePreparation=workerEligible?createFramePreparation():null;
    state.cpuPreparation={mode:framePreparation?'worker':'main',pending:false,timings:null,displayedTime:null};
    if(framePreparation){
      stage('Cargando módulo procedural en un trabajador CPU…');
      selected=await framePreparation.load(q,{prepareFrame:false,signal});
      if(rectLightAdvertised(selected.film))throw Error('RectLight R: Worker no admitido');
      const known=catalog.project(selected.film.id);
      if(!known||catalog.moduleFor(selected.film.id)!==selected.moduleName||known.duration!==selected.film.duration||known.fps!==selected.film.fps)throw Error('Metadatos de trabajador no coinciden con el catálogo');
      if(!implicitDefault&&selected.film.id!==d.film.id)throw Error(selected.warning||'El proyecto preparado no coincide');
    }else{
      stage('Trabajador no disponible para esta ruta; la preparación local puede bloquear temporalmente…');
      await yieldStartup();if(!active())return false;
      selected=await catalog.fromQuery(q);
    }
    if(!active())return false;startupMark('module-ready');startupMeasure('module','load-request','module-ready');
    for(const entry of catalog.projects)addOption(entry);
    state.fixedResolution=selected.resolution;
    if(rectLightAdvertised(selected.film)){
      state.film=selected.film;state.time=selected.time;state.projectCursor=selected.time;
      $('film-select').value=selected.film.id;$('film-title').textContent=selected.film.title;
      $('film-desc').textContent=selected.film.description||'';$('scrub').max=String(selected.film.duration);
      previewLoad=null;return showRectUnavailable();
    }
    selectLoaded(selected.film.id,selected.time,{deferDraw:true,filmOverride:framePreparation?selected.film:null});$('parameter-panel').hidden=true;
    if(framePreparation){
      // Worker generation precedes GL initialization. The first expensive
      // module + geometry work cannot stall controls, even when WebGL fails.
      stage('Calculando el fotograma solicitado en trabajador CPU…');
      startupMark('frame-start');const result=await framePreparation.frame(state.time,{signal});if(!active())return false;
      startupMark('frame-ready');startupMeasure('cpu-frame','frame-start','frame-ready');
      raw=ordinaryPreviewFrame(state.film,result.raw);preparedRaw={session:framePreparation,time:result.time,raw};
      state.cpuPreparation={mode:'worker',pending:false,timings:{moduleMs:selected.timings.moduleMs,...result.timings},displayedTime:null};
      frame=ordinaryPreviewFrame(state.film,applyProjectParameters(raw,state.parameters));
    }
    if(!raw){
      stage('Calculando el fotograma solicitado…');await yieldStartup();if(!active()){try{candidate?.dispose();}catch{}return false;}
      startupMark('frame-start');raw=ordinaryPreviewFrame(state.film,state.film.frame(state.time));frame=ordinaryPreviewFrame(state.film,applyProjectParameters(raw,state.parameters));startupMark('frame-ready');startupMeasure('cpu-frame','frame-start','frame-ready');
    }
    stage('Preparando programas gráficos WebGL2…');
    await yieldStartup();if(!active())return false;
    const onStatus=event=>stage(event?.message||'Preparando programas gráficos WebGL2…');
    candidate=typeof Renderer.createAsync==='function'?await Renderer.createAsync(canvas,{signal,onStatus}):new Renderer(canvas);
    if(!active()){try{candidate?.dispose();}catch{}return false;}
    viewport.classList.toggle('offline-mode',false);const {w,h}=framebufferDimensions();
    if(typeof candidate.prepareFrameAsync==='function')await candidate.prepareFrameAsync(frame,{aspect:w/h,quality:effectiveQuality,signal,onStatus});
    if(!active()){try{candidate?.dispose();}catch{}return false;}
    renderer=candidate;candidate=null;state.ready=true;state.mode='live';state.liveFailure=null;$('parameter-panel').hidden=!parameterPanel;
    $('engine-status').textContent='WEBGL 2 · RASTER EN DIRECTO';error('');syncModeControls();
    // Exactly one authored frame at the requested cursor, never a t=0 warmup.
    const ok=render({raw,frame});
    if(ok){pendingSelection=null;previewLoad=null;applyEntryQuery(selected,handoffQuery);startupMark('first-frame');startupMeasure('request-to-first-frame','load-request','first-frame');if(selected.warning)console.warn(selected.warning);return true;}
    previewLoad=null;return false;
  }catch(e){
    try{candidate?.dispose();}catch{}if(!active())return false;
    previewLoad=null;disposeFramePreparation({retainTelemetry:true});state.ready=false;state.mode='fallback';state.liveFailure=e?.message||String(e);
    $('engine-status').textContent='VISTA 3D NO DISPONIBLE';syncModeControls();
    error('No se pudo preparar la vista 3D: '+state.liveFailure);
    if(selected?.film){showStill(selected.film.id==='alta');applyEntryQuery(selected,handoffQuery);}else{$('static-title').textContent='Vista 3D no disponible';$('static-details').textContent='Puedes reintentar o seleccionar otro proyecto.';}
    console.error(e);return false;
  }
}
function select(id) {
  if(!exportMode){queueProject(id);return loadPreview();}
  const epoch=++selectionEpoch;
  if(catalog.find(id))return selectLoaded(id);
  if(!catalog.project(id))throw new RangeError('Escena desconocida: '+id);
  pause();error('Cargando el proyecto procedural '+catalog.project(id).title+'…');
  return catalog.ensure(id).then(()=>{
    for(const entry of catalog.projects)addOption(entry);
    if(epoch!==selectionEpoch)return false;
    return selectLoaded(id);
  }).catch(e=>{
    if(epoch===selectionEpoch){$('film-select').value=state.film?.id||'';error('No se pudo cargar '+id+': '+(e?.message||e));}
    return false;
  });
}
function selectLoaded(id,initialTime=0,{deferDraw=false,filmOverride=null,prepared=null}={}) {
  const film = filmOverride??library.find(f => f.id === id);
  if (!film) throw new RangeError('Escena desconocida: ' + id);
  if(rectLightAdvertised(film)){
    state.film=film;state.time=normalizeProjectTime(initialTime,film);state.projectCursor=state.time;
    $('film-select').value=id;$('film-title').textContent=film.title;$('film-desc').textContent=film.description||'';$('scrub').max=String(film.duration);
    return showRectUnavailable();
  }
  stopCompare();if (state.film?.id !== film.id) renderer?.clearMeshes?.();
  if(!deferDraw&&params.get('ui')!=='0'&&state.film&&state.film.id!==id&&state.resolutionMode!=='manual'){const r=catalog.preferredResolution(id);state.fixedResolution=r;state.resolutionMode=r?'study':null;}
  pause();++localRenderRequest;releaseLocalRender(); state.film = film; state.time = normalizeProjectTime(initialTime,film); state.projectCursor=state.time; state.orbit = {yaw:0,pitch:0,zoom:1}; state.fps = 0;
  selectParameters(film);
  $('film-select').value = id;
  $('film-title').textContent = film.title;
  $('film-desc').textContent = film.description || '';
  $('scrub').max = String(film.duration);
  $('proof-panel').hidden = film.id !== 'alta';
  $('watch-render').hidden = film.id !== 'alta';
  $('watch-physical').hidden = film.id !== 'alta' || !physicalMotionAvailable;
  $('watch-physical-fixed').hidden = film.id !== 'alta' || !physicalFixedAvailable;
  for(const [panel,button,video] of [['recorded-film','watch-render','rendered-video'],['physical-film','watch-physical','physical-video'],['physical-fixed-film','watch-physical-fixed','physical-fixed-video']]){
    $(panel).hidden=true;$(button).setAttribute('aria-expanded','false');$(video).pause();
  }
  savedLiveTime=state.time;
  state.mode=deferDraw?'loading':state.ready?'live':'fallback';state.still=null;
  ++imageRequest;
  $('offline-preview').hidden=true;$('offline-label').hidden=true;
  syncModeControls();updateProjectLinks();refreshLocalRender();refreshStudyStrip();
  if(deferDraw){updateLabels();return true;}
  if (!renderer) {
    updateLabels();
    $('stats').textContent = 'WebGL2 no disponible · fotograma estático';
    showStill(film.id==='alta');
    return false;
  }
  $('engine-status').textContent='WEBGL 2 · RASTER EN DIRECTO';
  error('');
  return render(prepared);
}
const projectOptions=new Set();
function addOption(film){
  if(projectOptions.has(film.id))return;projectOptions.add(film.id);
  const option=document.createElement('option');option.value=film.id;option.textContent=film.title+(rectLightAdvertised(film)?' · RectLight solo R':'')+(catalog.isLocal(film.id)?' · Borrador local':catalog.isStudy(film.id)?' · Estudio':researchProjectContext(catalog.studies,film.id).experiment?' · Experimento':'');$('film-select').append(option);
}
function refreshStudyStrip(){
  const strip=$('project-study-strip'),list=$('project-study-list');
  const entries=[...catalog.studies,...catalog.locals];
  strip.hidden=!entries.length;
  $('project-study-count').textContent=catalog.studies.length+' estudios registrados'+(catalog.locals.length?' · '+catalog.locals.length+' borradores locales':'');
  if(typeof list.replaceChildren!=='function')return;
  list.replaceChildren(...entries.map(entry=>{
    const project=catalog.project(entry.id),link=document.createElement('a');
    link.textContent=entry.title+(catalog.isLocal(entry.id)?' · Borrador local':'');link.href=catalog.link('./index.html',project,entry.time,catalog.preferredResolution(entry.id))||releasePageUrl('./research.html',{film:entry.id});
    if(state.film?.id===entry.id)link.setAttribute('aria-current','page');
    return link;
  }));
}
function addFilm(film){catalog.register(film);addOption(film);return film;}
async function registerProjectModule(name){
  const before=new Set(library.map(f=>f.id));
  const entries=await catalog.loadModule(name);
  for(const f of entries)if(!before.has(f.id))addOption(f);
  return entries;
}
function setQuality(q) {
  if(state.mode==='loading')return false;
  if (!allowedQualities.includes(q)) throw new Error('Calidad desconocida: '+q);
  state.quality = q; effectiveQuality = q; autoScale=1; fpsSamples=[]; lastDraw=0; state.fps=0;
  updateLabels();
  if (!state.playing) render();
}
function setResolution(w,h) {
  if(state.mode==='loading')return false;
  w=Math.trunc(finite(w)); h=Math.trunc(finite(h));
  if(w<2||h<2||w>8192||h>8192)throw new RangeError('Dimensiones entre 2 y 8192');
  state.fixedResolution=[w,h];state.resolutionMode='manual'; return render();
}
function clearResolution() {
  if(state.mode==='loading')return false;
  state.fixedResolution=null;state.resolutionMode=null; return render();
}

for(const id of ['gpu-nav','project-gpu-link'])$(id).addEventListener('click',e=>{if($(id).getAttribute('aria-disabled')==='true')e.preventDefault();});
$('film-select').addEventListener('change',e=>exportMode?select(e.target.value):queueProject(e.target.value));
$('retry-live').addEventListener('click',()=>{if(exportMode){if(!state.film)return;try{renderer?.dispose();}catch{}renderer=null;contextLost=false;++imageRequest;makeRenderer();syncModeControls();if(state.ready)setTime(state.projectCursor);else showStill(state.film.id==='alta');}else if(state.mode==='loading')cancelPreview();else loadPreview();});
$('play').addEventListener('click', () => state.playing ? pause() : play());
$('mode-live').addEventListener('click',()=>setMode('live'));
$('mode-physical').addEventListener('click',()=>setMode('physical'));
const mediaPanels=[
  ['recorded-film','watch-render','rendered-video'],
  ['physical-fixed-film','watch-physical-fixed','physical-fixed-video'],
  ['physical-film','watch-physical','physical-video']
];
function toggleMediaPanel(panelId,available) {
  if(!available||state.film?.id!=='alta')return;
  const panel=$(panelId), opening=panel.hidden;
  for(const [id,button,video] of mediaPanels){
    $(video).pause();$(id).hidden=true;$(button).setAttribute('aria-expanded','false');
  }
  if(opening){
    pause();panel.hidden=false;
    const entry=mediaPanels.find(v=>v[0]===panelId);
    $(entry[1]).setAttribute('aria-expanded','true');
    panel.scrollIntoView({block:'start',behavior:'smooth'});
  }
}
$('watch-physical').addEventListener('click',()=>toggleMediaPanel('physical-film',physicalMotionAvailable));
$('watch-physical-fixed').addEventListener('click',()=>toggleMediaPanel('physical-fixed-film',physicalFixedAvailable));
$('watch-render').addEventListener('click',()=>toggleMediaPanel('recorded-film',true));
for(const [panel,button,id,label,fixed] of [
  ['physical-film','watch-physical','physical-video','physical-duration',false],
  ['physical-fixed-film','watch-physical-fixed','physical-fixed-video','physical-fixed-duration',true]
]){
  const v=$(id);
  v.addEventListener('play',pause);
  v.addEventListener('loadedmetadata',()=>{
    const seconds=v.duration,w=v.videoWidth,h=v.videoHeight;
    const valid=Number.isFinite(seconds)&&seconds>0&&w>0&&h>0;
    $(label).textContent=valid?'Duración real: '+seconds.toFixed(2)+' s · Resolución real: '+w+' × '+h+' píxeles.':'Metadatos no disponibles.';
    if(valid)v.style.maxWidth=w+'px';
    if(fixed){
      physicalFixedAvailable=valid;
      $(button).textContent=valid?'▶ Clip físico revisado · '+w+'×'+h:'▶ Clip físico revisado';
    }else physicalMotionAvailable=valid;
    $(button).hidden=!valid||state.film?.id!=='alta';
  });
  v.addEventListener('error',()=>{
    if(fixed)physicalFixedAvailable=false;else physicalMotionAvailable=false;
    $(button).hidden=true;$(panel).hidden=true;
  });
}
async function checkPhysicalMotion() {
  // Probe only exact locally served MP4 files; reject SPA HTML fallback.
  if(location.protocol!=='http:'&&location.protocol!=='https:')return;
  for(const [filename,video] of [
    ['alta-physical-fixed.mp4','physical-fixed-video'],
    ['alta-cycles-motion.mp4','physical-video']
  ]){
    try{
      const url=new URL(releaseAssetUrl('./proof/'+filename),document.baseURI||location.href);
      if(url.origin!==location.origin)continue;
      const resp=await fetch(url,{method:'HEAD',credentials:'same-origin',cache:'no-store',redirect:'error'});
      const type=resp.headers.get('content-type')||'';
      const length=resp.headers.get('content-length');
      if(!resp.ok || !/^(video\/mp4|application\/octet-stream)(;|$)/i.test(type) || length==='0')continue;
      // Do not display until the browser has actually parsed duration/dimensions.
      $(video).src=url.href;
    }catch{}
  }
}
$('rendered-video').addEventListener('play', pause);
$('scrub').addEventListener('input', e => setTime(e.target.value));
$('quality').addEventListener('change', e => setQuality(e.target.value));
$('reset-camera').addEventListener('click', resetCamera);
$('caption-toggle').addEventListener('click', () => { state.captions = !state.captions; updateLabels(); });
$('lang').addEventListener('click', () => { state.language = state.language === 'es' ? 'en' : 'es'; updateLabels(); });
$('formula-toggle').addEventListener('click', () => { state.formula = !state.formula; updateLabels(); });
$('mesh-toggle').addEventListener('click', () => { state.mesh = !state.mesh; schedulePausedRender(); updateLabels(); });
$('fullscreen').addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.querySelector('.theater').requestFullscreen) await document.querySelector('.theater').requestFullscreen();
    else error('Pantalla completa no disponible; puedes girar el dispositivo.');
  } catch (e) { error('Pantalla completa no disponible.'); }
});

const pointers = new Map();
canvas.addEventListener('pointerdown', e => {
  if(!state.ready || state.mode!=='live') return;
  canvas.setPointerCapture?.(e.pointerId);
  pointers.set(e.pointerId, [e.clientX,e.clientY]);
});
canvas.addEventListener('pointermove', e => {
  if (!pointers.has(e.pointerId)) return;
  const prev = pointers.get(e.pointerId);
  if (pointers.size >= 2) {
    const other = [...pointers.entries()].find(([id])=>id!==e.pointerId)?.[1];
    if (other) {
      const d0 = Math.hypot(prev[0]-other[0],prev[1]-other[1]);
      const d1 = Math.hypot(e.clientX-other[0],e.clientY-other[1]);
      if (d0>0 && d1>0) state.orbit.zoom = clamp(state.orbit.zoom*Math.pow(d0/d1,parameterInteraction(state.parameters).zoomSensitivity), .2, 4);
    }
  } else {
    state.orbit.yaw -= (e.clientX-prev[0]) * .008 * parameterInteraction(state.parameters).orbitSensitivity;
    state.orbit.pitch = clamp(state.orbit.pitch + (e.clientY-prev[1])*.008*parameterInteraction(state.parameters).orbitSensitivity, -1.3,1.3);
  }
  pointers.set(e.pointerId,[e.clientX,e.clientY]);
  schedulePausedRender();
});
for (const event of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(event,e=>pointers.delete(e.pointerId));
canvas.addEventListener('wheel', e=>{
  if(!state.ready || state.mode!=='live') return;
  e.preventDefault(); state.orbit.zoom = clamp(state.orbit.zoom*Math.exp(e.deltaY*.0013*parameterInteraction(state.parameters).zoomSensitivity), .2, 4); schedulePausedRender();
}, {passive:false});
canvas.addEventListener('dblclick', resetCamera);
window.addEventListener('keydown', e => {
  if(!state.ready || state.mode!=='live' || ['INPUT','SELECT','BUTTON','TEXTAREA','VIDEO'].includes(e.target?.tagName)) return;
  if (e.key === ' ') { e.preventDefault(); state.playing ? pause() : play(); }
  if(e.key === 'ArrowLeft'||e.key === 'ArrowRight') { e.preventDefault();setTime(state.time+(e.key==='ArrowRight'?.2:-.2)); }
});
const viewportChanged=()=>{if(!renderer||!state.ready||state.mode!=='live')return;if(state.stats){const {w,h}=framebufferDimensions();if(w===canvas.width&&h===canvas.height)return;}schedulePausedRender();};
if(typeof ResizeObserver==='function')new ResizeObserver(viewportChanged).observe(viewport);else window.addEventListener('resize',viewportChanged);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){cancelAnimationFrame(raf);raf=0;last=0;lastDraw=0;}
  else if(state.playing&&!raf) {last=0;raf=requestAnimationFrame(frameLoop);} else schedulePausedRender();
});
canvas.addEventListener('webglcontextlost', e=>{e.preventDefault();contextLost=true;pause();disposeFramePreparation({retainTelemetry:true});state.liveFailure='Contexto WebGL2 perdido';state.ready=false;state.mode='fallback';syncModeControls();error('Se perdió el contexto de gráficos. Esperando recuperación…');if(state.film)showStill(state.film.id==='alta');});
canvas.addEventListener('webglcontextrestored',()=>{
  contextLost=false; ++imageRequest; if(exportMode){makeRenderer();syncModeControls();render();}else if(state.mode==='fallback')loadPreview();
});
window.addEventListener('error', e=>{
  if(!state.ready)error('No se pudo cargar el reproductor: '+e.message);
});

window.cineforge = {
  select, addFilm, registerProjectModule, setTime, renderFrame:setTime, play, pause, resetCamera, setQuality,
  resize:setResolution, clearResolution, getCanvas:()=>canvas, state, films:library, projects:catalog.projects, get parameterPanel(){return parameterPanel;},setCompareMode,
  get renderer(){return renderer;}, get ready(){return state.ready && state.mode==='live' && !state.error;}, setMode,loadPreview,cancelPreview
};

function applyEntryQuery(selected,query){
 if(query.get('mode')==='physical'&&state.film.id==='alta')setMode('physical');
 if(query.get('play')==='1')play();
 if(!exportMode){checkPhysicalMotion();refreshPhysicalComparison();}
}
async function initialize() {
  state.quality=allowedQualities.includes(params.get('quality'))?params.get('quality'):'cine';effectiveQuality=state.quality;
  if(!exportMode){
    const selected=catalog.describeQuery(params);
    showPending(params,selected);mountResearchStatus('main-cycle');
    // Automated export (below) and explicit playback/inspection handoffs remain
    // automatic. Ordinary shared scene URLs never run geometry or GL on entry.
    const explicit=params.get('play')==='1'||params.get('mode')==='physical';
    if(explicit&&!rectLightAdvertised(selected.film))await loadPreview();
    return;
  }
  const selected=await catalog.fromQuery(params);
  for(const film of catalog.projects)addOption(film);
  if(selected.resolution){state.fixedResolution=selected.resolution;state.resolutionMode='manual';}
  if(rectLightAdvertised(selected.film)){state.film=selected.film;state.time=selected.time;state.projectCursor=selected.time;return selectLoaded(selected.film.id,selected.time);}
  let raw;
  try{raw=ordinaryPreviewFrame(selected.film,selected.film.frame(selected.time));}
  catch(e){state.film=selected.film;state.time=selected.time;state.projectCursor=selected.time;state.ready=false;state.mode='fallback';syncModeControls();updateLabels();error(String(e?.message||e));return false;}
  makeRenderer();
  if(!library.length){error('No hay escenas cargadas');return;}
  ++selectionEpoch;selectLoaded(selected.film.id,selected.time,{prepared:{raw}});
  applyEntryQuery(selected,params);if(selected.warning)console.warn(selected.warning);
}
initialize();
