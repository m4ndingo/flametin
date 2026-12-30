/** Independent interactive lighting preview. Never represents a final render.
 * No WebGPU adapter is requested until physical mode is explicitly selected.
 */
import {Renderer} from './renderer.js';
import {WebGpuRenderer} from './webgpu-renderer.js';
import {finiteDryRequest} from './finite-dry-route.js';
import {denyRectLightPreview} from './rect-light-entry.js';

const MODES=new Set(['off','raster','physical']);
const clock=()=>globalThis.performance?.now()??Date.now();
const nextFrame=fn=>globalThis.requestAnimationFrame(fn);
const cancelFrame=id=>globalThis.cancelAnimationFrame(id);
const defaultRaster=(canvas,options)=>typeof Renderer.createAsync==='function'?Renderer.createAsync(canvas,options):new Renderer(canvas);
const errorMessage=e=>e instanceof Error?e.message:String(e);
function dimensions(aspect,maxWidth,maxHeight){
  aspect=Number.isFinite(aspect)&&aspect>0?Math.max(.25,Math.min(4,aspect)):16/9;
  return {width:Math.max(1,Math.floor(Math.min(maxWidth,maxHeight*aspect))),
    height:Math.max(1,Math.floor(Math.min(maxHeight,maxWidth/aspect)))};
}

