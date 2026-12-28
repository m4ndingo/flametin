import {test} from 'node:test';
import assert from 'node:assert/strict';
import {getLatestRenderMetadata,getLatestRender} from '../src/local-renders.js';

// Model an already-existing v1 database; only keys/metadata are observable on
// the listing path. This is a transaction-order mock, not real disk/quota IDB.
function existingV1({keyMode='ok'}={}){
 const clip=new Blob(['original'],{type:'video/webm'});
 const meta={projectId:'paired',format:'webm',filename:'original.webm',start:0,duration:1,width:480,height:270,fps:24,samples:4,frameCount:24,size:clip.size,createdAt:'2026-01-01T00:00:00.000Z',codec:null,elapsedMs:null};
 const stores=new Map([['metadata',new Map([['paired',meta],['metadata-only',{...meta,projectId:'metadata-only'}]])],['blobs',new Map([['paired',{projectId:'paired',blob:clip}],['blob-only',{projectId:'blob-only',blob:clip}]])]]);
 const trace=[];let serial=0;
 return {trace,stores,open(name,version){assert.equal(name,'cineforge-local-renders');assert.equal(version,1);trace.push(['open',name,version]);const request={};queueMicrotask(()=>{
  const db={objectStoreNames:{contains:n=>stores.has(n)},createObjectStore(){throw Error('existing v1 must not migrate');},close(){},transaction(names,mode){assert.deepEqual(names,['metadata','blobs']);assert.equal(mode,'readonly');const txn=++serial;trace.push(['transaction',txn,mode]);let pending=0,ended=false,queued=false;
   const tx={error:null,abort(){if(ended)return;ended=true;setImmediate(()=>tx.onabort?.());},objectStore(n){const data=stores.get(n);assert.ok(data);const read=(method,key,fn)=>{trace.push([txn,n,method,key]);const req={};pending++;setImmediate(()=>{if(ended){req.error=new DOMException('aborted','AbortError');req.onerror?.();pending--;return;}req.result=fn();req.onsuccess?.();pending--;finish();});return req;};const result={get:key=>read('get',key,()=>data.get(key))};if(keyMode!=='missing'||n==='metadata')result.getKey=key=>{if(keyMode==='throw'&&n==='blobs')throw Error('synchronous getKey rejected');return read('getKey',key,()=>data.has(key)?key:undefined);};return result;}};
   function finish(){if(ended||queued)return;queued=true;setImmediate(()=>{queued=false;if(ended||pending)return;ended=true;tx.oncomplete?.();});}finish();return tx;}};
  request.result=db;request.onsuccess?.(); // no upgrade event for v1
 });return request;}};
}
function install(t,factory){const old=Object.getOwnPropertyDescriptor(globalThis,'indexedDB');Object.defineProperty(globalThis,'indexedDB',{value:factory,configurable:true});t.after(()=>old?Object.defineProperty(globalThis,'indexedDB',old):delete globalThis.indexedDB);}

test('existing public DB v1 lists only paired metadata and blob key; explicit read still returns original bytes',async t=>{
 const db=existingV1();install(t,db);const meta=await getLatestRenderMetadata('paired');assert.equal(meta.filename,'original.webm');assert.deepEqual(db.trace.slice(-3),[['transaction',1,'readonly'],[1,'metadata','get','paired'],[1,'blobs','getKey','paired']]);
 for(const id of ['metadata-only','blob-only','missing'])assert.equal(await getLatestRenderMetadata(id),null);
 assert.equal(db.trace.some(row=>row[1]==='blobs'&&row[2]==='get'),false);assert.equal(db.stores.get('metadata').has('metadata-only'),true);assert.equal(db.stores.get('blobs').has('blob-only'),true);
 const record=await getLatestRender('paired');assert.deepEqual(record.metadata,meta);assert.equal(await record.blob.text(),'original');assert.equal(db.trace.filter(row=>row[1]==='blobs'&&row[2]==='get').length,1);
});
for(const keyMode of ['missing','throw'])test('public metadata listing fails closed without payload fallback when getKey is '+keyMode,async t=>{
 const db=existingV1({keyMode});install(t,db);await assert.rejects(getLatestRenderMetadata('paired'),{code:'storage_unavailable'});await new Promise(r=>setTimeout(r,15));assert.equal(db.trace.some(row=>row[1]==='blobs'&&row[2]==='get'),false);if(keyMode==='missing')assert.equal(db.trace.some(row=>row[2]==='get'),false);
});
