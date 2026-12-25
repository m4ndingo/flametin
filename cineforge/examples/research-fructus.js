// FRUCTUS · geometry-only controlled study. No imagery, imported assets or text.
import {createFruit,createBasket,createStall} from '../src/fruit-geometry.js';
const mat=(color,roughness=.7,grain=.4,kind='default',metallic=0)=>({color,roughness,grain,kind,metallic});
const materials={
 stem:mat([.20,.135,.075],.78,.65,'wood'),leaf:mat([.25,.43,.12],.65,.45,'leaf'),calyx:mat([.25,.19,.075],.85,.45,'wood'),
 base:mat([.49,.34,.19],.83,.72,'wood'),wicker:mat([.56,.405,.24],.76,.70,'wood'),rim:mat([.61,.45,.28],.75,.65,'wood'),
 wood:mat([.39,.265,.165],.82,.88,'wood'),backwood:mat([.19,.125,.085],.91,.7,'wood'),
 fabric:mat([.72,.60,.40],.95,.34,'default'),ceramic:mat([.31,.24,.17],.62,.55,'stone')
};
const skin={apple:[mat([.68,.105,.07],.38,.35),mat([.75,.26,.09],.40,.38),mat([.58,.13,.055],.38,.36)],
 pear:[mat([.57,.64,.20],.57,.46),mat([.66,.68,.26],.55,.45)],
 orange:[mat([.96,.43,.035],.58,.46),mat([.93,.36,.025],.57,.45)]};
const basketSize={width:1.65,depth:1.10,height:.25,seed:8301},tableY=.96,displayScale=.35;
const worldPosition=p=>[p[0]*displayScale,tableY+(p[1]-tableY)*displayScale,p[2]*displayScale];
const descriptors=[
 ['apple',-.43,-.23,.32,.31,.31,101],['pear',-.11,-.26,.29,.43,.28,102],['apple',.20,-.26,.30,.29,.30,103],['orange',.47,-.20,.32,.31,.31,104],
 ['apple',-.45,.26,.32,.30,.31,105],['apple',-.13,.29,.34,.30,.32,106],['pear',.19,.27,.31,.42,.29,107],['orange',.47,.24,.32,.30,.32,108],
 ['pear',-.47,.00,.30,.40,.29,109],['orange',-.16,.015,.32,.30,.31,110],['apple',.15,-.015,.33,.31,.32,111],['pear',.48,.00,.29,.39,.29,112],
 ['apple',.02,-.07,.29,.29,.28,113]
];
const counts={apple:0,pear:0,orange:0},variants={baseline:[],refined:[]};
const items=descriptors.map(([type,x,z,w,h,d,seed])=>{
 const index=++counts[type],id=type+'-'+String(index).padStart(2,'0'),o={id,type,x,z,w,h,d,seed,index};
 for(const revision of ['baseline','refined'])variants[revision].push(createFruit({type,width:w,height:h,depth:d,seed,revision}));
 return o;
});
// Conservative support placement compares the largest sampled cross-section
// of both versions at each height. Same transforms across the A/B geometry.
const basketBase=tableY+.035;
function extent(i,y){
 const a=variants.baseline[i].envelopeAt(y),b=variants.refined[i].envelopeAt(y);
 return [Math.max(a[0],b[0]),Math.max(a[1],b[1])];
}
function clash(i,bottom,j,otherBottom,tolerance=.003){
 const a=items[i],b=items[j],dx=a.x-b.x,dz=a.z-b.z;
 if(Math.hypot(dx,dz)>(a.w+b.w+b.d+a.d)*.30)return false;
 const lo=Math.max(bottom,otherBottom),hi=Math.min(bottom+a.h,otherBottom+b.h);
 if(hi-lo<.001)return false;
 for(let k=1;k<40;k++){
  const y=lo+(hi-lo)*k/40,ra=extent(i,y-bottom),rb=extent(j,y-otherBottom),rx=ra[0]+rb[0],rz=ra[1]+rb[1];
  if(rx>.001&&rz>.001&&Math.hypot(dx/(rx+tolerance),dz/(rz+tolerance))<1)return true;
 }
 return false;
}
const bottoms=[],supports=[];
for(let i=0;i<items.length;i++){
 const q=items[i],homeX=q.x,homeZ=q.z;
 const offsets=i===items.length-1?[-.30,-.20,-.10,0,.10,.20,.30]:[-.09,-.045,0,.045,.09];
 let best=null;
 for(const dx of offsets)for(const dz of offsets){
  q.x=homeX+dx;q.z=homeZ+dz;
  if((q.x/.59)**2+(q.z/.37)**2>1.10)continue;
  const hit=y=>bottoms.some((b,j)=>clash(i,y,j,b));
  let y=basketBase;
  if(hit(y)){
   let prev=y;
   for(let k=0;k<200&&hit(y);k++){prev=y;y+=.006;}
   for(let k=0;k<12;k++){const m=(prev+y)*.5;if(hit(m))prev=m;else y=m;}
  }
  const touching=bottoms.map((b,j)=>clash(i,y-.009,j,b)?items[j].id:null).filter(Boolean);
  const score=y+.13*Math.hypot(dx,dz)+(y>basketBase+.01&&touching.length<2?.035:0);
  if(!best||score<best.score)best={x:q.x,z:q.z,y,touching,score};
 }
 if(!best)throw Error('No basket placement for '+q.id);
 q.x=best.x;q.z=best.z;bottoms.push(best.y);
 supports.push(best.y<=basketBase+.001?['basket']:best.touching.length?best.touching:['basket']);
}
function withId(groupId,category,p,material,origin=[0,0,0]){
 const position=worldPosition(p.position.map((v,i)=>v+origin[i])),scale=p.scale.map(v=>v*displayScale);
 // Counter height stays .96m; legs extend to the floor, while the tabletop
 // still life and close camera share one optical similarity transform.
 if(groupId==='stall'&&(p.part.startsWith('leg-')||p.part.startsWith('back-leg-'))){position[1]=.46;scale[1]=.92/.76;}
 return {id:groupId+':'+p.part,groupId,category,part:p.part,mesh:p.mesh,material,position,rotation:p.rotation,scale};
}
function build(revision){
 const objects=[],inventory=[];
 for(const p of createStall({seed:2101,revision}).parts)objects.push(withId('stall','stall',p,materials[p.role]));
 inventory.push({id:'stall',type:'stall',label:'Puesto de madera y toldo',objectIds:objects.map(o=>o.id),position:[0,0,0]});
 const basket=createBasket({...basketSize,revision}), basketObjects=basket.parts.map(p=>withId('basket','basket',p,materials[p.role],[0,tableY,0]));
 objects.push(...basketObjects);inventory.push({id:'basket',type:'basket',label:'Cesta de mimbre',objectIds:basketObjects.map(o=>o.id),position:worldPosition([0,tableY,0])});
 for(let i=0;i<items.length;i++){
  const q=items[i],origin=[q.x,bottoms[i],q.z],parts=variants[revision][i].parts;
  const fruitObjects=parts.map(p=>withId(q.id,q.type,p,p.role==='skin'?skin[q.type][(q.index-1)%skin[q.type].length]:materials[p.role],origin));
  objects.push(...fruitObjects);inventory.push({id:q.id,type:q.type,label:(q.type==='apple'?'Manzana':q.type==='pear'?'Pera':'Naranja')+' '+q.index,objectIds:fruitObjects.map(o=>o.id),position:worldPosition(origin),supportIds:supports[i],dimensions:[q.w,q.h,q.d].map(v=>v*displayScale),seed:q.seed});
 }
 return {objects,inventory};
}
const baseline=build('baseline'),refined=build('refined');
function frameFor(data,t){let u=Math.max(0,Math.min(1,t/10));return {objects:data.objects,camera:{eye:worldPosition([.44-.15*u,1.90-.045*u,2.08-.17*u]),target:worldPosition([0,1.20,0]),fov:44,near:.045*displayScale,far:45*displayScale},time:t,shadowRadius:5*displayScale,
 sun:{direction:[-.72,.72,.48],color:[1,.87,.67],intensity:3.0},
 environment:{skyTop:[.46,.53,.62],skyHorizon:[.68,.61,.49],fogColor:[.40,.32,.24],fogDensity:.003/displayScale,ambient:.52,exposure:1.05}};}
