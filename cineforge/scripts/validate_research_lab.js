/** Structural acceptance checks for the hourly CineForge research gallery.
 * Deliberately not an aesthetic score or proof of procedural provenance.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {researchEntries} from '../examples/research-catalog.js';
import {createProjectCatalog,validModuleName} from '../src/project-catalog.js';
import {executionInventory} from '../src/execution-records.js';
import {validExperiment,elementInventory,validReferenceKind,validAdditionalView} from '../src/research-validation.js';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const RESEARCH_TARGET=100;
export const REVIEW_AXES=['composition','geometry','materials','lighting','plausibility','cleanliness'];
const fields=['id','title','prompt','backend','notes','date'];
const normal=v=>v.normalize('NFKD').replace(/\p{Diacritic}/gu,'').trim().toLowerCase().replace(/\s+/g,' ');
const posInt=v=>Number.isSafeInteger(v)&&v>0;
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
const isoDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}(?:T.+(?:Z|[+-]\d\d:\d\d))?$/.test(v)&&Number.isFinite(Date.parse(v));
const assetName=v=>typeof v==='string' && /^\.\/proof\/research\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.(?:png|jpe?g|webp)$/i.test(v);

/** Inspect file header; full PNG/JPEG/WebP decode and visual review remain separate. */
export function imageDimensions(bytes) {
  const b=Buffer.from(bytes);
  if(b.length>=24 && b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))&&b.toString('ascii',12,16)==='IHDR')
    return [b.readUInt32BE(16),b.readUInt32BE(20)];
  if(b.length>=10&&b[0]===0xff&&b[1]===0xd8){
    let i=2;
    while(i+4<b.length){
      if(b[i++]!==0xff)break;
      while(i<b.length&&b[i]===0xff)i++;
      const marker=b[i++];
      if(marker===0xd9||marker===0xda)break;
      if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;
      if(i+1>=b.length)break;
      const len=b.readUInt16BE(i);
      if(len<2||i+len>b.length)break;
      if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&len>=7)
        return [b.readUInt16BE(i+5),b.readUInt16BE(i+3)];
      i+=len;
    }
  }
  if(b.length>=30&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'){
    const chunk=b.toString('ascii',12,16);
    if(chunk==='VP8X')return [1+b.readUIntLE(24,3),1+b.readUIntLE(27,3)];
    if(chunk==='VP8L'&&b[20]===0x2f){const x=b.readUInt32LE(21);return [(x&0x3fff)+1,((x>>>14)&0x3fff)+1];}
    if(chunk==='VP8 '&&b[23]===0x9d&&b[24]===1&&b[25]===0x2a)
      return [b.readUInt16LE(26)&0x3fff,b.readUInt16LE(28)&0x3fff];
  }
  throw Error('unsupported or invalid image header');
}

/** Inspect metadata container headers only; never expose embedded metadata
 * values. User photos on the private gallery must have EXIF/XMP/IPTC stripped. */
