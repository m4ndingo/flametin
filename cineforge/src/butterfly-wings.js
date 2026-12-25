/** Procedural four-wing butterfly membrane, pigmented cells, hierarchical
 * raised venation, and overlapping directional scale proxies. No imagery,
 * external models, or optical claims about transmission/iridescence.
 * Local axis: head toward -Z, thorax origin, +Y up, spread in radians.
 */
import {mesh} from './geometry.js';
const PI=Math.PI,TAU=2*PI;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>a+(b-a)*t;
const norm=v=>{let l=Math.hypot(...v);return l>1e-10?v.map(x=>x/l):[0,1,0];};
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const hash=(seed,j,k=0)=>{let n=(seed^Math.imul(j+1,0x9e3779b1)^Math.imul(k+7,0x85ebca77))|0;n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);return ((n^(n>>>16))>>>0)/4294967296;};
const deg=x=>x*PI/180;
const mul=(a,s)=>a.map(x=>x*s);
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const batch=()=>({p:[],i:[],n:[]});
function vertex(b,p,n){let i=b.p.length/3;b.p.push(...p);b.n.push(...n);return i;}
function triangle(b,a,c,d,flip){if(flip)b.i.push(a,d,c);else b.i.push(a,c,d);}
const controls={
 fore:[[-86,.36],[-74,.89],[-60,1.43],[-45,2.13],[-33,2.52],[-24,2.55],[-16,2.26],[-7,1.82],[4,1.25],[17,.70],[34,.28]],
 hind:[[-12,.28],[-4,.81],[8,1.42],[22,1.91],[34,1.97],[48,1.86],[60,1.63],[72,1.35],[84,.92],[96,.56],[110,.23]]
};
// Anatomy candidate: wider forewing shoulder and a trailing margin that
// overlaps the hindwing's extended costal edge; distinct rounded hindwing.
// Earlier revisions keep their original silhouettes byte-for-byte.
const anatomyControls={
 fore:[[-86,.36],[-74,.93],[-60,1.56],[-45,2.38],[-34,2.84],[-24,2.89],[-15,2.62],[-5,2.18],[8,1.72],[20,1.36],[33,1.02],[45,.61],[56,.27]],
 hind:[[-34,.27],[-23,.74],[-12,1.27],[1,1.71],[16,1.96],[33,1.98],[48,1.87],[61,1.66],[74,1.37],[86,.99],[98,.60],[110,.24]]
};
// The tapered profile has a narrow distal forewing apex with a straighter
// costa and sweeping trailing edge; the hindwing's posterior margin recedes,
// rather than forming an independent near-circular lobe. These radius curves
// remain star-shaped and share the same membrane/vein sampling algorithm.
const taperedControls={
 fore:[[-86,.36],[-74,.80],[-60,1.22],[-45,1.60],[-35,2.12],[-28,2.57],[-22,2.91],[-16,2.60],[-7,2.13],[4,1.79],[14,1.51],[24,1.23],[36,.90],[47,.57],[56,.27]],
 hind:[[-34,.27],[-23,.74],[-12,1.28],[1,1.69],[15,1.96],[26,2.03],[40,1.91],[48,1.80],[59,1.73],[67,1.56],[81,1.09],[96,.54],[110,.24]]
};
// Monotone cubic Hermite interpolation of polar radius. Exact positive radius
// at increasing angles keeps the wing's radial parameterization nonfolding.
function radiusAt(points,angle){
 let j=0;while(j<points.length-2&&angle>points[j+1][0])j++;
 const [a,y]=points[j],[b,z]=points[j+1],h=b-a,t=clamp((angle-a)/h,0,1);
 function slope(k){
  if(k===0)return (points[1][1]-points[0][1])/(points[1][0]-points[0][0]);
  if(k===points.length-1)return (points[k][1]-points[k-1][1])/(points[k][0]-points[k-1][0]);
  let a=(points[k][1]-points[k-1][1])/(points[k][0]-points[k-1][0]),b=(points[k+1][1]-points[k][1])/(points[k+1][0]-points[k][0]);
  return a*b<=0?0:2*a*b/(a+b);
 }
 const s=slope(j)*h,u=slope(j+1)*h;
 return (2*t*t*t-3*t*t+1)*y+(t*t*t-2*t*t+t)*s+(-2*t*t*t+3*t*t)*z+(t*t*t-t*t)*u;
}
// A monotone cell coordinate U wraps smoothly across all radial veins. Small
// nonlinear shift has zero endpoint displacement and never reverses ordering.
function warp(u,r,kind,tapered=false){
 // Smooth, ordered curved channels with stronger curvature in mid-span.
 // |du/dU - 1| is bounded < 0.6 throughout [0,1]².
 if(tapered)return u+.065*Math.sin(PI*u)*Math.sin(3.7*r+.7*(kind==='hind'?1:0)+2.1*u)*r
    +.025*Math.sin(TAU*u)*Math.sin(PI*r);
 return u+.040*Math.sin(PI*u)*Math.sin(5.1*r+.7*(kind==='hind'?1:0)+2.4*u)*r;}
