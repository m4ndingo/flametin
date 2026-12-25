/** Procedural mechanical-watch structural components. Y is movement axis.
 * All holes, chamfers, screw slots and turned shoulders are actual closed
 * indexed geometry, not dark decals or imported meshes. Geometry remains
 * independent of the illumination/material backend. Dimensions arbitrary
 * consistent movement units; this is a visual assembly, not a CAD fit claim.
 */
import {mesh} from './geometry.js';
const TAU=Math.PI*2,EPS=1e-8;
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const len=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const key2=p=>p.map(x=>Math.round(x*1e7)).join(':');
const quant=p=>p.map(x=>Math.round(x*1e7)/1e7);
const area2=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const circle=(r,n,c=[0,0])=>Array.from({length:n},(_,i)=>[c[0]+r*Math.cos(TAU*i/n),c[1]+r*Math.sin(TAU*i/n)]);
const mat=(color,roughness,metallic,grain,kind='steel')=>Object.freeze({color,roughness,metallic,grain,kind});
export const WATCH_HOUSING_MATERIALS=Object.freeze({case:mat([.60,.63,.66],.31,.82,.22),base:mat([.46,.45,.43],.64,.52,.33),bridge:mat([.66,.65,.60],.42,.70,.24),column:mat([.43,.44,.44],.49,.65,.22),screw:mat([.23,.27,.32],.35,.76,.19)});
// Vertex welding used for actual watertight topology, including neighbouring
// planar cells. Geometric face normals derive from the indexed mesh.
function builder(){const p=[],indices=[],ids=new Map();const v=(x,y,z)=>{let k=[x,y,z].map(n=>Math.round(n*1e7)).join(':'),a=ids.get(k);if(a===undefined){a=p.length/3;ids.set(k,a);p.push(x,y,z);}return a;};const tri=(a,b,c)=>{if(a===b||b===c||a===c)return;indices.push(a,b,c);};const quad=(a,b,c,d)=>{tri(a,b,c);tri(a,c,d);};return{v,tri,quad,finish:()=>mesh(p,indices)};}
function polygonArea(poly){return poly.reduce((a,p,i)=>{const q=poly[(i+1)%poly.length];return a+p[0]*q[1]-p[1]*q[0];},0)/2;}
function clip(poly,A,B,C){const out=[];for(let i=0;i<poly.length;i++){const p=poly[i],q=poly[(i+1)%poly.length],d=A*p[0]+B*p[1]-C,e=A*q[0]+B*q[1]-C,dp=d<=EPS,dq=e<=EPS;if(dp)out.push(p);if(dp!==dq)out.push(mix(p,q,d/(d-e)));}return out;}
function clean(poly){let out=[];for(const p of poly.map(quant)){if(!out.length||len(p,out.at(-1))>EPS)out.push(p);}if(out.length>1&&len(out[0],out.at(-1))<=EPS)out.pop();return out;}
/** Perforated plate from deterministic Voronoi cells around bore centers.
 * Each hole has its own annular top/bottom surface, joined at shared
 * partition edges; boundary faces are emitted exactly once. The input
 * outline must be CCW and each resulting cell star-shaped about its bore.
 * No triangulation library, no subtractive raster trick. Optional per-bore
 * top/bottom chamfer and eroded perimeter side band are real geometry.
 */
