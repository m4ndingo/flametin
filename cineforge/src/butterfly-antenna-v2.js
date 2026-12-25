// Isolated antenna-pose refinement. Same actual anatomical roots, material,
// object identity, transforms and body pose. Only the two antenna mesh paths
// change; longer, raised curves keep the stalk legible at a high macro POV.
// No motion, species-exact length or sensory/optical behavior claimed.
import {mesh} from './geometry.js';
const TAU=2*Math.PI;
const vadd=(a,b)=>a.map((x,i)=>x+b[i]),vsub=(a,b)=>a.map((x,i)=>x-b[i]),mul=(a,s)=>a.map(x=>x*s);
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=a=>mul(a,1/Math.max(1e-14,Math.hypot(...a)));
const mix=(a,b,t)=>a+(b-a)*t;
function cubic(a,b,c,d,t){const s=1-t;return a.map((x,i)=>s*s*s*x+3*s*s*t*b[i]+3*s*t*t*c[i]+t*t*t*d[i]);}
const configs=Object.freeze({
 raised:{ctrl1:[.12,.40,-.05],ctrl2:[.34,.93,.12],tip:[.56,1.21,.34]},
 tall:{ctrl1:[.13,.45,-.04],ctrl2:[.34,1.10,.14],tip:[.60,1.44,.37]},
 arched:{ctrl1:[.055,.39,-.06],ctrl2:[.16,.90,.16],tip:[.39,1.13,.45]}
});
const cache=new WeakMap();
function posedMesh(root,side,pose){
 const o=configs[pose],absolute=(p)=>[root[0]+side*p[0],root[1]+p[1]+(side<0?.012:0),root[2]+p[2]];
 const controls=[root,absolute(o.ctrl1),absolute(o.ctrl2),absolute(o.tip)];
 const steps=64,sides=12,p=[],idx=[],rows=[],path=Array.from({length:steps+1},(_,i)=>cubic(...controls,i/steps));
 let n;
 const radius=t=>{
  if(t===0||t===1)return 0;
  // Relatively slender stalk; small terminal club thickens over its distal
  // 14% then tapers. Near-tip radii no wider than in base antenna.
  const taper=t>.93?Math.sqrt(Math.max(0,(1-t)/.07)):1;
  return (mix(.014,.0076,t)+.020*Math.exp(-(((t-.91)/.083)**2)))*taper;
 };
 for(let i=0;i<path.length;i++){
  const t=i/steps,tangent=norm(vsub(path[Math.min(i+1,steps)],path[Math.max(0,i-1)]));
  const proj=n?vsub(n,mul(tangent,dot(n,tangent))):[0,0,0];
  n=Math.hypot(...proj)>1e-10?norm(proj):norm(cross(Math.abs(tangent[1])<.9?[0,1,0]:[1,0,0],tangent));
  const b=cross(tangent,n),r=radius(t),pt=path[i];
  if(i===0||i===steps){const j=p.length/3;p.push(...pt);rows.push(Array(sides).fill(j));continue;}
  rows.push(Array.from({length:sides},(_,j)=>{const a=TAU*j/sides,k=p.length/3;p.push(...vadd(pt,vadd(mul(n,r*Math.cos(a)),mul(b,r*Math.sin(a)))));return k;}));
 }
 for(let i=0;i<rows.length-1;i++)for(let j=0;j<sides;j++){
  const q=(j+1)%sides,a=rows[i][j],b=rows[i][q],c=rows[i+1][j],d=rows[i+1][q];
  if(a!==b)idx.push(a,b,d);if(d!==c)idx.push(a,d,c);
 }
 const length=path.slice(1).reduce((s,x,i)=>s+Math.hypot(...vsub(x,path[i])),0);
 return {mesh:mesh(p,idx),path,root,tip:path.at(-1),length,maxRadius:Math.max(...Array.from({length:steps+1},(_,i)=>radius(i/steps)))};
}
export function applyButterflyAntennaRefinement(body,{pose='tall'}={}){
 if(!Object.hasOwn(configs,pose)||!body?.objects)throw Error('butterfly antenna pose');
 let byPose=cache.get(body);if(!byPose){byPose=new Map();cache.set(body,byPose);}
 if(byPose.has(pose))return byPose.get(pose);
 const antennas=[];
 const objects=body.objects.map(o=>{
  if(o.part!=='antenna-left'&&o.part!=='antenna-right')return o;
  const root=Array.from(o.mesh.positions.subarray(0,3)),side=o.part==='antenna-left'?-1:1;
  const a=posedMesh(root,side,pose);
  antennas.push({id:o.id,part:o.part,root:a.root,tip:a.tip,path:a.path,length:a.length,maxRadius:a.maxRadius});
  return {...o,mesh:a.mesh};
 });
 if(antennas.length!==2)throw Error('expected two antenna roots');
 const result={...body,objects,antennaRevision:pose,antennaLandmarks:antennas};
 byPose.set(pose,result);return result;
}