function makeSurface(kind,side,spread,seed,revision,layer=0,pitch=0){
 const tapered=revision==='tapered',anatomy=revision==='anatomy'||tapered,refined=revision!=='baseline', cp=(tapered?taperedControls:anatomy?anatomyControls:controls)[kind], a=cp[0][0],b=cp.at(-1)[0];
 const phase=hash(seed,kind==='fore'?41:63)*TAU, asym=(side>0?1:-1)*.012*(refined?1:0);
 const angle=spread+asym;
 const root=[side*.23,anatomy?(layer>=0?.096:.056):.08+(kind==='hind'?.027:0),kind==='fore'?-.14:.13];
 const fn=(u,r,h=0)=>{
  u=clamp(u,0,1);r=clamp(r,0,1);
  const ang=deg(mix(a,b,u)),base=radiusAt(cp,mix(a,b,u)),
    // Distinct hindwing scallops and subtle irregular cuticle edge, no teeth.
    edge=refined?(tapered?(kind==='hind'?.012:.003):(kind==='hind'?.021:.008))*Math.sin(u*TAU*(kind==='hind'?(tapered?8:12):9)+phase)
      +.004*Math.sin(u*TAU*23+phase*.6):0;
  let R=base*(1+edge*Math.pow(r,5)),dx=r*R*Math.cos(ang),dz=r*R*Math.sin(ang);
  // A low broad camber, plus cross-vein embossment from the cuticle.
  const bow=(anatomy?.034:refined?.065:.025)*Math.sin(PI*r)*Math.sin(PI*u)
     +(anatomy?.004:refined?.009:0)*Math.sin(17*u+phase*.3)*Math.sin(PI*r)
     +(anatomy?.0025:refined?.006:0)*Math.sin(5.6*r+12.3*u)*r*r
     +(tapered&&kind==='fore'?.13*Math.pow(r,2.3)*Math.pow(Math.max(Math.cos(ang),0),3):0);
  const layerRise=anatomy?layer*Math.sin(clamp(dx/.48,0,1)*PI*.5):0;
  const x=dx*Math.cos(angle)-(bow+h)*Math.sin(angle),y=dx*Math.sin(angle)+(bow+h)*Math.cos(angle);
  const q=[root[0]+side*x,root[1]+y+layerRise,root[2]+dz];
  // Common rigid pitch about the thorax's lateral X axis. Both wing
  // assemblies rotate together, preserving their relative 3D clearance.
  return pitch===0?q:[q[0],q[1]*Math.cos(pitch)-q[2]*Math.sin(pitch),q[1]*Math.sin(pitch)+q[2]*Math.cos(pitch)];
 };
 const normal=(u,r)=>{
  let A=sub(fn(clamp(u+.0003,0,1),r),fn(clamp(u-.0003,0,1),r)),B=sub(fn(u,clamp(r+.0003,0,1)),fn(u,clamp(r-.0003,0,1)));
  const n=norm(cross(A,B));return n[1]<0?mul(n,-1):n;
 };
 return {fn,normal,root,kind,side,phase,refined,tapered};
}
function strip(b,s,nu,nr,map,h=0,down=false){
 const rows=[];
 for(let j=0;j<=nr;j++){
  const row=[];
  for(let k=0;k<=nu;k++){
   let [u,r]=map(k/nu,j/nr);
   // Collapsed basal fan shares vertex to avoid zero-area triangles.
   if(k&&r<1e-9){row.push(row[0]);continue;}
   row.push(vertex(b,s.fn(u,r,h),mul(s.normal(u,Math.max(r,.0001)),down?-1:1)));
  }
  rows.push(row);
 }
 const flip=(!down)===(s.side<0);
 // Correct winding by comparing geometric normal with desired up using
 // local signs; u is increasing angle, r is increasing radial distance.
 for(let j=0;j<nr;j++)for(let k=0;k<nu;k++){
  const a=rows[j][k],c=rows[j][k+1],d=rows[j+1][k+1],e=rows[j+1][k];
  if(a!==c&&c!==d&&a!==d)triangle(b,a,c,d,flip);
  if(a!==d&&d!==e&&a!==e)triangle(b,a,d,e,flip);
 }
 return rows;
}
// Single continuous top/bottom membrane and closed rim. Top normals track
// the differential surface; side walls are genuinely geometric, not textures.
function membrane(s,nu,nr,thickness=.009){
 const b=batch(),a=strip(b,s,nu,nr,(u,r)=>[u,r],0),c=strip(b,s,nu,nr,(u,r)=>[u,r],-thickness,true);
 const rim=(top,bot)=>{for(let k=0;k<top.length-1;k++){
  const x=top[k],y=top[k+1],z=bot[k+1],w=bot[k];if(x===y||z===w)continue;
  // face sign by comparison with transverse outward vector; actual mesh
  // index winding is audited by tests after joining all shared rim verts.
  triangle(b,x,y,z,s.side<0);triangle(b,x,z,w,s.side<0);
 }};
 // For top strip with flip set by side, boundary u=0 directed radial
 // from tip to root, u=1 from root to tip; top outer row orientation reverse.
 rim(a[0].length? a.map(x=>x[0]):[],c.map(x=>x[0]));
 rim(a[nr],c[nr]);
 rim([...a].reverse().map(x=>x[nu]),[...c].reverse().map(x=>x[nu]));
 // Average face normals with angle weighting to keep the very thin rim
 // shading continuous while avoiding the opposing top/bottom signs on
 // rim triangles. Membrane stays index-welded and closed.
 b.n.fill(0);
 for(let k=0;k<b.i.length;k+=3){
  let ids=b.i.slice(k,k+3),ps=ids.map(j=>b.p.slice(j*3,j*3+3));
  let N=norm(cross(sub(ps[1],ps[0]),sub(ps[2],ps[0])));
  for(let j=0;j<3;j++){
   let f=norm(sub(ps[(j+1)%3],ps[j])),g=norm(sub(ps[(j+2)%3],ps[j]));
   let theta=Math.acos(clamp(f[0]*g[0]+f[1]*g[1]+f[2]*g[2],-1,1));
   for(let h=0;h<3;h++)b.n[ids[j]*3+h]+=N[h]*theta;
  }
 }
 for(let j=0;j<b.n.length;j+=3)b.n.splice(j,3,...norm(b.n.slice(j,j+3)));
 return b;
}
const configs={
 fore:{limits:[0,.12,.27,.43,.58,.72,.86,1], splits:{1:[.53,.54],2:[.60,.53],3:[.57,.49],4:[.62,.45],5:[.54,.48]},end:u=>.84-.065*Math.exp(-(((u-.52)/.19)**2))-.018*Math.sin(PI*u)},
 hind:{limits:[0,.15,.29,.45,.61,.77,.9,1], splits:{1:[.57,.58],3:[.62,.47],4:[.59,.48]},end:u=>.855-.018*Math.sin(PI*u*2+.4)}
};
const taperedConfigs={
 fore:{limits:[0,.11,.25,.40,.55,.70,.84,1], splits:{1:[.61,.56],2:[.68,.52],3:[.53,.39],4:[.61,.40],5:[.46,.46]},end:u=>.86-.050*Math.exp(-(((u-.53)/.22)**2))-.018*Math.sin(PI*u)},
 hind:{limits:[0,.14,.29,.45,.62,.78,.9,1], splits:{1:[.62,.58],3:[.68,.47],4:[.54,.48]},end:u=>.87-.016*Math.sin(PI*u*2+.4)}
};
function wingConfig(s){return (s.tapered?taperedConfigs:configs)[s.kind];}
function crossLine(kind,u,tapered=false){return tapered?.016*Math.sin(12*u+kind.length)+.007*Math.sin(21*u-kind.length):.012*Math.sin(17*u+kind.length);}
function cellDomains(kind,seed,tapered=false){
 const {limits,splits,end}=(tapered?taperedConfigs:configs)[kind],cells=[];
 let ix=0;
 for(let j=0;j<limits.length-1;j++){
  let a=limits[j],b=limits[j+1],sp=splits[j],first=j===0?.12:.07;
  let rStart=first+.055*hash(seed,j,5),rEnd=u=>end(u);
  if(sp){
   const [rSplit,frac]=sp;
   const mid=mix(a,b,frac),gap=tapered?.011:.019;
   cells.push({id:ix++,a,b,start:()=>rStart,end:u=>rSplit-gap+crossLine(kind,u,tapered),parent:j,branch:false});
   cells.push({id:ix++,a,b:mid,start:u=>rSplit+gap+crossLine(kind,u,tapered),end:rEnd,parent:j,branch:true,left:true});
   cells.push({id:ix++,a:mid,b,start:u=>rSplit+gap+crossLine(kind,u,tapered),end:rEnd,parent:j,branch:true,left:false});
  }else cells.push({id:ix++,a,b,start:()=>rStart,end:rEnd,parent:j,branch:false});
 }
 return cells;
}
// Map an orange pigment cell from bounded coordinates to curved veins. A
// slight rounded corner inset ensures boundaries are broad dark veins and
// no cells cross a branch junction. Branch gaps taper towards outer margin.
function cellUV(c,sFrac,tFrac,kind,refined,tapered=false){
 const rounded=tapered?.010:refined?.018:.007;
 const t=clamp(tFrac,0,1),sf=clamp(sFrac,0,1),w=c.b-c.a;
 const edge=tapered?(c.branch?.0048:.0065)*(1+.40*Math.pow(Math.abs(2*t-1),5))*(1+.40*(1-t)):(.010+.005*(1-t))*(1+.75*Math.pow(Math.abs(2*t-1),5));
 const inset=Math.min(w*.24,edge+rounded*Math.pow(Math.abs(2*t-1),5)*.24);
 let u=mix(c.a+inset,c.b-inset,sf);
 const a=c.start(u),b=c.end(u),r=mix(a,b,t);
 // subtle bowed cross-vein endpoints; shared analytic splitline in both
 // children; no independent triangle pigment assignment.
 return [warp(u,r,kind,tapered),r];
}
function appendPigment(b,s,c,detail){
 let nu=detail?9:5,nr=detail?23:12;
 strip(b,s,nu,nr,(u,r)=>cellUV(c,u,r,s.kind,s.refined,s.tapered),.006);
}
function appendVein(b,s,fn,width,height=.014,steps=34){
 // Actual raised lens-shaped vein surfaces, tapered toward distal ends.
 const rows=[];
 for(let j=0;j<=steps;j++){
  let v=j/steps,[u,r]=fn(v),q=s.fn(u,r,.008);
  const duv=fn(clamp(v+.0005,0,1)),puv=fn(clamp(v-.0005,0,1));
  const tangent=norm(sub(s.fn(...duv),s.fn(...puv))),n=s.normal(u,r),ss=norm(cross(n,tangent));
  const radius=width*(s.tapered?(.16+.84*Math.pow(1-v,.91)):(.32+.68*Math.pow(1-v,.65))),top=height*(s.tapered?(.26+.74*(1-v)):(.45+.55*(1-v)));
  const row=[];
  for(let k=0;k<=4;k++){
   let t=-1+2*k/4, raised=top*Math.sqrt(Math.max(0,1-t*t));
   row.push(vertex(b,add(add(q,mul(ss,radius*t)),mul(n,raised)),norm(add(n,mul(ss,t*.58)))));
  }
  rows.push(row);
 }
 for(let j=0;j<steps;j++)for(let k=0;k<4;k++){
  let a=rows[j][k],d=rows[j+1][k],c=rows[j+1][k+1],e=rows[j][k+1];triangle(b,a,e,c,true);triangle(b,a,c,d,true);
 }
}
function veinMesh(s){
 const b=batch(),config=wingConfig(s);
 // The cuticle's leading boundary carries a tapered costal ridge.
 appendVein(b,s,v=>[warp(.015,mix(.08,.99,v),s.kind,s.tapered),mix(.08,.99,v)],s.tapered?.013:.018,s.tapered?.008:.012,25);
 for(let j=1;j<config.limits.length-1;j++){
  let u=config.limits[j],width=s.tapered?((j===2||j===3||j===4)?.017:.012):((j===2||j===3||j===4)?.025:.019);
  appendVein(b,s,v=>{let r=mix(.035,.99,v);return [warp(u,r,s.kind,s.tapered),r];},width,s.tapered?.011:s.refined?.020:.010,s.refined?37:16);
 }
 if(s.refined)for(let [id,val] of Object.entries(config.splits)){
  let j=Number(id),[r0,frac]=val,a=config.limits[j],c=config.limits[j+1],u=mix(a,c,frac);
  // Each cross vein links existing primary veins. Secondary branch grows
  // from that junction to outer margin; no disconnected fake strokes.
  appendVein(b,s,v=>{let x=mix(a,c,v),r=r0+crossLine(s.kind,x,s.tapered);return [warp(x,r,s.kind,s.tapered),r];},s.tapered?.009:.016,s.tapered?.008:.014,16);
  appendVein(b,s,v=>{let r=mix(r0+crossLine(s.kind,u,s.tapered),.98,v);return [warp(u,r,s.kind,s.tapered),r];},s.tapered?.010:.017,s.tapered?.009:.014,21);
 }
 return b;
}
function ellipse(b,s,u,r,length,width,seed,h=.009){
 // Polar coordinates transformed by local derivative magnitudes: ivory
 // spots vary independently in span without stretching near the root.
 const du=Math.hypot(...sub(s.fn(u+.0004,r),s.fn(u-.0004,r)))/.0008;
 const dr=Math.hypot(...sub(s.fn(u,r+.0004),s.fn(u,r-.0004)))/.0008;
 let U=Math.min(width/Math.max(.001,du),u*.95,(1-u)*.95),R=Math.min(length/Math.max(.001,dr),(1-r)*.86,r*.9);
 // center and two rings are indexed; irregular pigment margins aren't a
 // stack of rectangles or a texture sample. A few nearly elliptical dots.
 const rows=[[vertex(b,s.fn(u,r,h+.0007),s.normal(u,r))]];
 const n=s.refined?15:9;
 for(let j=1;j<=2;j++){
  let q=[];
  for(let k=0;k<n;k++){
   let a=k/n*TAU,rad=(j/2)*(1+(s.refined?.075:.03)*Math.sin(3*a+seed)+(s.refined?.035:0)*Math.sin(7*a-seed*.3));
   let uu=u+U*Math.cos(a)*rad,rr=r+R*Math.sin(a)*rad;
   q.push(vertex(b,s.fn(uu,rr,h),s.normal(uu,rr)));
  }
  rows.push(q);
 }
 for(let k=0;k<n;k++){let j=(k+1)%n;triangle(b,rows[0][0],rows[1][k],rows[1][j],s.side<0);triangle(b,rows[1][k],rows[2][k],rows[2][j],s.side<0);triangle(b,rows[1][k],rows[2][j],rows[1][j],s.side<0);}
}
function spotMesh(s,seed){
 const b=batch(),count=s.kind==='fore'?19:21;
 for(let j=0;j<count;j++){
  let u=.09+.84*(j+.5)/count+.007*(hash(seed,j,8)-.5),r=.935+.024*(hash(seed,j,13)-.5);
  let length=.027+.031*hash(seed,j,21),width=.019+.021*hash(seed,j,28);
  if(s.kind==='fore'&&u>.30&&u<.72){length*=1.24;width*=1.17;}
  ellipse(b,s,u,r,length,width,TAU*hash(seed,j,29));
  // Larger apical and occasional hindwing inner dashes, in black margin.
  if((s.kind==='fore'&&u>.30&&u<.76&&(j%2===0||j%3===0))||(s.kind==='hind'&&j%3===1)){
   let rr=wingConfig(s).end(u)+.045;
   ellipse(b,s,u+.007*(hash(seed,j,50)-.5),rr,length*1.35,width*1.31,TAU*hash(seed,j,64),.0095);
  }
 }
 return b;
}
function appendScale(b,s,u,r,len,width,seed,baseHeight=.0105){
 // Low, directional, rounded-lanceolate scale; not a full anatomical
 // lumen. Six corners with a raised longitudinal spine, aligned generally
 // along root-to-tip but with small orientation jitter.
 const p=s.fn(u,r,baseHeight),n=s.normal(u,r);
 const f=norm(sub(s.fn(u,r+.0006),s.fn(u,r-.0006))),h=norm(cross(n,f)),angle=(hash(seed,1)-.5)*.40;
 const v=add(mul(f,Math.cos(angle)),mul(h,Math.sin(angle))),w=norm(cross(n,v));
 const pos=(x,y,z)=>add(add(add(p,mul(v,x*len)),mul(w,y*width)),mul(n,z));
 const height=.0016+.0011*hash(seed,2);
 const pts=[pos(-.52,0,0),pos(-.29,-.48,.0006),pos(.24,-.52,.0008),pos(.56,-.19,height*.6),pos(.59,.19,height*.6),pos(.24,.52,.0008),pos(-.29,.48,.0006),pos(.07,0,height)];
 let ids=pts.map((q,i)=>vertex(b,q,i===7?n:norm(add(n,mul(w,i>=1&&i<=3?-.20:i>=4&&i<=6?.20:0)))));
 for(let i=0;i<7;i++)triangle(b,ids[7],ids[i],ids[(i+1)%7],false);
}
function scalesForCells(s,cells,seed,density,matched=false,pigmentSeed=seed){
 const out=Array.from({length:matched?12:3},batch);
 if(density<=0)return out;
 // Sample cells in a staggered lattice scaled by projected physical area.
 // On a wing (~3 sq units), density 1 gives ~900 scale proxies, intentionally
 // sub-sampling millions of natural scales for a bounded render.
 for(const c of cells){
  let [u0,r0]=cellUV(c,.5,.5,s.kind,true,s.tapered),[uA,rA]=cellUV(c,0,.5,s.kind,true,s.tapered),[uB,rB]=cellUV(c,1,.5,s.kind,true,s.tapered),
    [uC,rC]=cellUV(c,.5,0,s.kind,true,s.tapered),[uD,rD]=cellUV(c,.5,1,s.kind,true,s.tapered);
  let perimU=Math.hypot(...sub(s.fn(uA,rA),s.fn(uB,rB))),perimR=Math.hypot(...sub(s.fn(uC,rC),s.fn(uD,rD)));
  let nu=clamp(Math.round(perimU/.032*density),1,30),nr=clamp(Math.round(perimR/.038*density),2,46);
  for(let j=0;j<nr;j++)for(let k=0;k<nu;k++){
   let key=c.id*2000+j*nu+k,uf=(k+.5+(hash(seed,key,1)-.5)*.36+(j%2?.15:-.15))/nu,rf=(j+.5+(hash(seed,key,2)-.5)*.30)/nr;
   let [u,r]=cellUV(c,clamp(uf,.09,.91),clamp(rf,.06,.94),s.kind,true,s.tapered);
   const p=s.fn(u,r),edgeU=Math.min(Math.hypot(...sub(p,s.fn(...cellUV(c,0,rf,s.kind,true,s.tapered)))),Math.hypot(...sub(p,s.fn(...cellUV(c,1,rf,s.kind,true,s.tapered))))),
     edgeR=Math.min(Math.hypot(...sub(p,s.fn(...cellUV(c,uf,0,s.kind,true,s.tapered)))),Math.hypot(...sub(p,s.fn(...cellUV(c,uf,1,s.kind,true,s.tapered)))));
   // individual scales fit inside the orange patch; no arbitrary speckle
   // over black veins. Tiny ridge and close hue keep surface cohesive.
   let width=Math.min(.019*(.7+.3*hash(seed,key,3)),edgeU*1.25),len=Math.min(.037*(.70+.3*hash(seed,key,4)),edgeR*1.4);
   if(width<.003||len<.005)continue;
   const shade=Math.floor(3*hash(seed,key,5)),pigment=Math.floor(4*hash(pigmentSeed,c.id,s.kind==='fore'?19:37));
   appendScale(out[matched?pigment*3+shade:shade],s,u,r,len,width,seed+key);
  }
 }
 return out;
}
const paletteDefaults=Object.freeze({
 dark:[.075,.055,.041],vein:[.098,.070,.042],orange:[[.94,.39,.066],[.98,.49,.100],[.91,.32,.045],[.965,.43,.076]],
 ivory:[.94,.83,.62],scale:[[.96,.435,.075],[.982,.473,.086],[.927,.393,.065]]
});
function mat(color,roughness=.69,grain=.06){return {kind:'default',color:[...color],roughness,metallic:0,grain};}
function obj(name,part,b,material,origin,side,kind){
 if(!b.i.length)return null;
 return {id:'papilio-wing-'+name+'-'+part,groupId:'papilio-wings-'+name,category:'animal',part:'wing-'+part,mesh:mesh(b.p,b.i,b.n),material,position:[...origin],rotation:[0,0,0],scale:[1,1,1]};
}
const CACHE=new Map();
/** Returns stable per-wing objects. Baseline is sparse smooth membrane;
 * shape refines silhouette, camber and venation while omitting macro scales;
 * refined adds bounded scale proxies; anatomy is an independent wider-
 * silhouette, overlapping wing candidate with ordered layer clearances;
 * tapered adds narrower distal forewing, receding hindwing, smoother curved
 * pigment channels, tapered thinner actual vein ribbons and slight tip curl.
 * spread is dihedral angle in radians.
 * foreSpread and hindSpread independently tune wing dihedral (default spread);
 * pitch rigidly rotates all four wings about thorax X (default zero).
 * scalePalette='matched' assigns existing scale triangles slight color
 * variation relative to their containing cell (re-partitions material groups
 * only; default legacy remains byte-exact).
 * Each wing has its own dark closed membrane, pigment surface, vein ribbons,
 * ivory spots, and three optional scale groups. Override colors with palette.
 */
