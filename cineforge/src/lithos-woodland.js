/** Procedural dark broadleaf woodland behind a masonry study. Pure geometry;
 * irregular tapering trunks, branch forks and individual elliptical leaves.
 * No environment photographs, billboards, opaque canopy spheres or blur. */
import {mesh} from './geometry.js';
import {appendLeaf} from './organic-geometry.js';
const TAU=Math.PI*2,add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,n)=>a.map(v=>v*n),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>mul(a,1/(Math.hypot(...a)||1));
function rng(seed){let n=seed>>>0;return()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);}
const mat=(color,grain,kind)=>({color,roughness:.91,metallic:0,grain,kind});
const bark=[mat([.18,.16,.12],.55,'bark'),mat([.14,.135,.11],.66,'bark'),mat([.23,.20,.14],.51,'bark')];
const foliage=[mat([.11,.19,.055],.20,'leaf'),mat([.15,.24,.065],.18,'leaf'),mat([.07,.145,.045],.23,'leaf'),mat([.21,.30,.080],.16,'leaf')];
const batch=()=>({p:[],i:[]});
function tube(out,centers,radii,sides=8,seed=1){
 const offset=out.p.length/3,phase=(seed%181)/181*TAU;
 for(let j=0;j<centers.length;j++){
  const t=unit(sub(centers[Math.min(j+1,centers.length-1)],centers[Math.max(0,j-1)])),a=unit(cross(Math.abs(t[1])>.85?[1,0,0]:[0,1,0],t)),b=cross(t,a);
  for(let k=0;k<sides;k++){const theta=TAU*k/sides,rr=radii[j]*(1+.095*Math.sin(3*theta+phase)+.055*Math.cos(5*theta-j*.4));out.p.push(...add(centers[j],add(mul(a,rr*Math.cos(theta)),mul(b,rr*Math.sin(theta)))));}
  if(j>0)for(let k=0;k<sides;k++){const a=offset+(j-1)*sides+k,b=offset+(j-1)*sides+(k+1)%sides,c=b+sides,d=a+sides;out.i.push(a,b,c,a,c,d);}
 }
 // Close tapered tip and root. Winding consistent with actual tube.
 const c0=out.p.length/3;out.p.push(...centers[0]);const c1=out.p.length/3;out.p.push(...centers.at(-1));
 for(let j=0;j<sides;j++){let k=(j+1)%sides;out.i.push(c0,offset+k,offset+j);const end=offset+(centers.length-1)*sides;out.i.push(c1,end+j,end+k);}
}
export function createLithosWoodland({seed=9711,treeCount=18}={}){
 if(!Number.isInteger(seed)||!Number.isInteger(treeCount)||treeCount<4||treeCount>50)throw Error('invalid woodland backdrop settings');
 const rand=rng(seed),range=(a,b)=>a+(b-a)*rand(),out=[],inventory=[];
 for(let j=0;j<treeCount;j++){
  // Trunks staggered behind the wall, dense toward the far-left end where
  // the upper contour reveals patches of actual foliage.
  const layer=j%3,x=-11.8+j*(11.2/(treeCount-1))+range(-.34,.34),z=-1.05-layer*2.7-range(.15,1.4),h=range(4.2,7.6),radius=range(.12,.31),lean=[range(-.80,.80),0,range(-.46,.46)],root=[x,.13,z],pts=[],rr=[];
  const wood=batch(),leaves=foliage.map(batch),barkMat=bark[j%3];
  for(let k=0;k<=9;k++){const t=k/9;pts.push(add(root,[lean[0]*t+.11*Math.sin(t*5+j*.33)*t,h*t,lean[2]*t+.10*Math.sin(t*6-j*.8)*t]));rr.push(Math.max(.012,radius*(1-.89*t)**.84+.07*Math.exp(-t*16)));}
  tube(wood,pts,rr,10,seed+j);
  for(let k=0;k<8;k++){
   const t=.28+.64*k/7,base=pts[Math.min(9,Math.round(t*9))],phi=k*2.399+j*.47+range(-.38,.38),L=range(.72,1.66)*(1-.32*t),dir=[Math.cos(phi),range(.18,.67),Math.sin(phi)],mid=add(base,[dir[0]*L*.45,dir[1]*L*.26,dir[2]*L*.45]),end=add(base,[dir[0]*L,dir[1]*L,dir[2]*L]);
   tube(wood,[base,mid,end],[radius*.25*(1-t*.5),radius*.09,.009],7,seed+j*11+k);
   for(let b=0;b<3;b++){
    const a=phi+range(-1.35,1.35),twig=add(end,[Math.cos(a)*range(.3,.76),range(.13,.49),Math.sin(a)*range(.3,.76)]);tube(wood,[end,twig],[.023,.004],5,seed+j*33+b);
    // Dense, irregular foliage around actual twig ends. Distinct leaf
    // polygons give fine silhouette interruptions without distant billboards.
    for(let n=0;n<36;n++){
     const angle=range(0,TAU),rad=Math.sqrt(rand())*range(.20,.68),p=add(twig,[Math.cos(angle)*rad,range(-.26,.33),Math.sin(angle)*rad]),af=range(0,TAU),size=range(.12,.25),basis=[Math.cos(af),range(-.39,.46),Math.sin(af)];
     appendLeaf(leaves[(j+k+n)%4],p,basis,size,size*.31,{segments:2,curve:.14,fold:.20,serration:.035,asymmetry:.07,seed:seed+j*313+k*27+b*43+n});
    }
   }
  }
  const id='lithos-woodland-tree-'+j,objs=[{id:id+'-wood',groupId:id,category:'woodland',part:'trunk-and-branches',mesh:mesh(wood.p,wood.i),material:barkMat,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true},...leaves.flatMap((l,i)=>l.i.length?[{id:id+'-leaf-'+i,groupId:id,category:'woodland',part:'leaf-canopy',mesh:mesh(l.p,l.i),material:foliage[i],position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true}]:[])];
  out.push(...objs);inventory.push({id,type:'woodland',label:'Árbol de fondo '+(j+1),objectIds:objs.map(o=>o.id),position:root,seed:seed+j});
 }
 return {objects:out,inventory};
}
