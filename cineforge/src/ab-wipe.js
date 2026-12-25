/** A/B wipe uses real pixels copied from the same raster renderer. The two
 * surfaces have identical dimensions; no asset, proxy pose or final render. */
export function createABWipe({root,stage,canvasA,canvasB,range,status}={}){
 if(!root||!stage||!canvasA||!canvasB||!range||!status)throw Error('Comparador A/B incompleto');
 let keyA=null,keyB=null,active=false,position=50,drag=null,pending=false,lastIdentity=null;
 const listeners=[];
 function on(target,name,fn){target.addEventListener(name,fn);listeners.push([target,name,fn]);}
 function setPosition(value){
  position=Math.min(100,Math.max(0,Number.isFinite(Number(value))?Number(value):50));
  range.value=String(position);stage.style.setProperty('--wipe-position',position+'%');
  range.setAttribute('aria-valuetext','A '+Math.round(position)+' %, B '+Math.round(100-position)+' %');
  return position;
 }
 function fromPointer(event){const b=stage.getBoundingClientRect();if(b.width>0)setPosition((event.clientX-b.left)/b.width*100);}
 on(range,'input',()=>setPosition(range.value));
 on(stage,'pointerdown',e=>{if(!active)return;drag=e.pointerId;stage.setPointerCapture?.(drag);range.focus?.({preventScroll:true});fromPointer(e);e.preventDefault?.();});
 on(stage,'pointermove',e=>{if(drag===e.pointerId)fromPointer(e);});
 for(const event of ['pointerup','pointercancel','lostpointercapture'])on(stage,event,e=>{if(e.pointerId===drag)drag=null;});
 function hide(){active=false;root.hidden=true;drag=null;}
 function markPending(identity){pending=true;if(active&&identity===lastIdentity){status.textContent='Vista 3D aproximada · A / B · actualizando…';return true;}hide();return false;}
 function invalidate(){keyA=null;keyB=null;lastIdentity=null;pending=false;hide();}
 function copy(source,target,width,height){
  if(target.width!==width)target.width=width;if(target.height!==height)target.height=height;
  const ctx=target.getContext('2d',{alpha:false});
  if(!ctx)throw Error('No se puede copiar una vista WebGL2 real');
  ctx.drawImage(source,0,0,width,height);
 }
 function renderPair({source,width,height,aKey,bKey,renderA,renderB,time,identity=null}){
  if(!source||width<1||height<1||typeof renderA!=='function'||typeof renderB!=='function')throw Error('Vistas A/B no disponibles');
  try{
   let result=null,draws=0;
   if(keyA!==aKey||canvasA.width!==width||canvasA.height!==height){result=renderA();copy(source,canvasA,width,height);keyA=aKey;draws++;}
   if(keyB!==bKey||canvasB.width!==width||canvasB.height!==height){result=renderB();copy(source,canvasB,width,height);keyB=bKey;draws++;}
   stage.style.setProperty('--wipe-ratio',String(width/height));
   status.textContent='Vista 3D aproximada · A / B · '+(Number.isFinite(time)?time.toFixed(2)+' s · ':'')+width+' × '+height;
   lastIdentity=identity;pending=false;active=true;root.hidden=false;return {result,draws};
  }catch(error){invalidate();throw error;}
 }
 function snapshot(mode){
  if(!active||pending)return Promise.resolve(null);
  const c=mode==='A'?canvasA:mode==='B'?canvasB:null;
  if(!c||typeof c.toBlob!=='function')return Promise.resolve(null);
  return new Promise(resolve=>{try{c.toBlob(blob=>resolve(blob||null),'image/png');}catch{resolve(null);}});
 }
 setPosition(50);hide();
 return {renderPair,hide,markPending,invalidate,snapshot,setPosition,get position(){return position;},get active(){return active;},dispose(){invalidate();for(const [target,name,fn] of listeners)target.removeEventListener?.(name,fn);}};
}
export function attachABWipe(get){
 return createABWipe({root:get('ab-wipe'),stage:get('ab-wipe-stage'),canvasA:get('ab-wipe-a'),canvasB:get('ab-wipe-b'),range:get('ab-wipe-range'),status:get('ab-wipe-status')});
}

/** P|B uses independently captured real PNG blobs. No GPU calls, rendering,
 * or redecoding when sliding or reopening. Invalidation revokes both URLs. */
