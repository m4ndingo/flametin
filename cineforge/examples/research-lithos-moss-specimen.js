// Isolated original procedural bryophyte specimen, same subset of actual
// geometry generator used by LITHOS. No source photo, texture or sprite.
import {createDryStone,createStoneSurfaceSampler} from '../src/lithos-geometry.js';
import {createMossPatch} from '../src/moss-geometry.js';
const material={kind:'weathered-rock',color:[.49,.47,.40],roughness:.88,grain:.40,metallic:0};
const stone={id:'moss-substrate',groupId:'substrate',position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],mesh:createDryStone({size:[.75,.34,.50],seed:492,revision:'refined'}),material,castShadow:true};
const s=createStoneSurfaceSampler([stone],2),top=createStoneSurfaceSampler([stone],1);
const createFront=profile=>createMossPatch({id:'moss-front',profile,normal:[0,0,1],center:[.08,.09,.22],size:[.36,.19],thickness:.039,seed:492,humidity:.7,density:.9,maxTriangles:3500,sample:(u,v)=>s(.08+u,.09+v)});
const createTop=profile=>createMossPatch({id:'moss-top',profile,center:[.05,.17,.10],normal:[0,1,0],size:[.42,.25],thickness:.039,seed:491,humidity:.7,density:.9,maxTriangles:3500,sample:(u,v)=>top(.05+u,.10+v)});
const frame={objects:[stone,...createFront('standard'),...createTop('standard')],camera:{eye:[.35,.25,.92],target:[.05,.035,.15],fov:38,near:.01,far:10},sun:{direction:[-.57,.66,.48],color:[1,.92,.78],intensity:3.0},environment:{skyTop:[.16,.19,.20],skyHorizon:[.25,.25,.23],fogColor:[.20,.20,.18],fogDensity:0,ambient:.65,exposure:1},shadowTarget:[0,0,0],shadowRadius:1.2};
export const film={id:'lithos-moss-specimen',title:'LITHOS · Espécimen de musgo adherido',description:'Piel viva de musgo y hoja procedurales sobre un sillar, control aislado.',duration:1,fps:24,frame:()=>frame,cues:[]};
export const bryophyteFilm={...film,id:'lithos-moss-specimen-bryophyte',frame:()=>({...frame,objects:[stone,...createFront('bryophyte'),...createTop('bryophyte')]})};
export const films=[film,bryophyteFilm];