export function perforatedMechanicalPlate({outline,bores,y0=0,y1=.2,bevel=.02,spacing=.09,outerInset=null}={}){
 if(!Array.isArray(outline)||outline.length<3||polygonArea(outline)<=0||!Array.isArray(bores)||!bores.length||!(y1>y0)||!(bevel>=0&&bevel<(y1-y0)/2)||!(spacing>0))throw Error('invalid perforated plate');
 const cells=bores.map((b,i)=>{if(!b.center?.every(Number.isFinite)||b.center.length!==2||!(b.radius>0))throw Error('invalid bore');let poly=outline;for(let j=0;j<bores.length;j++)if(j!==i){const c=bores[j].center,d=b.center,A=c[0]-d[0],B=c[1]-d[1],C=(c[0]*c[0]+c[1]*c[1]-d[0]*d[0]-d[1]*d[1])/2;poly=clip(poly,A,B,C);}poly=clean(poly);if(poly.length<3)throw Error('empty drill cell');return poly;});
 // In the degenerate case that a neighbouring cell has an extra collinear
 // vertex, insert the same split in both sides. Uniform edge subdivision is
 // then based solely on canonical endpoint geometry, not the cell center.
 const unique=[];
 for(const cell of cells)for(let k=0;k<cell.length;k++){const p=cell[k],same=unique.find(q=>len(p,q)<5e-7);if(same)cell[k]=same;else unique.push(p);}
 const contours=cells.map(poly=>{let out=[];for(let k=0;k<poly.length;k++){const a=poly[k],b=poly[(k+1)%poly.length],d=[b[0]-a[0],b[1]-a[1]],l2=d[0]**2+d[1]**2,split=[{t:0,p:a},{t:1,p:b}];for(const q of unique){const t=((q[0]-a[0])*d[0]+(q[1]-a[1])*d[1])/l2;if(t>1e-6&&t<1-1e-6&&Math.abs(area2(a,b,q))/Math.sqrt(l2)<3e-7)split.push({t,p:q});}split.sort((x,y)=>x.t-y.t);for(let j=0;j<split.length-1;j++){const u=split[j].p,v=split[j+1].p,n=Math.max(1,Math.ceil(Math.round(len(u,v)*1e6)/1e6/spacing));const reverse=key2(u)>key2(v),first=reverse?v:u,last=reverse?u:v;
 for(let l=0;l<n;l++)out.push(quant(mix(first,last,(reverse?n-l:l)/n)));}}return clean(out);});
 const edges=new Map(),edgeKey=(a,b)=>[key2(a),key2(b)].sort().join('|');
 for(const c of contours)for(let i=0;i<c.length;i++){const a=c[i],b=c[(i+1)%c.length],k=edgeKey(a,b),old=edges.get(k);if(old)old.count++;else edges.set(k,{a,b,count:1});}
 const boundary=[...edges.values()].filter(e=>e.count===1),outerKeys=new Set(boundary.flatMap(e=>[key2(e.a),key2(e.b)]));
 if([...edges.values()].some(e=>e.count>2))throw Error('overlapping drill cells');
 const B=builder(),vAt=(p,y)=>B.v(p[0],y,p[1]),inset=p=>bevel&&outerInset&&outerKeys.has(key2(p))?outerInset(p,bevel):p;
 for(let t=0;t<contours.length;t++){
  const c=contours[t],s=bores[t],center=s.center,r=s.radius,bb=Math.min(bevel,r*.20),N=c.length;
  // The cut circle is sampled at the ray angle of each outer vertex.
  const ring=(radius)=>c.map(p=>{const d=len(p,center);if(d<=r+bb+1e-4)throw Error('bore too near cell edge');return[center[0]+(p[0]-center[0])*radius/d,center[1]+(p[1]-center[1])*radius/d];});
  const outerT=c.map(p=>vAt(inset(p),y1)),outerB=c.map(p=>vAt(inset(p),y0)),innerT=ring(r+bb).map(p=>vAt(p,y1)),innerB=ring(r+bb).map(p=>vAt(p,y0)),boreT=ring(r).map(p=>vAt(p,y1-bb)),boreB=ring(r).map(p=>vAt(p,y0+bb));
  for(let i=0;i<N;i++){const j=(i+1)%N;B.quad(outerT[i],innerT[i],innerT[j],outerT[j]);B.quad(outerB[i],outerB[j],innerB[j],innerB[i]);if(bb)B.quad(innerT[i],boreT[i],boreT[j],innerT[j]);B.quad(boreT[i],boreB[i],boreB[j],boreT[j]);if(bb)B.quad(boreB[i],innerB[i],innerB[j],boreB[j]);}
 }
 for(const {a,b} of boundary){const ax=inset(a),bx=inset(b);if(bevel&&outerInset){B.quad(vAt(ax,y0),vAt(a,y0+bevel),vAt(b,y0+bevel),vAt(bx,y0));B.quad(vAt(a,y0+bevel),vAt(a,y1-bevel),vAt(b,y1-bevel),vAt(b,y0+bevel));B.quad(vAt(a,y1-bevel),vAt(ax,y1),vAt(bx,y1),vAt(b,y1-bevel));}else B.quad(vAt(a,y0),vAt(a,y1),vAt(b,y1),vAt(b,y0));}
 return B.finish();
}
/** Closed, genuinely revolved annular (or solid capped) profile. Order
 * radius/Y cross section counter-clockwise; first point automatically joined. */