const cues=[{start:0,end:3.3,es:'Siluetas de fruta generadas desde perfiles paramétricos de cada especie.',en:'Fruit silhouettes generated from species-specific parametric profiles.',formula:'P(θ,t)=(r(t,θ)cosθ,h(t),r(t,θ)sinθ)'},{start:3.3,end:6.6,es:'Colocación mediante envolventes conservadoras y contacto con el cesto, sin solver dinámico.',en:'Placement using conservative envelopes and basket support, not a dynamic solver.',formula:'y=min{y : dₓz ≥ rᵢ(y)+rⱼ(y)}'},{start:6.6,end:10,es:'Varillas y fibras de mimbre alternadas mediante curvas de barrido reales.',en:'Alternating wicker strands made with actual swept curves.',formula:'r(θ,j)=r₀+δ cos(Nθ/2+πj)'}];
export const film={id:'fructus',title:'FRUCTUS · El puesto de fruta',description:'Estudio de geometría procedural: manzanas, peras, naranjas, mimbre y madera. Objetos originales por código con inventario inspeccionable.',duration:10,fps:24,inventory:refined.inventory,frame:t=>frameFor(refined,t),cues};
export const baselineFilm={...film,id:'fructus-baseline',title:'FRUCTUS · Geometría inicial',inventory:baseline.inventory,frame:t=>frameFor(baseline,t)};
export const fructus=film;
export const placementEvidence={counts,displayScale,bottoms:bottoms.map(y=>worldPosition([0,y,0])[1]),supports:supports.map((a,i)=>({id:items[i].id,supportIds:[...a]})),collisionPairs:items.flatMap((_,i)=>items.slice(0,i).map((__,j)=>clash(i,bottoms[i],j,bottoms[j],0)?[items[i].id,items[j].id]:null).filter(Boolean)),method:'Authored placement with paired baseline/refined cross-section envelope samples and support; approximate, no physical dynamics.'};
export function createFructusDiagnostic(type,{baseline:useBaseline=false}={}){
 const f=useBaseline?baselineFilm:film,item=f.inventory.find(o=>o.type===type||o.id===type);
 if(!item)throw Error('Unknown FRUCTUS inventory type '+type);
 return f.frame(4).objects.filter(o=>o.groupId===item.id);
}
export default film;
