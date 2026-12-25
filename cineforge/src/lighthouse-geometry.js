// Original procedural Atlantic lighthouse, dimensions metres. Local +Z front,
// Y up, 12m canonical height, 1.65m base radius. True wall apertures. The
// lantern's partial reflective panes are opaque proxies, not dielectric glass.
import {mesh,box,cylinder,lathe,torus,sweep,sphere} from './geometry.js';
import {mat4TRS,mat4TransformPoint} from './math.js';
const TAU=Math.PI*2,S=128,WHITE_TOP=6.85,TOWER_TOP=7.76,BASE=.12,GALLERY=8.06,LANTERN_BASE=8.19,GLASS_Y=9.18,GLASS_TOP=10.60,LAMP_Y=9.82,ROOF_Y=10.67,H=12,R=1.65;
const mat=(kind,color,roughness=.8,metallic=0,grain=.3,emissive=0)=>({kind,color,roughness,metallic,grain,emissive});
const DEFAULT={tower:mat('aged-plaster',[.72,.72,.69],.9,0,.42),band:mat('default',[.09,.105,.115],.82,0,.38),stone:mat('aged-plaster',[.72,.72,.69],.9,0,.42),trim:mat('weathered-rock',[.29,.29,.27],.87,0,.54),roof:mat('steel',[.073,.09,.105],.64,.35,.4),metal:mat('steel',[.063,.078,.084],.65,.55,.3),glass:mat('default',[.25,.33,.32],.15,.09,.10),lamp:mat('emissive',[1,.64,.20],.18,0,.06,5.5),door:mat('wood',[.10,.14,.12],.83,0,.6),window:mat('default',[.029,.047,.046],.34,0,.12)};
const rng=seed=>{let s=seed>>>0;return()=>((s=(Math.imul(s,1664525)+1013904223)|0)>>>0)/4294967296};
const rad=y=>1.60-(1.60-1.10)*(y-BASE)/(TOWER_TOP-BASE);
const xyz=(a,y,r)=>[r*Math.sin(a),y,r*Math.cos(a)];
const mod=k=>((k%S)+S)%S;
const openings=[
 {name:'door',k:-5,half:5,b:.33,t:2.55,category:'door'},
 {name:'window-low',k:11,half:3,b:2.20,t:3.34,category:'window'},
 {name:'window-high',k:11,half:3,b:5.25,t:6.37,category:'window'}
];
function options(o={}){const {id='lighthouse',position=[0,0,0],height=H,radius=R,yaw=0,seed=137,revision='refined',materials={},glassMode='proxy',lightIntensity=20,lightColor=[1,.66,.29]}=o;
 if(typeof id!=='string'||!id||position.length!==3||!Array.from(position).every(Number.isFinite)||![height,radius,yaw,lightIntensity].every(Number.isFinite)||height<=0||radius<=0||lightIntensity<0||!Number.isInteger(seed)||!['baseline','refined'].includes(revision)||!['proxy','open','solid-proxy'].includes(glassMode))throw RangeError('lighthouse options');
 return {id,position:Array.from(position),height,radius,yaw,seed,revision,materials:{...DEFAULT,...materials},glassMode,lightIntensity,lightColor};}
