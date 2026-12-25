/** Audit main stem centerline start height against rendered terrain triangles.
 * This is a conservative stem-base point check, not a tube/soil collision
 * certificate. Root positions sampled analytic terrain; coarse tessellation
 * may introduce tiny gaps. Preserve the actual rendered candidates. */
import {createMacroFrustumGarden} from '../src/macro-frustum-garden.js';
import {film} from '../examples/research-papilio-refine05-raised-combined.js';
const camera=film.frame(4).camera;
const reports=[];
for(const layout of ['dense','subdued']){
 const g=createMacroFrustumGarden({camera,layout}),m=g.objects.find(o=>o.part==='garden-ground').mesh,p=m.positions,i=m.indices;
 const bases=g.plants.map(({base,layer})=>{
  let y=null;
  for(let k=0;k<i.length;k+=3){
   let a=p.subarray(i[k]*3,i[k]*3+3),b=p.subarray(i[k+1]*3,i[k+1]*3+3),c=p.subarray(i[k+2]*3,i[k+2]*3+3);
   let bx=b[0]-a[0],bz=b[2]-a[2],cx=c[0]-a[0],cz=c[2]-a[2],x=base[0]-a[0],z=base[2]-a[2],det=bx*cz-bz*cx,u=(x*cz-z*cx)/det,v=(bx*z-bz*x)/det;
   if(u>=0&&v>=0&&u+v<=1)y=a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]);
  }
  if(y===null)throw Error('stem outside triangulated terrain');
  return {layer,base,meshGroundY:y,signedHeightGap:base[1]-y};
 });
 reports.push({layout,bases,aboveTerrainCenterlineCount:bases.filter(b=>b.signedHeightGap>0).length,maxAboveGap:Math.max(...bases.map(b=>b.signedHeightGap)),minGap:Math.min(...bases.map(b=>b.signedHeightGap))});
}
console.log(JSON.stringify({method:'Triangle XZ barycentric intersection at main stem base center only',note:'Analytic plant anchoring approximate. Positive root centerline gap can be smaller than tube radius; no claim exact seated stem contacts. These are distant background elements.',reports},null,2));
