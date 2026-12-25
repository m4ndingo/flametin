/** Surface-conforming bryophyte carpets. Units metres, normal points out;
 * +Z front uses u=X,v=Y, +Y top uses u=X,v=Z. Geometry is world-space.
 * No billboards, sprites or spherical tufts. Batches by material.
 */
import {mesh} from './geometry.js';
import {appendLeaf} from './organic-geometry.js';
import {add,sub,scale as mul,dot,cross,normalize as norm,clamp,smoothstep} from './math.js';
const TAU=Math.PI*2;
const validVec=v=>v?.length===3&&Array.from(v).every(Number.isFinite);
const finite=(x,lo,hi,name)=>{if(!Number.isFinite(x)||x<lo||x>hi)throw new RangeError('Invalid moss '+name);return x;};
const random=seed=>{let s=seed>>>0;return ()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);};
const mag=v=>Math.hypot(...v), mix=(a,b,t)=>a+(b-a)*t;
const basis=n=>{
  const a=Math.abs(n[0])<.9?[1,0,0]:[0,0,1],u=norm(sub(a,mul(n,dot(a,n))));
  let v=norm(cross(n,u));
  if(Math.abs(n[1])>.85&&v[2]<0)v=mul(v,-1);
  return [u,v];
};
function material(kind,c,rough,grain,humidity){
  return {kind,color:c.map(x=>x*(1-humidity*.11)),roughness:rough-humidity*.07,metallic:0,grain};
}
const palette=h=>({
 'carpet-shadow':material('moss',[.18,.245,.042],.92,.34,h),
 'carpet':material('moss',[.255,.345,.056],.90,.32,h),
 'carpet-ochre':material('moss',[.32,.39,.069],.91,.30,h),
 'rhizoids':material('default',[.17,.185,.049],.93,.12,h),
 'tips-old':material('leaf',[.30,.36,.069],.89,.06,h),
 'tips-green':material('leaf',[.29,.43,.075],.85,.055,h),
 'tips-fresh':material('leaf',[.43,.54,.097],.84,.045,h)
});
function accumulator(id,category,materials){
  const groups=new Map();
  function batch(part){if(!groups.has(part))groups.set(part,{p:[],i:[],n:[]});return groups.get(part);}
  function finish(){return Array.from(groups,([part,b])=>b.i.length?{
    id:id+':'+part,groupId:id,category,part,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],
    mesh:mesh(b.p,b.i,b.n.length===b.p.length?b.n:undefined),material:materials[part],castShadow:true
  }:null).filter(Boolean);}
  return {batch,finish};
}
function triangle(b,a,c,d,up,normals){
  const n=cross(sub(c,a),sub(d,a));
  if(mag(n)<1e-10)return false;
  const k=b.p.length/3;b.p.push(...a,...c,...d);if(normals)b.n.push(...normals.flat());
  if(up&&dot(n,up)<0)b.i.push(k,k+2,k+1);else b.i.push(k,k+1,k+2);
  return true;
}
function taperedStem(batch,p,tip,r,n){ // physical three-sided thread
  const [u,v]=basis(n);
  const a=Array.from({length:3},(_,j)=>{
    const t=j*TAU/3;return add(p,mul(add(mul(u,Math.cos(t)),mul(v,Math.sin(t))),r));
  });
  const k=batch.p.length/3;batch.p.push(...a.flat(),...tip);
  for(let i=0;i<3;i++){const j=(i+1)%3;if(dot(cross(sub(a[j],a[i]),sub(tip,a[i])),sub(a[i],p))<0)batch.i.push(k+i,k+3,k+j);else batch.i.push(k+i,k+j,k+3);}
}
const config={
 high:{rings:8,sectors:52,leafCount:5,shootsPerSquareMetre:23000,budgetFactor:1},
 medium:{rings:6,sectors:40,leafCount:4,shootsPerSquareMetre:15000,budgetFactor:.72},
 low:{rings:4,sectors:28,leafCount:3,shootsPerSquareMetre:7000,budgetFactor:.40}
};
/** Ragged basal mat, rhizoids and tiny lanceolate leaves attached individually.
 * sample(u,v) receives metre offsets in the patch plane and returns
 * {position,normal} on the real surface, or null for a hole. Faces spanning gaps
 * or discontinuities are rejected. coverage aliases density, position aliases center.
 */