export function turnedMechanicalProfile(profile,segments=72){
 if(!Array.isArray(profile)||profile.length<3||!Number.isInteger(segments)||segments<12||profile.some(p=>p.length!==2||p[0]<0||!p.every(Number.isFinite)))throw Error('invalid turned profile');
 const B=builder(),rings=profile.map(([r,y])=>Array.from({length:segments},(_,i)=>B.v(r*Math.cos(TAU*i/segments),y,r*Math.sin(TAU*i/segments))));
 for(let k=0;k<rings.length;k++){const a=rings[k],b=rings[(k+1)%rings.length];for(let i=0;i<segments;i++){const j=(i+1)%segments;B.quad(a[i],b[i],b[j],a[j]);}}
 return B.finish();
}
/** True slotted cheesehead screw with open sides of recess, vertical cut
 * walls and a depressed floor. The two remaining head lobes are lofted to
 * a narrower top radius to form a physical chamfer. Closed shank joins the
 * underside of the head, not an overlapping black slot decal. Y=0 underside. */
export function slottedMechanicalScrew({headRadius=.22,headHeight=.115,shaftRadius=.091,shaftLength=.22,slotWidth=.082,slotDepth=.060,chamfer=.016,segments=64,angle=0}={}){
 const r=headRadius,h=headHeight,s=slotWidth/2,f=h-slotDepth;
 if(![r,h,shaftRadius,shaftLength,s,slotDepth,chamfer,angle].every(Number.isFinite)||!(r>shaftRadius&&shaftRadius>0&&shaftLength>0&&f>0&&s>0&&r-chamfer>s&&chamfer>=0&&chamfer<=slotDepth&&chamfer<(r-shaftRadius))||!Number.isInteger(segments)||segments<20)throw Error('invalid screw');
 const B=builder(),C=Math.cos(angle),S=Math.sin(angle),vAt=(p,y)=>B.v(C*p[0]+S*p[1],y,-S*p[0]+C*p[1]),arc=(radius,a,b,n)=>Array.from({length:n+1},(_,i)=>{const t=a+(b-a)*i/n;return[radius*Math.cos(t),radius*Math.sin(t)];});
 const t=Math.asin(s/r),ta=Math.asin(s/(r-chamfer)),n=Math.max(8,Math.round(segments*(Math.PI-2*t)/TAU)),m=Math.max(3,Math.round(segments*2*t/TAU));
 const arcs=[arc(r,t,Math.PI-t,n),arc(r,Math.PI-t,Math.PI+t,m),arc(r,Math.PI+t,TAU-t,n),arc(r,TAU-t,TAU+t,m)],full=arcs.flatMap(a=>a.slice(0,-1)),bottom=full.map(p=>vAt(p.map(x=>x*shaftRadius*.92/r),-shaftLength)),shaft=full.map(p=>vAt(p.map(x=>x*shaftRadius/r),-shaftLength+.025)),neck=full.map(p=>vAt(p.map(x=>x*shaftRadius/r),0)),head=full.map(p=>vAt(p,0)),floor=full.map(p=>vAt(p,f));
 const bottomPole=B.v(0,-shaftLength,0);for(let i=0;i<full.length;i++){const j=(i+1)%full.length;B.tri(bottomPole,bottom[i],bottom[j]);B.quad(bottom[i],shaft[i],shaft[j],bottom[j]);B.quad(shaft[i],neck[i],neck[j],shaft[j]);B.quad(neck[i],head[i],head[j],neck[j]);B.quad(head[i],floor[i],floor[j],head[j]);}
 // Central slot floor includes the arcs on the left/right of the recess.
 const strip=[...arcs[1],...arcs[3]],pole=B.v(0,f,0),F=strip.map(p=>vAt(p,f));for(let i=0;i<F.length;i++)B.tri(pole,F[(i+1)%F.length],F[i]);
 // Each top lobe remains a solid crescent with one machined straight slot wall.
 for(const [index,A,Z] of [[0,ta,Math.PI-ta],[2,Math.PI+ta,TAU-ta]]){const old=arcs[index],top=arc(r-chamfer,A,Z,n),lo=old.map(p=>vAt(p,f)),mid=old.map(p=>vAt(p,h-chamfer)),hi=top.map(p=>vAt(p,h));const c=top.reduce((a,p)=>[a[0]+p[0]/top.length,a[1]+p[1]/top.length],[0,0]),p0=vAt(c,h);for(let i=0;i<top.length;i++){const j=(i+1)%top.length;B.quad(lo[i],mid[i],mid[j],lo[j]);if(chamfer)B.quad(mid[i],hi[i],hi[j],mid[j]);B.tri(p0,hi[j],hi[i]);}}
 return B.finish();
}
function bridgeOutline(a,b,rA,rB,refined){const L=len(a,b),u=[(b[0]-a[0])/L,(b[1]-a[1])/L],v=[-u[1],u[0]],world=p=>[a[0]+p[0]*u[0]+p[1]*v[0],a[1]+p[0]*u[1]+p[1]*v[1]],n=refined?24:12,edgeN=refined?32:8,local=[];for(let i=0;i<=n;i++){const t=Math.PI*.5+Math.PI*i/n;local.push([rA*Math.cos(t),rA*Math.sin(t)]);}const width=t=>{const linear=rA+(rB-rA)*t;return linear-(refined?.115:.035)*Math.sin(Math.PI*t)**2;};for(let k=1;k<edgeN;k++){let t=k/edgeN;local.push([L*t,-width(t)]);}for(let i=0;i<=n;i++){const t=-Math.PI*.5+Math.PI*i/n;local.push([L+rB*Math.cos(t),rB*Math.sin(t)]);}for(let k=edgeN-1;k>=1;k--){let t=k/edgeN;local.push([L*t,width(t)]);}return local.map(world);}
const radialInset=(p,b)=>{const d=Math.hypot(...p);return p.map(n=>n*(d-b)/d);};
function bridgeInset(a,b){const dx=b[0]-a[0],dz=b[1]-a[1],l2=dx*dx+dz*dz;return(p,e)=>{const q=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/l2)),c=[a[0]+q*dx,a[1]+q*dz],d=len(p,c);return mix(p,c,e/d);};}
export const WATCH_BRIDGES=Object.freeze([{name:'main-wheel',pivot:[-1.6,.15],foot:[-3.15,-.4],pivotOuter:.43,footOuter:.34},{name:'train-wheel',pivot:[.245,.15],foot:[.5,-2.5],pivotOuter:.40,footOuter:.33},{name:'escape-wheel',pivot:[1.955,.15],foot:[3.3,-.4],pivotOuter:.38,footOuter:.32}]);
export const WATCH_PLATE_FASTENERS=Object.freeze([[-2.92,-2.52],[2.83,-2.45],[3.10,2.38],[-3.63,1.10],[.10,-3.85],[.10,3.83]]);
/** Standard movement layout, configurable position, yaw and uniform scale.
 * Component IDs are stable across neutral/revised profiles. Housing is only
 * structural; gears, pivots, jewel seats and balance are separate assemblies. */
