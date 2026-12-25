import {film as current} from './research-grua-industrial-active.js';
import {calibrateDielectricMaterial} from '../src/dielectric-material.js';
// Damp mineral paving and shallow pooled water are separate materials.
// Dielectric surfaces should not inherit metallic reflection. A rougher
// microfacet distribution spreads, rather than clips, the solar specular;
// retain albedo, grain, geometry, animation, lighting and camera exactly.
export const dampSlabMaterial=(m,strong=false)=>calibrateDielectricMaterial(m,strong?{offset:.68,scale:.25}:{offset:.44,scale:.68});
export const wetPatchMaterial=m=>calibrateDielectricMaterial(m,{offset:.18,scale:.90});
export function calibratedPaving(frame,{slabs=true,puddles=true,mineral=false,strong=false}={}){
 return {...frame,objects:frame.objects.map(o=>{
  if(slabs&&o.groupId==='quay-slabs'){
   const material=dampSlabMaterial(o.material,strong);
   if(mineral)material.kind='weathered-masonry';
   return {...o,material};
  }
  if(puddles&&o.groupId==='quay-puddles')return {...o,material:wetPatchMaterial(o.material)};
  return o;
 })};
}
function version(id,title,options){return {...current,id,title,frame:t=>calibratedPaving(current.frame(t),options)};}
export const films=[
 version('grua-slabs-dielectric','GRÚA · Calibración losas (charcos intactos)',{slabs:true,puddles:false}),
 version('grua-puddles-dielectric','GRÚA · Calibración charcos (losas intactas)',{slabs:false,puddles:true}),
 version('grua-wet-dielectric','GRÚA · Reflexión dieléctrica calibrada',{slabs:true,puddles:true}),
 version('grua-wet-mineral','GRÚA · Pavimento mineral húmedo',{slabs:true,puddles:true,mineral:true}),
 version('grua-slabs-rougher','GRÚA · Losas con microrrugosidad alta',{slabs:true,puddles:false,strong:true}),
 version('grua-mineral-rougher','GRÚA · Losas minerales con microrrugosidad alta',{slabs:true,puddles:false,strong:true,mineral:true})
];
export const film=films[2];
export default film;
