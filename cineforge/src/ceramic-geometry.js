// Handmade hollow ceramics in metres. Shared manifold ring topology, cap poles,
// round lip & inner base. Mug handle is welded into two holes cut only in outer wall.
import {mesh} from './geometry.js';
const TAU=Math.PI*2,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),add=(a,b)=>a.map((v,k)=>v+b[k]),sub=(a,b)=>a.map((v,k)=>v-b[k]),mul=(a,s)=>a.map(v=>v*s),norm=a=>mul(a,1/(Math.hypot(...a)||1)),mix=(a,b,t)=>a+(b-a)*t;
const mat=(color,roughness,grain=.12)=>({color,roughness,grain,metallic:0});
const VASE={body:mat([.35,.355,.175],.24,.19),inner:mat([.30,.305,.15],.29,.17),foot:mat([.57,.43,.28],.75,.16)};
const CUP={body:mat([.77,.71,.58],.32,.16),inner:mat([.74,.69,.56],.29,.13),foot:mat([.66,.53,.39],.73,.14)};
function validate(o,type){
 const {id=type,position=[0,0,0],seed=1,yaw=0,height=type==='vase'?.29:type==='cup'?.095:.018,radius=type==='vase'?.105:type==='cup'?.06:.09,wall=type==='vase'?.007:.005,materials={},segments=96,profile='classic',seatHeight=null}=o;
 if(typeof id!=='string'||!id||position.length!==3||!Array.from(position).every(Number.isFinite)||!Number.isInteger(seed)||!Number.isFinite(yaw)||![height,radius,wall].every(v=>Number.isFinite(v)&&v>0)||!Number.isInteger(segments)||segments<48||segments>192||segments%4||type!=='saucer'&&(wall>radius*.22||wall>height*.16))throw RangeError('ceramic dimensions');
 if(!['classic',...(type==='vase'?['full-belly']:type==='saucer'?['broad-dish']:[])].includes(profile)||seatHeight!=null&&(type!=='saucer'||!Number.isFinite(seatHeight)||seatHeight<height*.30||seatHeight>height*.65))throw RangeError('ceramic profile or seat');
 return {id,position:Array.from(position),seed,yaw,height,radius,wall,segments,profile,seatHeight,materials:{...(type==='vase'?VASE:CUP),...materials}};
}
function monotone(points){const n=points.length,d=points.slice(1).map((p,i)=>(p[1]-points[i][1])/(p[0]-points[i][0])),m=Array(n);m[0]=d[0];m[n-1]=d.at(-1);
 for(let i=1;i<n-1;i++)m[i]=d[i-1]*d[i]<=0?0:2*d[i-1]*d[i]/(d[i-1]+d[i]);
 return y=>{y=clamp(y,points[0][0],points.at(-1)[0]);let i=0;while(i<n-2&&y>points[i+1][0])i++;const [a,x]=points[i],[b,z]=points[i+1],h=b-a,t=(y-a)/h,t2=t*t,t3=t2*t;return (2*t3-3*t2+1)*x+(t3-2*t2+t)*h*m[i]+(-2*t3+3*t2)*z+(t3-t2)*h*m[i+1];};}