export function createWatchHousing({revision='baseline',position=[0,0,0],yaw=0,scale=1}={}){
 if(!['baseline','refined'].includes(revision)||!position?.every(Number.isFinite)||position.length!==3||!Number.isFinite(yaw)||!(Number.isFinite(scale)&&scale>0))throw Error('invalid housing options');
 const refined=revision==='refined',M=WATCH_HOUSING_MATERIALS,objects=[],C=Math.cos(yaw),S=Math.sin(yaw),at=p=>[position[0]+scale*(C*p[0]+S*p[2]),position[1]+scale*p[1],position[2]+scale*(-S*p[0]+C*p[2])];
 function add(group,name,m,material,p=[0,0,0]){objects.push({id:`horologium-${group}-${name}`,groupId:`horologium-${group}`,category:group,part:name,mesh:m,material,position:at(p),rotation:[0,yaw,0],scale:[scale,scale,scale]});}
 const caseProfile=refined?[[4.18,-.52],[4.48,-.52],[4.55,-.49],[4.61,-.43],[4.64,-.34],[4.64,-.20],[4.625,-.18],[4.625,-.16],[4.64,-.14],[4.64,.14],[4.62,.18],[4.62,.21],[4.60,.22],[4.57,.31],[4.52,.38],[4.31,.38],[4.24,.32],[4.23,.25],[4.37,.15],[4.37,-.34],[4.18,-.34]]:[[4.18,-.52],[4.5,-.52],[4.64,-.38],[4.64,.24],[4.52,.38],[4.31,.38],[4.23,.25],[4.37,.15],[4.37,-.34],[4.18,-.34]];
 add('case','annular-bezel',turnedMechanicalProfile(caseProfile,refined?144:72),M.case);
 const bores=[...WATCH_BRIDGES.map(b=>({center:b.pivot,radius:.10})),{center:[-.5,2.4],radius:.10},...WATCH_PLATE_FASTENERS.map(center=>({center,radius:.105}))];
 add('base','drilled-mainplate',perforatedMechanicalPlate({outline:circle(4.35,refined?120:64),bores,y0:-.34,y1:.15,bevel:refined?.027:0,spacing:refined?.075:.16,outerInset:radialInset}),M.base);
 const screw=(small=false,angle=0)=>slottedMechanicalScrew({headRadius:small?.17:.225,headHeight:small?.09:.115,shaftRadius:.091,shaftLength:small?.23:.25,slotWidth:small?.068:.082,slotDepth:small?.047:.06,chamfer:refined?(small?.012:.017):0,segments:refined?72:32,angle});
 for(let i=0;i<WATCH_PLATE_FASTENERS.length;i++){const [x,z]=WATCH_PLATE_FASTENERS[i];add('base-fasteners',`screw-${i+1}`,screw(true,.31+i*.73),M.screw,[x,.15,z]);}
 for(let i=0;i<WATCH_BRIDGES.length;i++){
  const {name,pivot,foot,pivotOuter,footOuter}=WATCH_BRIDGES[i],group='bridge-'+name;
  // Foot is a hollow vertical turned column; screw bore reaches its lower
  // anchor. Upper face exactly touches bridge underside at y=1.05.
  const column=refined?[[.108,.15],[.25,.15],[.29,.19],[.29,.27],[.23,.30],[.21,.34],[.21,.91],[.24,.94],[.27,1.00],[.27,1.05],[.108,1.05]]:[[.108,.15],[.25,.15],[.25,1.05],[.108,1.05]];
  add(group,'support-column',turnedMechanicalProfile(column,refined?64:32),M.column,[foot[0],0,foot[1]]);
  add(group,'perforated-bridge',perforatedMechanicalPlate({outline:bridgeOutline(pivot,foot,pivotOuter,footOuter,refined),bores:[{center:pivot,radius:.20},{center:foot,radius:.108}],y0:1.05,y1:1.28,bevel:refined?.025:0,spacing:refined?.05:.12,outerInset:bridgeInset(pivot,foot)}),M.bridge);
  add(group,'slotted-screw',screw(false,.6+i*.8),M.screw,[foot[0],1.28,foot[1]]);
 }
 return objects;
}
