import {releaseAssetUrl,releasePageUrl} from './release.js';
import {researchProjectContext,validAdditionalViews,proofPath,viewReferenceLabel} from './research-validation.js';

const whole=[0,0,1,1];
const closeAspect=(a,b)=>Math.abs(a/b-1)<.005;
export function tripleReference(studies,{filmId,time,width,height,moduleName,cameraModified=false}={}){
 const {study,experiment}=researchProjectContext(studies,filmId);
 if(!study)return null;
 const views=[{...study,filmId:study.id},...validAdditionalViews(study).map(v=>({...v,filmId:v.filmId??study.id,moduleName:v.moduleName??study.moduleName}))].filter(v=>typeof v.referenceImage==='string'&&v.referenceImage.trim());
 if(!views.length)return null;
 const sameFilm=v=>v.filmId===filmId&&(!v.moduleName||v.moduleName===moduleName);
 const matches=v=>sameFilm(v)&&Math.abs(v.time-time)<.001&&closeAspect(width/height,v.width/v.height);
 const view=views.find(matches)??views.find(v=>sameFilm(v)&&Math.abs(v.time-time)<.001)??views.find(v=>sameFilm(v)&&closeAspect(width/height,v.width/v.height))??views[0];
 const query={film:view.filmId,t:String(view.time),w:String(view.width),h:String(view.height)};
 if(view.moduleName)query.module=view.moduleName;
 return {image:releaseAssetUrl('./'+proofPath(view.referenceImage)),label:viewReferenceLabel(view,study),view,aligned:!experiment&&!cameraModified&&matches(view),cameraModified,link:releasePageUrl('./gpu.html',query),studyId:study.id};
}
const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
const metricsRows=[['lumaMedian','Luma mediana (0–255)'],['contrast','Contraste P90−P10'],['saturationMedian','Saturación HSV mediana (%)'],['whitePct','Casi blancos ≥250 (%)'],['blackPct','Casi negros ≤5 (%)'],['edgePct','Bordes (%)']];
export function createTripleAnalysisPanel($){
 const dialog=$('gpu-triple-dialog'),grid=$('gpu-triple-grid'),results=$('gpu-triple-results'),controls=$('gpu-triple-controls'),select=$('gpu-triple-region'),status=$('gpu-triple-status');
 let generation=0,urls=[],cards=[],model=null,math=null,regions=[],roi={P:[...whole],R:[...whole],F:[...whole]},timer;
 function close(){
  ++generation;clearTimeout(timer);model=null;cards=[];urls.forEach(u=>URL.revokeObjectURL(u));urls=[];grid.replaceChildren();results.replaceChildren();controls.hidden=true;
  if(dialog.open)dialog.close();
 }
 function safeRoi(b){const c=b.map(v=>Math.max(0,Math.min(1,Number(v))));return c.every(Number.isFinite)&&c[2]-c[0]>=.005&&c[3]-c[1]>=.005?c:null;}
 const updateMarker=c=>{
  const [x0,y0,x1,y1]=roi[c.id];Object.assign(c.marker.style,{left:x0*100+'%',top:y0*100+'%',width:(x1-x0)*100+'%',height:(y1-y0)*100+'%'});
  c.inputs.forEach((v,i)=>{v.value=roi[c.id][i].toFixed(3)});
 };
 function schedule(){clearTimeout(timer);timer=setTimeout(measure,100);}
 function applyRegion(id){
  const found=regions.find(x=>x.id===id);if(!found)return;
  for(const c of cards){roi[c.id]=[...(found[c.id]??whole)];updateMarker(c);}
  select.value=id;measure();
 }
 function measure(){
  if(!model||!math||cards.length!==3)return;
  try{
   const m=Object.fromEntries(cards.map(c=>[c.id,math.computeRgbMetrics(c.pixels,c.width,c.height,roi[c.id])]));
   const compared=math.compareTripleMetrics(m,{aligned:model.reference.aligned&&model.pixelAspectMatches});
   const table=make('table'),thead=make('thead'),row=make('tr');
   const fmt=v=>Number.isFinite(v)?v.toFixed(1):'—';
   ['Métrica','P','R','F','P−R','R−F'].forEach(v=>row.append(make('th','',v)));thead.append(row);table.append(thead);
   const body=make('tbody');
   for(const [k,label] of metricsRows){
    const tr=make('tr');[label,fmt(m.P[k]),fmt(m.R[k]),compared.aligned?fmt(m.F[k]):'—',fmt(compared.deltas?.PminusR?.[k]),compared.aligned?fmt(compared.deltas?.RminusF?.[k]):'—'].forEach((v,i)=>tr.append(make(i===0?'th':'td','',v)));body.append(tr);
   }
   for(const [i,label] of ['Rojo medio','Verde medio','Azul medio'].entries()){
    const tr=make('tr');[label,fmt(m.P.meanRgb[i]),fmt(m.R.meanRgb[i]),compared.aligned?fmt(m.F.meanRgb[i]):'—',fmt(m.P.meanRgb[i]-m.R.meanRgb[i]),compared.aligned?fmt(m.R.meanRgb[i]-m.F.meanRgb[i]):'—'].forEach((v,j)=>tr.append(make(j===0?'th':'td','',v)));body.append(tr);
   }
   table.append(body);
   const header=make('h3','','Observaciones y siguientes pruebas'),list=make('ul');
   for(const rec of compared.recommendations??[])list.append(make('li','',rec.title+' · '+rec.description));
   const explanation=make('p','muted','Las diferencias de bordes dependen también de resolución, ruido y geometría. Compara regiones semánticas equivalentes; una selección manual no registra las imágenes píxel a píxel.');
   results.replaceChildren(table,header,list,explanation);
  }catch(e){results.replaceChildren(make('p','','No se pudieron medir los RGB: '+(e?.message||e)));}
 }
 async function loadCard(id,title,source,g,expected){
  const card=make('figure','gpu-triple-card'),h=make('h3','',title),wrap=make('div','gpu-triple-image'),image=make('img'),marker=make('span','gpu-triple-roi');
  image.alt=title;marker.setAttribute('aria-hidden','true');wrap.append(image,marker);card.append(h,wrap);grid.append(card);
  if(source instanceof Blob){const u=URL.createObjectURL(source);urls.push(u);image.src=u;}else image.src=source;
  await image.decode();if(g!==generation)return null;
  const w=image.naturalWidth,hg=image.naturalHeight;
  if(!w||!hg||expected&&(w!==expected.width||hg!==expected.height))throw Error('Dimensiones inesperadas en '+title);
  // Native pixel size; no interpolation and no change to the original image.
  const canvas=make('canvas');canvas.width=w;canvas.height=hg;const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('RGB no disponible');
  ctx.drawImage(image,0,0);const pixels=ctx.getImageData(0,0,w,hg).data;canvas.width=1;canvas.height=1;
  card.append(make('small','muted',w+' × '+hg+' px'));
  const box=make('div','gpu-triple-coordinates'),inputs=['X ini','Y ini','X fin','Y fin'].map((name,i)=>{
   const l=make('label','',name),input=make('input');input.type='number';input.min='0';input.max='1';input.step='.01';input.setAttribute('aria-label',title+' '+name);l.append(input);box.append(l);
   input.addEventListener('change',()=>{const b=safeRoi(inputs.map(v=>Number(v.value)));if(b){roi[id]=b;select.value='manual';updateMarker(c);schedule();}else updateMarker(c);});return input;
  });card.append(box);
  const c={id,marker,inputs,width:w,height:hg,pixels};
  let drag=null;
  const point=e=>{const r=image.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))];};
  wrap.addEventListener('pointerdown',e=>{drag=point(e);wrap.setPointerCapture?.(e.pointerId);e.preventDefault();});
  wrap.addEventListener('pointermove',e=>{if(!drag)return;const p=point(e),b=safeRoi([Math.min(p[0],drag[0]),Math.min(p[1],drag[1]),Math.max(p[0],drag[0]),Math.max(p[1],drag[1])]);if(b){roi[id]=b;select.value='manual';updateMarker(c);}});
  const stop=()=>{if(drag){drag=null;schedule();}};wrap.addEventListener('pointerup',stop);wrap.addEventListener('pointercancel',stop);updateMarker(c);return c;
 }
 async function open({P,R,reference,filmTitle,time,mode,samples,valid=()=>true}){
  close();const g=generation;roi={P:[...whole],R:[...whole],F:[...whole]};
  $('gpu-triple-meta').textContent=filmTitle+' · '+time.toFixed(2)+' s · ajustes '+mode+' · R '+samples+' spp';
  status.textContent='Leyendo capturas reales y referencia…';dialog.showModal();
  try{
   math=await import('./triple-analysis.js');if(g!==generation||!valid())return false;
   const loaded=await Promise.all([loadCard('P','P · Previsualización raster',P.blob,g,P),loadCard('R','R · Render físico comprobado',R.blob,g,R),loadCard('F','F · '+reference.label,reference.image,g)]);
   if(g!==generation||!valid())return false;
   cards=loaded;const f=cards[2];model={reference,pixelAspectMatches:closeAspect(f.width/f.height,R.width/R.height)};
   const aligned=reference.aligned&&model.pixelAspectMatches;
   regions=aligned&&reference.studyId==='grua'&&Math.abs(time-4)<.001&&closeAspect(R.width/R.height,.75)?math.GRUA_ROIS:[{id:'whole',label:'Imagen completa',P:whole,R:whole,F:whole}];
   select.replaceChildren(...regions.map(r=>{const o=make('option','',r.label);o.value=r.id;return o;}),Object.assign(make('option','','Selección manual'),{value:'manual'}));
   if(!aligned){
    const link=make('a','','Abrir encuadre registrado');link.href=reference.link;
    status.replaceChildren(document.createTextNode(reference.cameraModified?'La cámara tiene ajustes respecto al encuadre original. Solo se comparan numéricamente P y R. Restablece los ajustes de cámara para comparar con F. ':'F no corresponde al encuadre registrado actual. Solo se comparan numéricamente P y R. '),link);
   }else status.textContent='Encuadre registrado compatible. F es referencia visual no calibrada; no existe correspondencia píxel a píxel.';
   controls.hidden=false;applyRegion(regions[0].id);return true;
  }catch(e){if(g===generation)status.textContent='Análisis no disponible: '+(e?.message||e);return false;}
 }
 $('gpu-triple-close').addEventListener('click',close);dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 $('gpu-triple-reset').addEventListener('click',()=>applyRegion(regions[0]?.id));select.addEventListener('change',()=>applyRegion(select.value));
 return {open,close,get active(){return dialog.open;}};
}