export function createButterflyWings({revision='refined',seed=511,spread=.48,foreSpread=spread,hindSpread=spread,pitch=0,origin=[0,0,0],palette=null,density=1,scalePalette='legacy'}={}){
 if(!['baseline','shape','refined','anatomy','tapered'].includes(revision)||!Number.isInteger(seed)||![spread,foreSpread,hindSpread].every(x=>Number.isFinite(x)&&x>=-.22&&x<=1.12)||!Number.isFinite(pitch)||Math.abs(pitch)>.65||!['legacy','matched'].includes(scalePalette)||!Number.isFinite(density)||density<0||density>1.5||origin?.length!==3||!Array.from(origin).every(Number.isFinite))throw new RangeError('Invalid procedural wing options');
 const colors={...paletteDefaults,...palette},key=JSON.stringify([revision,seed,spread,foreSpread,hindSpread,pitch,colors,density,scalePalette]);
 let cached=CACHE.get(key);
 if(!cached){
  cached=[];
  for(const kind of ['hind','fore'])for(const side of [-1,1]){
   const isHigh=(foreSpread>=hindSpread)===(kind==='fore'),gap=.063/Math.cos(Math.max(Math.abs(foreSpread),Math.abs(hindSpread)))+.028;
   const name=(side<0?'left':'right')+'-'+kind,s=makeSurface(kind,side,kind==='fore'?foreSpread:hindSpread,seed,revision,isHigh?gap*.64:-gap*.36,pitch),detail=revision!=='baseline';
   const cells=cellDomains(kind,seed+(kind==='fore'?17:37),s.tapered),pig=[batch(),batch(),batch(),batch()];
   for(const c of cells)appendPigment(pig[Math.floor(4*hash(seed,c.id,kind==='fore'?19:37))],s,c,detail);
   const push=(part,b,m)=>{const o=obj(name,part,b,m,[0,0,0],side,kind);if(o)cached.push(o);};
   push('membrane',membrane(s,detail?58:32,detail?26:14),mat(colors.dark,.75,.05));
   for(let j=0;j<4;j++)push('cell-pigment-'+j,pig[j],mat(colors.orange[j],.71,.045));
   push('veins',veinMesh(s),mat(colors.vein,.68,.035));
   push('ivory-spots',spotMesh(s,seed+(kind==='fore'?12:53)+(side>0?3:0)),mat(colors.ivory,.78,.045));
   if(revision==='refined'||revision==='anatomy'||revision==='tapered'){
    const matched=scalePalette==='matched';
    for(const [j,b] of scalesForCells(s,cells,seed+(kind==='fore'?351:853),density,matched,seed).entries()){
     let color=colors.scale[j];
     if(matched){
      const base=colors.orange[Math.floor(j/3)],shade=j%3;
      // Preserve the exact geometry of each scale but give it a small
      // value change relative to its own underlying orange cell. This
      // avoids artificial yellow speckle over dark cells.
      const factor=[.976,1.025,.956][shade],bias=[.0,.003,.001][shade];
      color=base.map(x=>clamp(x*factor+bias,0,1));
     }
     push('scales-'+j,b,mat(color,.72,.025));
    }
   }
  }
  if(CACHE.size>=32)CACHE.delete(CACHE.keys().next().value);
  CACHE.set(key,cached);
 }
 return cached.map(o=>({...o,position:[...origin]}));
}
export function butterflyWingReport(objects){
 return {objects:objects.length,triangles:objects.reduce((n,o)=>n+o.mesh.indices.length/3,0),byPart:Object.fromEntries([...new Set(objects.map(o=>o.part))].map(p=>[p,objects.filter(o=>o.part===p).reduce((n,o)=>n+o.mesh.indices.length/3,0)])),individualWings:[...new Set(objects.map(o=>o.groupId))]};
}
/** Sample actual triangle projections and their vertical Y intervals. This
 * checks ordered fore/hind projected overlap and sampled clearance, not
 * a proof of global no self-intersections or anatomical function.
 */
