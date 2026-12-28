/** Shared procedural project catalogue for the realtime and WebGPU players.
 * Built-in entries come from one module. Optional project modules must be same-
 * directory local files in examples/, with a simple basename and no URL/path.
 */
import { films as builtinFilms } from '../examples/films.js';
import { researchEntries } from '../examples/research-catalog.js';
import { localProjects } from '../examples/local-projects.js';
import { validLocalProject,rectMetadata } from './local-projects.js';
import {releasePageUrl} from './release.js';

export const validModuleName = name => typeof name==='string' && /^[A-Za-z0-9_-]+\.js$/.test(name) && !['films.js','research-catalog.js','local-projects.js'].includes(name);
export function validateFilm(film) {
  if(!film || typeof film.id!=='string' || !film.id.trim() || typeof film.title!=='string' ||
    !Number.isFinite(film.duration)||film.duration<=0 || !Number.isFinite(film.fps)||film.fps<=0 || typeof film.frame!=='function')
    throw new TypeError('Proyecto incompatible: id, title, duration, fps y frame(t) son obligatorios');
  rectMetadata(film);
  return film;
}
export function normalizeProjectTime(value,film,fallback=0) {
  const valid = value!==null&&value!==undefined&&String(value).trim()!==''&&Number.isFinite(Number(value));
  const n=valid?Number(value):Number(fallback);
  return Math.min(film.duration,Math.max(0,Number.isFinite(n)?n:0));
}
export function normalizeProjectResolution(w,h,max=8192){
  const n=[w,h].map(v=>typeof v==='string'&&v.trim()!==''?Number(v):v);
  return n.every(v=>Number.isSafeInteger(v)&&v>=2&&v<=max)?n:null;
}
export function framingResolution(w,h){const r=normalizeProjectResolution(w,h);return r&&Math.abs(r[0]/r[1]-16/9)>.02?r:null;}
export function createProjectCatalog() {
  const films=[...builtinFilms];
  const projects=[...films];
  const sources=new Map(films.map(f=>[f.id,'']));
  const loaded=new Map(),inflight=new Map();
  // Manifest records are metadata only. Never import all research modules
  // merely to fill a selector (100 procedural scenes can be very large).
  for(const entry of researchEntries){
    if(!entry||sources.has(entry.id)||typeof entry.id!=='string'||!entry.id.trim()||typeof entry.title!=='string'||
       !validModuleName(entry.moduleName)||!Number.isFinite(entry.duration)||entry.duration<=0||!Number.isFinite(entry.fps)||entry.fps<=0)continue;
    projects.push({id:entry.id,title:entry.title,duration:entry.duration,fps:entry.fps,lazy:true,studyTime:entry.time});
    sources.set(entry.id,entry.moduleName);
  }
  const studies=researchEntries.filter(e=>e&&sources.has(e.id));
  const studyIds=new Set(studies.map(e=>e.id));
  const reservedModules=new Set(studies.flatMap(e=>[e.moduleName,...(e.previousModules??[]),...(e.experiments??[]).map(x=>x.moduleName)]).filter(Boolean));
  const reservedIds=new Set(studies.flatMap(e=>[e.id,...(e.experiments??[]).map(x=>x.filmId)]).filter(Boolean));
  const locals=[];
  for(const entry of localProjects){
    if(!validLocalProject(entry)||sources.has(entry.id)||reservedIds.has(entry.id)||reservedModules.has(entry.moduleName))continue;
    projects.push({id:entry.id,title:entry.title,duration:entry.duration,fps:entry.fps,lazy:true,studyTime:entry.time,localDraft:true,...(rectMetadata(entry,{registry:true})?{hasAreaLights:true}:{})});
    sources.set(entry.id,entry.moduleName);locals.push(entry);
  }
  const localIds=new Set(locals.map(e=>e.id));
  function find(id){return films.find(f=>f.id===id);}
  function project(id){return projects.find(f=>f.id===id);}
  function requireLocalMetadata(known,film){
    if(known&&localIds.has(known.id)&&rectMetadata(known)!==rectMetadata(film))throw Error('RectLight R: metadatos locales no coinciden; vuelve a registrar el módulo de escena.');
  }
  function assertRectQuery(params,film,moduleName){
    if(!rectMetadata(film))return;
    if(params.getAll('film').length>1||params.getAll('module').length>1||
       params.has('film')&&params.get('film')!==film.id||
       params.has('module')&&params.get('module')!==moduleName)throw Error('RectLight R: selección de módulo/film no exacta.');
  }
  function register(film,{moduleName=null}={}) {
    validateFilm(film);
    if(find(film.id))throw Error('ID duplicado: '+film.id);
    if(moduleName!==null&&!validModuleName(moduleName))throw Error('Nombre de módulo no permitido.');
    const known=project(film.id);
    requireLocalMetadata(known,film);
    if(known&&sources.get(film.id)!==moduleName)throw Error('El módulo no coincide con el proyecto registrado: '+film.id);
    films.push(film);
    if(known)projects[projects.indexOf(known)]=film;else projects.push(film);
    sources.set(film.id,moduleName);return film;
  }
  async function loadModule(name) {
    if(!validModuleName(name))throw Error('Módulo no permitido. Usa un archivo .js dentro de examples/.');
    if(loaded.has(name))return loaded.get(name);
    if(inflight.has(name))return inflight.get(name);
    const task=(async()=>{
      const mod=await import('../examples/'+name);
      const items=Array.isArray(mod.films)?mod.films:mod.film?[mod.film]:[];
      if(!items.length)throw Error('El módulo no exporta film ni films.');
      const protectedRect=items.some(f=>rectMetadata(f));
      try{
      const seen=new Set();
      for(const f of items){
        validateFilm(f);
        if(find(f.id)||seen.has(f.id))throw Error('ID duplicado: '+f.id);
        const known=project(f.id);
        requireLocalMetadata(known,f);
        if(known&&(sources.get(f.id)!==name||known.duration!==f.duration||known.fps!==f.fps))throw Error('Metadatos incompatibles con el proyecto '+f.id);
        seen.add(f.id);
      }
      for(const f of items)register(f,{moduleName:name});
      loaded.set(name,items);return items;
      }catch(error){if(protectedRect&&!/^RectLight R:/.test(String(error?.message||error)))throw Error('RectLight R: '+String(error?.message||error));throw error;}
    })();
    inflight.set(name,task);
    try{return await task;}finally{inflight.delete(name);}
  }
  async function ensure(id){
    if(find(id))return find(id);
    const known=project(id),name=sources.get(id);
    if(!known||!validModuleName(name))throw Error('Escena desconocida: '+id);
    await loadModule(name);
    const film=find(id);if(!film)throw Error('El módulo no proporciona el proyecto '+id);
    return film;
  }
  function preferredResolution(id){
    const direct=studies.find(e=>e.id===id),ex=studies.flatMap(e=>Array.isArray(e.experiments)?e.experiments:[]).find(e=>e?.filmId===id);
    const pick=direct??ex;return framingResolution(pick?.width,pick?.height);
  }
  // Resolve only manifest metadata. No dynamic module import or frame evaluation.
  // Explicit module URLs whose project is not known remain unresolved until
  // the user requests loading, rather than silently presenting another scene.
  function describeQuery(params,{defaultTime=0}={}) {
    let requestedModule=params.get('module');const requested=params.get('film');
    const entry=studies.find(e=>e.id===requested);
    if(requestedModule&&entry&&validModuleName(requestedModule)&&Array.isArray(entry.previousModules)&&entry.previousModules.includes(requestedModule))requestedModule=entry.moduleName;
    let film=project(requested),warning=null,unresolved=false;
    const requiresModule=!!requestedModule&&(!requested||!film||sources.get(requested)!==requestedModule);
    if(!film&&requestedModule&&!requested){
      const matches=projects.filter(f=>sources.get(f.id)===requestedModule);
      if(matches.length===1)film=matches[0];
    }
    if(!film&&requestedModule){
      const rawTime=Number(params.get('t'));
      film={id:requested||requestedModule,title:requested||requestedModule,duration:Math.max(1,Number.isFinite(rawTime)?rawTime:0),fps:24,lazy:true};unresolved=true;
    }
    if(!film&&!params.has('film')&&!params.has('module'))film=project(locals.at(-1)?.id);
    if(!film){film=films[0];if(requested)warning='El proyecto solicitado no existe. Se cargará el proyecto inicial.';}
    if(!film)throw Error('No hay proyectos en el catálogo.');
    assertRectQuery(params,film,sources.get(film.id)??requestedModule);
    const fallback=locals.find(e=>e.id===film.id)?.time??(typeof defaultTime==='function'?defaultTime(film):defaultTime);
    return {film,time:normalizeProjectTime(params.get('t'),film,fallback),warning,moduleName:sources.get(film.id)??requestedModule,resolution:normalizeProjectResolution(params.get('w'),params.get('h'))??preferredResolution(film.id),requiresModule,unresolved,requestedModule};
  }
  async function fromQuery(params,{defaultTime=0}={}) {
    let moduleName=params.get('module');const requested=params.get('film');let warning=null,extra=[];
    const requestedKnown=project(requested);
    const implicitNewest=!params.has('film')&&!params.has('module')?project(locals.at(-1)?.id):null;
    const rectExpected=rectMetadata(requestedKnown)||rectMetadata(implicitNewest);
    if(requestedKnown)assertRectQuery(params,requestedKnown,sources.get(requestedKnown.id));
    // Explicit, manifest-listed previous official modules on current mutable
    // entry URLs resolve to the new official scene. Immutable release URLs
    // retain their own manifest and original module. Experiments are separate.
    const entry=studies.find(e=>e.id===requested);
    if(moduleName&&entry&&validModuleName(moduleName)&&Array.isArray(entry.previousModules)&&entry.previousModules.includes(moduleName))moduleName=entry.moduleName;
    if(moduleName){
      try{extra=await loadModule(moduleName);}catch(e){if(rectExpected||/^RectLight R:/.test(String(e?.message||e)))throw e;warning='No se pudo cargar el módulo solicitado: '+(e?.message||e);}
    }
    if(requested&&!find(requested)&&project(requested)){
      try{await ensure(requested);}catch(e){if(rectExpected||/^RectLight R:/.test(String(e?.message||e)))throw e;warning='No se pudo cargar el proyecto solicitado: '+(e?.message||e);}
    }
    let newestLocal=null;
    if(!params.has('film')&&!params.has('module')){
      // Registrations are appended in chronological order. A stale/broken
      // newest local module cannot hide working drafts or the built-in player.
      for(const entry of [...locals].reverse()){
        try{newestLocal=await ensure(entry.id);break;}
        catch(e){if(rectMetadata(entry)||/^RectLight R:/.test(String(e?.message||e)))throw e;warning='No se pudo cargar un borrador local: '+(e?.message||e);}
      }
    }
    const film=find(requested)||newestLocal||(!requested&&extra.length?extra[extra.length-1]:films[0]);
    if(requested&&!find(requested)&&!warning)warning='El proyecto solicitado no existe. Se cargó el proyecto inicial.';
    if(!film)throw Error('No hay proyectos en el catálogo.');
    if(rectExpected&&(!rectMetadata(film)||film.id!==(requestedKnown??implicitNewest).id))throw Error('RectLight R: selección protegida no disponible; no se sustituye por otro proyecto.');
    if(rectMetadata(film)&&!requested&&moduleName&&extra.length>1)throw Error('RectLight R: un módulo con varios films requiere film explícito.');
    assertRectQuery(params,film,sources.get(film.id));
    const fallback=locals.find(e=>e.id===film.id)?.time??(typeof defaultTime==='function'?defaultTime(film):defaultTime);
    return {film,time:normalizeProjectTime(params.get('t'),film,fallback),warning,moduleName:sources.get(film.id),resolution:normalizeProjectResolution(params.get('w'),params.get('h'))??preferredResolution(film.id)};
  }
  function link(path,film,time,resolution=null) {
    if(!film||!project(film.id))return null;
    const source=sources.get(film.id);
    if(source===null||source===undefined)return null; // Runtime-only JS cannot survive page navigation.
    const params=new URLSearchParams({film:film.id,t:String(normalizeProjectTime(time,film))});
    if(source)params.set('module',source);
    const r=normalizeProjectResolution(resolution?.[0],resolution?.[1]);if(r){params.set('w',String(r[0]));params.set('h',String(r[1]));}
    return releasePageUrl(path,params);
  }
  return {films,projects,studies,locals,isLocal:id=>localIds.has(id),localProject:id=>locals.find(e=>e.id===id),isStudy:id=>studyIds.has(id),preferredResolution,find,project,ensure,register,loadModule,fromQuery,describeQuery,link,moduleFor:id=>sources.get(id)};
}
