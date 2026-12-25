/** Procedural machined plate with additive-free blind pockets and through bores.
 * Y is the plate normal. A weighted Voronoi partition separates features;
 * radial profile rings are welded to the partition, not placed over a plane.
 * Blind cavities have actual floors and sidewalls. Supports remain flat.
 * Convex CCW outline, each site must stay inside its own cell. No CAD claim.
 */
import {mesh} from './geometry.js';
import {WATCH_BRIDGES,WATCH_PLATE_FASTENERS} from './watch-housing.js';
import {reductionLayout} from './watch-reduction.js';
const TAU=Math.PI*2, EPS=1e-8;
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const len=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const key2=p=>p.map(x=>Math.round(x*1e7)).join(':');
const quant=p=>p.map(x=>Math.round(x*1e7)/1e7);
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const area=poly=>poly.reduce((a,p,i)=>{const q=poly[(i+1)%poly.length];return a+p[0]*q[1]-p[1]*q[0];},0)/2;
const circle=(r,n)=>Array.from({length:n},(_,i)=>[r*Math.cos(TAU*i/n),r*Math.sin(TAU*i/n)]);
const radialInset=(p,b)=>{const d=Math.hypot(...p);return p.map(n=>n*(d-b)/d);};
const radialExpand=(p,b)=>{const d=Math.hypot(...p);return p.map(n=>n*(d+b)/d);};
function builder(){const p=[],indices=[],ids=new Map();const v=(x,y,z)=>{let k=[x,y,z].map(n=>Math.round(n*1e7)).join(':'),a=ids.get(k);if(a===undefined){a=p.length/3;ids.set(k,a);p.push(x,y,z);}return a;};const tri=(a,b,c)=>{if(a!==b&&b!==c&&c!==a)indices.push(a,b,c);};const quad=(a,b,c,d)=>{tri(a,b,c);tri(a,c,d);};return{v,tri,quad,finish:()=>mesh(p,indices)};}
function clip(poly,A,B,C){const out=[];for(let i=0;i<poly.length;i++){const p=poly[i],q=poly[(i+1)%poly.length],d=A*p[0]+B*p[1]-C,e=A*q[0]+B*q[1]-C,dp=d<=EPS,dq=e<=EPS;if(dp)out.push(p);if(dp!==dq)out.push(mix(p,q,d/(d-e)));}return out;}
function clean(poly){let out=[];for(const p of poly.map(quant)){if(!out.length||len(p,out.at(-1))>EPS)out.push(p);}if(out.length>1&&len(out[0],out.at(-1))<=EPS)out.pop();return out;}
// Convex power cells. Canonical edge splits ensure exact watertight welding
// even if a neighbour has extra collinear vertices at a triple intersection.
function cellsFor(outline,features,spacing){
 const cells=features.map((b,i)=>{let poly=outline;for(let j=0;j<features.length;j++)if(j!==i){const c=features[j],d=b.center,p=c.center,A=p[0]-d[0],B=p[1]-d[1],C=(p[0]**2+p[1]**2-d[0]**2-d[1]**2+(b.weight??0)-(c.weight??0))/2;poly=clip(poly,A,B,C);}poly=clean(poly);if(poly.length<3||poly.some((p,k)=>cross(p,poly[(k+1)%poly.length],b.center)<-1e-7))throw Error('feature not within own cell: '+b.id);return poly;});
 const unique=[];for(const cell of cells)for(let k=0;k<cell.length;k++){const p=cell[k],same=unique.find(q=>len(p,q)<5e-7);if(same)cell[k]=same;else unique.push(p);}
 return cells.map(poly=>{let out=[];for(let k=0;k<poly.length;k++){const a=poly[k],b=poly[(k+1)%poly.length],d=[b[0]-a[0],b[1]-a[1]],l2=d[0]**2+d[1]**2,split=[{t:0,p:a},{t:1,p:b}];for(const q of unique){const t=((q[0]-a[0])*d[0]+(q[1]-a[1])*d[1])/l2;if(t>1e-6&&t<1-1e-6&&Math.abs(cross(a,b,q))/Math.sqrt(l2)<3e-7)split.push({t,p:q});}split.sort((x,y)=>x.t-y.t);for(let j=0;j<split.length-1;j++){const u=split[j].p,v=split[j+1].p,n=Math.max(1,Math.ceil(Math.round(len(u,v)*1e6)/1e6/spacing)),reverse=key2(u)>key2(v),first=reverse?v:u,last=reverse?u:v;for(let l=0;l<n;l++)out.push(quant(mix(first,last,(reverse?n-l:l)/n)));}}return clean(out);});
}
function radialShape(spec,theta){const [rx,rz]=Array.isArray(spec.radius)?spec.radius:[spec.radius,spec.radius],a=theta-(spec.angle??0),p=spec.power??2;return 1/(Math.abs(Math.cos(a)/rx)**p+Math.abs(Math.sin(a)/rz)**p)**(1/p);}
/** Cut a plate from per-feature profiles. A feature can be solid ({center}),
 * through ({bore}), blind pocket ({pocket:{radius,depth[,angle,power]}}), or
 * annular recess ({bore,pocket:{radius,depth,innerRadius}}). Radius may be
 * circular or anisotropic [rx,rz]. Max fitted scale is returned for audit.
 * Features and offsets are geometry, not material parameters. */
