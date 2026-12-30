import {denyVertexColorOffline} from './vertex-color-entry.js';
import {finiteDryAdvertised,assertFiniteDryFilmFrame} from './finite-dry-route.js';
import {rectLightAdvertised,assertRectLightFilmFrame,denyRectLightPreview,RECT_PREVIEW_UNAVAILABLE} from './rect-light-entry.js';
const ordinaryPreviewFrame=(film,frame)=>denyRectLightPreview(assertFiniteDryFilmFrame(film,assertRectLightFilmFrame(film,denyVertexColorOffline(frame,'Film preview'))),film);
import { Renderer } from './renderer.js';
import {awaitProgramJob} from './webgl-program-async.js';
import {vec3Add,vec3Sub,vec3Scale,vec3Cross,vec3Normalize} from './math.js';
import {releasePageUrl} from './release.js';
import { attachABWipe } from './ab-wipe.js';
import { mountResearchStatus } from './research-status.js';
import { researchProjectContext } from './research-validation.js';
import { createProjectCatalog, normalizeProjectTime, validModuleName } from './project-catalog.js';
import {createFramePreparation} from './frame-preparation.js';
import { getLatestRenderMetadata, getLatestRender, deleteLatestRender } from './local-renders.js';
import { createParameterPanel } from './parameter-panel.js';
import { applyProjectParameters, parameterSettingsKey, parameterInteraction, loadParameterDraft, loadProjectParameters, saveParameterDraft, createProjectParameters } from './project-parameters.js';