export function butterflyWingOverlapReport(objects,{step=.025}={}){
 if(!Number.isFinite(step)||step<.01||step>.10)throw new RangeError('overlap step');
 const maps=new Map();
 for(const o of objects){
  if(!o.groupId?.startsWith('papilio-wings-'))continue;
  const key=o.groupId.slice('papilio-wings-'.length),m=maps.get(key)??new Map();maps.set(key,m);const p=o.mesh.positions,i=o.mesh.indices;
  const pos=o.position??[0,0,0];
  if(o.rotation?.some(x=>x!==0)||o.scale?.some(x=>x!==1))throw new Error('overlap audit expects unrotated unit-scale wing objects');
  for(let k=0;k<i.length;k+=3){
   const ps=Array.from(i.subarray(k,k+3),j=>[p[3*j]+pos[0],p[3*j+1]+pos[1],p[3*j+2]+pos[2]]),[a,b,c]=ps;
   const vx=b[0]-a[0],vz=b[2]-a[2],ux=c[0]-a[0],uz=c[2]-a[2],det=vx*uz-vz*ux;
   if(Math.abs(det)<1e-14)continue;
   for(let z=Math.ceil(Math.min(...ps.map(q=>q[2]))/step);z<=Math.floor(Math.max(...ps.map(q=>q[2]))/step);z++){
    for(let x=Math.ceil(Math.min(...ps.map(q=>q[0]))/step);x<=Math.floor(Math.max(...ps.map(q=>q[0]))/step);x++){
     const px=x*step-a[0],pz=z*step-a[2],u=(px*uz-pz*ux)/det,v=(vx*pz-vz*px)/det;
     if(u<-1e-8||v<-1e-8||u+v>1+1e-8)continue;
     const y=a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]),grid=x+','+z,span=m.get(grid)??[Infinity,-Infinity];
     span[0]=Math.min(span[0],y);span[1]=Math.max(span[1],y);m.set(grid,span);
    }
   }
  }
 }
 const sides={};
 for(const side of ['left','right']){
  const A=maps.get(side+'-fore')??new Map(),B=maps.get(side+'-hind')??new Map();let count=0,min=Infinity,overlap=0,foreAbove=0,hindAbove=0;
  for(const [key,a] of A){const b=B.get(key);if(!b)continue;count++;let gap=Math.max(a[0]-b[1],b[0]-a[1]);min=Math.min(gap,min);if(gap<=0)overlap++;else if(a[0]>b[1])foreAbove++;else hindAbove++;}
  sides[side]={overlapSamples:count,projectedOverlapArea:count*step*step,minSampleClearance:count?min:null,interpenetrationSamples:overlap,foreAbove,hindAbove};
 }
 return {method:'vertical projected triangle sample; positive interval clearance where wing projections overlap',step,sides};
}
