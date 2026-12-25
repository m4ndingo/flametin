import test from 'node:test';
import assert from 'node:assert/strict';
import {createBotanicalFruit} from '../src/botanical-fruit.js';
import {film as current} from '../examples/research-fructus.js';
import {film,profileFilm,createFructusDiagnostic,botanicalPlacementEvidence as evidence} from '../examples/research-fructus-botanical.js';
import {createProjectCatalog} from '../src/project-catalog.js';
import {buildGpuScene} from '../src/gpu-scene.js';
function bbox(m){const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let i=0;i<m.positions.length;i+=3)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],m.positions[i+k]);hi[k]=Math.max(hi[k],m.positions[i+k]);}return{lo,hi};}
const fruits=current.inventory.filter(g=>['apple','pear','orange'].includes(g.type));
test('botanical fruit uses physical dimensions, welded body, real apple recess and rounded pear neck',()=>{
 for(const g of fruits){const [width,height,depth]=g.dimensions,f=createBotanicalFruit({type:g.type,width,height,depth,seed:g.seed}),body=f.parts[0].mesh,b=bbox(body);
  for(const [j,dim] of [width,height,depth].entries())assert(Math.abs((b.hi[j]-b.lo[j])-dim)<1e-7);
  assert(Math.abs(b.lo[1])<1e-8);const edges=new Map();for(let i=0;i<body.indices.length;i+=3){for(let j=0;j<3;j++){const a=body.indices[i+j],b=body.indices[i+(j+1)%3],key=Math.min(a,b)+':'+Math.max(a,b);edges.set(key,(edges.get(key)??0)+1);}}
  assert([...edges.values()].every(n=>n===2),'welded sphere topology');
  for(const p of f.parts){assert(p.mesh.positions.every(Number.isFinite));assert(p.mesh.normals.every(Number.isFinite));}
  if(g.type==='apple'){assert(height-f.top[1]>.09*height,'measurable upper peduncle dimple');assert(bbox(f.parts[1].mesh).hi[1]>height+.055*height,'visible emerging stalk');}
  if(g.type==='pear'){assert(f.envelopeAt(height*.32)[0]>2*f.envelopeAt(height*.82)[0]);assert(f.envelopeAt(height*.9)[0]>.09*width,'rounded upper neck has real width');}
  if(g.type==='orange'){assert(f.envelopeAt(height*.81)[0]>.33*width,'round shoulder not pointed');assert(f.envelopeAt(height*.18)[0]>.32*width,'round lower shoulder');}
 }
 const a=createBotanicalFruit({type:'apple',seed:105}),b=createBotanicalFruit({type:'apple',seed:105}),c=createBotanicalFruit({type:'apple',seed:106});assert.deepEqual(a.parts[0].mesh.positions,b.parts[0].mesh.positions);assert.notDeepEqual(a.parts[0].mesh.positions,c.parts[0].mesh.positions);
});
test('FRUCTUS candidate preserves camera, sun, material, original basket/stall, model identity and profile-only pose',()=>{
 for(const t of [0,4,10]){const a=current.frame(t),b=film.frame(t),p=profileFilm.frame(t);for(const field of ['camera','sun','environment'])assert.deepEqual(a[field],b[field]);assert.deepEqual(a.objects.map(o=>[o.id,o.material]),b.objects.map(o=>[o.id,o.material]));for(const o of a.objects.filter(o=>['stall','basket'].includes(o.groupId)))assert.equal(b.objects.find(x=>x.id===o.id),o);assert.equal(b.objects.length,87);}
 for(const g of current.inventory){const p=profileFilm.inventory.find(q=>q.id===g.id),b=film.inventory.find(q=>q.id===g.id);assert.deepEqual(p.position,g.position);for(const field of ['seed','dimensions','objectIds']){assert.deepEqual(p[field],g[field]);assert.deepEqual(b[field],g[field]);}}
 for(const t of ['apple','pear','orange'])assert(createFructusDiagnostic(t).some(o=>o.part==='body'));
});
test('sampled contact arrangement separates bodies and each elevated fruit has at least two recorded supports',()=>{
 assert(evidence.profileOnlyNegativePairCount>0);assert(evidence.minimumBodyGap>=evidence.minimumRequiredGap-1e-7);
 const floor=evidence.placements.filter(p=>p.supportIds.includes('basket')),raised=evidence.placements.filter(p=>!p.supportIds.includes('basket'));assert.equal(floor.length,7);assert.equal(raised.length,6);
 assert(floor.every(p=>Math.abs(p.position[1]-evidence.floorY)<1e-8));assert(raised.every(p=>p.supportIds.length>=2));
 assert(evidence.placements.every(p=>p.wallMargin===null||p.wallMargin>=-.001));const rear=evidence.placements.find(p=>p.id==='apple-06');assert(rear.position[1]<rear.sourcePosition[1]-.01);assert(rear.supportIds.length>=2);
});
test('candidate is lazy-loadable through real player catalogue and GPU scene has all triangles',async()=>{
 const cat=createProjectCatalog(),result=await cat.fromQuery(new URLSearchParams('module=research-fructus-botanical.js&film=fructus-botanical&t=4'));assert.equal(result.warning,null);assert.equal(result.film.id,film.id);assert.equal(result.time,4);const url=cat.link('./gpu.html',result.film,result.time);assert.match(url,/module=research-fructus-botanical.js/);assert.match(url,/film=fructus-botanical/);
 const frame=result.film.frame(4),n=frame.objects.reduce((sum,o)=>sum+o.mesh.indices.length/3,0);assert(n<250000);assert.equal(buildGpuScene(frame).triangleCount,n);
});