function transformLocal(o,p){const sx=o.radius/R,sy=o.height/H,c=Math.cos(o.yaw),s=Math.sin(o.yaw);return [o.position[0]+sx*(p[0]*c+p[2]*s),o.position[1]+sy*p[1],o.position[2]+sx*(-p[0]*s+p[2]*c)];}
export function lighthouseInfo(opts={}){const o=options(opts);return {height:o.height,radius:o.radius,base:transformLocal(o,[0,0,0]),lampCenter:transformLocal(o,[0,LAMP_Y,0]),galleryY:o.position[1]+GALLERY*o.height/H,whiteTopY:o.position[1]+WHITE_TOP*o.height/H,front:transformLocal(o,[0,0,R]),glassMode:o.glassMode,glassPhysical:false};}
function batch(){return {p:[],i:[]};}
function addMesh(b,m,pos=[0,0,0],rot=[0,0,0],scale=[1,1,1]){const M=mat4TRS(pos,rot,scale),k=b.p.length/3;for(let j=0;j<m.positions.length;j+=3)b.p.push(...mat4TransformPoint(M,m.positions.subarray(j,j+3)));for(const v of m.indices)b.i.push(k+v);}
function rect(b,pos,size,rotation=[0,0,0]){addMesh(b,box(...size),pos,rotation);}
function cylinderY(b,lo,hi,r1,r2=r1,sides=64,rotation=[0,0,0]){addMesh(b,cylinder(r1,r2,hi-lo,sides),[0,(lo+hi)*.5,0],rotation);}
function tube(b,points,r,sides=8){addMesh(b,sweep(points,r,sides));}
function around(b,r,y,radius,segments=72){addMesh(b,torus(r,radius,segments,8),[0,y,0]);}
function pole(b,a,r,y0,y1,t){const p=xyz(a,y0,r),q=xyz(a,y1,r);tube(b,[p,q],t,8);}
function out(o,group,part,b,material){if(!b.i.length)return null;return {id:o.id+'-'+group+'-'+part,groupId:o.id+'-'+group,category:'lighthouse',part,mesh:mesh(b.p,b.i),material:o.materials[material],position:o.position,rotation:[0,o.yaw,0],scale:[o.radius/R,o.height/H,o.radius/R],castShadow:true};}
// Connected outer/inner tower shell. Rectangular door/window apertures are cut
// before tessellation; reveal walls close the solid around the exact openings.
function wallShell(){
 const ys=Array.from(new Set([BASE,TOWER_TOP,WHITE_TOP,...Array.from({length:25},(_,j)=>BASE+(WHITE_TOP-BASE)*j/25),...openings.flatMap(x=>[x.b,x.t])])).sort((a,b)=>a-b);
 const P=[],outer=[],inner=[],ix={tower:[],band:[],inner:[],reveal:[]};
 for(const y of ys){const a=[],b=[];for(let k=0;k<S;k++){a.push(P.length/3);P.push(...xyz(k*TAU/S,y,rad(y)));b.push(P.length/3);P.push(...xyz(k*TAU/S,y,rad(y)-.25));}outer.push(a);inner.push(b);}
 const id=(r,j,k)=>r[j][mod(k)],quad=(ar,a,b,c,d,flip=false)=>flip?ar.push(a,c,b,a,d,c):ar.push(a,b,c,a,c,d);
 const missing=(j,k)=>openings.some(h=>ys[j]>=h.b-1e-8&&ys[j+1]<=h.t+1e-8&&mod(k-(h.k-h.half))<2*h.half);
 for(let j=0;j<ys.length-1;j++)for(let k=0;k<S;k++){if(missing(j,k))continue;const q=ys[j]>=WHITE_TOP?ix.band:ix.tower;
  quad(q,id(outer,j,k),id(outer,j,k+1),id(outer,j+1,k+1),id(outer,j+1,k));quad(ix.inner,id(inner,j,k),id(inner,j,k+1),id(inner,j+1,k+1),id(inner,j+1,k),true);}
 for(const h of openings){const j0=ys.indexOf(h.b),j1=ys.indexOf(h.t),k0=h.k-h.half,k1=h.k+h.half,loop=[];
  for(let k=k0;k<k1;k++)loop.push([j0,k]);for(let j=j0;j<j1;j++)loop.push([j,k1]);for(let k=k1;k>k0;k--)loop.push([j1,k]);for(let j=j1;j>j0;j--)loop.push([j,k0]);
  for(let i=0;i<loop.length;i++){const [j,k]=loop[i],[l,m]=loop[(i+1)%loop.length];quad(ix.reveal,id(outer,j,k),id(outer,l,m),id(inner,l,m),id(inner,j,k));}
 }
 for(const j of [0,ys.length-1])for(let k=0;k<S;k++)quad(ix.reveal,id(outer,j,k),id(outer,j,k+1),id(inner,j,k+1),id(inner,j,k),j===0);
 const all=Object.values(ix).flat(),whole=mesh(P,all);
 return {whole,ix};
}
export function createLighthouseWallMesh(){return wallShell().whole;}
function openPoint(h,u,y,depth){const a=h.k*TAU/S,r=rad(y)+depth;return [r*Math.sin(a)+u*Math.cos(a),y,r*Math.cos(a)-u*Math.sin(a)];}
// Actual shallow beveled curved masonry facing, staggered courses. Structural
// wall stays closed; facing is rooted against shell and omitted at apertures.
function masonryFacing(o){const b=batch(),r=rng(o.seed),rows=19;
 for(let j=0;j<rows;j++){const y0=BASE+(WHITE_TOP-BASE)*j/rows+.009,y1=BASE+(WHITE_TOP-BASE)*(j+1)/rows-.009,ym=(y0+y1)/2,count=Math.round(TAU*rad(ym)/.51),step=TAU/count;
  for(let k=0;k<count;k++){const a0=(k+.5*(j%2))*step+.006,a1=a0+step-.012,amid=(a0+a1)*.5;
   if(openings.some(h=>y1>h.b-.06&&y0<h.t+.06&&Math.abs(Math.atan2(Math.sin(amid-h.k*TAU/S),Math.cos(amid-h.k*TAU/S)))<(h.half*TAU/S+step*.60)))continue;
   const insetA=.018/rad(ym),insetY=.016,dep=.012+.019*r(),poly=[[a0+insetA,y0],[a1-insetA,y0],[a1,y0+insetY],[a1,y1-insetY],[a1-insetA,y1],[a0+insetA,y1],[a0,y1-insetY],[a0,y0+insetY]],k0=b.p.length/3;
   for(const [a,y] of poly)b.p.push(...xyz(a,y,rad(y)-.005));
   for(const [a,y] of poly){const aa=amid+(a-amid)*.94,yy=ym+(y-ym)*.92;b.p.push(...xyz(aa,yy,rad(yy)+dep*(.85+.22*r())));}
   const center=b.p.length/3;b.p.push(...xyz(amid,ym,rad(ym)+dep*(1.02+.12*r())));
   const back=b.p.length/3;b.p.push(...xyz(amid,ym,rad(ym)-.005));
   for(let q=0;q<8;q++){const n=(q+1)%8; b.i.push(k0+8+q,k0+8+n,center,k0+q,k0+n,k0+8+n,k0+q,k0+8+n,k0+8+q,back,k0+n,k0+q);}
  }
 }
 return b;
}
function makeOpening(o,h,refined){
 const group=h.name,b= batch(),f=batch(),hardware=batch(),trim=batch();
 const a=h.k*TAU/S,ym=(h.b+h.t)*.5,w=rad(ym)*Math.sin(h.half*TAU/S)*2,hh=h.t-h.b,door=h.category==='door';
 rect(b,openPoint(h,0,ym,-.22),[w*.96,hh*.97,.09],[0,a,0]);
 if(refined){
  rect(trim,openPoint(h,0,h.t+.075,.026),[w+.21,.16,.19],[0,a,0]);
  if(!door)rect(trim,openPoint(h,0,h.b-.055,.035),[w+.15,.12,.20],[0,a,0]);
  else rect(trim,openPoint(h,0,h.b-.07,.070),[w+.17,.14,.24],[0,a,0]);
  for(const sign of [-1,1])for(let j=0;j<(door?5:3);j++){const y=h.b+hh*(j+.5)/(door?5:3);rect(trim,openPoint(h,sign*(w*.5+.055),y,.020),[.11,hh/(door?5:3)*.95,.16],[0,a,0]);}
  if(door){
   for(let j=1;j<5;j++)rect(f,openPoint(h,w*(j/5-.5),ym,-.163),[.014,hh*.92,.012],[0,a,0]);
   for(const y of [h.b+.42,h.t-.40])rect(hardware,openPoint(h,-w*.22,y,-.154),[w*.48,.065,.025],[0,a,0]);
   addMesh(hardware,sphere(.039,10,6),openPoint(h,w*.27,ym,-.13));
  }else{
   rect(f,openPoint(h,0,ym,-.149),[.035,hh*.88,.04],[0,a,0]);
   rect(f,openPoint(h,0,ym,-.149),[w*.90,.038,.04],[0,a,0]);
   for(const s of [-1,1])rect(f,openPoint(h,s*w*.42,ym,-.149),[.035,hh*.90,.05],[0,a,0]);
  }
 }
 return [out(o,group,'panel',b,door?'door':'window'),out(o,group,'dressings',trim,'trim'),out(o,group,'frame',f,'metal'),out(o,group,'hardware',hardware,'metal')].filter(Boolean);
}
export function createLighthouse(opts={}){
 const o=options(opts),ref=o.revision==='refined',objects=[],push=(group,part,b,mat)=>{const a=out(o,group,part,b,mat);if(a)objects.push(a);};
 const shell=wallShell();for(const [part,ix] of Object.entries(shell.ix)){objects.push({id:o.id+'-tower-'+part,groupId:o.id+'-tower',category:'lighthouse',part,mesh:{positions:shell.whole.positions,normals:shell.whole.normals,indices:new Uint32Array(ix)},material:o.materials[part==='band'?'band':part==='reveal'?'trim':'tower'],position:o.position,rotation:[0,o.yaw,0],scale:[o.radius/R,o.height/H,o.radius/R],castShadow:true});}
 if(ref)push('tower','masonry-facing',masonryFacing(o),'stone');
 const plinth=batch();addMesh(plinth,lathe([[0,0],[1.65,0],[1.65,.08],[1.61,.14],[1.60,.19],[0,.19]],96));push('foundation','footing',plinth,'trim');
 for(const h of openings)objects.push(...makeOpening(o,h,ref));
 const deck=batch();addMesh(deck,lathe([[1.05,7.67],[1.23,7.71],[1.37,7.78],[1.42,7.87],[1.42,8.05],[1.38,8.08],[0,8.08],[0,7.67],[1.05,7.67]],72));push('gallery','cornice-deck',deck,'band');
 const railing=batch();const rails=ref?3:2,posts=ref?20:12;for(let k=0;k<posts;k++)pole(railing,k*TAU/posts,1.34,GALLERY,GALLERY+1.06,.023);
 for(let k=0;k<rails;k++)around(railing,1.34,GALLERY+.31+k*.75/(rails-1),.027,96);push('gallery','railing',railing,'metal');
 if(ref){const braces=batch();for(let i=0;i<16;i++){const a=i*TAU/16;rect(braces,xyz(a,7.64,1.17),[.16,.19,.28],[0,a,0]);}push('gallery','corbels',braces,'trim');}
 const base=batch();cylinderY(base,LANTERN_BASE,GLASS_Y,.84,.84,8,[0,Math.PI/8,0]);cylinderY(base,8.06,8.27,.91,.86,8,[0,Math.PI/8,0]);push('lantern','pedestal',base,'band');
 // Lantern octagon: side strips are opaque glass-like proxies. Full
 // dielectric transmission not supported. Aperture makes actual lamp visible.
 const frame=batch(),panes=batch(),Rlit=.82,posts8=Array.from({length:8},(_,j)=>xyz((j+.5)*TAU/8,0,Rlit));
 for(let j=0;j<8;j++){const a=(j+.5)*TAU/8;pole(frame,a,Rlit,GLASS_Y-.015,GLASS_TOP+.025,.044);
  const p=posts8[j],q=posts8[(j+1)%8],span=Math.hypot(q[0]-p[0],q[2]-p[2]),cx=(p[0]+q[0])/2,cz=(p[2]+q[2])/2,face=Math.atan2(cx,cz),y=(GLASS_Y+GLASS_TOP)*.5;
  for(const yy of [GLASS_Y,GLASS_TOP])rect(frame,[cx,yy,cz],[span+.035,.07,.07],[0,face,0]);
  if(ref){rect(frame,[cx,y+.20,cz],[span,.027,.035],[0,face,0]);}
  if(o.glassMode!=='open'){const w=o.glassMode==='solid-proxy'?span-.06:span*.15;for(const sign of o.glassMode==='solid-proxy'?[0]:[-1,1]){const f=sign*(span-w)*.5,dx=Math.cos(face)*f,dz=-Math.sin(face)*f;rect(panes,[cx+dx,y,cz+dz],[w,GLASS_TOP-GLASS_Y-.08,.018],[0,face,0]);}}
 }
 push('lantern','frame',frame,'metal');push('lantern','glazing-proxy',panes,'glass');
 const lamp=batch(),mount=batch();cylinderY(mount,GLASS_Y-.04,LAMP_Y-.33,.29,.25,32);addMesh(lamp,sphere(.25,32,20),[0,LAMP_Y,0],[0,0,0],[.80,1.35,.80]);for(const y of [LAMP_Y-.26,LAMP_Y+.26])around(mount,.27,y,.025,32);push('lantern','lamp',lamp,'lamp');push('lantern','optic-support',mount,'metal');
 const roof=batch();addMesh(roof,lathe([[0,10.57],[.94,10.57],[.98,10.65],[.96,10.75],[.69,10.91],[.24,11.31],[.15,11.40],[0,11.40]],8),[0,0,0],[0,Math.PI/8,0]);cylinderY(roof,11.39,11.55,.09,.09,16);addMesh(roof,sphere(.16,24,16),[0,11.64,0]);cylinderY(roof,11.79,11.96,.028,.012,12);addMesh(roof,sphere(.025,12,8),[0,11.975,0]);push('roof','cap-finial',roof,'roof');
 if(ref){const ribs=batch();for(let j=0;j<8;j++){const a=(j+.5)*TAU/8;tube(ribs,[xyz(a,10.74,.966),xyz(a,10.92,.697),xyz(a,11.32,.245),xyz(a,11.40,.15)],.019,6);}push('roof','standing-seams',ribs,'metal');}
 return objects;
}
export function createLighthouseAssembly(opts={}){const o=options(opts),objects=createLighthouse(o),info=lighthouseInfo(o),groups=new Map();for(const v of objects){if(!groups.has(v.groupId))groups.set(v.groupId,[]);groups.get(v.groupId).push(v.id);}
 const inventory=[{id:o.id,type:'assembly',label:'Faro atlántico',objectIds:objects.map(x=>x.id),position:o.position},...Array.from(groups,([id,objectIds])=>({id,parentId:o.id,type:'lighthouse',label:id.slice(o.id.length+1),objectIds,position:o.position}))];
 return {objects,inventory,pointLight:{id:o.id+'-beacon',position:info.lampCenter,color:o.lightColor,intensity:o.lightIntensity},info};
}