export function createLivePreview({
  rasterCanvas,physicalCanvas,onStatus=()=>{},
  createRaster=defaultRaster,
  createPhysical=(canvas,options)=>WebGpuRenderer.create(canvas,options),
  requestFrame=nextFrame,cancel=requestFrame===nextFrame?cancelFrame:()=>{},
  now=clock,afterPaint=()=>new Promise(resolve=>setTimeout(resolve,16)),
}={}){
  if(!rasterCanvas||!physicalCanvas||rasterCanvas===physicalCanvas)throw Error('Live preview requires two separate canvases');
  let mode='off',suspended=false,disposed=false,failed=false,epoch=0,seq=0;
  let latest=null,scheduled=null,running=null,raster=null,physical=null,rasterController=null,rasterInitialization=null;
  let rasterLost=false,rasterProjectKey=null,lastDisplayed=null,rasterValid=false;
  let physicalPairCache={a:null,b:null};
  function status(state,details={}){
    if(disposed)return;
    try{onStatus({mode,state,preview:true,...details});}catch{}
  }
  function stopScheduled(){
    if(scheduled!==null){cancel(scheduled);scheduled=null;}
  }
  function valid(token,expected){return !disposed&&!suspended&&epoch===token&&mode===expected&&!failed;}
  // Base programs belong to one known-project raster lifecycle, not its
  // slider sequence. Per-frame prewarm waiters still cancel immediately.
  function abortRaster({preserveInitialization=false}={}){
    rasterController?.abort();
    if(!preserveInitialization)rasterInitialization?.controller.abort();
  }
  function sameInitializingProject(projectKey){
    return typeof projectKey==='string'&&projectKey.length>0&&rasterInitialization?.projectKey===projectKey&&
      !rasterInitialization.controller.signal.aborted&&mode==='raster'&&!rasterLost&&!disposed&&!suspended&&!failed;
  }
  function releaseRaster(){
    const old=raster;raster=null;rasterProjectKey=null;rasterValid=false;
    if(lastDisplayed==='raster')lastDisplayed=null;
    try{old?.dispose();}catch{}
  }
  function releasePhysical(){
    const old=physical;physical=null;physicalPairCache={a:null,b:null};
    if(lastDisplayed==='physical')lastDisplayed=null;
    try{old?.dispose();}catch{}
  }
  function handleRasterLoss(event){
    event?.preventDefault?.();rasterLost=true;
    abortRaster();releaseRaster();
    if(mode==='raster'){failed=true;stopScheduled();status('error',{message:'Contexto WebGL2 perdido. Esperando recuperación.'});}
  }
  function handleRasterRestore(){
    rasterLost=false;
    if(mode==='raster'&&!disposed){failed=false;status('ready',{message:'Contexto WebGL2 recuperado.'});schedule();}
  }
  rasterCanvas.addEventListener?.('webglcontextlost',handleRasterLoss);
  rasterCanvas.addEventListener?.('webglcontextrestored',handleRasterRestore);
  function metadata(edit){return {sequence:edit.sequence,projectKey:edit.projectKey,parameterMode:edit.parameterMode,frameFingerprint:edit.frameFingerprint,time:edit.time,preparation:edit.preparation,superseded:latest?.sequence!==edit.sequence};}
  function assertPreviewEdit(edit){
    denyRectLightPreview(edit.frame);
    for(const pair of [edit.comparison,edit.physicalComparison])if(pair){denyRectLightPreview(pair.frameA);denyRectLightPreview(pair.frameB);}
  }
  function schedule(){
    if(disposed||suspended||failed||mode==='off'||!latest||scheduled!==null||running)return;
    scheduled=requestFrame(()=>{
      scheduled=null;
      if(disposed||suspended||failed||mode==='off'||!latest||running)return;
      const token=epoch,selected=mode;
      try{assertPreviewEdit(latest);}catch(error){failed=true;status('error',{message:errorMessage(error),...metadata(latest)});return;}
      if(selected==='raster'){
        if(createRaster===defaultRaster&&typeof Renderer.createAsync==='function'){
          const task=runRasterAsync(token);
          running=task;
          task.finally(()=>{
            if(running===task)running=null;
            if(!disposed&&!suspended&&!failed&&mode!=='off'&&latest&&(mode!==selected||epoch!==token||latest.sequence!==lastRaster))schedule();
          });
          return;
        }
        try{
          if(rasterLost)throw Error('El contexto WebGL2 sigue perdido.');
          const edit=latest,start=now(),size=dimensions(edit.aspect,768,432);
          assertPreviewEdit(edit);
          if(!raster){raster=createRaster(rasterCanvas);rasterProjectKey=edit.projectKey;}
          else if(rasterProjectKey!==edit.projectKey){raster.clearMeshes?.();rasterProjectKey=edit.projectKey;}
          if(rasterCanvas.width!==size.width)rasterCanvas.width=size.width;
          if(rasterCanvas.height!==size.height)rasterCanvas.height=size.height;
          const opts={quality:'draft',aspect:Number.isFinite(edit.aspect)&&edit.aspect>0?edit.aspect:size.width/size.height};
          if(edit.comparison){
            const q=edit.comparison;
            q.draw({source:rasterCanvas,width:size.width,height:size.height,aKey:q.aKey+'|'+size.width+'x'+size.height,bKey:q.bKey+'|'+size.width+'x'+size.height,renderA:()=>raster.render(q.frameA,opts),renderB:()=>raster.render(q.frameB,opts),time:edit.time,identity:q.identity});
          }else raster.render(edit.frame,opts);
          if(valid(token,selected)){
            rasterValid=true;lastDisplayed='raster';
            status('frame',{...size,elapsedMs:now()-start,samples:null,quality:'draft',comparison:!!edit.comparison,rasterLightingMode:edit.frame?.environment?.rasterLightingMode??'legacy',...(raster.stats?.extendedLighting?{extendedLighting:true,experimentalShaftApproximation:!!raster.stats.experimentalShaftApproximation,localLights:raster.stats.localLights,bloomKernel:raster.stats.bloomKernel,...(raster.stats.finiteVolumePreview?{finiteVolumePreview:raster.stats.finiteVolumePreview}:{})}:{}),...metadata(edit)});
          }
          // Synchronous drawing can still trigger a host status callback that
          // enqueues a newer frame; only that edit is scheduled next.
          if(valid(token,selected)&&latest.sequence!==edit.sequence)schedule();
        }catch(error){
          if(valid(token,selected)){failed=true;releaseRaster();status('error',{message:errorMessage(error)});}
        }
        return;
      }
      const task=runPhysical(token);
      running=task;
      task.finally(()=>{
        if(running===task)running=null;
        if(failed&&mode==='physical')releasePhysical();
        if(!disposed&&!suspended&&!failed&&mode!=='off'&&latest){
          // runPhysical marks the sequence only after the actual sample;
          // newer edits and mode switches still need one latest render.
          if(mode!=='physical'||epoch!==token||lastPhysical!==latest.sequence)schedule();
        }
      });
    });
  }
  let lastRaster=-1;
  async function runRasterAsync(token){
    const selected='raster',start=now();
    let edit=latest,controller=null,initialization=null,candidate=null;
    const current=()=>valid(token,selected)&&!!controller&&!controller.signal.aborted&&latest?.sequence===edit?.sequence;
    const creating=()=>!!initialization&&rasterInitialization===initialization&&!initialization.controller.signal.aborted&&
      mode===selected&&!disposed&&!suspended&&!failed&&!rasterLost;
    const onStatus=event=>{if(current())status('initializing',{message:event?.message||'Preparando programas WebGL2…',...metadata(edit)});};
    try{
      assertPreviewEdit(edit);
      if(rasterLost)throw Error('El contexto WebGL2 sigue perdido.');
      if(!raster){
        initialization={controller:new AbortController(),projectKey:edit.projectKey};rasterInitialization=initialization;
        const onInitializationStatus=event=>{
          // Deferred CPU/Worker construction deliberately clears latest.
          // Keep the independent base job, but publish no stale metadata.
          if(creating()&&latest&&latest.projectKey===initialization.projectKey)
            status('initializing',{message:event?.message||'Preparando programas WebGL2 bajo demanda…',...metadata(latest)});
        };
        onInitializationStatus({message:'Preparando programas WebGL2 bajo demanda…'});
        if(!creating())return;
        candidate=await createRaster(rasterCanvas,{signal:initialization.controller.signal,onStatus:onInitializationStatus});
        if(!creating()||latest&&latest.projectKey!==initialization.projectKey)return;
        if(!candidate)throw Error('Renderer WebGL2 no disponible');
        raster=candidate;candidate=null;rasterProjectKey=initialization.projectKey;
        rasterInitialization=null;
        // A newer deferred request retires this frame epoch even if the
        // same-project base programs remain valid. Schedule that epoch afresh.
        if(!valid(token,selected)||!latest)return;
        edit=latest;
      }else if(rasterProjectKey!==edit.projectKey){raster.clearMeshes?.();rasterProjectKey=edit.projectKey;}
      controller=new AbortController();rasterController=controller;
      if(!current())return;assertPreviewEdit(edit);
      const size=dimensions(edit.aspect,768,432);
      if(rasterCanvas.width!==size.width)rasterCanvas.width=size.width;
      if(rasterCanvas.height!==size.height)rasterCanvas.height=size.height;
      const opts={quality:'draft',aspect:Number.isFinite(edit.aspect)&&edit.aspect>0?edit.aspect:size.width/size.height};
      const makeOptions={...opts,signal:controller.signal,onStatus};
      if(edit.comparison){
        const q=edit.comparison;
        await raster.prepareFrameAsync(q.frameA,makeOptions);if(!current())return;
        await raster.prepareFrameAsync(q.frameB,makeOptions);if(!current())return;assertPreviewEdit(edit);
        q.draw({source:rasterCanvas,width:size.width,height:size.height,aKey:q.aKey+'|'+size.width+'x'+size.height,bKey:q.bKey+'|'+size.width+'x'+size.height,renderA:()=>raster.render(q.frameA,opts),renderB:()=>raster.render(q.frameB,opts),time:edit.time,identity:q.identity});
      }else{
        await raster.prepareFrameAsync(edit.frame,makeOptions);if(!current())return;assertPreviewEdit(edit);
        raster.render(edit.frame,opts);
      }
      if(current()){
        lastRaster=edit.sequence;rasterValid=true;lastDisplayed='raster';
        status('frame',{...size,elapsedMs:now()-start,samples:null,quality:'draft',comparison:!!edit.comparison,rasterLightingMode:edit.frame?.environment?.rasterLightingMode??'legacy',...(raster.stats?.extendedLighting?{extendedLighting:true,experimentalShaftApproximation:!!raster.stats.experimentalShaftApproximation,localLights:raster.stats.localLights,bloomKernel:raster.stats.bloomKernel,...(raster.stats.finiteVolumePreview?{finiteVolumePreview:raster.stats.finiteVolumePreview}:{})}:{}),...metadata(edit)});
      }
    }catch(error){
      // A genuine failure of the retained base job applies to the active
      // raster lifecycle; hard-cancelled candidates may not poison it.
      if(creating()||current()||!controller&&!initialization&&valid(token,selected)&&latest?.sequence===edit?.sequence){
        failed=true;releaseRaster();status('error',{message:errorMessage(error),...(latest?metadata(latest):{})});
      }
    }finally{
      if(candidate)try{candidate.dispose();}catch{}
      if(rasterInitialization===initialization)rasterInitialization=null;
      if(rasterController===controller)rasterController=null;
    }
  }
  let lastPhysical=-1;
  async function runPhysical(token){
    const selected='physical',start=now();
    try{
      assertPreviewEdit(latest);
      const rejectFiniteEdit=edit=>{if([edit?.frame,edit?.comparison?.frameA,edit?.comparison?.frameB,edit?.physicalComparison?.frameA,edit?.physicalComparison?.frameB].some(f=>finiteDryRequest(f)))throw Error('Niebla finita: previsualización física rápida no disponible; usa R normal en modo Equilibrada.');};
      rejectFiniteEdit(latest);
      if(!physical){
        status('initializing',{message:'Inicializando WebGPU para la previsualización física.'});
        let made;
        made=await createPhysical(physicalCanvas,{onStatus:event=>{
          if(event.state!=='device-lost'||!made||physical!==made)return;
          if(mode===selected&&!suspended&&!disposed){
            failed=true;status('error',{message:event.message??'Dispositivo WebGPU perdido.'});
          }
          // The device is already lost, so retaining it across mode changes
          // would poison the next explicit physical session.
          releasePhysical();
        }});
        if(!valid(token,selected)){
          try{made?.dispose();}catch{}
          return;
        }
        physical=made;
      }
      if(!valid(token,selected))return;
      // Use the newest edit after adapter initialization, not the edit that
      // happened to trigger it. Finish one sample even if a newer edit arrives
      // during preparation; otherwise sustained slider edits starve display.
      const edit=latest,size=dimensions(edit.aspect,384,216);
      assertPreviewEdit(edit);
      rejectFiniteEdit(edit);
      if(edit.physicalComparison){
        const q=edit.physicalComparison;
        const suffix='|'+size.width+'x'+size.height;
        async function renderSide(side,frame,cacheKey,reuseKey){
          denyRectLightPreview(frame);
          const cached=physicalPairCache[side];
          if(cached?.key===cacheKey)return cached.blob;
          status('rendering',{...size,samples:1,quality:'physical-comparison',message:'Calculando '+(side==='a'?'A · base física':'R · ajustes B')+' · 1 spp…',...metadata(edit)});
          await physical.setFrame(frame,{...size,reuseKey});
          if(!valid(token,selected))return null;
          denyRectLightPreview(frame);
          await physical.sample(1,{present:false});
          if(!valid(token,selected))return null;
          if(Number(physical.samples)!==1||physical.outputSamples!=null&&Number(physical.outputSamples)!==1)throw Error('La comparación requiere exactamente una muestra filtrada');
          if(typeof physical.verifyFrame!=='function')throw Error('No hay verificación de geometría para esta comparación');
          const report=await physical.verifyFrame();
          if(!valid(token,selected))return null;
          if(report?.status!=='ok'&&report?.status!=='sky-only')throw Error('Muestra física '+side.toUpperCase()+' no verificada: '+(report?.reason??report?.status??'sin diagnóstico'));
          if(typeof physical.capture!=='function')throw Error('El motor no permite leer la captura física');
          const blob=await physical.capture();
          if(!valid(token,selected))return null;
          if(!(blob instanceof Blob)||!blob.size)throw Error('Captura física no disponible');
          physicalPairCache[side]={key:cacheKey,blob};return blob;
        }
        const cacheA=q.aKey+suffix,cacheB=q.bKey+suffix;
        const reusedA=physicalPairCache.a?.key===cacheA,reusedB=physicalPairCache.b?.key===cacheB;
        const a=await renderSide('a',q.frameA,cacheA,q.reuseA);
        if(!a||!valid(token,selected))return;
        if(latest?.sequence!==edit.sequence){lastPhysical=edit.sequence;return;}
        const b=await renderSide('b',q.frameB,cacheB,q.reuseB);
        if(!b||!valid(token,selected))return;
        lastPhysical=edit.sequence;
        status('comparison-frame',{...size,samples:1,quality:'physical-comparison',elapsedMs:now()-start,a,b,identity:q.identity,pairKey:q.pairKey,reusedA,reusedB,...metadata(edit)});
        return;
      }
      status('rendering',{...size,samples:1,quality:'physical-preview',...metadata(edit)});
      await physical.setFrame(edit.frame,{...size,reuseKey:edit.reuseKey});
      if(!valid(token,selected))return;
      assertPreviewEdit(edit);
      // The physical canvas may still be hidden behind the last raster/PNG.
      // Trace into the retained texture, let the host reveal its surface,
      // then copy the real sample without retracing it.
      await physical.sample(1,{present:false});
      if(!valid(token,selected))return;
      if(typeof physical.verifyFrame==='function'){
        const check=await physical.verifyFrame();
        if(!valid(token,selected))return;
        if(check?.status!=='ok'&&check?.status!=='sky-only')throw Error('Muestra física no verificada: '+(check?.reason??check?.status??'sin diagnóstico de geometría'));
      }
      status('presenting',{...size,samples:1,quality:'physical-preview',...metadata(edit)});
      await afterPaint();
      if(!valid(token,selected))return;
      await physical.present();
      if(!valid(token,selected))return;
      lastPhysical=edit.sequence;lastDisplayed='physical';
      status('frame',{...size,samples:1,quality:'physical-preview',elapsedMs:now()-start,
        geometryReused:!!physical.info?.geometryReused,...metadata(edit)});
    }catch(error){
      releasePhysical();
      if(valid(token,selected)){failed=true;status('error',{message:errorMessage(error)});}
    }
  }
  return {
    get mode(){return mode;},
    get suspended(){return suspended;},
    setMode(next){
      if(disposed)throw Error('Live preview disposed');
      if(!MODES.has(next))throw Error('Invalid live preview mode: '+next);
      epoch++;abortRaster();stopScheduled();mode=next;failed=false;lastPhysical=-1;
      if(next==='raster'&&rasterLost)failed=true;
      status(next==='off'?'off':failed?'error':'ready',failed?{message:'El contexto WebGL2 sigue perdido.'}:{});
      schedule();
    },
    invalidateIntent({preserveRasterInitialization=false,projectKey=null}={}){
      epoch++;abortRaster({preserveInitialization:preserveRasterInitialization&&sameInitializingProject(projectKey)});stopScheduled();latest=null;
    },
    request(frame,{reuseKey=null,aspect=16/9,projectKey=null,parameterMode=null,frameFingerprint=null,time=frame?.time??null,comparison=null,physicalComparison=null,preparation=null}={}){
      if(disposed)return;
      if(!frame||!Array.isArray(frame.objects))throw Error('Live preview requires a parameterized frame');
      try{assertPreviewEdit({frame,comparison,physicalComparison});}
      catch(error){epoch++;abortRaster();stopScheduled();latest=null;status('error',{message:errorMessage(error)});return false;}
      abortRaster({preserveInitialization:sameInitializingProject(projectKey)});
      latest={frame,reuseKey,aspect,projectKey,parameterMode,frameFingerprint,time,comparison,physicalComparison,preparation,sequence:++seq};
      schedule();
    },
    /** Capture the actual last displayed preview as an independent PNG Blob.
     * The optional backend identifies the canvas the host is displaying.
     * Returns null if no real frame is available or capture fails. */
    async snapshot({mode:backend=lastDisplayed??mode}={}){
      if(disposed)return null;
      try{
        if(backend==='physical'){
          const task=running;if(task)await task;
          if(disposed||!physical||!(physical.samples>0)||typeof physical.capture!=='function')return null;
          return await physical.capture();
        }
        if(backend!=='raster'||!rasterValid||!raster)return null;
        if(typeof rasterCanvas.toBlob==='function'){
          const blob=await new Promise(resolve=>rasterCanvas.toBlob(resolve,'image/png'));
          if(blob)return blob;
        }
        if(typeof rasterCanvas.toDataURL==='function'){
          const url=rasterCanvas.toDataURL('image/png'),match=/^data:image\/png;base64,(.+)$/.exec(url);
          if(match){
            const raw=atob(match[1]),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
            return new Blob([bytes],{type:'image/png'});
          }
        }
        return null;
      }catch{return null;}
    },
    /** One exact raster draft while suspended, solely to preserve a matched
     * pre-render comparison when a slider edit had not yet been displayed.
     * Does not start WebGPU, schedule a frame, or alter the requested mode. */
    async captureRasterFrame(frame,{aspect=16/9,projectKey=null}={}){
      if(disposed||!suspended||rasterLost||!frame||!Array.isArray(frame.objects))return null;
      try{
        denyRectLightPreview(frame);
        const size=dimensions(aspect,768,432);
        if(!raster){raster=await createRaster(rasterCanvas);rasterProjectKey=projectKey;}
        else if(rasterProjectKey!==projectKey){raster.clearMeshes?.();rasterProjectKey=projectKey;}
        if(rasterCanvas.width!==size.width)rasterCanvas.width=size.width;
        if(rasterCanvas.height!==size.height)rasterCanvas.height=size.height;
        const opts={quality:'draft',aspect:Number.isFinite(aspect)&&aspect>0?aspect:size.width/size.height};
        await raster.prepareFrameAsync?.(frame,opts);
        if(disposed||!suspended)return null;
        denyRectLightPreview(frame);
        raster.render(frame,opts);
        rasterValid=true;lastDisplayed='raster';
        const blob=await this.snapshot({mode:'raster'});
        return blob?{blob,...size}:null;
      }catch{releaseRaster();return null;}
    },
    async suspend({releasePhysical:release=true,releaseRaster:releaseRasterResources=false}={}){
      if(disposed)return;
      suspended=true;const token=++epoch;abortRaster();stopScheduled();lastPhysical=-1;
      const task=running;if(task)await task;
      if(epoch!==token||!suspended)return;
      // No compute remains in flight after this promise resolves.
      if(release)releasePhysical();
      if(releaseRasterResources)releaseRaster();
      status('suspended');
    },
    resume(){
      if(disposed)return;
      suspended=false;epoch++;failed=mode==='raster'&&rasterLost;lastPhysical=-1;
      status('ready');schedule();
    },
    async dispose(){
      if(disposed)return;
      disposed=true;epoch++;abortRaster();stopScheduled();latest=null;
      rasterCanvas.removeEventListener?.('webglcontextlost',handleRasterLoss);
      rasterCanvas.removeEventListener?.('webglcontextrestored',handleRasterRestore);
      const task=running;if(task)await task;
      releaseRaster();releasePhysical();
    }
  };
}