export function machinedMechanicalBed({outline,features,y0=-.34,y1=.15,bevel=.027,spacing=.055,outerInset=null,outerExpand=null}={}){
 if(!Array.isArray(outline)||outline.length<3||area(outline)<=0||outline.some((p,i)=>!p.every(Number.isFinite)||cross(p,outline[(i+1)%outline.length],outline[(i+2)%outline.length])<-1e-8)||!Array.isArray(features)||!features.length||!Number.isFinite(y0)||!(y1>y0)||!(bevel>=0&&bevel<(y1-y0)/2)||!(spacing>0))throw Error('invalid bed');
 if(Boolean(outerInset)!==Boolean(outerExpand)||outerInset&&typeof outerInset!=='function'||outerExpand&&typeof outerExpand!=='function')throw Error('paired outer bevel maps required');
 const ids=new Set();for(const f of features){if(!f.id||ids.has(f.id)||f.center?.length!==2||!f.center.every(Number.isFinite)||!Number.isFinite(f.weight??0)||f.bore!==undefined&&!(f.bore>0))throw Error('invalid bed feature');ids.add(f.id);const s=f.pocket;if(s){const r=Array.isArray(s.radius)?s.radius:[s.radius,s.radius];if(r.length!==2||!r.every(x=>Number.isFinite(x)&&x>0)||!(s.depth>0&&s.depth<y1-y0-.04)||!(Number.isFinite(s.angle??0))||!(s.bevel===undefined||Number.isFinite(s.bevel)&&s.bevel>0)||!(s.power===undefined||s.power>=2&&s.power<=8)||f.bore!==undefined&&!(s.innerRadius>f.bore+.07)||f.bore===undefined&&s.innerRadius!==undefined)throw Error('invalid pocket: '+f.id);if(s.counterbore){const q=s.counterbore;if(f.bore!==undefined||!(q.radius>0)||!(q.depth>s.depth&&q.depth<y1-y0-.04)||!(q.bevel>0&&q.bevel<(q.depth-s.depth)/2))throw Error('invalid stepped pocket: '+f.id);}}}
 // Construct the exact cap partition first, rather than shifting only the
 // boundary vertices afterwards (which can fold a planar triangle). The
 // matching outward map builds the wider mid-height perimeter separately.
 const outerBevel=Boolean(bevel&&outerInset&&outerExpand),capOutline=outerBevel?outline.map(p=>outerInset(p,bevel)):outline;
 if(capOutline.some((p,i)=>!p.every(Number.isFinite)||cross(p,capOutline[(i+1)%capOutline.length],capOutline[(i+2)%capOutline.length])<-1e-8)||area(capOutline)<=0)throw Error('invalid inset outline');
 const contours=cellsFor(capOutline,features,spacing),edges=new Map(),edgeKey=(a,b)=>[key2(a),key2(b)].sort().join('|');
 for(const c of contours)for(let i=0;i<c.length;i++){const a=c[i],b=c[(i+1)%c.length],k=edgeKey(a,b),old=edges.get(k);if(old)old.count++;else edges.set(k,{a,b,count:1});}
 const boundary=[...edges.values()].filter(e=>e.count===1);if([...edges.values()].some(e=>e.count>2))throw Error('overlapping mill cells');
 const B=builder(),vAt=(p,y)=>B.v(p[0],y,p[1]),audit=[];
 for(let t=0;t<contours.length;t++){
  const c=contours[t],s=features[t],center=s.center,N=c.length,r=s.bore,angles=c.map(p=>Math.atan2(p[1]-center[1],p[0]-center[0])),d=c.map(p=>len(p,center));
  const ring=(radius,y)=>angles.map((a,i)=>{let r=typeof radius==='number'?radius:radius(i,a);if(!(r>1e-6&&r<d[i]-.0001))throw Error(`ring outside feature cell ${s.id}: ${r} of ${d[i]}`);return vAt([center[0]+r*Math.cos(a),center[1]+r*Math.sin(a)],y);});
  const outerT=c.map(p=>vAt(p,y1)),outerB=c.map(p=>vAt(p,y0));let top=outerT,bottom=outerB;
  // CCW in XZ; face winding points +Y on top and -Y on bottom.
  const connectTop=b=>{for(let i=0;i<N;i++){const j=(i+1)%N;B.quad(top[i],b[i],b[j],top[j]);}top=b;};
  const connectBottom=b=>{for(let i=0;i<N;i++){const j=(i+1)%N;B.quad(bottom[i],bottom[j],b[j],b[i]);}bottom=b;};
  const closeTop=y=>{const p=vAt(center,y);for(let i=0;i<N;i++)B.tri(top[i],p,top[(i+1)%N]);};
  const closeBottom=y=>{const p=vAt(center,y);for(let i=0;i<N;i++)B.tri(bottom[i],bottom[(i+1)%N],p);};
  if(s.pocket){const p=s.pocket,bb=Math.min(p.bevel??.05,p.depth*.26),margin=bb*2+.055,raw=angles.map(a=>radialShape(p,a));
   // Fit the whole smooth profile uniformly, never individually clamp rays
   // and create angular kinks. Reserve margin for outer planar land/bevel.
   const maxScale=Math.min(1,...raw.map((rr,i)=>(d[i]-margin)/rr)),rad=(offset=0)=>(i)=>raw[i]*maxScale+offset;
   if(!(maxScale>.36)||Math.min(...raw)*maxScale<(p.innerRadius??0)+Math.max(bb*3+.07,bb*3.6+.02)||r&&!(p.innerRadius-bb>r+Math.min(bevel,r*.20)*1.8))throw Error('pocket too near cell boundary: '+s.id);
   const floor=y1-p.depth;
   connectTop(ring(rad(bb*1.7),y1));connectTop(ring(rad(bb),y1));connectTop(ring(rad(),y1-bb));connectTop(ring(rad(),floor+bb));connectTop(ring(rad(-bb),floor));
   // Support-ring buffers keep the actual flat surfaces planar, confining
   // averaged vertex normals to the narrow bevel rather than a whole floor.
   connectTop(ring(rad(-bb*1.8),floor));
   if(r){const ir=p.innerRadius;connectTop(ring(ir+bb*1.8,floor));connectTop(ring(ir+bb,floor));connectTop(ring(ir,floor+bb));connectTop(ring(ir,y1-bb));connectTop(ring(ir-bb,y1));}
   else if(p.counterbore){const q=p.counterbore,qFloor=y1-q.depth,cB=q.bevel;
    if(q.radius+cB*1.7>=Math.min(...raw)*maxScale-bb*1.8||q.radius-cB*1.8<=.01)throw Error('counterbore too near outer wall: '+s.id);
    connectTop(ring(q.radius+cB*1.7,floor));connectTop(ring(q.radius+cB,floor));connectTop(ring(q.radius,floor-cB));connectTop(ring(q.radius,qFloor+cB));connectTop(ring(q.radius-cB,qFloor));connectTop(ring(q.radius-cB*1.8,qFloor));connectTop(ring(q.radius*.35,qFloor));closeTop(qFloor);
   }
   else{connectTop(ring((i)=>raw[i]*maxScale*.40,floor));closeTop(floor);}
   audit.push({id:s.id,center:[...center],kind:r?'annular':p.counterbore?'stepped':'blind',maxScale,minimumRadius:Math.min(...raw)*maxScale,maximumRadius:Math.max(...raw)*maxScale,floor,innerRadius:p.innerRadius??null,...(p.counterbore?{counterboreFloor:y1-p.counterbore.depth,counterboreRadius:p.counterbore.radius}:{} )});
  }
  if(r){const bb=Math.min(bevel,r*.20);connectTop(ring(r+bb*1.8,y1));if(bb){connectTop(ring(r+bb,y1));connectTop(ring(r,y1-bb));connectTop(ring(r,y0+bb));}else connectTop(ring(r,y0));
   const bridge=bb?ring(r+bb,y0):top;if(bb)connectTop(bridge);connectBottom(bridge);if(!s.pocket)audit.push({id:s.id,center:[...center],kind:'through',radius:r});
  }else{if(!s.pocket)closeTop(y1);closeBottom(y0);}
 }
 for(const {a,b} of boundary){if(outerBevel){const ax=outerExpand(a,bevel),bx=outerExpand(b,bevel);B.quad(vAt(a,y0),vAt(ax,y0+bevel),vAt(bx,y0+bevel),vAt(b,y0));B.quad(vAt(ax,y0+bevel),vAt(ax,y1-bevel),vAt(bx,y1-bevel),vAt(bx,y0+bevel));B.quad(vAt(ax,y1-bevel),vAt(a,y1),vAt(b,y1),vAt(bx,y1-bevel));}else B.quad(vAt(a,y0),vAt(a,y1),vAt(b,y1),vAt(b,y0));}
 const result=B.finish();return {mesh:result,features:audit};
}
const support=(id,center,footRadius,weight=-.18)=>({id,center,footRadius,weight});
const through=(id,center,bore,weight=-.11)=>({id,center,bore,weight});
const annular=(id,center,bore,radius,innerRadius,depth,weight=.10)=>({id,center,bore,weight,pocket:{radius,innerRadius,depth,bevel:.034}});
const blind=(id,center,radius,angle,depth,power=3.3,weight=.02)=>({id,center,weight,pocket:{radius,angle,depth,power,bevel:.046}});
export const WATCH_BED_FEATURES=Object.freeze([
 annular('main-wheel-boss',WATCH_BRIDGES[0].pivot,.10,.80,.24,.25,.13),
 annular('train-wheel-boss',WATCH_BRIDGES[1].pivot,.10,.78,.23,.22,.11),
 annular('escape-wheel-boss',WATCH_BRIDGES[2].pivot,.10,.69,.22,.19,.09),
 annular('balance-boss',[-.5,2.4],.10,[.93,.98],.29,.29,.12),
 ...WATCH_PLATE_FASTENERS.map((center,i)=>through(`fastener-${i+1}`,center,.105)),
 ...WATCH_BRIDGES.map(b=>support(`${b.name}-foot`,b.foot,.29)),
 support('balance-cock-foot',[-2.03,2.4],.16),
 support('reduction-collar',reductionLayout().other,.10,-.18),
 blind('right-long-pocket',[1.77,2.13],[.71,.98],-.20,.28,3.8,.11),
 blind('edge-relief',[3.24,.98],[.45,.75],-.37,.21,3.2,.03),
 blind('left-lower-pocket',[-2.76,2.47],[.48,.57],.20,.18,2.8,-.04),
]);
/** Extra machining features outside gear contours; opt-in independent revision.
 * The stepped pocket is blind, not a fictional working gear/fastener. */
export const WATCH_BED_EXTRA_FEATURES=Object.freeze([
 {id:'upper-left-stepped-pocket',center:[-2.27,-1.63],weight:.035,pocket:{radius:.42,depth:.11,bevel:.032,counterbore:{radius:.18,depth:.245,bevel:.024}}},
 blind('upper-train-clearance',[-.56,-1.83],[.53,.32],-.18,.16,2.7,.02)
]);
const cache=new Map();
export function createWatchBed({revision='milled'}={}){if(!['milled','expanded'].includes(revision))throw Error('invalid watch bed revision');if(!cache.has(revision)){const features=revision==='expanded'?[...WATCH_BED_FEATURES,...WATCH_BED_EXTRA_FEATURES]:WATCH_BED_FEATURES;cache.set(revision,machinedMechanicalBed({outline:circle(4.35,120),features,y0:-.34,y1:.15,bevel:.027,spacing:.055,outerInset:radialInset,outerExpand:radialExpand}));}return cache.get(revision);}

