/** Original procedural deciduous woodland silhouettes. Coordinates in metres.
 * The nearest forest boundary is position.z; trunks extend toward -Z.
 * All geometry is real swept tapered stems and attached leaf surfaces,
 * with no alpha cards, textures, imported assets or foliage spheres.
 */
import {mesh} from './geometry.js';
import {appendLeaf} from './organic-geometry.js';
import {add,sub,scale as mul,dot,cross,normalize as norm,clamp} from './math.js';
const TAU=Math.PI*2;
const rng=seed=>{let s=seed>>>0;return ()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);};
const validVec=v=>v?.length===3&&Array.from(v).every(Number.isFinite);
const check=(v,lo,hi,name)=>{if(!Number.isFinite(v)||v<lo||v>hi)throw new RangeError('Invalid woodland '+name);return v;};
const lerp=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t);
const material=(kind,color,roughness,grain)=>({kind,color,roughness,grain,metallic:0});
const palettes=[
 [material('bark',[.098,.080,.056],.92,.68),material('leaf',[.081,.132,.065],.94,.08),material('leaf',[.121,.177,.081],.92,.10)],
 [material('bark',[.128,.104,.074],.91,.73),material('leaf',[.092,.143,.062],.92,.11),material('leaf',[.16,.205,.083],.89,.09)],
 [material('bark',[.078,.075,.061],.95,.58),material('leaf',[.067,.109,.055],.93,.11),material('leaf',[.111,.147,.068],.91,.12)]
];
function batch(){return {p:[],i:[]};}
function meshObject(b,id,groupId,part,material,category='woodland',castShadow=false){
 if(!b.i.length)return null;
 return {id:id+':'+part,groupId,category,part,mesh:mesh(b.p,b.i),material,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow};
}
/** A tapered, slightly ribbed path with continuous tube normals. Tips are
 * actual taper to terminal points; lower open cut is hidden in the ground
 * or parent branch. All sides share vertices, so no sharp polygon seams.
 */
function tube(b,path,radii,sides,phase,rib=.05){
 const rows=[];
 let frame;
 for(let j=0;j<path.length;j++){
  const t=norm(sub(path[Math.min(j+1,path.length-1)],path[Math.max(0,j-1)]));
  frame=frame?norm(sub(frame,mul(t,dot(frame,t)))):[0,0,0];
  if(Math.hypot(...frame)<1e-8)frame=norm(cross(Math.abs(t[1])<.90?[0,1,0]:[1,0,0],t));
  const other=cross(t,frame),row=[];
  if(radii[j]===0){const ix=b.p.length/3;b.p.push(...path[j]);for(let k=0;k<sides;k++)row.push(ix);}
  else for(let k=0;k<sides;k++){const a=TAU*k/sides;const radius=radii[j]*(1+rib*Math.sin(a*3+phase)+.025*Math.cos(2*a+phase+j*.4));
   row.push(b.p.length/3);b.p.push(...add(path[j],mul(add(mul(frame,Math.cos(a)),mul(other,Math.sin(a))),radius)));}
  if(j>0){
   const prev=rows[j-1];for(let k=0;k<sides;k++){
    const q=(k+1)%sides,a=prev[k],c=prev[q],d=row[k],e=row[q];
    if(a!==c&&c!==e&&a!==e)b.i.push(a,c,e);
    if(a!==e&&e!==d&&a!==d)b.i.push(a,e,d);
   }
  }
  rows.push(row);
 }
}
const horizontal=a=>[Math.cos(a),0,Math.sin(a)];
function samplePath(path,t){
 const x=clamp(t,0,.9999999)*(path.length-1),k=Math.floor(x);
 return lerp(path[k],path[k+1],x-k);
}
/** Woodland only: forest floor may be supplied by an existing environment.
 * groundY(x,z) is absolute world Y of the root surface. No camera, sun,
 * or preexisting scene parameters are changed by the helper.
 */
