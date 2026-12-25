import {researchProjectContext,validAdditionalViews} from './research-validation.js';
export function researchStillCandidates(entries,filmId,{time=null,resolution=null}={}){
 const {study,experiment}=researchProjectContext(entries,filmId);
 const source=[];const add=(proof,parent)=>{if(proof?.engineImage)source.push({...proof,backend:proof.backend??parent?.backend});};
 if(experiment){add(experiment,study);return source;}
 if(study){add(study,study);for(const v of validAdditionalViews(study))if((v.filmId??study.id)===filmId)add(v,study);}
 else for(const s of entries??[])for(const v of validAdditionalViews(s))if((v.filmId??s.id)===filmId)add(v,s);
 const distance=x=>Number.isFinite(time)?Math.abs(x.time-time):0;
 const size=x=>resolution&&x.width===resolution[0]&&x.height===resolution[1]?0:1;
 return source.sort((a,b)=>distance(a)-distance(b)||size(a)-size(b));
}