function vesselProfile(o,isCup){
 const {height:H,radius:R,wall:W}=o,full=!isCup&&o.profile==='full-belly',rimThickness=full?W*1.18:W,footTop=isCup?.055*H:.027*H,lipY=H-rimThickness*.5,outerRows=isCup?60:76;
 const curve=monotone(isCup?[[0,.665],[.11,.76],[.30,.875],[.56,.958],[.79,.991],[1,1]]:full?[[0,.655],[.035,.662],[.09,.681],[.19,.752],[.31,.861],[.44,.957],[.55,1],[.62,.990],[.69,.955],[.76,.856],[.815,.744],[.865,.635],[.91,.575],[.945,.579],[.976,.610],[1,.638]]:[[0,.605],[.08,.64],[.25,.80],[.43,.95],[.57,1],[.67,.967],[.76,.81],[.84,.65],[.90,.57],[.96,.575],[1,.62]]);
 const radius=y=>R*curve((y-footTop)/(lipY-footTop));
 const start=radius(footTop),footY=isCup?.023*H:.014*H;
 const rows=[],put=(r,y,role)=>rows.push({r,y,role});
 put(0,footY,'foot');put(start*.73,footY,'foot');put(start*.80,footY*.60,'foot');put(start*.82,0,'foot');put(start*.94,0,'foot');put(start*.985,footY*.30,'foot');put(start,footY,'foot');
 const first=rows.length;
 for(let j=0;j<=outerRows;j++){const y=mix(footTop,lipY,j/outerRows);put(radius(y),y,'body');}
 const lipOuter=radius(lipY),lipR=rimThickness*.5;
 for(let k=1;k<=10;k++){const a=Math.PI*k/10;put(lipOuter-lipR+lipR*Math.cos(a),lipY+lipR*Math.sin(a),k===10?'inner':'body');}
 const floor=isCup?H*.105:H*.054,round=Math.min(W*.80,floor*.42),lastY=floor+round;
 const innerRadius=y=>{const t=clamp((lipY-y)/(H*.16),0,1),dy=Math.max(.00025,H*.002),s=(radius(y+dy)-radius(y-dy))/(2*dy),offset=full?mix(rimThickness,W*Math.min(1.35,Math.sqrt(1+s*s)),t):W*mix(1,Math.min(1.35,Math.sqrt(1+s*s)),t);return radius(y)-offset;};
 const innerRows=isCup?52:66;
 for(let j=1;j<=innerRows;j++){const y=mix(lipY,lastY,j/innerRows);put(innerRadius(y),y,'inner');}
 const rb=innerRadius(lastY);
 for(let k=1;k<=7;k++){const a=Math.PI*.5*k/7;put(rb-round+round*Math.cos(a),floor+round-round*Math.sin(a),'inner');}
 put(Math.max(.004,rb*.45),floor,'inner');put(0,floor,'inner');
 return {rows,first,outerRows,lipY,footTop,floor};
}
function saucerProfile(o){
 const H=o.height,R=o.radius,seat=o.seatHeight??H*4/9;
 if(o.profile==='broad-dish'){
  const top=f=>mix(seat,H,f),pts=[[0,H*.15,'foot'],[.30,H*.15,'foot'],[.34,H*.065,'foot'],[.36,0,'foot'],[.47,0,'foot'],[.53,H*.10,'foot'],[.60,H*.16,'body'],[.70,H*.23,'body'],[.80,H*.34,'body'],[.88,H*.46,'body'],[.94,H*.61,'body'],[.978,H*.77,'body'],[1,H*.89,'body'],[.995,H*.965,'body'],[.981,H,'body'],[.966,H*.98,'inner'],[.94,top(.86),'inner'],[.90,top(.72),'inner'],[.85,top(.55),'inner'],[.80,top(.38),'inner'],[.72,top(.15),'inner'],[.66,top(.04),'inner'],[.60,seat,'inner'],[.33,seat,'inner'],[0,seat,'inner']];
  const rows=[];for(let j=0;j<pts.length-1;j++){const a=pts[j],b=pts[j+1],num=j===0||j===pts.length-2?1:3;for(let k=0;k<num;k++){const t=k/num;rows.push({r:mix(a[0],b[0],t)*R,y:mix(a[1],b[1],t),role:a[2]});}}rows.push({r:0,y:seat,role:'inner'});return {rows,seat};
 }
 const pts=[[0,.19,'foot'],[.33,.19,'foot'],[.37,.07,'foot'],[.39,0,'foot'],[.49,0,'foot'],[.52,.10,'foot'],[.68,.22,'body'],[.83,.38,'body'],[.95,.68,'body'],[.992,.88,'body'],[1,.965,'body'],[.993,1,'body'],[.98,.97,'inner'],[.94,.88,'inner'],[.86,.68,'inner'],[.75,.49,'inner'],[.62,4/9,'inner'],[.33,4/9,'inner'],[0,4/9,'inner']];
 const rows=[];for(let j=0;j<pts.length-1;j++){const a=pts[j],b=pts[j+1],num=j===0||j===pts.length-2?1:3;for(let k=0;k<num;k++){const t=k/num;rows.push({r:mix(a[0],b[0],t)*R,y:o.seatHeight==null?mix(a[1],b[1],t)*H:(()=>{const f=mix(a[1],b[1],t);return f<=4/9?seat*f/(4/9):mix(seat,H,(f-4/9)/(1-4/9));})(),role:a[2]});}}rows.push({r:0,y:seat,role:'inner'});return {rows,seat};
}
function construct(o,type){
 const cup=type==='cup',profile=type==='saucer'?saucerProfile(o):vesselProfile(o,cup),{rows}=profile,S=o.segments,phase=((Math.imul(o.seed,1664525)+1013904223)>>>0)/4294967296*TAU,P=[],indices=[],labels=[],rings=[];
 const pAt=j=>P.slice(j*3,j*3+3),idx=(j,k)=>rings[j][((k%S)+S)%S],tri=(a,b,c,role)=>{if(a===b||b===c||a===c)return;indices.push(a,b,c);labels.push(role);};
 for(const {r,y} of rows){const row=[];if(r<1e-10){const p=P.length/3;P.push(0,y,0);for(let k=0;k<S;k++)row.push(p);}else for(let k=0;k<S;k++){const a=k*TAU/S,w=.0045*Math.sin(3*a+phase+y*19)+.0023*Math.sin(7*a-phase+y*32)+.0018*Math.sin(y*TAU/.012+phase)*Math.sin(a*2+phase),r1=r*(1+w);row.push(P.length/3);P.push(r1*Math.cos(a),y,r1*Math.sin(a));}rings.push(row);}
 let upper,lower,kw;
 if(cup){const yToRow=y=>profile.first+Math.round((y-profile.footTop)/(profile.lipY-profile.footTop)*profile.outerRows);
  const half=Math.max(2,Math.round(o.height*.064/(profile.lipY-profile.footTop)*profile.outerRows)),kHalf=Math.max(2,Math.round(o.radius*.11/(o.radius*TAU/S)));kw=kHalf;const up=yToRow(o.height*.79),lo=yToRow(o.height*.27);upper=[up-half,up+half];lower=[lo-half,lo+half];
  if(lower[0]<profile.first||upper[1]>profile.first+profile.outerRows||lower[1]>=upper[0])throw Error('handle holes overlap');
 }
 const insideK=k=>k<kw||k>=S-kw,insideJ=(j,range)=>j>=range[0]&&j<range[1];
 for(let j=0;j<rows.length-1;j++)for(let k=0;k<S;k++){
  if(cup&&insideK(k)&&(insideJ(j,upper)||insideJ(j,lower)))continue;
  const a=idx(j,k),b=idx(j,k+1),c=idx(j+1,k),d=idx(j+1,k+1);tri(a,c,d,rows[j].role);tri(a,d,b,rows[j].role);
 }
 if(cup){
  const [a,b]=upper,[l,h]=lower,per=[];
  for(let j=a;j<b;j++)per.push([j,-kw]);
  for(let k=-kw;k<kw;k++)per.push([b,k]);
  for(let j=b;j>a;j--)per.push([j,kw]);
  for(let k=kw;k>-kw;k--)per.push([a,k]);
  const top=per.map(([j,k])=>idx(j,k)),bottom=per.map(([j,k])=>idx(h-(j-a),k)),center=ring=>mul(ring.reduce((s,j)=>add(s,pAt(j)),[0,0,0]),1/ring.length);
  const A=center(top),D=center(bottom),reach=o.radius*.94,B=add(A,[reach,o.height*.13,0]),C=add(D,[reach,-o.height*.115,0]);
  const point=t=>add(add(mul(A,(1-t)**3),mul(B,3*(1-t)**2*t)),add(mul(C,3*(1-t)*t*t),mul(D,t**3)));
  const tangent=t=>norm(add(add(mul(sub(B,A),3*(1-t)**2),mul(sub(C,B),6*(1-t)*t)),mul(sub(D,C),3*t*t)));
  const angles=top.map(k=>{const p=sub(pAt(k),A);return Math.atan2(p[2],p[1]);}),sweep=[top],steps=32;
  for(let j=1;j<steps;j++){const t=j/steps,m=point(t),f=tangent(t),u=norm([-f[1],f[0],0]),v=[0,0,1],radius=o.radius*(.102+.013*Math.cos(t*TAU));const ring=[];
   for(const a of angles){ring.push(P.length/3);P.push(...add(m,add(mul(u,radius*Math.cos(a)),mul(v,radius*.92*Math.sin(a)))));}sweep.push(ring);}
  sweep.push(bottom);
  for(let j=0;j<sweep.length-1;j++)for(let k=0;k<top.length;k++){const z=(k+1)%top.length,a=sweep[j][k],b=sweep[j][z],c=sweep[j+1][k],d=sweep[j+1][z];tri(a,b,d,'body');tri(a,d,c,'body');}
 }
 const whole=mesh(P,indices);
 return {mesh:whole,labels,profile,dimensions:{height:o.height,radius:o.radius,wall:o.wall}};
}
function assemble(o,type){const c=construct(o,type),groups=new Map();for(let j=0;j<c.labels.length;j++){let role=c.labels[j];if(!groups.has(role))groups.set(role,[]);groups.get(role).push(...c.mesh.indices.subarray(j*3,j*3+3));}
 return [...groups].map(([part,ix])=>({id:o.id+'-'+part,groupId:o.id,category:'ceramic',part,mesh:{positions:c.mesh.positions,normals:c.mesh.normals,indices:new Uint32Array(ix)},material:o.materials[part],position:o.position,rotation:[0,o.yaw,0],scale:[1,1,1],castShadow:true}));
}
export const createCeramicVase=o=>assemble(validate(o??{},'vase'),'vase');
export const createCeramicCup=o=>assemble(validate(o??{},'cup'),'cup');
export const createCeramicSaucer=o=>assemble(validate(o??{},'saucer'),'saucer');
export function createCeramicWholeMesh(type,opts={}){if(!['vase','cup','saucer'].includes(type))throw RangeError('ceramic form');return construct(validate(opts,type),type);}
export function ceramicSaucerSeat(opts={}){const o=validate(opts,'saucer');return o.seatHeight??o.height*4/9;}