const $ = id => document.getElementById(id);
let canvas = $('canvas');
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
  orbit: { yaw: 0, pitch: 0, zoom: 1, pan:[0,0,0] }, cameraTool:'orbit',ready: false, error: null,
  fixedResolution: null, resolutionMode:null, draftExplore:false, stats: null, mode:'live', parameters:null,liveFailure:null,compareActive:false,
  cpuPreparation:{mode:'none',pending:false,timings:null,displayedTime:null}
};
let localRenderRequest=0,localRenderUrl=null,localRenderKey=null,localRenderLoading=null,localRenderDeleting=null,localRenderSuspended=false;
let renderer = null, raf = 0, last = 0, lastDraw = 0, fpsSamples = [], lastAdapt = 0,resumeRestrictedPlayback=false,lastAuthoredCamera=null;
let parameterPanel=null,compareWipe=null;
let framePreparation=null,preparedRaw=null,frameRequest=null,restrictedPrepRequest=null,restrictedPrepFailure=null,lastRenderedTime=null;
function stopCompare(){state.compareActive=false;compareWipe?.invalidate();parameterPanel?.setCompare(false,{notify:false});}
function setCompareMode(enabled){
  allowRestrictedRetry();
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
let savedLiveTime = 0, imageRequest = 0;
// Public code-only distribution deliberately excludes the private historical captures.
const HISTORY_UNAVAILABLE='Este paquete público no incluye las capturas históricas. Usa la vista 3D o Mi GPU para generar un render nuevo.';
let effectiveQuality = 'cine', contextLost = false, autoScale = 1, passiveRenderScheduled = false,passiveRenderRaf=0,passiveRenderEpoch=0;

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
  $('camera-pan').disabled=!live||exportMode;$('camera-pan').setAttribute('aria-pressed',String(live&&state.cameraTool==='pan'));
  viewport.classList.toggle('offline-mode',!live);
  $('transport').hidden=!live&&!pending&&!loading; $('static-info').hidden=live;$('retry-live').hidden=!pending&&!loading&&state.mode!=='fallback';
  $('retry-live').textContent=loading?'Cancelar carga':pending?'Cargar vista 3D':'Reintentar vista 3D';
  if(pending){$('scrub').disabled=false;$('quality').disabled=false;}
  $('retry-live').disabled=false;
  $('mode-live').disabled=!state.ready;
  $('mode-live').setAttribute('aria-pressed',String(live));
  $('mode-physical').setAttribute('aria-pressed',String(state.mode==='physical'));
  $('mode-live').hidden=state.film?.id!=='alta'||pending||loading;
  $('mode-physical').hidden=true;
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
function showStill() {
  if(rectLightAdvertised(state.film))return showRectUnavailable();
  const film=state.film, image=$('offline-preview'), req=++imageRequest;
  const noWebGLExplore=draftExploreActive()&&state.mode==='fallback'&&/WebGL2 is required/i.test(state.liveFailure||'');
  image.hidden=true; $('offline-label').hidden=true; $('open-still').hidden=true;
  const valid=()=>req===imageRequest && state.film===film && state.mode!=='live';
  const failed=()=>{
    if(!valid())return;
    state.still=null;image.hidden=true;$('offline-label').hidden=true;
    $('static-title').textContent='Fotograma no disponible';
    $('static-details').textContent=(state.liveFailure?'Vista 3D no disponible: '+state.liveFailure+'. ':'')+(catalog.isLocal(film.id)?'El borrador no tiene una imagen local disponible. Reintenta la vista 3D.':HISTORY_UNAVAILABLE);
    if(noWebGLExplore){
      $('engine-status').textContent='VISTA 3D NO DISPONIBLE · WEBGL2';$('quality-badge').textContent='SIN VISTA 3D';
      error('WebGL2 no disponible. No se ha generado una vista 3D interactiva.');
    }else error(catalog.isLocal(film.id)?'No está disponible la imagen local de este borrador.':HISTORY_UNAVAILABLE);
  };
  if(catalog.isLocal(film.id)){
    const preview=catalog.localProject(film.id)?.preview;
    if(!preview){failed();$('static-title').textContent='Borrador local sin imagen guardada';return;}
    $('static-title').textContent='Cargando imagen local';
    $('static-details').textContent='Imagen fija, no es una reproducción interactiva.';
    const asset=new Image();asset.onload=()=>{
      if(!valid())return;if(!(asset.naturalWidth>0&&asset.naturalHeight>0)){failed();return;}
      state.still={src:asset.src,width:asset.naturalWidth,height:asset.naturalHeight,physical:false,local:true};
      image.src=asset.src;image.alt='Imagen local aportada de '+film.title;image.hidden=false;$('offline-label').hidden=false;
      $('offline-label').textContent='IMAGEN LOCAL APORTADA · NO VERIFICADA';$('engine-status').textContent=noWebGLExplore?'IMAGEN LOCAL FIJA · WEBGL2 NO DISPONIBLE':'BORRADOR LOCAL · IMAGEN FIJA';$('quality-badge').textContent='IMAGEN LOCAL';
      $('static-title').textContent='Imagen local aportada';$('static-details').textContent=asset.naturalWidth+' × '+asset.naturalHeight+' píxeles · No se ha comprobado su origen ni instante de escena; no es un render nuevo.'+(noWebGLExplore?' WebGL2 no disponible; no es interactiva.':'');
      $('stats').textContent='Imagen local fija · '+asset.naturalWidth+' × '+asset.naturalHeight;$('open-still').href=asset.src;$('open-still').hidden=false;error('');
    };asset.onerror=failed;asset.src=preview.path;return;
  }
  // Do not request absent private proof assets, even on an explicit fallback.
  failed();
}
function setMode(mode) {
  if(!state.film)return false;
  if(mode==='physical'){error(HISTORY_UNAVAILABLE);return false;}
  if(mode==='live'&& !state.ready)return false;
  pause();
  if(state.mode==='live'){savedLiveTime=state.time;state.projectCursor=state.time;}
  state.mode=mode; state.still=null; syncModeControls(); updateLabels();
  if(mode==='live'){
    ++imageRequest;$('offline-preview').hidden=true;$('offline-label').hidden=true;
    $('engine-status').textContent='WEBGL 2 · RASTER EN DIRECTO';state.time=savedLiveTime;error('');return render();
  }
  showStill();
  return false;
}
// Explicit interactive draft Explore only. Output framing dimensions remain
// unchanged for the physical renderer links; public loading stays opt-in.
// Export/automatic playback and special profile/handoff intents are untouched.
function draftExploreRequested(q){
  return !exportMode&&q.getAll('view').length===1&&q.get('view')==='free'&&q.getAll('quality').length===1&&q.get('quality')==='draft'&&
    !['inspection','guidedInspection','profile','profileVersion','rpack'].some(k=>q.has(k))&&q.get('ui')!=='0'&&q.get('play')!=='1'&&q.get('mode')!=='physical';
}
function draftExploreActive(){return state.draftExplore&&state.quality==='draft';}
function draftExploreDimensions(w,h){
  const rect=viewport.getBoundingClientRect(),dpr=Math.max(1,Math.min(window.devicePixelRatio||1,1.5));
  const vw=Number.isFinite(rect.width)&&rect.width>=2?rect.width*dpr:Infinity,vh=Number.isFinite(rect.height)&&rect.height>=2?rect.height*dpr:Infinity;
  const scale=Math.min(1,960/Math.max(w,h),Math.sqrt(518400/(w*h)),vw/w,vh/h);
  if(scale>=1)return {w,h,factor:null};
  // Keep the exact integer aspect whenever feasible; arbitrary irreducible
  // ratios use bounded even rounding, without changing output dimensions.
  let a=w,b=h;while(b)[a,b]=[b,a%b];
  const rw=w/a,rh=h/a;let k=Math.floor(a*scale+1e-10);
  if((rw%2||rh%2)&&k%2)k--;
  if(k>=1&&rw*k>=2&&rh*k>=2)return {w:rw*k,h:rh*k,factor:scale};
  const even=n=>Math.max(2,2*Math.floor(n*scale/2));
  return {w:even(w),h:even(h),factor:scale};
}
function framebufferDimensions() {
  if (state.fixedResolution) {
    const [w,h]=state.fixedResolution;
    return draftExploreActive()?draftExploreDimensions(w,h):{w,h,factor:null};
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
  if(draftExploreActive()){
    const bounded=draftExploreDimensions(w,h);
    return {...bounded,factor:factor*(bounded.factor??1)};
  }
  return {w,h,factor};
}
function resizeFramebuffer({w,h,factor}=framebufferDimensions()) {
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  if(factor!==null)state.scale=factor;
}
// Pure view-relative orbit plus world-space translation; the authored
// camera and animation remain unchanged. Neutral pose returns exact camera.
function inspectCamera(camera) {
  const {yaw,pitch,zoom,pan=[0,0,0]}=state.orbit,shifted=pan.some(x=>x!==0);
  if(yaw===0&&pitch===0&&zoom===1)return shifted?{...camera,eye:vec3Add(camera.eye,pan),target:vec3Add(camera.target,pan)}:camera;
  const target=shifted?vec3Add(camera.target,pan):camera.target;
  const dx = camera.eye[0] - camera.target[0], dy = camera.eye[1] - camera.target[1], dz = camera.eye[2] - camera.target[2];
  const r = Math.max(.001, Math.hypot(dx, dy, dz));
  const az = Math.atan2(dx, dz) + yaw;
  const el = clamp(Math.asin(clamp(dy/r, -1, 1)) + pitch, -1.51, 1.51);
  const dist = r * zoom;
  return { ...camera, ...(shifted?{target}:{}),eye: [target[0] + dist*Math.sin(az)*Math.cos(el), target[1] + dist*Math.sin(el), target[2] + dist*Math.cos(az)*Math.cos(el)] };
}
function panCamera(dx,dy){
  if(exportMode||!lastAuthoredCamera||!Number.isFinite(dx)||!Number.isFinite(dy))return;
  const c=inspectCamera(lastAuthoredCamera),height=viewport.getBoundingClientRect().height;
  const delta=vec3Sub(c.eye,c.target),dist=Math.hypot(...delta),fov=Number(c.fov??45);
  if(!(height>0&&Number.isFinite(height)&&dist>0&&Number.isFinite(dist)&&fov>0&&fov<180))return;
  const back=vec3Normalize(delta),right=vec3Normalize(vec3Cross(Math.abs(back[1])>.98?[0,0,1]:[0,1,0],back)),up=vec3Cross(back,right);
  const units=2*dist*Math.tan(fov*Math.PI/360)/height;
  const next=vec3Add(state.orbit.pan??[0,0,0],vec3Add(vec3Scale(right,-dx*units),vec3Scale(up,dy*units)));
  if(next.every(Number.isFinite))state.orbit.pan=next;
}
function cameraAdjusted(){return state.orbit.yaw!==0||state.orbit.pitch!==0||state.orbit.zoom!==1||!!state.orbit.pan?.some(x=>x!==0);}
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
  $('project-gpu-link').textContent=rectLightAdvertised(film)?'◈ Renderizar fotograma R rectangular con mi GPU':cameraAdjusted()?'◈ Renderizar plano original con mi GPU':'◈ Renderizar este proyecto con mi GPU';
  $('project-link-info').textContent=rectLightAdvertised(film)?RECT_PREVIEW_UNAVAILABLE:href
    ? (catalog.isLocal(film.id)?'Borrador local no registrado como estudio · ':experiment?'Experimento no registrado como estudio · ':'Proyecto ')+film.title+' · cursor '+state.projectCursor.toFixed(2)+' s. Esta vista 3D es rasterizada; el render físico GPU empieza al iniciarlo.'
    : 'Guarda y registra este proyecto como módulo en examples/ para abrirlo en el renderizador GPU.';
  if(href&&cameraAdjusted())$('project-link-info').textContent+=' Mi GPU abre el plano original del proyecto, no esta vista de inspección.';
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
  $('quality-badge').textContent = rectLightAdvertised(film)?'P NO IMPLEMENTADA · SOLO R':state.mode==='pending'?'SIN CARGAR':state.mode==='loading'?'PREPARANDO':!live ? 'CAPTURA' : restrictedPrepRequest?'RASTER · PREPARANDO SHADERS · VISTA ANTERIOR':restrictedPrepFailure?'RASTER · ERROR DE SHADER · VISTA ANTERIOR':state.cpuPreparation.pending?'RASTER · VISTA ANTERIOR' : state.stats?.finiteVolumePreview==='unavailable'||finiteDryAdvertised(film)?'RASTER · SIN VOLUMEN · CONOS SIN SOMBRAS':state.stats?.extendedLighting&&!state.stats?.experimentalShaftApproximation?'RASTER · CONOS SIN SOMBRAS'+(state.stats.bloomKernel==='legacy-preview-approximation'?' · BLOOM APROX.':''):state.quality === 'auto' ? 'RASTER AUTO · ' + state.targetFps : state.quality === 'cine' ? 'RASTER · ALTA' : 'RASTER · BORRADOR';
  $('fps-badge').textContent = (state.playing && state.fps ? state.fps.toFixed(1) : '—') + ' FPS';
  $('inspect-badge').hidden = !cameraAdjusted();
  $('camera-pan').setAttribute('aria-pressed',String(state.cameraTool==='pan'&&state.ready&&state.mode==='live'));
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
// A cold restricted shader may first be needed after the selected initial
// frame (e.g. authored OFF -> ON at a later cursor). Share each program job
// within its renderer, but only the latest current pose may install a draw.
function abortRestrictedPreparation(){
  const req=restrictedPrepRequest;restrictedPrepRequest=null;req?.controller.abort();
}
function completedRender(ok){return ok===false?false:restrictedPrepRequest?.promise??ok;}
function allowRestrictedRetry(){if(restrictedPrepFailure)restrictedPrepFailure.retry=true;}
function restrictedPreparationFailed(e,key,time){
  // No target was resized or drawn while waiting. A failed new optional
  // group must not discard an already verified display or hide its error
  // behind the static fallback. Leave controls available for a new edit.
  if(lastRenderedTime===null)return renderFailure(e);
  const message=e?.message||String(e);
  restrictedPrepFailure={key,retry:false};
  pause();
  const detail='No se pudo preparar el shader a '+time.toFixed(2)+' s: '+message+'. Se conserva la vista de '+lastRenderedTime.toFixed(2)+' s.';
  $('stats').textContent=detail;error(detail);updateLabels();return false;
}
function renderFailure(e){
  if(state.compareActive){stopCompare();render();error('Comparación A|B no disponible: '+(e?.message||e));return false;}
  pause();state.liveFailure=e?.message||String(e);state.ready=false;state.mode='fallback';
  disposeFramePreparation({retainTelemetry:true});try{renderer?.dispose();}catch{}renderer=null;syncModeControls();
  error('La escena no se pudo renderizar: '+state.liveFailure);
  if(state.film)showStill();
  console.error(e);return false;
}
function prepareRestrictedPreview(frames,options,raw,dimensions){
  const time=state.time,film=state.film;
  const key=JSON.stringify([film.id,time,state.orbit,options.quality,options.mesh,dimensions.w,dimensions.h,state.compareActive,
    parameterSettingsKey(state.parameters),...(state.compareActive?[parameterSettingsKey({...state.parameters,mode:'A'}),parameterSettingsKey({...state.parameters,mode:'B'})]:[])]);
  // Resize/visibility observers that repeat an unchanged failed pose do not
  // create a retry loop. A new demand or explicit user retry can try again.
  if(restrictedPrepFailure?.key===key&&!restrictedPrepFailure.retry)return false;
  if(restrictedPrepFailure)restrictedPrepFailure.retry=false;
  const rendererAtRequest=renderer,controller=new AbortController();
  const req={controller,time,promise:null};restrictedPrepRequest=req;
  const current=()=>restrictedPrepRequest===req&&!controller.signal.aborted&&renderer===rendererAtRequest&&state.film===film&&state.time===time&&state.ready&&state.mode==='live'&&!contextLost;
  $('stats').textContent='Preparando shaders WebGL2 · vista anterior hasta terminar';updateLabels();
  req.promise=(async()=>{
    try{
      for(const f of frames){
        if(!current())return false;
        if(rendererAtRequest.needsRestrictedPreviewPreparation(f)){
          await rendererAtRequest.prepareFrameAsync(f,{...options,signal:controller.signal});
          if(!current())return false;
          if(rendererAtRequest.needsRestrictedPreviewPreparation(f))throw Error('Los programas WebGL2 solicitados no se prepararon.');
        }
      }
      if(!current())return false;
      restrictedPrepRequest=null;
      // Any still-queued paused camera/parameter redraw is included in this
      // current demand. Cancel it before committing, otherwise an idle tab
      // that delivered no RAF while linking can draw the same pose twice.
      cancelPausedRender();
      // Geometry is already prepared for this exact cursor; reapply current
      // camera, parameters, A/B and dimensions after the asynchronous wait.
      const ok=render({raw});
      if(ok&&!restrictedPrepRequest&&state.playing){
        last=lastDraw=0;fpsSamples=[];state.fps=0;resumeRestrictedPlayback=true;updateLabels();
      }
      return completedRender(ok);
    }catch(e){if(!current())return false;restrictedPrepRequest=null;return restrictedPreparationFailed(e,key,time);}
  })();
  return true;
}
function disposeFramePreparation({retainTelemetry=false}={}){
  abortRestrictedPreparation();restrictedPrepFailure=null;lastRenderedTime=null;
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
    return completedRender(render({raw:result.raw}));
  }).catch(e=>{
    if(!current())return false;
    frameRequest=null;disposeFramePreparation({retainTelemetry:true});
    pause();stopCompare();state.liveFailure=e?.message||String(e);state.ready=false;state.mode='fallback';
    try{renderer?.dispose();}catch{}renderer=null;syncModeControls();
    error('No se pudo preparar el fotograma en el trabajador: '+state.liveFailure);
    if(state.film)showStill();console.error(e);return false;
  });
  return req.promise;
}
function render(precomputed=null) {
  if(rectLightAdvertised(state.film))return showRectUnavailable();
  if (!renderer || !state.film || contextLost || state.mode!=='live') return false;
  try {
    abortRestrictedPreparation();
    if(framePreparation&&!precomputed?.raw){
      if(preparedRaw?.session!==framePreparation||preparedRaw.time!==state.time){requestWorkerFrame(state.time);return true;}
      if(frameRequest){frameRequest.controller.abort();frameRequest=null;state.cpuPreparation={...state.cpuPreparation,pending:false};}
      precomputed={raw:preparedRaw.raw};
    }
    const raw=ordinaryPreviewFrame(state.film,precomputed?.raw??state.film.frame(state.time)),frame=ordinaryPreviewFrame(state.film,precomputed?.frame??applyProjectParameters(raw,state.parameters));
    const dimensions=framebufferDimensions();
    const options={quality:effectiveQuality,mesh:state.mesh,aspect:dimensions.w/dimensions.h};
    const inspected=f=>({...f,camera:inspectCamera(f.camera)});
    const comparing=state.compareActive&&compareWipe;
    const a=comparing?{...state.parameters,mode:'A'}:null,b=comparing?{...state.parameters,mode:'B'}:null;
    const frames=comparing?[a,b].map(parameters=>inspected(ordinaryPreviewFrame(state.film,applyProjectParameters(raw,parameters)))):[inspected(frame)];
    if(!exportMode&&frames.some(f=>renderer.needsRestrictedPreviewPreparation?.(f))){
      return prepareRestrictedPreview(frames,options,raw,dimensions);
    }
    // Changing canvas dimensions implicitly erases its pixels. Defer that
    // change until a cold optional program has completed for the new pose.
    resizeFramebuffer(dimensions);
    let result;
    if(comparing){
      const key=JSON.stringify([state.film.id,state.time,state.orbit,effectiveQuality,state.mesh,canvas.width,canvas.height]);
      const pair=compareWipe.renderPair({source:canvas,width:canvas.width,height:canvas.height,aKey:key+parameterSettingsKey(a),bKey:key+parameterSettingsKey(b),renderA:()=>renderer.render(frames[0],options),renderB:()=>renderer.render(frames[1],options),time:state.time,identity:key});
      result=pair.result||renderer.stats;
    }else result=renderer.render(frames[0],options);
    state.stats = result || renderer.stats || null;
    lastRenderedTime=state.time;lastAuthoredCamera=frame.camera;if(restrictedPrepFailure){restrictedPrepFailure=null;error('');}
    if(framePreparation)state.cpuPreparation={...state.cpuPreparation,pending:false,displayedTime:state.time};
    $('stats').textContent = `${state.film.duration} s · ${state.film.fps} FPS de película · ${canvas.width} × ${canvas.height}${draftExploreActive()?' · Exploración adaptativa (P)':''} · ${frame.objects.length} instancias${state.stats?.extendedLighting&&!state.stats?.experimentalShaftApproximation?' · '+state.stats.localLights+' luces P · conos aproximados, sin sombras propias'+(state.stats.bloomKernel==='legacy-preview-approximation'?' · bloom legacy aproximado (Gaussian solo R)':state.stats.bloomKernel==='unavailable-preview'?' · bloom no disponible en P':''):state.film.hasLocalLights?' · luces locales aproximadas, sin sombras propias':''}${state.stats?.finiteVolumePreview==='unavailable'||finiteDryAdvertised(state.film)?' · P SIN VOLUMEN (niebla finita solo R)':''}`;
    updateLabels();
    return true;
  } catch(e) {return renderFailure(e);}
}
function cancelPausedRender(){
  if(!passiveRenderScheduled)return;
  passiveRenderScheduled=false;++passiveRenderEpoch;
  cancelAnimationFrame(passiveRenderRaf);passiveRenderRaf=0;
}
function schedulePausedRender() {
  if (!state.playing && !passiveRenderScheduled) {
    passiveRenderScheduled = true;
    const epoch=++passiveRenderEpoch;
    passiveRenderRaf=requestAnimationFrame(() => {
      if(epoch!==passiveRenderEpoch)return;
      passiveRenderScheduled=false;passiveRenderRaf=0;
      if(!state.playing)render();
    });
  }
}
function pause() {
  state.playing = false;resumeRestrictedPlayback=false;
  cancelAnimationFrame(raf);
  raf = 0;
  last = 0;
  updateLabels();
}
function resetCamera() {
  allowRestrictedRetry();state.orbit = {yaw:0,pitch:0,zoom:1,pan:[0,0,0]};state.cameraTool='orbit';updateLabels();
  schedulePausedRender();
}
function frameLoop(now) {
  if (!state.playing || document.hidden) { last = 0; raf = 0; return; }
  // The driver/tab might not have delivered any RAF while the optional
  // group was pending. Rebase at the first resumed RAF without redrawing
  // the pose that was just committed.
  if(resumeRestrictedPlayback){resumeRestrictedPlayback=false;last=now;lastDraw=0;raf=requestAnimationFrame(frameLoop);return;}
  // Hold the authored cursor while a cold shader is linking; do not jump
  // by the compilation interval or report it as playback cadence.
  if(restrictedPrepRequest){last=now;lastDraw=0;raf=requestAnimationFrame(frameLoop);return;}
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
  allowRestrictedRetry();
  if (state.time >= state.film.duration){
    // Rewinding from a cold end pose supersedes its waiter even before the
    // first playback RAF. Otherwise that stale request can hold the new
    // timeline cursor indefinitely when its shader completes.
    abortRestrictedPreparation();state.time=0;
  }
  $('rendered-video').pause(); $('physical-video').pause(); $('physical-fixed-video').pause();$('local-render-video').pause();
  state.playing = true;resumeRestrictedPlayback=false;last = 0; lastDraw = 0; fpsSamples = []; state.fps = 0;
  updateLabels();
  raf = requestAnimationFrame(frameLoop);
}
function setTime(t) {
  if(!state.film)return false;
  const cursor=normalizeProjectTime(t,state.film);
  if(!state.ready||state.mode!=='live'){if(state.mode==='loading')return false;state.projectCursor=cursor;savedLiveTime=cursor;if(state.mode==='pending'||state.mode==='rect-unavailable'){state.time=cursor;updateLabels();}else updateProjectLinks();if(state.mode==='fallback')showStill();return false;}
  allowRestrictedRetry();pause();state.time=cursor;state.projectCursor=cursor;
  const ok=render();return framePreparation&&frameRequest?.time===cursor?frameRequest.promise:completedRender(ok);
}
let selectionEpoch=0,previewLoad=null,pendingSelection=null;
// UI selection lifetime and native compiler lifetime are deliberately separate.
// A canceled KHR job can still occupy the driver after deleting its JS objects.
// Until its already-started links actually settle, do not probe/create another
// context or submit a second startup. This guard is scoped to this viewer/tab.
let startupCompiler=null;
async function waitForStartupCompiler(signal,stage){
  const previous=startupCompiler;
  if(!previous)return;
  stage('Esperando que termine la compilación gráfica anterior. Puedes cancelar esta espera.');
  await awaitProgramJob(previous.settled,signal);
  if(previous.blocked)throw Error('No se pudo confirmar el fin de la compilación gráfica anterior. Cierra y vuelve a abrir esta pestaña antes de reintentar.');
}
async function compilePreview(load,target,frame,onStatus){
  const owner=new AbortController(),abandonSignal=owner.signal;
  const record={owner,blocked:false,settled:null};load.compiler=record;startupCompiler=record;
  let deadlineReject;
  const deadline=new Promise((_,reject)=>{deadlineReject=reject;});
  const options={abandonSignal,maxWaitMs:240000,onStatus:event=>{
    if(event?.state==='deadline'){
      owner.abort();deadlineReject(Error(event.message));return;
    }
    onStatus(event);
  }};
  let candidate=null;
  const nativeJob=(async()=>{
    try{
      candidate=typeof Renderer.createAsync==='function'?await Renderer.createAsync(target,options):new Renderer(target);
      if(abandonSignal.aborted)throw Object.assign(Error('Preparación WebGL cancelada'),{name:'AbortError'});
      viewport.classList.toggle('offline-mode',false);const {w,h}=framebufferDimensions();
      if(typeof candidate.prepareFrameAsync==='function')await candidate.prepareFrameAsync(frame,{aspect:w/h,quality:effectiveQuality,...options});
      if(abandonSignal.aborted)throw Object.assign(Error('Preparación WebGL cancelada'),{name:'AbortError'});
      return candidate;
    }catch(error){
      if(error?.nativeCompilationUncertain)record.blocked=true;
      try{candidate?.dispose();}catch{}candidate=null;throw error;
    }
  })();
  // Settlement, including all sibling optional groups and their cleanup, not
  // merely the cancellation of the UI waiter, releases the startup guard.
  record.settled=nativeJob.then(()=>{},()=>{}).then(()=>{
    if(startupCompiler===record&&!record.blocked)startupCompiler=null;
  });
  try{
    const result=await awaitProgramJob(Promise.race([nativeJob,deadline]),load.controller.signal);
    if(abandonSignal.aborted||load.controller.signal.aborted)throw Object.assign(Error('Preparación WebGL cancelada'),{name:'AbortError'});
    return result;
  }catch(error){
    owner.abort();
    // If native success raced UI cancellation, the job may already have
    // returned a renderer; make sure an abandoned request never owns it.
    nativeJob.then(r=>{try{r?.dispose();}catch{}},()=>{});
    throw error;
  }
}

