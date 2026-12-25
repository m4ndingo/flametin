import {film as original,createFructusDiagnostic as originalDiagnostic} from './research-fructus.js';
import {profileFilm as candidate,createFructusDiagnostic as candidateDiagnostic} from './research-fructus-botanical.js';
import {createNeutralStudy} from './neutral-element-study.js';
// Official released r1 geometry versus the actual candidate profile-only pose;
// remove only the group translation to isolate shape (seed, size preserved).
const kinds=['apple','pear','orange'];
const rep=(kind,role)=>(role==='before'?original:candidate).inventory.find(x=>x.type===kind);
const study=createNeutralStudy({
 prefix:'fructus-botanical-neutral',kinds,
 getObjects:(kind,role)=>role==='before'?originalDiagnostic(kind,{baseline:false}):candidateDiagnostic(kind,{baseline:false,profile:true}),
 getRepresentative:rep,
 getOrigin:(kind,role)=>rep(kind,role).position
});
export const films=study.films;
export const diagnosticMetadata=study.diagnosticMetadata;
