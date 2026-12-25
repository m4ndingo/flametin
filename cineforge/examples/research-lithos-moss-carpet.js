import {film as current} from './research-lithos-active.js';
import {makeMossSurfaceSampler,createBryophyteCarpet} from '../src/bryophyte-carpet.js';
const source=current.frame(4),groups=new Map();
for(const o of source.objects)if(o.category==='moss'){if(!groups.has(o.groupId))groups.set(o.groupId,[]);groups.get(o.groupId).push(o);}
const stones=source.objects.filter(o=>o.id.startsWith('lithos-stone-'));
const front=makeMossSurfaceSampler(stones,2),top=makeMossSurfaceSampler(stones,1);
const records=current.inventory.filter(o=>o.type==='moss'&&groups.has(o.id)).map(g=>{
 const axis=g.id.includes('-top-')?1:2,other=axis===1?2:1,center=g.position,extent=[0,0];
 for(const o of groups.get(g.id))for(let j=0;j<o.mesh.positions.length;j+=3){extent[0]=Math.max(extent[0],Math.abs(o.mesh.positions[j]-center[0]));extent[1]=Math.max(extent[1],Math.abs(o.mesh.positions[j+other]-center[other]));}
 const size=extent.map(x=>Math.max(.05,x*2.15)),distance=Math.hypot(...center.map((x,k)=>x-source.camera.eye[k])),weight=size[0]*size[1]/Math.max(1,distance**.90);
 return {id:g.id,axis,other,center,size,seed:g.seed,distance,weight};
});
const totalBudget=145000,minimum=500,sum=records.reduce((s,a)=>s+a.weight,0),remaining=totalBudget-minimum*records.length,patches=new Map();
for(const r of records){
 const sample=(u,v)=>{const q=r.axis===1?top(r.center[0]+u,r.center[2]+v):front(r.center[0]+u,r.center[1]+v);
  if(!q||r.axis===2&&q.position[2]<.055)return null;return q;};
 const maxTriangles=minimum+Math.floor(remaining*r.weight/sum),lod=r.distance<4.2?'medium':'low';
 const objects=createBryophyteCarpet({id:r.id,center:r.center,normal:r.axis===1?[0,1,0]:[0,0,1],size:r.size,seed:r.seed,density:.99,humidity:.7,maxTriangles,lod,sample});
 patches.set(r.id,objects);
}
export function attachBryophyteCarpet(f){const seen=new Set();return {...f,objects:f.objects.flatMap(o=>{if(o.category!=='moss')return[o];if(seen.has(o.groupId))return[];seen.add(o.groupId);return patches.get(o.groupId)??[];})};}
const inventory=current.inventory.map(g=>patches.has(g.id)?{...g,objectIds:patches.get(g.id).map(o=>o.id)}:g);
export const film={...current,id:'lithos-moss-carpet',title:'LITHOS · Briofitas adheridas',description:'Revisión aislada de musgo: frondas finas que siguen la piedra fracturada real, sin superficies verdes planas.',inventory,frame:t=>attachBryophyteCarpet(current.frame(t))};
export const evidence={sourceTriangles:source.objects.filter(o=>o.category==='moss').reduce((s,o)=>s+o.mesh.indices.length/3,0),candidateTriangles:[...patches.values()].flat().reduce((s,o)=>s+o.mesh.indices.length/3,0),groups:records.length,nonempty:[...patches.values()].filter(x=>x.length).length,patches:records.map(r=>({...r,triangles:(patches.get(r.id)??[]).reduce((s,o)=>s+o.mesh.indices.length/3,0)}))};
const rep=records.find(r=>r.id==='lithos-moss-seam-2-3')??records.find(r=>patches.get(r.id)?.length);
const c=rep.center,substrate=stones.filter(o=>Math.abs(o.position[0]-c[0])<1.1&&Math.abs(o.position[1]-c[1])<.52);
const diagnosticFrame={...source,objects:substrate,camera:{...source.camera,eye:[c[0]+.17,c[1]+.08,c[2]+.83],target:[c[0],c[1],c[2]],fov:36,near:.01,far:10},sun:{...source.sun,direction:[-.45,.65,.60],color:[1,1,1],intensity:2.1},environment:{...source.environment,skyTop:[.25,.25,.25],skyHorizon:[.30,.30,.30],fogDensity:0,ambient:.65,exposure:1},shadowTarget:c,shadowRadius:2};
const prior=groups.get(rep.id),next=patches.get(rep.id);
const gray=o=>{const c=o.material.color,l=.2126*c[0]+.7152*c[1]+.0722*c[2];return {...o,material:{...o.material,color:[l,l,l]}};};
const diagnostic=(id,objects)=>({...current,id,title:id,inventory:[],frame:()=>({...diagnosticFrame,objects:[...substrate,...objects]})});
export const films=[film,diagnostic('lithos-moss-before-green',prior),diagnostic('lithos-moss-after-green',next),diagnostic('lithos-moss-before-grey',prior.map(gray)),diagnostic('lithos-moss-after-grey',next.map(gray))];
export default film;
