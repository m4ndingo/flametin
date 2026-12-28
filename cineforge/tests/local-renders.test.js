import test from 'node:test';
import assert from 'node:assert/strict';
import {saveLatestRender,getLatestRender,getLatestRenderMetadata,deleteLatestRender,LOCAL_RENDER_MAX_CLIP_BYTES,LOCAL_RENDER_MAX_TOTAL_BYTES} from '../src/local-renders.js';
test('validates project IDs and rejects ZIP/missing metadata without touching storage', async () => {
  await assert.rejects(saveLatestRender('',{}), {code:'invalid_project'});
  await assert.rejects(saveLatestRender('film',{blob:new Blob(['zip'],{type:'application/zip'})}), {code:'invalid_render'});
  await assert.rejects(saveLatestRender('film',{blob:new Blob(['video'],{type:'video/webm'})}), {code:'invalid_metadata'});
  await assert.rejects(saveLatestRender('film',{blob:new Blob(['video'],{type:'video/webm'}),start:0,duration:1,fps:24,width:320,height:180,samples:4,frameCount:12}), {code:'invalid_metadata'});
});
test('unavailable storage is a graceful asynchronous failure', async () => {
  // Node does not provide IndexedDB; do not mock browser success here.
  if(globalThis.indexedDB) return;
  await assert.rejects(getLatestRender('film'),{code:'storage_unavailable'});
  await assert.rejects(getLatestRenderMetadata('film'),{code:'storage_unavailable'});
  await assert.rejects(deleteLatestRender('film'),{code:'storage_unavailable'});
  const valid={blob:new Blob(['video'],{type:'video/webm'}),start:0,duration:1,fps:24,width:320,height:180,samples:4,frameCount:24};
  await assert.rejects(saveLatestRender('film',valid),{code:'storage_unavailable'});
  assert(LOCAL_RENDER_MAX_CLIP_BYTES < LOCAL_RENDER_MAX_TOTAL_BYTES);
});

/** Narrow mock for transaction ordering, isolation and rollback. This does not
 * certify an IndexedDB implementation's quota, eviction, or disk persistence. */
function memoryFactory() {
  const storage=new Map(),reads=[];
  let failNextPut=false;
  const open=()=>{
    const request={};
    setImmediate(()=>{
      const db={
        objectStoreNames:{contains:k=>storage.has(k)},
        createObjectStore(k){storage.set(k,new Map());},
        close(){},
        transaction(names,mode){
          let pending=0,ended=false,scheduled=false;
          const stores=new Map(names.map(name=>[name, new Map(storage.get(name))]));
          const tx={
            error:null,
            abort(){if(ended)return;ended=true;setImmediate(()=>tx.onabort?.());},
            objectStore(name){
              const data=stores.get(name);
              return {
                get:key=>op(()=>{reads.push([name,'get',key]);return data.get(key);}),
                getKey:key=>op(()=>{reads.push([name,'getKey',key]);return data.has(key)?key:undefined;}),
                getAll:()=>op(()=>[...data.values()]),
                put:value=>op(()=>{
                  if(failNextPut&&name==='blobs'){failNextPut=false;throw new DOMException('Injected quota','QuotaExceededError');}
                  data.set(value.projectId,value);return value.projectId;
                }),
                delete:key=>op(()=>{data.delete(key);})
              };
            }
          };
          function maybeComplete(){
            if(scheduled||ended)return;
            scheduled=true;
            setImmediate(()=>{
              scheduled=false;
              if(pending||ended)return;
              ended=true;
              if(mode==='readwrite') for(const [name,data] of stores)storage.set(name,data);
              tx.oncomplete?.();
            });
          }
          function op(work){
            const r={}; pending++;
            setImmediate(()=>{
              if(ended){r.error=new DOMException('Transaction aborted','AbortError');r.onerror?.();pending--;return;}
              try{r.result=work();r.onsuccess?.();}
              catch(error){r.error=error;tx.error=error;r.onerror?.();tx.onerror?.();tx.abort();}
              pending--;maybeComplete();
            });
            return r;
          }
          maybeComplete();return tx;
        }
      };
      request.result=db;
      if(!storage.size)request.onupgradeneeded?.();
      request.onsuccess?.();
    });
    return request;
  };
  return {open,reads,injectQuota(){failNextPut=true;}};
}
test('isolated mock: replaces latest, preserves other film and rolls back quota failure',async(t)=>{
  const prior=Object.getOwnPropertyDescriptor(globalThis,'indexedDB');
  const factory=memoryFactory();
  Object.defineProperty(globalThis,'indexedDB',{value:factory,configurable:true});
  t.after(()=>prior ? Object.defineProperty(globalThis,'indexedDB',prior) : delete globalThis.indexedDB);
  const clip=name=>({blob:new Blob([name],{type:'video/webm'}),format:'webm',filename:name+'.webm',
    start:2.8,duration:1,fps:24,width:320,height:180,samples:4,frameCount:24});
  assert.equal(await getLatestRender('a'),null);
  await saveLatestRender('a',clip('one'));
  await saveLatestRender('b',clip('other'));
  const two=await saveLatestRender('a',clip('two'));
  assert.equal(two.metadata.projectId,'a');
  assert.equal(two.metadata.size,3);
  factory.reads.length=0;
  assert.deepEqual(await getLatestRenderMetadata('a'),two.metadata);
  assert.deepEqual(factory.reads,[['metadata','get','a'],['blobs','getKey','a']]);
  factory.reads.length=0;
  assert.equal(await getLatestRenderMetadata('missing'),null);
  assert.deepEqual(factory.reads,[['metadata','get','missing'],['blobs','getKey','missing']]);
  assert.equal(await (await getLatestRender('a')).blob.text(),'two');
  assert.equal(await (await getLatestRender('b')).blob.text(),'other');
  factory.injectQuota();
  await assert.rejects(saveLatestRender('a',clip('failed')), {code:'quota'});
  assert.equal(await (await getLatestRender('a')).blob.text(),'two');
  assert(await deleteLatestRender('a'));
  assert.equal(await getLatestRender('a'),null);
  assert.equal(await getLatestRenderMetadata('a'),null);
  assert.equal(await deleteLatestRender('a'),false);
  assert.equal(await (await getLatestRender('b')).blob.text(),'other');
});
