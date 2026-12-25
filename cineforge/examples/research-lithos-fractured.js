import {film as current,lithosEvidence} from './research-lithos.js';
import {createFractureStone,stoneMeshBounds} from '../src/lithos-fracture-geometry.js';
/** Geometry-only replacement. Recover deterministic actual creation descriptors
 * from the frozen source sequence, and verify old IDs and positions to prevent
 * accidentally fitting lookalike stones. No changes to historical module. */
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function rng(seed){let n=seed>>>0;return()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);}
export function lithosStoneDescriptors(){
 const rand=rng(lithosEvidence.seed),xmin=-6.1,xmax=5.1,heights=[.44,.43,.39,.39];let ystart=.025;const result=[];
 for(let row=0;row<heights.length;row++){
  const height=heights[row],top=row===3,edges=[xmin];let x=xmin;
  while(x<xmax-.55){const w=.72+rand()*.82+(row===0?.12:0);x+=clamp(w,.65,xmax-x);if(x<xmax-.35)edges.push(x);else break;}edges.push(xmax);
  for(let k=0;k<edges.length-1;k++){
   const left=edges[k],right=edges[k+1],w=right-left,gap=.008+.020*rand(),cy=ystart+height*.5+(rand()-.5)*.032,cz=-.015+(rand()-.5)*.12+(row*.012),depth=.65+.22*rand(),h=height-(.009+.013*rand())+(top?(rand()-.55)*.17:(rand()-.5)*.03);
   const hero=row===2&&(left+right)*.5>1.3&&(left+right)*.5<2.6;
   const size=[Math.max(.22,w-gap),h+(hero?.16:0),depth+(hero?.24:0)],position=[(left+right)*.5+(rand()-.5)*.013,cy-(hero?.036:0),cz+(hero?.08:0)],seed=408+row*173+k*47,id='lithos-stone-'+row+'-'+k;
   const paletteIndex=Math.min(5,Math.floor(rand()*6));result.push({id,size,position,seed,paletteIndex});
  }ystart+=height;
 }
 return result;
}
const SOURCE_STONES=current.frame(4).objects.filter(o=>o.id.startsWith('lithos-stone-')),descriptors=lithosStoneDescriptors(),map=new Map();
if(descriptors.length!==SOURCE_STONES.length)throw Error('Frozen LITHOS descriptor count mismatch');
for(let i=0;i<descriptors.length;i++){
 const o=SOURCE_STONES[i],d=descriptors[i];if(d.id!==o.id||d.position.some((v,k)=>v!==o.position[k]))throw Error('Frozen LITHOS descriptor pose mismatch '+d.id);
 const bounds=stoneMeshBounds(o.mesh),mesh=createFractureStone({size:d.size,seed:d.seed,detail:7,wear:.64,fitBounds:bounds});map.set(o.id,{...o,mesh});
}
export const fracturedStoneEvidence=descriptors.map(d=>({...d,oldBounds:stoneMeshBounds(SOURCE_STONES.find(o=>o.id===d.id).mesh),newBounds:stoneMeshBounds(map.get(d.id).mesh)}));
export const film={...current,id:'lithos-fractured',title:'LITHOS · Fracturas angulares',description:'Revisión geométrica aislada. Intersección de planos oblicuos, esquinas rotas y irregularidad mineral no periódica. Mismos 39 IDs y envolventes, resto de geometría, materiales, cámara, luz y musgo idénticos al estudio previo.',frame(t){const f=current.frame(t);return {...f,objects:f.objects.map(o=>map.get(o.id)??o)};}};
export default film;