export function createWoodlandBackdrop({id='woodland',position=[0,0,-1.3],width=16,depth=7,treeCount=18,seed=1,maxTriangles=26000,groundY=null,heightRange=[3.7,6.7],canopyDensity=.85,castShadow=false}={}){
 if(typeof id!=='string'||!id||!validVec(position)||!Number.isInteger(treeCount)||!Number.isInteger(seed)||!Number.isInteger(maxTriangles)||groundY!=null&&typeof groundY!=='function'||heightRange?.length!==2)throw new RangeError('Invalid woodland options');
 check(width,2,100,'width');check(depth,2,50,'depth');check(treeCount,1,80,'tree count');check(maxTriangles,800,40000,'budget');check(heightRange[0],1.2,12,'minimum height');check(heightRange[1],heightRange[0],14,'maximum height');check(canopyDensity,0,1,'density');
 const rand=rng(seed),out=[], budgetEach=Math.floor(maxTriangles/treeCount);
 if(budgetEach<110)throw new RangeError('Not enough triangles per tree');
 const rows=Math.max(2,Math.round(Math.sqrt(treeCount*depth/width)));const cols=Math.ceil(treeCount/rows);
 const edge=Math.min(width*.13,1.30),zMargin=Math.min(depth*.28,1.40),sites=[];
 for(let i=0;i<treeCount;i++){
   const row=i%rows,col=Math.floor(i/rows);
   const xr=(col+.20+.60*rand()+(row%2?.13:0))/cols;
   const zr=(row+.20+.60*rand())/rows;
   const x=position[0]+(xr-.5)*(width-2*edge);
   const z=position[2]-zMargin-zr*Math.max(.2,depth-zMargin);
   const y=groundY?groundY(x,z):position[1];
   if(!Number.isFinite(y))throw new Error('Invalid woodland ground sample');
   sites.push({root:[x,y-.025,z],cellRow:row});
 }
 for(let i=0;i<treeCount;i++){
   const {root,cellRow}=sites[i],r=rng((seed*163+i*7919+4807)|0),phase=r()*TAU;
   const h=heightRange[0]+(heightRange[1]-heightRange[0])*r(),radius=Math.min(.28,Math.max(.073,h*(.019+.013*r())));
   const trunk=batch(),branch=batch(),twig=batch(),leaves=[batch(),batch()];
   const lean=horizontal(r()*TAU);
   const trunkPath=[];
   for(let j=0;j<7;j++){
     const t=j/6,drift=h*.075*t*t;
     trunkPath.push(add(root,[lean[0]*drift+h*.023*Math.sin(t*5+phase)*t,t*h,lean[2]*drift+h*.018*Math.sin(t*8-phase)*t]));
   }
   const sides=budgetEach<350?6:9;
   tube(trunk,trunkPath,[radius*1.35,radius*.98,radius*.77,radius*.59,radius*.39,radius*.21,0],sides,phase,.087);
   let used=trunk.i.length/3;
   // A skeleton of slender spreading branches, arranged on different
   // levels; each twig carries actual attached leaves with a petiole.
   const branchCount=Math.max(2,Math.min(7,Math.floor((budgetEach-used)/170)));
   const branchTips=[];
   for(let j=0;j<branchCount;j++){
     const t=.32+.58*(j+.25*r())/branchCount;
     const origin=samplePath(trunkPath,t),angle=phase+j*2.39996323+(r()-.5)*.8,dir=horizontal(angle);
     const extent=h*(.13+.12*r())*(1-.41*t);
     // Keep the entire woodland behind the defined near boundary.
     const limZ=position[2]-.22;
     const point=(fraction,rise)=>{const a=add(origin,[dir[0]*extent*fraction,h*rise,dir[2]*extent*fraction]);a[2]=Math.min(a[2],limZ);return a;};
     const middle=point(.46,.018+.032*r()),end=point(1,.035+.07*r());
     const rr=radius*(.21+.18*r())*(1-.46*t);
     const cost=5*3; // two ring segments, last is a tip.
     if(used+cost>budgetEach)break;
     tube(branch,[origin,middle,end],[rr,rr*.56,0],5,phase+j,.03);used+=cost;
     branchTips.push({middle,end,dir,t,angle,extent,rr});
   }
   // The rays of each twig fan outward from its parent branch. A leaf base
   // lies on the actual twig centerline, not a random point in a fake crown.
   for(let bi=0;bi<branchTips.length;bi++){
     const br=branchTips[bi],twigCount=budgetEach>900?4:3;
     for(let q=0;q<twigCount;q++){
       const t=.37+.61*(q+.30*r())/twigCount;
       const origin=lerp(br.middle,br.end,t),az=br.angle+(q%2?1:-1)*(.48+r()*.70);
       const d=horizontal(az),length=br.extent*(.42+.26*r())+.08;
       const mid=add(origin,[d[0]*length*.54,length*(.10+.16*r()),d[2]*length*.54]);
       const end=add(origin,[d[0]*length,length*(.09+.30*r()),d[2]*length]);
       mid[2]=Math.min(mid[2],position[2]-.12);end[2]=Math.min(end[2],position[2]-.12);
       if(Math.hypot(...sub(mid,origin))<.015||Math.hypot(...sub(end,mid))<.015)continue;
       if(used+12>budgetEach)break;
       tube(twig,[origin,mid,end],[br.rr*.29,br.rr*.13,0],4,phase+bi+q,0);used+=12;
       // Distribute a fair share of the remaining budget across branches,
       // so high canopy isn't all concentrated on the first limb.
       let count=Math.floor(canopyDensity*(budgetEach-used)/(4*Math.max(1,(branchTips.length-bi)*twigCount-q)));
       count=Math.min(18,Math.max(0,count));
       for(let k=0;k<count;k++){
         if(used+4>budgetEach)break;
         const s=(k+.65)/(count+1),center=samplePath([origin,mid,end],s);
         const a=az+(k%2?1:-1)*(.65+.45*r()),len=.075+.060*r()+.02*(cellRow>0);
         const direction=norm([Math.cos(a),-.19+.39*r(),Math.sin(a)]);
         // Clip placement only by choosing a safe facing direction, not by
         // breaking leaf geometry; this keeps near boundary just behind wall.
         if(center[2]+direction[2]*len>position[2]-.025)direction[2]=-Math.abs(direction[2]);
         appendLeaf(leaves[(k+q+bi)%4===0?1:0],center,direction,len,len*(.32+.14*r()),{segments:2,up:[0,1,0],curve:.12,droop:.12,fold:.25,serration:.035,seed:(seed+i*71+bi*19+q*7+k)|0});
         used+=4;
       }
     }
   }
   const treeId=id+':tree-'+String(i).padStart(2,'0'), [bark,leaf,young]=palettes[i%palettes.length];
   const objs=[meshObject(trunk,treeId,treeId,'trunk',bark,'woodland',castShadow),meshObject(branch,treeId,treeId,'branches',bark,'woodland',castShadow),meshObject(twig,treeId,treeId,'twigs',bark,'woodland',castShadow),meshObject(leaves[0],treeId,treeId,'foliage-shaded',leaf,'woodland',castShadow),meshObject(leaves[1],treeId,treeId,'foliage-young',young,'woodland',castShadow)].filter(Boolean);
   out.push(...objs);
 }
 if(out.reduce((n,o)=>n+o.mesh.indices.length/3,0)>maxTriangles)throw new Error('Woodland budget exceeded');
 return out;
}
/** Real curled fallen broadleaf litter on soil. Separate from forest so a
 * scene author can isolate environment from floor-detail changes. */