export function createMossPatch(options={}){
  const {id='moss',seed=1,humidity=.65,lod='high',sample=null,maxTriangles=3000,thickness=.028,profile='standard'}=options;
  const bryophyte=profile==='bryophyte';if(!bryophyte&&profile!=='standard')throw new RangeError('Invalid moss profile');
  const center=options.center??options.position??[0,0,0],normal=options.normal??[0,0,1];
  const [w,h]=options.size??[options.width??.26,options.height??.15];
  const density=options.density??options.coverage??.8;
  if(typeof id!=='string'||!id||!Number.isInteger(seed)||!validVec(center)||!validVec(normal)||mag(normal)<1e-8||!config[lod]||sample!=null&&typeof sample!=='function')throw new RangeError('Invalid moss root');
  finite(w,.008,10,'width');finite(h,.008,10,'height');finite(density,0,1,'density');finite(humidity,0,1,'humidity');finite(thickness,.002,.10,'thickness');finite(maxTriangles,24,40000,'triangle cap');if(!Number.isInteger(maxTriangles))throw new RangeError('Integer moss triangle cap required');
  if(density===0)return [];
  const n=norm(normal),[u,v]=basis(n),rand=random(seed),p=Array.from({length:9},()=>rand()*TAU);
  const materials=palette(humidity);if(bryophyte)materials.carpet=material('moss',[.155,.235,.034],.91,.96,humidity);
  const b=accumulator(id,'moss',materials), cfg=config[lod];
  let triCount=0;const budget=Math.max(24,Math.floor(maxTriangles*cfg.budgetFactor));
  const radius=t=>(.4+.6*Math.sqrt(density))*clamp(.80+.105*Math.sin(3*t+p[0])+.085*Math.cos(5*t+p[1])+.055*Math.sin(9*t+p[2])+.044*Math.cos(15*t+p[3])+.023*Math.sin(23*t+p[4]),.48,1);
  const uv=(r,t)=>[r*radius(t)*w*.5*Math.cos(t),r*radius(t)*h*.5*Math.sin(t)];
  const pattern=(x,y)=>.5+.22*Math.sin(17*x+8*y+p[5])+.15*Math.sin(31*x-19*y+p[6])+.11*Math.cos(51*x+24*y+p[7]);
  const cover=(x,y,r)=>{
    const m=pattern(x/w,y/h), core=1-smoothstep(.70,1.0,r);
    return (.00065+thickness*(bryophyte?.085:.19)*core*(.46+.63*m))*mix(.65,1,density);
  };
  function query(x,y){
    const s=sample?sample(x,y):{position:add(add(center,mul(u,x)),mul(v,y)),normal:n};
    if(s==null)return null;
    if(!validVec(s.position)||!validVec(s.normal)||mag(s.normal)<1e-9)throw new Error('Moss sample must provide finite position and outward normal, or null');
    const sn=norm(s.normal);
    if(dot(sn,n)<.08)return null;
    return {p:Array.from(s.position),n:sn,x,y};
  }
  function raised(x,y,r){
    const s=query(x,y);
    if(!s)return null;
    return {...s,raised:add(s.p,mul(s.n,cover(x,y,r)))};
  }
  const adjacent=(a,c)=>{
    if(!a||!c)return false;
    const projected=Math.hypot(a.x-c.x,a.y-c.y),world=mag(sub(a.p,c.p));
    return world<=projected*2.35+.0024&&dot(a.n,c.n)>-.10;
  };
  function put(a,c,d){
    if(triCount>=budget||!adjacent(a,c)||!adjacent(c,d)||!adjacent(d,a))return;
    const q=query((a.x+c.x+d.x)/3,(a.y+c.y+d.y)/3);
    if(!q||!adjacent(a,q)||!adjacent(c,q)||!adjacent(d,q))return;
    const approx=mul(add(add(a.p,c.p),d.p),1/3);
    if(mag(sub(approx,q.p))>(bryophyte?.0019:Math.max(.005,Math.min(w,h)*.022)))return;
    if(bryophyte)for(const [v1,v2] of [[a,c],[c,d],[d,a]]){const m=query((v1.x+v2.x)*.5,(v1.y+v2.y)*.5);if(!m||mag(sub(m.p,mul(add(v1.p,v2.p),.5)))>.0024)return;}
    const m=pattern(q.x/w,q.y/h);
    const family=bryophyte?'carpet':m<.27?'carpet-shadow':m>.72?'carpet-ochre':'carpet';
    if(triangle(b.batch(family),a.raised,c.raised,d.raised,q.n,[a.n,c.n,d.n]))triCount++;
  }
  // Ring mesh with oscillating perimeter. Reserve majority of cap for leaves.
  let rings=cfg.rings,sectors=cfg.sectors;
  while(sectors*(2*rings-1)>Math.max(14,.29*budget)&&(rings>2||sectors>8)){if(rings>2&&rings>sectors/8)rings--;else if(sectors>8)sectors-=4;else rings--;}
  const rows=[];const core=raised(0,0,0);
  for(let j=1;j<=rings;j++){
    const row=[];
    for(let i=0;i<sectors;i++){
      const t=TAU*(i+.22*Math.sin(j*1.4+i*.81+p[8]))/sectors,r=j/rings;
      const [x,y]=uv(r,t);row.push(raised(x,y,r));
    }
    rows.push(row);
  }
  for(let i=0;i<sectors;i++){
    const k=(i+1)%sectors;
    put(core,rows[0][i],rows[0][k]);
    for(let j=1;j<rings;j++){
      put(rows[j-1][i],rows[j][i],rows[j][k]);put(rows[j-1][i],rows[j][k],rows[j-1][k]);
    }
  }
  // Clustered shoots follow a moisture field with sparse feathering at edge.
  const leafCount=bryophyte?Math.max(2,cfg.leafCount-2):cfg.leafCount;
  const perShoot=3+leafCount*4;
  const byArea=Math.round(w*h*.63*cfg.shootsPerSquareMetre*density);
  const count=Math.max(0,Math.min(byArea,Math.floor((budget-triCount)/perShoot)));
  let grown=0;
  for(let attempt=0;attempt<count*15+16&&grown<count;attempt++){
    const theta=rand()*TAU,r=Math.sqrt(rand())*.995;
    const [x,y]=uv(r,theta);
    const field=pattern(x/w,y/h);
    if(rand()>(.32+.67*field)*(1-.65*smoothstep(.79,1,r)))continue;
    const q=query(x,y);if(!q)continue;
    const [a,c]=basis(q.n),az=rand()*TAU,flow=norm(sub([0,-1,0],mul(q.n,dot([0,-1,0],q.n))));
    const drift=norm(add(add(mul(a,Math.cos(az)),mul(c,Math.sin(az))),mul(flow,.55)));
    const root=add(q.p,mul(q.n,-.00035));
    const rise=thickness*(.20+.50*rand())*mix(.58,1,1-smoothstep(.15,1,r));
    const stemTip=add(add(root,mul(q.n,rise)),mul(drift,rise*(.65+.65*rand())));
    taperedStem(b.batch('rhizoids'),root,stemTip,Math.max(.00011,Math.min(rise*.045,.00068)),q.n);
    triCount+=3;
    const tone=field+(.30*rand()-.15);
    const family=tone<.32?'tips-old':tone>.68?'tips-fresh':'tips-green';
    const leafBatch=b.batch(family);
    for(let j=0;j<leafCount;j++){
      const t=.18+.67*j/Math.max(1,leafCount-1);
      const base=add(root,mul(sub(stemTip,root),t));
      const angle=az+j*2.39996323+(rand()-.5)*.49;
      const out=add(mul(a,Math.cos(angle)),mul(c,Math.sin(angle)));
      const direction=norm(add(out,mul(q.n,.30+.50*rand()+.32*t)));
      const len=Math.max(.0010,Math.min(bryophyte?.014:.010,rise*((bryophyte?.66:.40)+.26*rand())*(1-.18*t)));
      appendLeaf(leafBatch,base,direction,len,len*(.12+.05*rand()),{segments:2,up:q.n,curve:.08,fold:.28,serration:0,droop:.10,taper:1.55,seed:(seed+grown*19+j)|0});
      triCount+=4;
    }
    grown++;
  }
  const out=b.finish();
  if(out.reduce((t,o)=>t+o.mesh.indices.length/3,0)>maxTriangles)throw new Error('Moss triangle budget exceeded');
  return out;
}
/** Sparse small pioneer herbs for wall base. Roots on stated ground plane. */
export function createGroundHerbs({id='ground-herbs',position=[0,0,0],seed=1,scale=1,maxTriangles=450}={}){
  if(typeof id!=='string'||!validVec(position)||!Number.isInteger(seed)||!Number.isInteger(maxTriangles))throw new RangeError('Invalid herbs options');
  finite(scale,.1,10,'herb scale');finite(maxTriangles,30,4000,'herb budget');
  const rand=random(seed),mp=palette(.4),b=accumulator(id,'ground-herbs',mp), count=Math.min(11,Math.floor(maxTriangles/27));
  for(let i=0;i<count;i++){
    const az=rand()*TAU,r=.07*Math.sqrt(rand())*scale;
    const root=add(position,[r*Math.cos(az),-.0007*scale,r*Math.sin(az)]);
    const ang=rand()*TAU,d=[Math.cos(ang),0,Math.sin(ang)],h=(.037+rand()*.067)*scale;
    const tip=add(add(root,[0,h,0]),mul(d,h*.35));
    taperedStem(b.batch('rhizoids'),root,tip,.0008*scale,[0,1,0]);
    const family=i%4===0?'tips-old':i%3===0?'tips-fresh':'tips-green';
    for(let j=0;j<3;j++){
      const a=ang+j*2.4,base=add(root,mul(sub(tip,root),.20+.25*j)),len=(.016+.015*rand())*scale;
      appendLeaf(b.batch(family),base,norm([Math.cos(a),.40+rand()*.4,Math.sin(a)]),len,len*.20,{segments:3,up:[0,1,0],curve:.12,droop:.10,fold:.23,serration:.035,seed:(seed+i*17+j)|0});
    }
  }
  return b.finish();
}
