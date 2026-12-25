/** Optional structural plate silhouette study. Reuses all original case,
 * mainplate, supports, screws and material definitions. The three upper
 * bridges are replaced by actual perforated, chamfered winged plate solids.
 * Wider lobes grow away from the driven pivot and surround (rather than
 * blanket) the exposed gear train; attachment/pivot bore positions and Y
 * planes are unchanged. No texture, decal, logo or additional fake cover.
 */
import {createWatchHousing,perforatedMechanicalPlate,WATCH_BRIDGES} from './watch-housing.js';
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
const len=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
// A reusable crescent-lobe outline from a pivot and a mounting foot. Local X
// follows the mounting arm; two curves taper into a narrow aperture neck,
// then flare around the outer mounting foot. Elliptical machined end cap.
export function scallopedBridgeOutline({pivot,foot,pivotOuter=.42,wingWidth=.86,wingDepth=.75,neck=.245,segments=32,flareAt=.55}={}){
 const L=len(pivot,foot);if(!(L>pivotOuter+neck&&wingWidth>neck&&wingDepth>0&&flareAt>=.35&&flareAt<=.75)||!Number.isInteger(segments)||segments<12||segments>128)throw Error('invalid scalloped bridge');
 const dx=(foot[0]-pivot[0])/L,dz=(foot[1]-pivot[1])/L,world=p=>[pivot[0]+p[0]*dx-p[1]*dz,pivot[1]+p[0]*dz+p[1]*dx],local=[];
 const width=t=>t<=flareAt?pivotOuter+(neck-pivotOuter)*smooth(t/flareAt):neck+(wingWidth-neck)*smooth((t-flareAt)/(1-flareAt));
 for(let i=0;i<=segments;i++){const t=Math.PI*.5+Math.PI*i/segments;local.push([pivotOuter*Math.cos(t),pivotOuter*Math.sin(t)]);}
 for(let k=1;k<segments*2;k++){const t=k/(segments*2);local.push([L*t,-width(t)]);}
 for(let i=0;i<=segments;i++){const t=-Math.PI*.5+Math.PI*i/segments;local.push([L+wingDepth*Math.cos(t),wingWidth*Math.sin(t)]);}
 for(let k=segments*2-1;k>=1;k--){const t=k/(segments*2);local.push([L*t,width(t)]);}
 return local.map(world);
}
function insetTowardAxis(a,b){const dx=b[0]-a[0],dz=b[1]-a[1],l2=dx*dx+dz*dz;return(p,e)=>{const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/l2)),c=[a[0]+t*dx,a[1]+t*dz],d=len(p,c);return[p[0]+e*(c[0]-p[0])/d,p[1]+e*(c[1]-p[1])/d];};}
const WINGS=Object.freeze([{width:.88,depth:.70,at:.62},{width:1.04,depth:.88,at:.48},{width:.78,depth:.66,at:.51}]);
export function createScallopedWatchHousing({revision='refined',...options}={}){
 const base=createWatchHousing({revision,...options});return base.map(o=>{
  const i=WATCH_BRIDGES.findIndex(b=>o.id===`horologium-bridge-${b.name}-perforated-bridge`);if(i<0)return o;
  const b=WATCH_BRIDGES[i],w=WINGS[i],outline=scallopedBridgeOutline({pivot:b.pivot,foot:b.foot,pivotOuter:b.pivotOuter,wingWidth:w.width,wingDepth:w.depth,flareAt:w.at,neck:.245,segments:32});
  const m=perforatedMechanicalPlate({outline,bores:[{center:b.pivot,radius:.20},{center:b.foot,radius:.108}],y0:1.05,y1:1.28,bevel:.025,spacing:.05,outerInset:insetTowardAxis(b.pivot,b.foot)});
  return{...o,mesh:m};
 });
}