export function createWoodlandLitter({id='woodland-litter',center=[0,0,0],extent=[5,2],seed=1,count=140,maxTriangles=1800,groundY=null,castShadow=true}={}){
 if(typeof id!=='string'||!validVec(center)||!Number.isInteger(seed)||!Number.isInteger(count)||!Number.isInteger(maxTriangles)||extent?.length!==2||groundY!=null&&typeof groundY!=='function')throw new RangeError('Invalid litter options');
 check(extent[0],.1,100,'litter width');check(extent[1],.1,100,'litter depth');check(count,0,1000,'litter count');check(maxTriangles,12,12000,'litter budget');
 const rand=rng(seed),b=[batch(),batch(),batch()], n=Math.min(count,Math.floor(maxTriangles/8));
 for(let i=0;i<n;i++){
   const x=center[0]+(rand()-.5)*extent[0],z=center[2]+(rand()-.5)*extent[1],y=groundY?groundY(x,z):center[1];
   if(!Number.isFinite(y))throw new Error('Invalid litter height');
   const a=rand()*TAU,len=.035+.060*rand();
   appendLeaf(b[i%3],[x,y+.0010,z],horizontal(a),len,len*(.20+.12*rand()),{segments:3,up:[0,1,0],curve:.10+.14*rand(),fold:.22+rand()*.16,droop:-.03,serration:.02,seed:(seed+i)|0});
 }
 const mats=[material('default',[.16,.102,.049],.79,.16),material('default',[.25,.148,.060],.73,.19),material('default',[.095,.071,.042],.68,.22)];
 return b.map((q,i)=>meshObject(q,id,id,'litter-'+i,mats[i],'ground-litter',castShadow)).filter(Boolean);
}