export function hasPhotoMetadata(bytes){
 const b=Buffer.from(bytes);
 if(b.length>=12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'){
  for(let i=12;i+8<=b.length;){
   const kind=b.toString('ascii',i,i+4),size=b.readUInt32LE(i+4),end=i+8+size;
   if(end>b.length)break;
   if(kind==='EXIF'||kind==='XMP '||kind==='VP8X'&&size>0&&(b[i+8]&0x0c)!==0)return true;
   i=end+(size&1);
  }
 }else if(b.length>=8&&b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))){
  for(let i=8;i+12<=b.length;){
   const size=b.readUInt32BE(i),kind=b.toString('ascii',i+4,i+8),end=i+12+size;
   if(end>b.length)break;
   if(['eXIf','tEXt','zTXt','iTXt'].includes(kind))return true;
   i=end;if(kind==='IEND')break;
  }
 }else if(b.length>=2&&b[0]===0xff&&b[1]===0xd8){
  for(let i=2;i+4<=b.length;){
   if(b[i++]!==0xff)break;
   while(i<b.length&&b[i]===0xff)i++;
   const marker=b[i++];if(marker===0xd9||marker===0xda)break;
   if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;
   if(i+1>=b.length)break;
   const size=b.readUInt16BE(i);if(size<2||i+size>b.length)break;
   if([0xe1,0xed,0xfe].includes(marker))return true;
   i+=size;
  }
 }
 return false;
}
async function readAsset(root,name,{userPhoto=false}={}){
  if(!assetName(name))throw Error('asset must be a local ./proof/research/... PNG/JPEG/WebP path');
  const abs=path.resolve(root,name);
  const real=await fs.realpath(abs);
  const researchDir=await fs.realpath(path.join(root,'proof/research'));
  if(!real.startsWith(researchDir+path.sep))throw Error('asset symlink escapes research directory');
  const bytes=await fs.readFile(real);
  const dimensions=imageDimensions(bytes);
  if(userPhoto&&hasPhotoMetadata(bytes))throw Error('user photo contains metadata; strip EXIF/XMP/IPTC/text before sharing');
  if(!dimensions.every(posInt))throw Error('invalid image dimensions');
  return {name,dimensions,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
}

// Import each lazy module in a short-lived process: validates actual descriptors
// without keeping 100 procedural mesh sets alive in one Node module cache.
async function moduleDescriptors(root,moduleName){
  if(!validModuleName(moduleName))throw Error('invalid local module basename');
  const dir=await fs.realpath(path.join(root,'examples'));
  const file=await fs.realpath(path.join(dir,moduleName));
  if(!file.startsWith(dir+path.sep))throw Error('module escapes examples directory');
  const code=`const x=await import(process.argv[1]);const fs=Array.isArray(x.films)?x.films:x.film?[x.film]:[];
    const ds=fs.map(f=>({id:f.id,title:f.title,duration:f.duration,fps:f.fps,hasFrame:typeof f.frame==='function'}));
    console.log(JSON.stringify(ds));`;
  const stdout=execFileSync(process.execPath,['--input-type=module','-e',code,pathToFileURL(file).href],
    {encoding:'utf8',timeout:30000,maxBuffer:128*1024,cwd:root});
  const result=JSON.parse(stdout.trim().split('\n').at(-1));
  if(!Array.isArray(result)||!result.length)throw Error('module exports no film');
  const ids=new Set();
  for(const f of result){if(typeof f.id!=='string'||!f.id.trim()||typeof f.title!=='string'||!(Number.isFinite(f.duration)&&f.duration>0)||!(Number.isFinite(f.fps)&&f.fps>0)||!f.hasFrame||ids.has(f.id))throw Error('invalid or duplicate film descriptor in module');ids.add(f.id);}
  return result;
}

export async function validateResearchCatalog(entries,{root=ROOT,films=createProjectCatalog().films}={}){
  const errors=[],warnings=[],assets=[];
  let approved=0;
  if(!Array.isArray(entries))return {valid:false,count:0,approved:0,improving:0,remaining:RESEARCH_TARGET,errors:['researchEntries must be an array'],warnings,assets};
  if(entries.length>RESEARCH_TARGET)errors.push('more than 100 distinct entries');
  const ids=new Set(),titles=new Set(),prompts=new Set(),hashes=new Map();
  const catalog=new Map(films.map(f=>[f.id,f])), lazyModuleCache=new Map();
  const check=(ok,message,prefix)=>{if(!ok)errors.push(prefix+message);};
  const experimentIds=new Set(),experimentFilmIds=new Set(),studyIds=new Set(entries.map(e=>e?.id));
  for(let i=0;i<entries.length;i++){
    const entryStart=errors.length;
    const e=entries[i],prefix=`entry ${i+1}${typeof e?.id==='string'?' ('+e.id+')':''}: `;
    if(!e||typeof e!=='object'||Array.isArray(e)){errors.push(prefix+'invalid object');continue;}
    for(const f of fields)check(typeof e[f]==='string'&&e[f].trim().length>0,'missing '+f,prefix);
    check(typeof e.id==='string'&&/^[a-z0-9_-]+$/.test(e.id),'id must be URL-safe lowercase project id',prefix);
    for(const [key,set] of [['id',ids],['title',titles],['prompt',prompts]]){
      if(typeof e[key]!=='string')continue;
      const k=normal(e[key]);check(!set.has(k),'duplicate '+key,prefix);set.add(k);
    }
    let film=catalog.get(e.id);
    if(e.moduleName!=null){
      check(!film,'moduleName repeats a built-in ID (would conflict in shared catalog)',prefix);
      try{
        if(!lazyModuleCache.has(e.moduleName))lazyModuleCache.set(e.moduleName,await moduleDescriptors(root,e.moduleName));
        const descriptors=lazyModuleCache.get(e.moduleName);
        for(const descriptor of descriptors) check(!catalog.has(descriptor.id),'lazy module contains built-in ID: '+descriptor.id,prefix);
        film=descriptors.find(f=>f.id===e.id);
        check(!!film,'id does not exist in declared lazy module',prefix);
      }catch(error){errors.push(prefix+'module: '+error.message);film=null;}
      check(Number.isFinite(e.duration)&&e.duration>0,'lazy module requires declared duration',prefix);
      check(Number.isFinite(e.fps)&&e.fps>0,'lazy module requires declared fps',prefix);
    }else check(!!film,'id is not registered in shared film catalog',prefix);
    if(film){
      if(e.duration!=null)check(Number.isFinite(e.duration)&&Math.abs(e.duration-film.duration)<1e-8,'declared duration differs from descriptor',prefix);
      if(e.fps!=null)check(Number.isFinite(e.fps)&&Math.abs(e.fps-film.fps)<1e-8,'declared fps differs from descriptor',prefix);
    }
    check(Number.isFinite(e.time)&&e.time>=0&&(!film||e.time<=film.duration),'time outside film timeline',prefix);
    check(posInt(e.width)&&posInt(e.height),'invalid engine dimensions',prefix);
    check(e.samples===null||posInt(e.samples),'samples must be positive integer or null (raster)',prefix);
    if(e.samples===null&&typeof e.backend==='string'&&!/raster|gles|webgl/i.test(e.backend))
      warnings.push(prefix+'null samples: explicitly explain non-path-traced raster backend in notes');
    check(typeof e.date==='string'&&/^\d{4}-\d{2}-\d{2}(?:T.+(?:Z|[+-]\d\d:\d\d))?$/.test(e.date)&&Number.isFinite(Date.parse(e.date)),
      'date must be ISO date or timestamp with timezone',prefix);
    check(e.engineImage!==e.referenceImage,'engine and reference paths identical',prefix);
    check(validReferenceKind(e.referenceKind),'invalid referenceKind',prefix);
    const images={};
    for(const role of ['engineImage','referenceImage']){
      try{
        const asset=await readAsset(root,e[role],{userPhoto:role==='referenceImage'&&e.referenceKind==='user-photo'});images[role]=asset;
        if(hashes.has(asset.sha256))errors.push(prefix+role+' exact duplicate of '+hashes.get(asset.sha256));
        hashes.set(asset.sha256,e.id+'.'+role);
        if(role==='engineImage')check(asset.dimensions[0]===e.width&&asset.dimensions[1]===e.height,'engine dimensions differ from actual file',prefix);
      }catch(error){errors.push(prefix+role+': '+error.message);}
    }
    if(e.additionalViews!=null&&!Array.isArray(e.additionalViews))errors.push(prefix+'additionalViews must be an array');
    const viewIds=new Set(),viewHashes=new Set([images.engineImage?.sha256]);
    for(const [j,view] of (Array.isArray(e.additionalViews)?e.additionalViews:[]).entries()){
      const label=prefix+'additional view '+(j+1)+': ';
      if(!validAdditionalView(view,e)){errors.push(label+'invalid view metadata, unsafe paths, dimensions or timeline');continue;}
      check(!viewIds.has(view.id),'duplicate additional view id',label);viewIds.add(view.id);
      const filmId=view.filmId??e.id,moduleName=view.moduleName??e.moduleName;
      let viewFilm=filmId===e.id&&moduleName===e.moduleName?film:catalog.get(filmId);
      if(moduleName&&(!viewFilm||filmId!==e.id)){
        try{
          check(!catalog.has(filmId),'view module conflicts with built-in project',label);
          if(!lazyModuleCache.has(moduleName))lazyModuleCache.set(moduleName,await moduleDescriptors(root,moduleName));
          viewFilm=lazyModuleCache.get(moduleName).find(f=>f.id===filmId);
        }catch(error){errors.push(label+'module: '+error.message);viewFilm=null;}
      }
      check(!!viewFilm,'additional view film does not exist in declared project/module',label);
      if(viewFilm)check(view.time<=viewFilm.duration,'additional view time outside film timeline',label);
      try{
        const engine=await readAsset(root,view.engineImage),reference=await readAsset(root,view.referenceImage,{userPhoto:(view.referenceKind??e.referenceKind)==='user-photo'});
        check(engine.sha256!==reference.sha256&&engine.sha256!==images.referenceImage?.sha256&&reference.sha256!==images.engineImage?.sha256,'additional view engine/reference images duplicate',label);
        check(!viewHashes.has(engine.sha256),'additional view duplicates existing render',label);viewHashes.add(engine.sha256);
        check(engine.dimensions[0]===view.width&&engine.dimensions[1]===view.height,'additional view engine dimensions differ',label);
        const ratioError=Math.abs((reference.dimensions[0]/reference.dimensions[1])/(view.width/view.height)-1);
        if(ratioError>.05)warnings.push(label+'reference aspect differs by '+(ratioError*100).toFixed(1)+'%; inspect framing and describe difference');
      }catch(error){errors.push(label+'images: '+error.message);}
      try{
        if(!/^\.\/proof\/research\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.json$/i.test(view.renderReport))throw Error('report must be local research JSON');
        const real=await fs.realpath(path.resolve(root,view.renderReport)),dir=await fs.realpath(path.join(root,'proof/research'));
        if(!real.startsWith(dir+path.sep))throw Error('report symlink escapes research directory');
        const data=JSON.parse(await fs.readFile(real,'utf8'));
        if(!data||typeof data!=='object'||Array.isArray(data))throw Error('report is not a JSON object');
        if(data.film!=null)check(data.film===filmId,'report film differs from view',label);
        if(data.time!=null)check(Number.isFinite(data.time)&&Math.abs(data.time-view.time)<1e-8,'report time differs from view',label);
        const res=data.resolution??(data.width!=null&&data.height!=null?[data.width,data.height]:null);
        if(res!=null)check(Array.isArray(res)&&res[0]===view.width&&res[1]===view.height,'report dimensions differ from view',label);
        if(data.film==null||data.time==null||res==null)warnings.push(label+'report omits some film/time/resolution fields');
      }catch(error){errors.push(label+'report: '+error.message);}
    }
    if(e.experiments!=null&&!Array.isArray(e.experiments))errors.push(prefix+'experiments must be an array');
    for(const [j,ex] of (Array.isArray(e.experiments)?e.experiments:[]).entries()){
      const label=prefix+'experiment '+(j+1)+': ';
      if(!validExperiment(ex,e)){errors.push(label+'invalid experiment metadata, safe distinct image paths or missing same-time official image');continue;}
      check(!experimentIds.has(ex.id),'duplicate experiment id',label);experimentIds.add(ex.id);
      check(!experimentFilmIds.has(ex.filmId)&&!catalog.has(ex.filmId)&&!studyIds.has(ex.filmId),'experiment film id conflicts with registered project',label);experimentFilmIds.add(ex.filmId);
      try{
        if(!lazyModuleCache.has(ex.moduleName))lazyModuleCache.set(ex.moduleName,await moduleDescriptors(root,ex.moduleName));
        const descriptors=lazyModuleCache.get(ex.moduleName);
        const experimentalFilm=descriptors.find(f=>f.id===ex.filmId);
        check(!!experimentalFilm,'filmId not in experimental module',label);
        if(experimentalFilm)check(ex.time<=experimentalFilm.duration,'experiment time outside film timeline',label);
        if(film)check(ex.time<=film.duration,'official comparison time outside film timeline',label);
        for(const descriptor of descriptors)check(!catalog.has(descriptor.id)&&!studyIds.has(descriptor.id),'experimental module contains official ID '+descriptor.id,label);
      }catch(error){errors.push(label+'module: '+error.message);}
      try{
        const experimental=await readAsset(root,ex.engineImage),official=await readAsset(root,ex.officialImage??e.engineImage);
        check(experimental.sha256!==official.sha256&&experimental.sha256!==images.referenceImage?.sha256&&experimental.sha256!==images.engineImage?.sha256,'experiment image duplicates official or reference image',label);
        check(official.sha256!==images.referenceImage?.sha256,'official comparison image is reference',label);
        check(experimental.dimensions.every((n,k)=>n===official.dimensions[k]),'experiment and official comparison dimensions differ',label);
        if(ex.width!=null)check(experimental.dimensions[0]===ex.width,'experiment width differs',label);
        if(ex.height!=null)check(experimental.dimensions[1]===ex.height,'experiment height differs',label);
      }catch(error){errors.push(label+'comparison images: '+error.message);}
      for(const report of [ex.renderReport,ex.officialRenderReport])if(report!=null){
        try{
          if(!/^\.\/proof\/research\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.json$/i.test(report))throw Error('report must be local research JSON');
          const real=await fs.realpath(path.resolve(root,report)),dir=await fs.realpath(path.join(root,'proof/research'));
          if(!real.startsWith(dir+path.sep))throw Error('report symlink escapes research directory');
          const data=JSON.parse(await fs.readFile(real,'utf8'));
          if(!data||typeof data!=='object'||Array.isArray(data))throw Error('report is not a JSON object');
        }catch(error){errors.push(label+'report: '+error.message);}
      }
    }
    const execution=executionInventory(e);
    if(!execution.valid)for(const issue of execution.errors)errors.push(prefix+issue);
    const inventory=elementInventory(e);
    if(!inventory.valid)for(const issue of inventory.errors)errors.push(prefix+'element '+issue);
    const elementProofOwners=new Map();
    for(const {item,key} of inventory.flat){
      const label=prefix+'element '+key+': ',c=item.comparison;
      const proofs={};
      for(const [role,name] of [['evidence',item.evidenceImage],['reference',item.referenceImage],['before',c?.beforeImage],['after',c?.afterImage]])if(name!=null){
        try{
          const asset=await readAsset(root,name);proofs[role]=asset;
          check(asset.sha256!==images.engineImage?.sha256&&asset.sha256!==images.referenceImage?.sha256,
            'element evidence duplicates ensemble image; use an actual element capture',label);
          const owner=elementProofOwners.get(asset.sha256);
          check(owner==null||owner===item.id,'element proof reused as evidence of another element',label);
          elementProofOwners.set(asset.sha256,item.id);
        }catch(error){errors.push(label+role+' image: '+error.message);}
      }
      if(proofs.evidence&&proofs.reference)check(proofs.evidence.sha256!==proofs.reference.sha256,'element reference duplicates evidence',label);
      if(proofs.before&&proofs.after){
        check(proofs.before.sha256!==proofs.after.sha256,'before/after duplicates; no genuine individual revision',label);
        check(proofs.before.dimensions.every((n,k)=>n===proofs.after.dimensions[k]),'before/after dimensions differ',label);
      }
      if(c?.time!=null&&film)check(c.time<=film.duration,'element comparison time outside film timeline',label);
      if(item.diagnosticReport!=null)try{
        if(!/^\.\/proof\/research\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.json$/i.test(item.diagnosticReport))throw Error('report must be local research JSON');
        const real=await fs.realpath(path.resolve(root,item.diagnosticReport)),dir=await fs.realpath(path.join(root,'proof/research'));
        if(!real.startsWith(dir+path.sep))throw Error('report symlink escapes research directory');
        const data=JSON.parse(await fs.readFile(real,'utf8'));
        if(!data||typeof data!=='object'||Array.isArray(data))throw Error('report is not a JSON object');
      }catch(error){errors.push(label+'diagnosticReport: '+error.message);}
    }
    // Review metadata can prove only that all required evidence fields exist.
    // The evaluator must actually inspect original engine and reference images.
    const reviewList=e.reviews??[];
    const explicitSelection=e.activeReviewImage!=null||e.activeReviewReason!=null;
    if(explicitSelection){
      check(assetName(e.activeReviewImage),'activeReviewImage must be a local review path',prefix);
      check(nonempty(e.activeReviewReason),'activeReviewReason required',prefix);
      check(Array.isArray(reviewList)&&reviewList.length>0,'active review requires review history',prefix);
    }
    check(e.status==null||['improving','approved'].includes(e.status),'invalid review status',prefix);
    if(!Array.isArray(reviewList)){
      errors.push(prefix+'reviews must be an array');
    }else if(!reviewList.length){
      check(e.status!=='approved','approved status requires at least one visual review',prefix);
      if(e.baselineImage!=null){
        try{await readAsset(root,e.baselineImage);}catch(error){errors.push(prefix+'baselineImage: '+error.message);}
      }
      warnings.push(prefix+'unreviewed: en mejora; no visual score or approval');
    }else{
      check(e.status!=null,'reviewed entry requires explicit status',prefix);
      check(e.baselineImage===reviewList[0]?.image,'first review image must equal baselineImage',prefix);
      const matches=explicitSelection?reviewList.filter(r=>r?.image===e.activeReviewImage):[];
      if(explicitSelection){
        check(matches.length===1,'activeReviewImage must identify exactly one historical review',prefix);
        check(e.engineImage===e.activeReviewImage,'active review image must equal engineImage',prefix);
      }else check(e.engineImage===reviewList.at(-1)?.image,'latest review image must equal engineImage',prefix);
      const reviewHashes=new Set();
      let previousDate=-Infinity;
      for(let j=0;j<reviewList.length;j++){
        const r=reviewList[j],label=prefix+'review '+(j+1)+': ';
        if(!r||typeof r!=='object'||Array.isArray(r)){errors.push(label+'invalid review');continue;}
        check(nonempty(r.evaluator),'missing evaluator',label);
        check(nonempty(r.change),'missing change description',label);
        check(isoDate(r.date),'date must be ISO date or timestamp with timezone',label);
        const reviewDate=Date.parse(r.date);
        check(reviewDate>=previousDate,'review dates out of order',label);
        previousDate=reviewDate;
        check(r.scores&&typeof r.scores==='object'&&Object.keys(r.scores).length===REVIEW_AXES.length,'scores must contain exactly six axes',label);
        check(r.notes&&typeof r.notes==='object'&&Object.keys(r.notes).length===REVIEW_AXES.length,'notes must contain exactly six axes',label);
        for(const axis of REVIEW_AXES){
          check(Number.isInteger(r.scores?.[axis])&&r.scores[axis]>=0&&r.scores[axis]<=10,'invalid integer score for '+axis,label);
          check(nonempty(r.notes?.[axis]),'missing observed evidence for '+axis,label);
        }
        try{
          const asset=await readAsset(root,r.image);
          check(asset.sha256!==images.referenceImage?.sha256,'review image is reference, not engine',label);
          check(!reviewHashes.has(asset.sha256),'review image duplicates an earlier revision (no genuine new render)',label);
          reviewHashes.add(asset.sha256);
          if(images.engineImage)check(asset.dimensions[0]===e.width&&asset.dimensions[1]===e.height,'revision dimensions differ from comparable latest engine image',label);
        }catch(error){errors.push(label+'image: '+error.message);}
      }
      const latest=explicitSelection?matches[0]:reviewList.at(-1);
      const passes=REVIEW_AXES.every(axis=>Number.isInteger(latest?.scores?.[axis])&&latest.scores[axis]>=7&&latest.scores[axis]<=10);
      check(e.status!=='approved'||passes,'approved requires active review >=7 on every axis',prefix);
      if(e.status==='improving'&&passes)warnings.push(prefix+'all six scores meet target but status remains improving');
      if(e.status==='approved'&&passes&&errors.length===entryStart)approved++;
    }
    if(images.engineImage&&images.referenceImage){
      const [ew,eh]=images.engineImage.dimensions,[rw,rh]=images.referenceImage.dimensions;
      const ratioError=Math.abs((rw/rh)/(ew/eh)-1);
      if(ratioError>.05)warnings.push(prefix+'reference aspect differs by '+(ratioError*100).toFixed(1)+'%; inspect framing and describe difference');
      assets.push({id:e.id,...images});
    }
  }
  return {valid:errors.length===0,count:entries.length,approved,improving:entries.length-approved,remaining:Math.max(0,RESEARCH_TARGET-approved),errors,warnings,assets};
}

if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  const result=await validateResearchCatalog(researchEntries);
  console.log(JSON.stringify(result,null,2));
  if(!result.valid)process.exitCode=1;
}