// A cancelled or failed startup can leave errors in its graphics context.
// Never reuse that context for a new startup; also wait for native work above.
// Healthy switches keep their existing canvas.
const taintedPreviewCanvases=new WeakSet();
const taintPreviewLoad=load=>{if(load?.canvas)taintedPreviewCanvases.add(load.canvas);};
function canvasForPreviewLoad(load){
  if(load.canvas)return load.canvas;
  if(taintedPreviewCanvases.has(canvas)){
    const old=canvas,next=old.cloneNode(false);
    canvas=next;try{old.replaceWith(next);}catch(error){canvas=old;throw error;}
    contextLost=false;pointers.clear();bindCanvasEvents(next);
  }
  load.canvas=canvas;return canvas;
}
const yieldStartup=()=>new Promise(resolve=>setTimeout(resolve,0));
function abortPreviewLoad(){
  ++selectionEpoch;
  if(previewLoad){taintPreviewLoad(previewLoad);previewLoad.compiler?.owner.abort();previewLoad.controller.abort();previewLoad=null;}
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
  state.draftExplore=draftExploreRequested(query);
  state.mode='pending';state.ready=false;state.stats=null;state.error=null;state.liveFailure=null;state.still=null;
  state.orbit={yaw:0,pitch:0,zoom:1,pan:[0,0,0]};state.cameraTool='orbit';lastAuthoredCamera=null;pointers.clear();state.fps=0;
  pendingSelection={query:new URLSearchParams(query),descriptor};
  const film=state.film;for(const entry of catalog.projects)addOption(entry);
  $('film-select').value=catalog.project(film.id)?film.id:'';$('film-title').textContent=film.title;$('film-desc').textContent=film.description||'Proyecto procedural · la geometría se carga bajo demanda.';
  $('scrub').max=String(film.duration);$('parameter-panel').hidden=true;
  $('proof-panel').hidden=true;$('watch-render').hidden=true;$('watch-physical').hidden=true;$('watch-physical-fixed').hidden=true;
  for(const [panel,button,video] of [['recorded-film','watch-render','rendered-video'],['physical-film','watch-physical','physical-video'],['physical-fixed-film','watch-physical-fixed','physical-fixed-video']]){$(panel).hidden=true;$(button).setAttribute('aria-expanded','false');$(video).pause();}
  $('offline-preview').hidden=true;$('offline-label').hidden=true;$('open-still').hidden=true;$('static-title').textContent='Vista 3D sin cargar';
  $('static-details').textContent=startupCompiler?'La compilación anterior puede seguir activa en el controlador. Si reintentas, esperaremos a que termine antes de crear otra vista.':'La escena y los programas gráficos se prepararán al pulsar Cargar vista 3D. Puedes elegir otro proyecto, calidad o tiempo antes.';
  $('engine-status').textContent='VISTA 3D · SIN CARGAR';$('stats').textContent=startupCompiler?'Sin nueva vista · compilación anterior pendiente':'Sin cálculo de geometría ni WebGL2';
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
  const epoch=++selectionEpoch,controller=new AbortController(),load={epoch,controller,canvas:null};previewLoad=load;
  const signal=controller.signal,active=()=>!signal.aborted&&epoch===selectionEpoch;
  const stage=(message)=>{if(!active())return;$('static-title').textContent='Preparando vista 3D';$('static-details').textContent=message;$('stats').textContent=message;$('engine-status').textContent='VISTA 3D · PREPARANDO';};
  startupMark('load-request');state.ready=false;state.mode='loading';state.stats=null;error('');syncModeControls();updateLabels();
  stage('Cargando el módulo procedural…');
  let candidate=null,selected=null,raw=null,frame=null;
  try{
    await yieldStartup();if(!active())return false;
    await waitForStartupCompiler(signal,stage);if(!active())return false;
    // Keep explicit module discovery, runtime JS registrations, and export
    // compatibility on their original route. All ordinary known catalogue
    // scenes, including built-ins, prepare in a dedicated module worker.
    const d=current.descriptor,source=catalog.moduleFor(d.film.id);
    const implicitDefault=!q.has('film')&&!q.has('module');
    // Keep dynamic modules registered by JS on their original local route.
    // The static public registry and official catalogue can be resolved again
    // inside the dedicated Worker (including newest-working local fallback).
    const registeredOnly=source!==''&&!catalog.isLocal(d.film.id)&&!catalog.isStudy(d.film.id)&&!!catalog.find(d.film.id);
    // Only on explicit ordinary Explore with known matching metadata, fail
    // early for a missing context. Do not mask unknown-module validation.
    // The real renderer reuses the same context and still owns shader setup.
    if(draftExploreActive()&&!d.unresolved&&!d.requiresModule&&!d.warning&&!registeredOnly&&typeof canvas.getContext==='function'){
      stage('Comprobando disponibilidad de WebGL2…');
      let gl;try{
        const target=canvasForPreviewLoad(load);
        gl=target.getContext('webgl2',{alpha:false,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'})||target.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true,powerPreference:'default'});
      }catch(e){selected=d;throw e;}
      if(!gl){selected=d;throw Error('WebGL2 is required (hardware acceleration may be disabled).');}
      if(!active())return false;
    }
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
    // For this explicitly requested interactive startup, retain the same
    // pending KHR job through a visible slow warning (60 s) and a 240 s
    // UI deadline. Already submitted native work may still need draining.
    const onStatus=event=>{
      if(event?.parallel&&event.state==='compiling'&&event.completed<event.total&&event.elapsedMs>=60000){
        stage('Compilación gráfica lenta ('+Math.floor(event.elapsedMs/1000)+' s; límite 240 s por grupo). Sigue activa; puedes cancelar.');return;
      }
      stage(event?.message||'Preparando programas gráficos WebGL2…');
    };
    await waitForStartupCompiler(signal,stage);if(!active())return false;
    const target=canvasForPreviewLoad(load);
    candidate=await compilePreview(load,target,frame,onStatus);
    if(!active()){try{candidate?.dispose();}catch{}return false;}
    renderer=candidate;candidate=null;state.ready=true;state.mode='live';state.liveFailure=null;$('parameter-panel').hidden=!parameterPanel;
    $('engine-status').textContent='WEBGL 2 · RASTER EN DIRECTO';error('');syncModeControls();
    // Exactly one authored frame at the requested cursor, never a t=0 warmup.
    let ok=render({raw,frame});
    if(restrictedPrepRequest){ok=await restrictedPrepRequest.promise;if(!active())return false;}
    if(ok){pendingSelection=null;previewLoad=null;applyEntryQuery(selected,handoffQuery);startupMark('first-frame');startupMeasure('request-to-first-frame','load-request','first-frame');if(selected.warning)console.warn(selected.warning);return true;}
    taintPreviewLoad(load);previewLoad=null;return false;
  }catch(e){
    taintPreviewLoad(load);try{candidate?.dispose();}catch{}if(!active())return false;
    previewLoad=null;disposeFramePreparation({retainTelemetry:true});state.ready=false;state.mode='fallback';state.liveFailure=e?.message||String(e);
    $('engine-status').textContent='VISTA 3D NO DISPONIBLE';syncModeControls();
    error('No se pudo preparar la vista 3D: '+state.liveFailure);
    if(selected?.film){showStill();applyEntryQuery(selected,handoffQuery);}else{$('static-title').textContent='Vista 3D no disponible';$('static-details').textContent='Puedes reintentar o seleccionar otro proyecto.';}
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
  pause();++localRenderRequest;releaseLocalRender(); state.film = film; state.time = normalizeProjectTime(initialTime,film); state.projectCursor=state.time; state.orbit = {yaw:0,pitch:0,zoom:1,pan:[0,0,0]};state.cameraTool='orbit';lastAuthoredCamera=null;pointers.clear();state.fps = 0;
  selectParameters(film);
  $('film-select').value = id;
  $('film-title').textContent = film.title;
  $('film-desc').textContent = film.description || '';
  $('scrub').max = String(film.duration);
  $('proof-panel').hidden=true;
  $('watch-render').hidden=true;
  $('watch-physical').hidden=true;
  $('watch-physical-fixed').hidden=true;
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
    $('stats').textContent = 'WebGL2 no disponible';
    showStill();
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
  allowRestrictedRetry();state.quality = q; effectiveQuality = q; autoScale=1; fpsSamples=[]; lastDraw=0; state.fps=0;
  updateLabels();
  if (!state.playing) render();
}
function setResolution(w,h) {
  if(state.mode==='loading')return false;
  w=Math.trunc(finite(w)); h=Math.trunc(finite(h));
  if(w<2||h<2||w>8192||h>8192)throw new RangeError('Dimensiones entre 2 y 8192');
  allowRestrictedRetry();state.draftExplore=false;state.fixedResolution=[w,h];state.resolutionMode='manual'; return render();
}
function clearResolution() {
  if(state.mode==='loading')return false;
  allowRestrictedRetry();state.draftExplore=false;state.fixedResolution=null;state.resolutionMode=null; return render();
}

for(const id of ['gpu-nav','project-gpu-link'])$(id).addEventListener('click',e=>{if($(id).getAttribute('aria-disabled')==='true')e.preventDefault();});
$('film-select').addEventListener('change',e=>exportMode?select(e.target.value):queueProject(e.target.value));
$('retry-live').addEventListener('click',()=>{if(exportMode){if(!state.film)return;try{renderer?.dispose();}catch{}renderer=null;contextLost=false;++imageRequest;makeRenderer();syncModeControls();if(state.ready)setTime(state.projectCursor);else showStill();}else if(state.mode==='loading')cancelPreview();else loadPreview();});
$('play').addEventListener('click', () => state.playing ? pause() : play());
$('mode-live').addEventListener('click',()=>setMode('live'));
$('mode-physical').addEventListener('click',()=>setMode('physical'));
// Legacy static panels remain hidden; local user video controls below are independent.
$('scrub').addEventListener('input', e => setTime(e.target.value));
$('quality').addEventListener('change', e => setQuality(e.target.value));
$('reset-camera').addEventListener('click', resetCamera);
$('camera-pan').addEventListener('click',()=>{if(exportMode||!state.ready||state.mode!=='live')return;state.cameraTool=state.cameraTool==='pan'?'orbit':'pan';updateLabels();});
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
function bindCanvasEvents(target){
  const listen=(type,handler,options)=>target.addEventListener(type,e=>{if(target===canvas)handler(e);},options);
listen('pointerdown', e => {
  if(!state.ready || state.mode!=='live') return;
  if(e.pointerType==='mouse'&&![0,1,2].includes(e.button))return;
  target.setPointerCapture?.(e.pointerId);
  pointers.set(e.pointerId, {x:e.clientX,y:e.clientY,pan:e.button===1||e.button===2||e.shiftKey});
});
listen('pointermove', e => {
  if (!pointers.has(e.pointerId)||!state.ready||state.mode!=='live') return;
  const prev = pointers.get(e.pointerId),dx=e.clientX-prev.x,dy=e.clientY-prev.y;
  if(!Number.isFinite(dx)||!Number.isFinite(dy))return;
  if (pointers.size >= 2) {
    const other = [...pointers.entries()].find(([id])=>id!==e.pointerId)?.[1];
    if (other) {
      const d0 = Math.hypot(prev.x-other.x,prev.y-other.y);
      const d1 = Math.hypot(e.clientX-other.x,e.clientY-other.y);
      if (d0>0 && d1>0) state.orbit.zoom = clamp(state.orbit.zoom*Math.pow(d0/d1,parameterInteraction(state.parameters).zoomSensitivity), .2, 4);
      panCamera(dx/2,dy/2);
    }
  } else if(!exportMode&&(prev.pan||e.shiftKey||state.cameraTool==='pan')){
    panCamera(dx,dy);
  } else {
    state.orbit.yaw -= dx*.008*parameterInteraction(state.parameters).orbitSensitivity;
    state.orbit.pitch = clamp(state.orbit.pitch + dy*.008*parameterInteraction(state.parameters).orbitSensitivity, -1.3,1.3);
  }
  pointers.set(e.pointerId,{...prev,x:e.clientX,y:e.clientY});
  schedulePausedRender();
});
for (const event of ['pointerup','pointercancel','lostpointercapture']) listen(event,e=>pointers.delete(e.pointerId));
listen('wheel', e=>{
  if(!state.ready || state.mode!=='live') return;
  e.preventDefault(); state.orbit.zoom = clamp(state.orbit.zoom*Math.exp(e.deltaY*.0013*parameterInteraction(state.parameters).zoomSensitivity), .2, 4); schedulePausedRender();
}, {passive:false});
listen('contextmenu',e=>{if(!exportMode&&state.ready&&state.mode==='live')e.preventDefault();});
listen('dblclick', resetCamera);
listen('webglcontextlost', e=>{
  e.preventDefault();
  // Loss of the old, tainted context while a new selection waits on its
  // compiler is not loss of the new selection (which has no canvas yet).
  if(!exportMode&&previewLoad&&!previewLoad.canvas&&startupCompiler&&taintedPreviewCanvases.has(target))return;
  contextLost=true;pause();
  if(!exportMode&&previewLoad)abortPreviewLoad();else disposeFramePreparation({retainTelemetry:true});
  state.liveFailure='Contexto WebGL2 perdido';state.ready=false;state.mode='fallback';syncModeControls();error('Se perdió el contexto de gráficos. Esperando recuperación…');if(state.film)showStill();
});
listen('webglcontextrestored',()=>{
  contextLost=false;++imageRequest;
  if(exportMode){makeRenderer();syncModeControls();render();}
  else if(state.mode==='fallback'){
    if(taintedPreviewCanvases.has(target)){error(startupCompiler?'Contexto recuperado, pero la compilación anterior aún no está confirmada. Si sigue pendiente o no se puede comprobar, cierra y vuelve a abrir esta pestaña.':'Contexto recuperado. Pulsa Reintentar vista 3D para crear una vista nueva.');return;}
    loadPreview();
  }
});
}
bindCanvasEvents(canvas);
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
window.addEventListener('error', e=>{
  if(!state.ready)error('No se pudo cargar el reproductor: '+e.message);
});

window.cineforge = {
  select, addFilm, registerProjectModule, setTime, renderFrame:setTime, play, pause, resetCamera, setQuality,
  resize:setResolution, clearResolution, getCanvas:()=>canvas, state, films:library, projects:catalog.projects, get parameterPanel(){return parameterPanel;},setCompareMode,
  get renderer(){return renderer;}, get ready(){return state.ready && state.mode==='live' && !state.error;}, setMode,loadPreview,cancelPreview
};

function applyEntryQuery(selected,query){
 if(query.get('mode')==='physical'){error(HISTORY_UNAVAILABLE);return;}
 if(query.get('play')==='1')play();
}
async function initialize() {
  state.quality=allowedQualities.includes(params.get('quality'))?params.get('quality'):'cine';effectiveQuality=state.quality;
  if(!exportMode){
    const selected=catalog.describeQuery(params);
    showPending(params,selected);mountResearchStatus('main-cycle');
    // Automated export (below) and explicit playback/inspection handoffs remain
    // automatic. Ordinary shared scene URLs never run geometry or GL on entry.
    const explicit=params.get('play')==='1'&&params.get('mode')!=='physical';
    if(params.get('mode')==='physical')error(HISTORY_UNAVAILABLE);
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
