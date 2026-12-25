import {validModuleName} from './project-catalog.js';

// Only same-origin relative local proof files are accepted in the manifest.
const safeProof=value=>typeof value==='string' && /^(?:\.\/)?proof\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.[A-Za-z0-9]+$/.test(value);
export const proofPath=value=>value.replace(/^\.\//,'');
const filled=value=>typeof value==='string'&&value.trim().length>0;
export const reviewAxes=Object.freeze({
 composition:'Composición',geometry:'Geometría',materials:'Materiales',lighting:'Iluminación',plausibility:'Credibilidad',cleanliness:'Limpieza visual'
});
export const axisKeys=Object.keys(reviewAxes);
export function reviewState(entry){
 const none={status:'unreviewed',reviews:[],baseline:null,latest:null,active:null,restored:false,activeIndex:-1,passed:0,approved:false};
 if(!validResearchEntry(entry)||!safeProof(entry.baselineImage)||!Array.isArray(entry.reviews)||!entry.reviews.length)return none;
 const reviews=entry.reviews;
 if(!reviews.every(r=>r&&safeProof(r.image)&&proofPath(r.image)!==proofPath(entry.referenceImage)&&
  filled(r.date)&&Number.isFinite(Date.parse(r.date))&&filled(r.evaluator)&&filled(r.change)&&
  axisKeys.every(k=>Number.isInteger(r.scores?.[k])&&r.scores[k]>=0&&r.scores[k]<=10&&filled(r.notes?.[k]))))return none;
 if(reviews.some((r,i)=>i>0&&Date.parse(r.date)<Date.parse(reviews[i-1].date)))return none;
 const baseline=reviews[0],last=reviews.at(-1);
 const selected=entry.activeReviewImage!=null||entry.activeReviewReason!=null;
 if(selected&&(!safeProof(entry.activeReviewImage)||!filled(entry.activeReviewReason)))return none;
 if(new Set(reviews.map(r=>proofPath(r.image))).size!==reviews.length)return none;
 const activeIndex=selected?reviews.findIndex(r=>proofPath(r.image)===proofPath(entry.activeReviewImage)):reviews.length-1;
 const latest=reviews[activeIndex]; // Historical API: latest means displayed/active assessment.
 if(!latest||proofPath(baseline.image)!==proofPath(entry.baselineImage)||proofPath(latest.image)!==proofPath(entry.engineImage))return none;
 const passed=axisKeys.filter(k=>latest.scores[k]>=7).length;
 const approved=entry.status==='approved'&&passed===axisKeys.length;
 return {status:approved?'approved':'improving',reviews,baseline,latest,active:latest,last,activeIndex,restored:selected&&activeIndex<reviews.length-1,passed,approved};
}

const experimentId=v=>typeof v==='string'&&/^[a-z0-9_-]+$/.test(v);
const experimentImage=v=>safeProof(v)&&/\.(?:png|jpe?g|webp)$/i.test(v);
const experimentReport=v=>safeProof(v)&&/\.json$/i.test(v);
export function validExperiment(ex,entry){
 if(!ex||!entry||!experimentId(ex.id)||!experimentId(ex.filmId)||ex.filmId===entry.id||
    !validModuleName(ex.moduleName)||ex.moduleName===entry.moduleName||!filled(ex.title)||!filled(ex.description)||
    !Number.isFinite(ex.time)||ex.time<0||!experimentImage(ex.engineImage))return false;
 const official=ex.officialImage??entry.engineImage;
 if(ex.time!==entry.time&&!ex.officialImage||!experimentImage(official))return false;
 if(proofPath(ex.engineImage)===proofPath(official)||proofPath(ex.engineImage)===proofPath(entry.engineImage)||proofPath(ex.engineImage)===proofPath(entry.referenceImage)||proofPath(official)===proofPath(entry.referenceImage))return false;
 if(ex.renderReport!=null&&!experimentReport(ex.renderReport)||ex.officialRenderReport!=null&&!experimentReport(ex.officialRenderReport))return false;
 if(ex.backend!=null&&!filled(ex.backend)||ex.width!=null&&(!Number.isSafeInteger(ex.width)||ex.width<=0)||ex.height!=null&&(!Number.isSafeInteger(ex.height)||ex.height<=0)||ex.samples!=null&&(!Number.isSafeInteger(ex.samples)||ex.samples<=0))return false;
 return true;
}
export function validExperiments(entry){
 const ids=new Set(),films=new Set();
 return (Array.isArray(entry?.experiments)?entry.experiments:[]).filter(x=>validExperiment(x,entry)).filter(x=>{
  if(ids.has(x.id)||films.has(x.filmId))return false;ids.add(x.id);films.add(x.filmId);return true;
 });
}

export const elementStatuses=Object.freeze({
 pending:'Pendiente',reviewed:'Revisado',improving:'En mejora',approved:'Aprobado'
});
export function elementInventory(entry){
 const source=entry?.elements,errors=[],flat=[],ids=new Set(),visited=new Set();
 if(source==null)return {present:false,valid:true,elements:[],flat,errors,reviewed:0,approved:0,pending:0};
 if(!Array.isArray(source))return {present:true,valid:false,elements:[],flat,errors:['elements debe ser una lista'],reviewed:0,approved:0,pending:0};
 const error=(key,msg)=>errors.push(key+': '+msg);
 function walk(items,parent='',depth=0){
  if(depth>12){error(parent,'jerarquía demasiado profunda');return;}
  for(const [index,item] of items.entries()){
   const key=parent+'/'+String(item?.id??index);
   if(!item||typeof item!=='object'||Array.isArray(item)){error(key,'elemento inválido');continue;}
   if(visited.has(item)){error(key,'ciclo o elemento repetido');continue;}visited.add(item);
   if(!experimentId(item.id)||ids.has(item.id))error(key,'id de elemento inválido o duplicado');else ids.add(item.id);
   for(const field of ['title','type','generator','notes'])if(!filled(item[field]))error(key,'falta '+field);
   if(!Number.isSafeInteger(item.count)||item.count<0)error(key,'count debe ser un entero no negativo');
   if(!Object.hasOwn(elementStatuses,item.status))error(key,'status desconocido');
   if(item.phase!=null&&!filled(item.phase))error(key,'phase debe describir una fase');
   if(item.diagnostic!=null&&!filled(item.diagnostic))error(key,'diagnostic debe contener observaciones');
   if(item.instanceIds!=null&&(!Array.isArray(item.instanceIds)||item.instanceIds.length!==item.count||
      item.instanceIds.some(id=>!experimentId(id))||new Set(item.instanceIds).size!==item.instanceIds.length))
    error(key,'instanceIds deben ser únicos, seguros y coincidir con count');
   if(item.evidenceImage!=null&&!experimentImage(item.evidenceImage))error(key,'evidenceImage insegura');
   if(item.referenceImage!=null&&!experimentImage(item.referenceImage))error(key,'referenceImage insegura');
   if(item.referenceImage!=null&&(item.evidenceImage==null||experimentImage(item.evidenceImage)&&experimentImage(item.referenceImage)&&proofPath(item.evidenceImage)===proofPath(item.referenceImage)))error(key,'referenceImage requiere una captura real distinta');
   if(item.diagnosticReport!=null&&!experimentReport(item.diagnosticReport))error(key,'diagnosticReport inseguro');
   const c=item.comparison;
   if(c!=null&&(!c||typeof c!=='object'||Array.isArray(c)||!experimentImage(c.beforeImage)||!experimentImage(c.afterImage)||
     proofPath(c.beforeImage)===proofPath(c.afterImage)||!filled(c.notes)||
     c.time!=null&&(!Number.isFinite(c.time)||c.time<0||Number.isFinite(entry.duration)&&c.time>entry.duration)))
    error(key,'comparison requiere capturas distintas, notas e instante válido');
   const hasEvidence=experimentImage(item.evidenceImage)||!!c&&experimentImage(c.beforeImage)&&experimentImage(c.afterImage);
   const scoreValid=Number.isInteger(item.score)&&item.score>=0&&item.score<=10;
   if(item.score!=null&&(!scoreValid||!hasEvidence))error(key,'score requiere evidencia individual y entero 0..10');
   if(item.status==='approved'&&(!hasEvidence||!scoreValid||item.score<7))error(key,'approved requiere evidencia individual y score ≥ 7');
   flat.push({item,key,depth,hasEvidence});
   if(item.children!=null){if(!Array.isArray(item.children))error(key,'children debe ser lista');else walk(item.children,key,depth+1);}
  }
 }
 walk(source);
 const valid=errors.length===0;
 return {present:true,valid,elements:valid?source:[],flat:valid?flat:[],errors,
  reviewed:valid?flat.filter(x=>x.hasEvidence&&x.item.status!=='pending').length:0,
  approved:valid?flat.filter(x=>x.item.status==='approved').length:0,
  pending:valid?flat.filter(x=>!x.hasEvidence||x.item.status==='pending').length:0};
}
export function validReferenceKind(kind){return kind==null||kind==='ai'||kind==='user-photo';}
export function viewReferenceLabel(view,entry=null,{short=false}={}){
 const kind=view?.referenceKind??entry?.referenceKind??'ai';
 return kind==='user-photo'?'Foto del usuario':short?'Referencia IA':'Referencia independiente de IA';
}
export function validAdditionalView(view,entry){
 if(!view||!entry||!safeProof(entry.engineImage)||!safeProof(entry.referenceImage)||!experimentId(view.id)||!filled(view.title)||!validReferenceKind(view.referenceKind)||
    !Number.isFinite(view.time)||view.time<0||!Number.isSafeInteger(view.width)||view.width<2||view.width>8192||!Number.isSafeInteger(view.height)||view.height<2||view.height>8192||
    !experimentImage(view.engineImage)||!experimentImage(view.referenceImage)||!experimentReport(view.renderReport)||
    proofPath(view.engineImage)===proofPath(view.referenceImage)||
    proofPath(view.engineImage)===proofPath(entry.engineImage)||proofPath(view.engineImage)===proofPath(entry.referenceImage)||
    proofPath(view.referenceImage)===proofPath(entry.engineImage))return false;
 if(view.moduleName!=null&&!validModuleName(view.moduleName)||view.filmId!=null&&!experimentId(view.filmId))return false;
 const filmId=view.filmId??entry.id,moduleName=view.moduleName??entry.moduleName;
 if(filmId===entry.id&&moduleName!==entry.moduleName)return false; // no conflicting module for same project ID
 if(filmId===entry.id&&Number.isFinite(entry.duration)&&view.time>entry.duration)return false;
 return true;
}
export function validAdditionalViews(entry){
 const ids=new Set(),engines=new Set();
 return (Array.isArray(entry?.additionalViews)?entry.additionalViews:[]).filter(v=>validAdditionalView(v,entry)).filter(v=>{
  const image=proofPath(v.engineImage);
  if(ids.has(v.id)||engines.has(image))return false;ids.add(v.id);engines.add(image);return true;
 });
}
// Direct study IDs take precedence over experimental children. Metadata-only
// lookup; no geometry loaded merely to label a selected project.
export function researchProjectContext(entries,filmId) {
 const studies=Array.isArray(entries)?entries:[];
 const direct=studies.find(e=>e?.id===filmId);
 if(direct)return {study:direct,experiment:null};
 for(const study of studies){
  const experiment=validExperiments(study).find(ex=>ex.filmId===filmId);
  if(experiment)return {study,experiment};
 }
 return {study:null,experiment:null};
}
export function validResearchEntry(entry) {
 return !!entry && typeof entry.id==='string' && /^[a-zA-Z0-9_-]+$/.test(entry.id) &&
 typeof entry.title==='string' && typeof entry.prompt==='string' && validReferenceKind(entry.referenceKind) &&
 (entry.moduleName==null || validModuleName(entry.moduleName) && Number.isFinite(entry.duration) && entry.duration>0 && Number.isFinite(entry.fps) && entry.fps>0 && entry.time<=entry.duration) &&
 (entry.duration==null || Number.isFinite(entry.duration) && entry.duration>0 && entry.time<=entry.duration) &&
 (entry.fps==null || Number.isFinite(entry.fps) && entry.fps>0) &&
 ['engineImage','referenceImage'].every(key=>safeProof(entry[key])) &&
 entry.engineImage.replace(/^\.\//,'')!==entry.referenceImage.replace(/^\.\//,'') &&
 Number.isFinite(entry.time) && entry.time>=0 && Number.isFinite(entry.width) && entry.width>0 &&
 Number.isFinite(entry.height) && entry.height>0 && (entry.samples===null || Number.isFinite(entry.samples) && entry.samples>=1) && typeof entry.backend==='string';
}
export function validResearchEntries(entries){
 const seen=new Set();
 return (Array.isArray(entries)?entries:[]).filter(validResearchEntry).filter(e=>!seen.has(e.id)&&(seen.add(e.id),true));
}
