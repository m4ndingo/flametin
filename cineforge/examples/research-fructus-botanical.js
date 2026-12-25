/** FRUCTUS r2 candidate. Reuse every non-fruit object/material and the exact
 * released camera/light/environment. Isolate fruit geometry in the profile
 * descriptor; separately correct sampled support in the placement descriptor.
 */
import {film as released} from './research-fructus.js';
import {createBotanicalFruit} from '../src/botanical-fruit.js';
const baseFrame=released.frame(4),fruitTypes=new Set(['apple','pear','orange']);
const fruitItems=released.inventory.filter(g=>fruitTypes.has(g.type)).map(g=>({g,shape:createBotanicalFruit({type:g.type,width:g.dimensions[0],height:g.dimensions[1],depth:g.dimensions[2],seed:g.seed})}));
const byId=new Map(fruitItems.map(q=>[q.g.id,q])),floorY=.96+.034*.35,rimY=.96+.25*.35;
const guard=.00018;
function pairGap(a,pos,b,bpos){const dx=bpos[0]-pos[0],dz=bpos[2]-pos[2],distance=Math.hypot(dx,dz),az=Math.atan2(dz,dx),lo=Math.max(pos[1],bpos[1]),hi=Math.min(pos[1]+a.shape.dimensions[1],bpos[1]+b.shape.dimensions[1]);
 if(hi-lo<.00003)return Infinity;
 const n=Math.max(16,Math.ceil((hi-lo)/.0025));let gap=Infinity;
 for(let k=0;k<=n;k++){const y=lo+(hi-lo)*k/n,ra=a.shape.supportAt(Math.min(a.shape.dimensions[1],Math.max(0,y-pos[1])),az),rb=b.shape.supportAt(Math.min(b.shape.dimensions[1],Math.max(0,y-bpos[1])),az+Math.PI);gap=Math.min(gap,distance-ra-rb);}
 return gap;
}
function wallMargin(q,pos,every=4){const p=q.shape.parts[0].mesh.positions;let min=Infinity;
 for(let i=0;i<p.length;i+=3*every){const y=pos[1]+p[i+1];if(y>=rimY-.001)continue;const t=Math.max(0,Math.min(1,(y-.96)/(.25*.35))),r=.78+.22*Math.sin(t*Math.PI*.5),rx=.28875*r-.003,rz=.1925*r-.003,x=pos[0]+p[i],z=pos[2]+p[i+2];const ratio=Math.hypot(x/rx,z/rz);min=Math.min(min,(1-ratio)*Math.min(rx,rz));}
 return min;
}
const placed=[];
// Sample body sections in the original fruit order; seek the lowest supported
// arrangement within bounded distances of the original authored centers.
// This is an approximate geometric packing test, not a friction/rigid-body solver.
for(let idx=0;idx<fruitItems.length;idx++){
 const q=fruitItems[idx],home=q.g.position,delta=idx>=11?.016:.009,steps=idx>=11?9:5;
 let best=null;
 const candidates=[];for(let a=-steps;a<=steps;a++)for(let b=-steps;b<=steps;b++){candidates.push([home[0]+a*delta,home[2]+b*delta]);}
 if(idx>=11)for(let a=-9;a<=9;a++)for(let b=-6;b<=6;b++)candidates.push([a*.022,b*.023]);
 function assess(x,z){
  if((x/.245)**2+(z/.155)**2>1.10)return;
  const gapAt=y=>placed.reduce((g,p)=>Math.min(g,pairGap(q,[x,y,z],p.q,p.position)),Infinity);
  let y=floorY,gap=gapAt(y);if(gap<guard){let lo=y;
   for(let j=0;j<90&&gap<guard;j++){lo=y;y+=.0025;gap=gapAt(y);}
   if(gap<guard)return;
   for(let j=0;j<10;j++){const m=(lo+y)/2;if(gapAt(m)<guard)lo=m;else y=m;}
  }
  if(y-floorY>.115)return;
  const pos=[x,y,z];if(wallMargin(q,pos,3)<-.0010)return;
  const contacts=y-floorY<.0005?['basket']:placed.filter(p=>pairGap(q,[x,y-.0017,z],p.q,p.position)<guard).map(p=>p.q.g.id);
  if(!contacts.length)return;
  const displacement=Math.hypot(x-home[0],z-home[2]),gaps=placed.map(p=>pairGap(q,pos,p.q,p.position)).sort((a,b)=>a-b),secondGap=Math.min(.04,gaps[1]??.04);
  const singlePenalty=y-floorY>.012?.95*secondGap+(contacts.length===1?.012:0):0;
  const backPenalty=idx===12?Math.max(0,-z-.06)*.35:0;
  const score=y-floorY+(idx>=11?.17:.37)*displacement+singlePenalty+backPenalty;
  if(!best||score<best.score)best={q,position:pos,contacts,score,wallMargin:wallMargin(q,pos,1),pairGap:gapAt(y)};
 }
 for(const c of candidates)assess(...c);
 if(best&&best.position[1]>floorY+.005){const [x,,z]=best.position;for(let a=-3;a<=3;a++)for(let b=-3;b<=3;b++)assess(x+a*.0015,z+b*.0015);}
 if(!best)throw Error('No supported placement for '+q.g.id);placed.push(best);
}
const updatedById=new Map(placed.map(p=>[p.q.g.id,p]));
function make(kind){const rec=kind==='profile'?null:updatedById;const objects=baseFrame.objects.map(o=>{
 const q=byId.get(o.groupId);if(!q)return o;const part=q.shape.parts.find(p=>p.part===o.part);if(!part)throw Error('Missing part '+o.id);
 const position=rec?.get(q.g.id).position??q.g.position;
 return {...o,mesh:part.mesh,position:position.map((x,i)=>x+part.position[i]),rotation:part.rotation,scale:part.scale};
 });
 const inventory=released.inventory.map(g=>fruitTypes.has(g.type)?{...g,position:rec?.get(g.id).position??g.position,supportIds:rec?.get(g.id).contacts??g.supportIds}:g);
 const id=kind==='profile'?'fructus-botanical-profile':'fructus-botanical';
 return {...released,id,title:kind==='profile'?'FRUCTUS · Perfiles botánicos (pose original)':'FRUCTUS · Fruta botánica y apoyos',description:'Revisión geométrica separada: perfiles y tallos botánicos; soporte muestreado de cuerpos. Conserva cesta, puesto, cámara, luz, materiales y semillas.',inventory,frame(t){return {...released.frame(t),objects};}};
}
export const profileFilm=make('profile'),film=make('supported');
export const films=[film,profileFilm];
export const botanicalPlacementEvidence={method:'Horizontal cross-section support functions from actual mesh triangles sampled in 64 levels and 48 directions; greedy bounded placement with downward contact probe and approximate inside-basket margins. Not exact 3D pairwise intersections or stable dynamics.',floorY,rimY,minimumRequiredGap:guard,placements:placed.map(p=>({id:p.q.g.id,sourcePosition:p.q.g.position,position:p.position,supportIds:p.contacts,wallMargin:Number.isFinite(p.wallMargin)?p.wallMargin:null,nearestHorizontalSeparation:Number.isFinite(p.pairGap)?p.pairGap:null})),minimumBodyGap:Math.min(...placed.flatMap((p,i)=>placed.slice(0,i).map(b=>pairGap(p.q,p.position,b.q,b.position)))),profileOnlyNegativePairCount:fruitItems.flatMap((p,i)=>fruitItems.slice(0,i).map(b=>pairGap(p,p.g.position,b,b.g.position))).filter(g=>g < 0).length};
export function createFructusDiagnostic(type,{baseline=false,profile=true}={}){
 const f=baseline?released:(profile?profileFilm:film),entry=f.inventory.find(o=>o.type===type||o.id===type);
 if(!entry)throw Error('Unknown FRUCTUS inventory type '+type);return f.frame(4).objects.filter(o=>o.groupId===entry.id);
}
export default film;