export function createPreviewRenderWipe({root,stage,imageP,imageB,range,status,sides=['P','B'],formatStatus=null}={}){
 if(!root||!stage||!imageP||!imageB||!range||!status)throw Error('Comparador P/B incompleto');
 let position=50,drag=null,active=false,ready=false,epoch=0,urls=[];
 const listeners=[];
 function on(target,name,fn){target.addEventListener(name,fn);listeners.push([target,name,fn]);}
 function setPosition(value){
  position=Math.min(100,Math.max(0,Number.isFinite(Number(value))?Number(value):50));
  range.value=String(position);stage.style.setProperty('--wipe-position',position+'%');
  range.setAttribute('aria-valuetext',sides[0]+' '+Math.round(position)+' %, '+sides[1]+' '+Math.round(100-position)+' %');return position;
 }
 function fromPointer(event){const b=stage.getBoundingClientRect();if(b.width>0)setPosition((event.clientX-b.left)/b.width*100);}
 on(range,'input',()=>setPosition(range.value));
 on(stage,'pointerdown',e=>{if(!active)return;drag=e.pointerId;stage.setPointerCapture?.(drag);range.focus?.({preventScroll:true});fromPointer(e);e.preventDefault?.();});
 on(stage,'pointermove',e=>{if(drag===e.pointerId)fromPointer(e);});
 for(const event of ['pointerup','pointercancel','lostpointercapture'])on(stage,event,e=>{if(e.pointerId===drag)drag=null;});
 function hide(){active=false;root.hidden=true;drag=null;}
 function invalidate(){++epoch;ready=false;hide();for(const url of urls)URL.revokeObjectURL(url);urls=[];imageP.removeAttribute('src');imageB.removeAttribute('src');}
 async function prepare({preview,physical,width,height,time,mode,samples,previewWidth,previewHeight,valid=()=>true}={}){
  invalidate();const token=epoch;
  if(!(preview instanceof Blob)||!(physical instanceof Blob)||!preview.size||!physical.size||!(width>0&&height>0))return false;
  const newUrls=[URL.createObjectURL(preview),URL.createObjectURL(physical)];urls=newUrls;
  try{
   imageP.src=newUrls[0];imageB.src=newUrls[1];
   if(typeof imageP.decode!=='function'||typeof imageB.decode!=='function')throw Error('El navegador no puede decodificar la comparación');
   await Promise.all([imageP.decode(),imageB.decode()]);
   if(token!==epoch)return false;
   if(!valid()){invalidate();return false;}
   if(imageP.naturalWidth!==previewWidth||imageP.naturalHeight!==previewHeight||imageB.naturalWidth!==width||imageB.naturalHeight!==height)throw Error('Dimensiones de las capturas P/B no coinciden');
   stage.style.setProperty('--wipe-ratio',String(width/height));
   status.textContent=formatStatus?formatStatus({time,mode,width,height,samples,previewWidth,previewHeight}):time.toFixed(2)+' s · ajustes '+mode+' · P '+previewWidth+'×'+previewHeight+' · B '+width+'×'+height+' · '+samples+' spp';
   ready=true;return true;
  }catch{if(token===epoch)invalidate();return false;}
 }
 function show(){if(!ready)return false;active=true;root.hidden=false;return true;}
 setPosition(50);hide();
 return {prepare,show,hide,invalidate,setPosition,get active(){return active;},get ready(){return ready;},get position(){return position;},dispose(){invalidate();for(const [target,name,fn] of listeners)target.removeEventListener?.(name,fn);}};
}
export function attachPreviewRenderWipe(get){
 return createPreviewRenderWipe({root:get('pb-wipe'),stage:get('pb-wipe-stage'),imageP:get('pb-wipe-p'),imageB:get('pb-wipe-b'),range:get('pb-wipe-range'),status:get('pb-wipe-status')});
}

export function attachPhysicalCompareWipe(get){
 return createPreviewRenderWipe({root:get('ar-wipe'),stage:get('ar-wipe-stage'),imageP:get('ar-wipe-a'),imageB:get('ar-wipe-r'),range:get('ar-wipe-range'),status:get('ar-wipe-status'),sides:['A','R'],formatStatus:({time,width,height,samples})=>'A|R · físico rápido · '+time.toFixed(2)+' s · '+width+'×'+height+' · '+samples+' spp por lado'});
}
