/**
 * Locally persisted latest WebM per film/project. Origin-scoped IndexedDB,
 * intentionally no network requests and no automatic eviction of other films.
 * If persistence fails, callers can retain the original result Blob in memory.
 */
export const LOCAL_RENDER_MAX_CLIP_BYTES = 150 * 1024 * 1024;
export const LOCAL_RENDER_MAX_TOTAL_BYTES = 350 * 1024 * 1024;
export const LOCAL_RENDER_MAX_PROJECTS = 24;
const DB_NAME = 'cineforge-local-renders';
const DB_VERSION = 1;
const BLOBS = 'blobs';
const META = 'metadata';

function fail(message, code, cause) {
  const err = new Error(message, cause ? {cause} : undefined);
  err.name = 'LocalRenderError';
  err.code = code;
  return err;
}
function storageError(error) {
  if (error?.name === 'LocalRenderError') return error;
  if (error?.name === 'QuotaExceededError') return fail(
    'No hay espacio suficiente en el navegador para guardar este vídeo. Conserva la copia de esta sesión o elimina alguna película local antigua.',
    'quota', error);
  return fail('El almacenamiento local del navegador no está disponible. Puedes ver o descargar el vídeo de esta sesión sin guardarlo.', 'storage_unavailable', error);
}
function keyFor(projectId) {
  if (typeof projectId !== 'string' || !projectId.trim() || projectId.length > 512)
    throw fail('El proyecto no tiene un identificador local válido.', 'invalid_project');
  return projectId;
}
function req(request) {
  return new Promise((resolve,reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function completion(tx) {
  return new Promise((resolve,reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? fail('Se canceló el almacenamiento local.', 'storage_unavailable'));
    tx.onerror = () => reject(tx.error ?? fail('Falló el almacenamiento local.', 'storage_unavailable'));
  });
}
async function openDb() {
  let factory;
  try { factory = globalThis.indexedDB; }
  catch (error) { throw storageError(error); }
  if (!factory) throw storageError();
  return new Promise((resolve,reject) => {
    let blocked = false;
    let request;
    try { request = factory.open(DB_NAME, DB_VERSION); }
    catch (error) { reject(storageError(error)); return; }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(BLOBS)) db.createObjectStore(BLOBS,{keyPath:'projectId'});
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META,{keyPath:'projectId'});
    };
    request.onblocked = () => {
      blocked = true;
      reject(fail('Otra pestaña está bloqueando el almacenamiento de películas. Ciérrala o abre el vídeo de esta sesión.', 'storage_blocked'));
    };
    request.onerror = () => reject(storageError(request.error));
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) { db.close(); return; }
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}
const finite = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
function metadata(projectId,result) {
  const blob = result?.blob;
  if (!(blob instanceof Blob) || !/^video\/webm(?:\s*;|$)/i.test(blob.type) ||
      (result.format != null && result.format !== 'webm') || blob.size === 0)
    throw fail('Solo se puede guardar una película WebM terminada y no vacía, no un archivo ZIP de fotogramas.', 'invalid_render');
  if (blob.size > LOCAL_RENDER_MAX_CLIP_BYTES)
    throw fail('La película supera el límite local de 150 MB por archivo. Puedes verla ahora o descargarla; no se ha sustituido la anterior.', 'clip_too_large');
  const start = finite(result.start), duration = finite(result.duration), fps = finite(result.fps);
  const width = finite(result.width), height = finite(result.height), samples = finite(result.samples);
  const frameCount = finite(result.frameCount);
  if (!(start !== null && start >= 0 && duration > 0 && fps > 0 &&
      Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0 &&
      Number.isInteger(samples) && samples > 0 && Number.isInteger(frameCount) && frameCount > 0))
    throw fail('Faltan datos válidos del intervalo, resolución, muestras o fotogramas de la película.', 'invalid_metadata');
  if (Math.abs(frameCount-duration*fps)>1e-5)
    throw fail('El número de fotogramas no coincide con la duración y FPS declarados.', 'invalid_metadata');
  return {
    projectId, format:'webm', filename: typeof result.filename === 'string' ? result.filename : projectId+'.webm',
    start,duration,fps,samples,width,height,frameCount, size:blob.size, createdAt:new Date().toISOString(),
    codec: typeof result.codec === 'string' ? result.codec : null, elapsedMs:finite(result.elapsedMs)
  };
}
async function runTx(mode, action) {
  const db = await openDb();
  let tx, done;
  try {
    tx = db.transaction([META,BLOBS],mode);
    done = completion(tx);
    // Attach handler immediately: errors may precede the request promise.
    done.catch(()=>{});
    const result = await action(tx.objectStore(META),tx.objectStore(BLOBS));
    await done;
    return result;
  } catch(error) {
    try { tx?.abort(); } catch {}
    if(done)try { await done; }catch{}
    throw storageError(error);
  } finally { db.close(); }
}
/**
 * Save exactly one latest render for this project. Replaces only the existing
 * record of that project after the transaction commits. On error the previous
 * clip and all other projects remain intact. No automatic eviction.
 */
export async function saveLatestRender(projectId,result) {
  projectId=keyFor(projectId);
  const meta=metadata(projectId,result), blob=result.blob;
  return runTx('readwrite',async (metaStore,blobStore) => {
    // Metadata store avoids materializing old video blobs to calculate usage.
    const all=await req(metaStore.getAll());
    const others=all.filter(m=>m.projectId!==projectId);
    if(others.length+1>LOCAL_RENDER_MAX_PROJECTS ||
       others.reduce((n,m)=>n+(Number.isFinite(m.size)?m.size:0),0)+blob.size>LOCAL_RENDER_MAX_TOTAL_BYTES)
      throw fail('Se alcanzó el límite de almacenamiento local de CineForge. Elimina una película local o conserva este vídeo solo en la sesión.', 'local_limit');
    await Promise.all([
      req(blobStore.put({projectId,blob})),
      req(metaStore.put(meta))
    ]);
    return {blob,metadata:meta};
  });
}
/** Read the v1 metadata and only the blob key, never the WebM payload.
 * The two stores are checked in one readonly transaction to exclude ghosts.
 */
export async function getLatestRenderMetadata(projectId) {
  projectId=keyFor(projectId);
  return runTx('readonly',async (metaStore,blobStore)=>{
    // Missing getKey must fail before starting any request. Create both raw
    // IDB requests before promises so a synchronous second request failure
    // cannot orphan the first request's rejected Promise when tx aborts.
    if(typeof blobStore.getKey!=='function')throw storageError();
    const metaRequest=metaStore.get(projectId),keyRequest=blobStore.getKey(projectId);
    const [meta,key]=await Promise.all([req(metaRequest),req(keyRequest)]);
    return meta&&key===projectId?meta:null;
  });
}
export async function getLatestRender(projectId) {
  projectId=keyFor(projectId);
  return runTx('readonly',async (metaStore,blobStore)=>{
    const [meta,record]=await Promise.all([req(metaStore.get(projectId)),req(blobStore.get(projectId))]);
    if(!meta || !(record?.blob instanceof Blob)) return null;
    return {blob:record.blob,metadata:meta};
  });
}
/** Explicit deletion of this project's latest local clip only. */
export async function deleteLatestRender(projectId) {
  projectId=keyFor(projectId);
  return runTx('readwrite',async (metaStore,blobStore)=>{
    const existed=!!(await req(metaStore.get(projectId)));
    await Promise.all([req(metaStore.delete(projectId)),req(blobStore.delete(projectId))]);
    return existed;
  });
}
