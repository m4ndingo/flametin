// LITHOS · El muro vivo. Original procedural dry-stone wall in damp woodland.
// A/B isolates stone mesh shape/detail only; all transforms, materials, props,
// camera and light times remain exact. No image, decal or imported asset.
import {box,mesh,plane,rock,parametric,noise2,fbm} from '../src/geometry.js';
import {createDryStone,createStoneSurfaceSampler} from '../src/lithos-geometry.js';
import {createMossPatch,createGroundHerbs} from '../src/moss-geometry.js';
const TAU=Math.PI*2,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function rng(seed){let n=seed>>>0;return()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);}
const rand=rng(4812),mat=(color,roughness=.7,metallic=0,grain=.5,kind='default')=>({color,roughness,metallic,grain,kind});
const palette=[mat([.48,.49,.465],.83,0,.53,'masonry'),mat([.51,.49,.44],.87,0,.56,'masonry'),mat([.43,.44,.435],.84,0,.48,'masonry'),mat([.61,.585,.52],.89,0,.56,'masonry'),mat([.52,.535,.515],.90,0,.58,'masonry'),mat([.4,.415,.40],.79,0,.45,'masonry')];
const filling=mat([.18,.19,.16],.95,0,.60,'weathered-rock'),soil=mat([.21,.185,.135],.83,0,.80,'soil'),damp=mat([.20,.18,.135],.44,.0,.65,'wet-rock');
const base=[],refined=[],common=[],inventory=[];
function instance(id,groupId,category,part,mesh,material,position=[0,0,0],rotation=[0,0,0],scale=[1,1,1],castShadow=true){return{id,groupId,category,part,mesh,material,position,rotation,scale,castShadow};}
function addGroup(id,type,label,objects,position=[0,0,0],extra={}){if(!objects.length)return;common.push(...objects);inventory.push({id,type,label,objectIds:objects.map(o=>o.id),position,...extra});}
const xmin=-6.1,xmax=5.1,heights=[.44,.43,.39,.39];let ystart=.025;
const rowInfo=[];
for(let row=0;row<heights.length;row++){
 const height=heights[row],top=row===3,edges=[xmin];let x=xmin;
 // One extra staggered seam per course, genuine varied widths rather than tiles.
 while(x<xmax-.55){const w=.72+rand()*.82+(row===0?.12:0);x+=clamp(w,.65,xmax-x);if(x<xmax-.35)edges.push(x);else break;}edges.push(xmax);
 const ids=[];
 for(let k=0;k<edges.length-1;k++){
  const left=edges[k],right=edges[k+1],w=right-left,gap=.008+.020*rand(),cy=ystart+height*.5+(rand()-.5)*.032,cz=-.015+(rand()-.5)*.12+(row*.012),depth=.65+.22*rand(),h=height-(.009+.013*rand())+(top?(rand()-.55)*.17:(rand()-.5)*.03);
  const hero=row===2&&(left+right)*.5>1.3&&(left+right)*.5<2.6;
  const size=[Math.max(.22,w-gap),h+(hero?.16:0),depth+(hero?.24:0)],position=[(left+right)*.5+(rand()-.5)*.013,cy-(hero?.036:0),cz+(hero?.08:0)],seed=408+row*173+k*47,id='lithos-stone-'+row+'-'+k,groupId='lithos-wall-course-'+row,material=palette[Math.min(palette.length-1,Math.floor(rand()*palette.length))];
  const props={id,groupId,category:'stone',part:'dry-stone-block',position,rotation:[0,0,0],scale:[1,1,1],castShadow:true,material};
  base.push({...props,mesh:createDryStone({size,seed,revision:'baseline'})});refined.push({...props,mesh:createDryStone({size,seed,revision:'refined'})});ids.push(id);
 }
 rowInfo.push({row,ystart,height,edges:edges.slice()});inventory.push({id:'lithos-wall-course-'+row,type:'stone',label:'Hilada de piedra en seco '+(row+1),objectIds:ids,position:[0,ystart,0],parentId:'lithos-wall'});ystart+=height;
}
const jointObjects=[];
// Dark inner rubble core is recessed behind genuine visible openings; separate
// chinking stones in staggered interstices, not black lines painted on faces.
jointObjects.push(instance('lithos-wall-core','lithos-joints','joint','recessed-rubble-core',box(xmax-xmin,1.56,.35),filling,[(xmin+xmax)/2,.79,-.245]));
for(const info of rowInfo)for(let k=1;k<info.edges.length-1;k++){
 const xx=info.edges[k],yy=info.ystart+info.height*.5+(rand()-.5)*.22;
 if(rand()<.52)jointObjects.push(instance('lithos-joint-'+info.row+'-'+k,'lithos-joints','joint','small-chinking-stone',createDryStone({size:[.075+.08*rand(),.075+.10*rand(),.24+.09*rand()],seed:912+info.row*57+k,revision:'baseline',segments:4}),palette[5],[xx,yy,.17+.03*rand()]));
}
addGroup('lithos-joints','joint','Huecos profundos y ripios de calce',jointObjects,[0,.8,-.25],{parentId:'lithos-wall'});
// Damp loam underneath; low mounds and irregular grass/leaf silhouette at base.
const groundY=(x,z)=>.020*(2*fbm(x*2.7,z*2.1,4,91)-1)+.018*Math.sin(.82*x+z*.44)-.025;
addGroup('lithos-ground','ground','Suelo húmedo irregular',[instance('lithos-ground-field','lithos-ground','ground','soil-field',plane(19,15,145,105,groundY),soil)]);
const gravel=[],gr=rng(437);for(let i=0;i<100;i++){
 const x=-4.5+9*gr(),z=.45+1.86*gr(),rx=.018+.070*gr()**2,rz=rx*(.5+.7*gr()),h=.015+.050*gr()**2;
 gravel.push(instance('lithos-gravel-'+i,'lithos-gravel','stone','loose-chip',createDryStone({size:[rx*2,h,rz*2],seed:1290+i,revision:'baseline',segments:4}),palette[i%6],[x,groundY(x,z)+h*.35,z],[0,TAU*gr(),0]));
}
addGroup('lithos-gravel','stone','Grava y fragmentos en la base',gravel);
// Discreet moist pockets in soil, no duplicate water plane crossing rock bases.
const wetPatches=[];for(let i=0;i<18;i++){
 const x=-4.2+8.4*gr(),z=.57+1.12*gr(),w=.08+.21*gr(),h=.06+.16*gr(),phase=TAU*gr();const p=[x,groundY(x,z)+.004,z],ind=[];
 for(let k=0;k<17;k++){const a=TAU*k/17,l=1+.22*Math.sin(3*a+phase),xx=x+w*Math.cos(a)*l,zz=z+h*Math.sin(a)*l;p.push(xx,groundY(xx,zz)+.004,zz);}for(let k=0;k<17;k++)ind.push(0,(k+1)%17+1,k+1);
 wetPatches.push(instance('lithos-damp-'+i,'lithos-damp','ground','wet-earth-pocket',mesh(p,ind),damp,[0,0,0],[0,0,0],[1,1,1],false));
}addGroup('lithos-damp','ground','Bolsas de tierra mojada y hojarasca',wetPatches);
// Fixed moss sampler built from the actual coarse macro stone mesh. Both A/B
// retain identical generated moss; small surface relief is tightly bounded.
const frontSampler=createStoneSurfaceSampler(base,2),topSampler=createStoneSurfaceSampler(base,1),frontDetailed=createStoneSurfaceSampler(refined,2),topDetailed=createStoneSurfaceSampler(refined,1),mr=rng(225);
function moss(id,x,y,z,w,h,top=false,seed=1){
 const normal=top?[0,1,0]:[0,0,1],sampler=top?topSampler:frontSampler,detail=top?topDetailed:frontDetailed,axis=top?1:2;
 // Keep exact same plant specimen A/B. Where finer sampling raises a
 // nearby mineral surface by millimetres, the same tuft sits at the
 // shared outward envelope rather than being entirely swallowed.
 const sample=(u,v)=>{const a=top?sampler(x+u,z+v):sampler(x+u,y+v),b=top?detail(x+u,z+v):detail(x+u,y+v);if(!a||!b)return a;const offset=b.position[axis]-a.position[axis];if(offset>0&&offset<.025){const position=a.position.slice();position[axis]+=Math.min(.012,offset);return{position,normal:a.normal};}return a;};
 const objects=createMossPatch({id,center:[x,y,z],normal,size:[w,h],seed,density:.69+.24*mr(),thickness:top?.061:.049,lod:x<-.9?'medium':'high',maxTriangles:top?1700:x<-.9?1250:1750,sample,humidity:.78});
 addGroup(id,'moss',top?'Musgo sobre coronación':'Musgo en juntas y bordes',objects,[x,y,z],{seed,parentId:'lithos-moss'});
}
for(let j=0;j<3;j++){
 const rr=rowInfo[j],seam=rr.ystart+rr.height;
 // Broken horizontal drifts interrupted by attached pockets at joint ends.
 for(let i=0;i<6;i++){
  const x=-4.8+i*1.63+(mr()-.5)*.50,w=.42+.85*mr(),h=.10+.13*mr();moss('lithos-moss-seam-'+j+'-'+i,x,seam+(mr()-.5)*.045,.39,w,h,false,882+j*37+i);
 }
}
for(let j=0;j<8;j++){const x=-4.6+j*1.32+(mr()-.5)*.40;moss('lithos-moss-top-'+j,x,1.64,.18,.62+.6*mr(),.29+.17*mr(),true,1277+j);}
// Vertical strips of greenery around selected cap edges and corner joints.
for(let j=0;j<10;j++){const x=-4.8+j*.92+(mr()-.5)*.24;moss('lithos-moss-hanging-'+j,x,1.43,.39,.27+.32*mr(),.30+.24*mr(),false,1360+j);}
for(let j=0;j<7;j++){const x=-3.6+j*.94+(mr()-.5)*.24;moss('lithos-moss-vertical-'+j,x,.93,.39,.17+.18*mr(),.27+.21*mr(),false,1430+j);}
for(let j=0;j<9;j++){const x=-4.8+j*1.12+(mr()-.5)*.35,y=.13+.33*mr();moss('lithos-moss-foot-'+j,x,y,.39,.22+.38*mr(),.16+.14*mr(),false,1499+j);}
for(let j=0;j<14;j++){const x=-4.8+9.4*mr(),z=.58+.65*mr(),id='lithos-herb-'+j;addGroup(id,'plant','Hierbas pequeñas en pie de muro',createGroundHerbs({id,position:[x,groundY(x,z),z],seed:1718+j,scale:.6+.65*mr(),maxTriangles:410}),[x,groundY(x,z),z]);}
// Dark bank/woodland background sits behind the wall; no large lit object.
const backdrop=parametric((u,v)=>{const x=-12+24*u,z=-.78-6*v,y=.1+1.35*Math.sin(v*Math.PI*.85)+1.0*fbm(x*.28,z*.43,3,111);return[x,y,z]},68,35);
addGroup('lithos-bank','environment','Ladera de bosque desenfocada por distancia, no imagen',[instance('lithos-bank-ground','lithos-bank','environment','dark-woodland-bank',backdrop,mat([.13,.18,.10],.97,0,.5,'soil'))]);
// Camera almost frontal with the right side nearest; subtle static drift
// across the duration, keeps all A/B comparisons exactly same time pose.
function sceneFrame(stones,t){const u=clamp(t/10,0,1);return{objects:[...stones,...common],time:t,camera:{eye:[2.45+.17*u,.78+.02*u,1.76-.08*u],target:[.48,1.02,.16],fov:42,near:.025,far:90},sun:{direction:[-.83,.48,.28],color:[1,.81,.56],intensity:3.0},environment:{skyTop:[.14,.20,.24],skyHorizon:[.21,.26,.23],fogColor:[.14,.18,.15],fogDensity:.012,ambient:.49,exposure:1.04},shadowTarget:[0,.8,0],shadowRadius:8};}
const shared={duration:10,fps:24,inventory:[{id:'lithos-wall',type:'assembly',label:'Muro antiguo de piedra seca',objectIds:base.map(o=>o.id).concat(jointObjects.map(o=>o.id)),position:[0,.8,0]},...inventory],cues:[{start:0,end:10,es:'Sillares irregulares soldados, juntas profundas y musgo geométrico adherido.',en:'Welded irregular dry stones, deep joints and attached procedural moss.',formula:'P=clamp(cube,inner)+n·bevel+n·multiscale(seed,u)'}]};
export const baselineFilm={...shared,id:'lithos-baseline',title:'LITHOS · Perfil de sillar inicial',description:'Piedra de perfil irregular grueso. Geometría de referencia A; mismo material, musgo, suelo y cámara.',frame:t=>sceneFrame(base,t)};
export const film={...shared,id:'lithos',title:'LITHOS · El muro vivo',description:'Muro de piedra seca erosionada, musgo y suelo húmedo procedurales. Revisión aislada de geometría fina de cada sillar; mismos materiales y entorno.',frame:t=>sceneFrame(refined,t)};
export const films=[baselineFilm,film];
export const lithosEvidence={rowInfo,stoneCount:base.length,referenceTime:4,seed:4812,coordinate:'metres, Y up, wall along X, front +Z',notes:'Real dry-stone geometry; ground and moss unchanged between A/B; moss uses shared macro surface with millimetric outward envelope where detailed geometry rises.'};
export function createLithosDiagnostic(id,{baseline=false}={}){const stones=baseline?base:refined;if(id==='wall')return [...stones,...jointObjects];if(id==='stone')return stones.filter(o=>o.id==='lithos-stone-1-6');if(id==='joint')return jointObjects;if(id==='moss')return common.filter(o=>o.id.startsWith('lithos-moss-seam-1-3'));if(id==='ground')return common.filter(o=>o.groupId==='lithos-ground'||o.groupId==='lithos-gravel');return [...stones,...common].filter(o=>o.id===id||o.groupId===id);}
export default film;
