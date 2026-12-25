import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createButterflyWings,butterflyWingReport,butterflyWingOverlapReport} from '../src/butterfly-wings.js';
import {buildGpuScene} from '../src/gpu-scene.js';
function audit(o){
 const p=o.mesh.positions,n=o.mesh.normals,i=o.mesh.indices;let degree=0,bad=0,edges=new Map(),minArea=Infinity,minDot=1,vol=0;
 assert.ok(p.every(Number.isFinite)&&n.every(Number.isFinite));
 for(let k=0;k<i.length;k+=3){let a=i[k],b=i[k+1],c=i[k+2],x=p[b*3]-p[a*3],y=p[b*3+1]-p[a*3+1],z=p[b*3+2]-p[a*3+2],u=p[c*3]-p[a*3],v=p[c*3+1]-p[a*3+1],w=p[c*3+2]-p[a*3+2],N=[y*w-z*v,z*u-x*w,x*v-y*u],L=Math.hypot(...N);minArea=Math.min(minArea,L/2);if(L<1e-10)degree++;
  for(const j of [a,b,c]){let d=(N[0]*n[j*3]+N[1]*n[j*3+1]+N[2]*n[j*3+2])/L;minDot=Math.min(minDot,d);if(d<0)bad++;}
  vol+=p[a*3]*N[0]+p[a*3+1]*N[1]+p[a*3+2]*N[2];
  for(const [x,y] of [[a,b],[b,c],[c,a]]){let key=Math.min(x,y)+','+Math.max(x,y),dir=x<y?1:-1;let e=edges.get(key)??[0,0];e[0]++;e[1]+=dir;edges.set(key,e);}
 }
 return {degree,bad,edgeBad:[...edges.values()].filter(e=>e[0]!==2||e[1]!==0).length,minArea,minDot,volume:vol/6};
}
test('four closed, consistently oriented membranes and no degenerate triangles or backward normals in any wing component',()=>{
 for(const revision of ['baseline','shape','refined','anatomy','tapered']){
  const wings=createButterflyWings({revision}),mem=wings.filter(x=>x.part==='wing-membrane');
  assert.equal(mem.length,4);assert.equal(new Set(wings.map(x=>x.id)).size,wings.length);
  for(const o of wings){const a=audit(o);assert.equal(a.degree,0,o.id);assert.equal(a.bad,0,o.id);if(o.part==='wing-membrane'){assert.equal(a.edgeBad,0,o.id);assert.ok(a.volume>0,o.id);}}
 }
});
test('deterministic stable IDs and exact shape-to-refined base geometry; scale layer adds bounded triangles',()=>{
 const shape=createButterflyWings({revision:'shape'}),refined=createButterflyWings({revision:'refined'});
 let before=butterflyWingReport(shape),after=butterflyWingReport(refined);
 assert.equal(after.individualWings.length,4);assert.ok(after.triangles<120000&&after.triangles>before.triangles);
 const base=refined.filter(x=>!x.part.startsWith('wing-scales-'));
 assert.equal(base.length,shape.length);
 for(let i=0;i<base.length;i++){assert.equal(base[i].id,shape[i].id);assert.deepEqual(base[i].mesh,shape[i].mesh);assert.deepEqual(base[i].material,shape[i].material);}
 const repeat=createButterflyWings({revision:'refined'});for(let i=0;i<repeat.length;i++)assert.equal(repeat[i].mesh,refined[i].mesh);
});
test('spread controls actual wing height, translation only changes world positions, fore and hind remain distinct',()=>{
 const a=createButterflyWings({revision:'shape',spread:.20}),b=createButterflyWings({revision:'shape',spread:.62}),t=createButterflyWings({revision:'shape',spread:.20,origin:[3,2,-1]});
 const extrema=o=>{let p=o.mesh.positions,min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(let i=0;i<p.length;i+=3)for(let k=0;k<3;k++){min[k]=Math.min(min[k],p[i+k]);max[k]=Math.max(max[k],p[i+k]);} return {min,max};};
 const mem=a.filter(o=>o.part==='wing-membrane'), memB=b.filter(o=>o.part==='wing-membrane');
 for(let i=0;i<4;i++){const ea=extrema(mem[i]),eb=extrema(memB[i]);assert.ok(eb.max[1]>ea.max[1]+.3);if(mem[i].id.includes('fore'))assert.ok(ea.min[2]<-1.3);else assert.ok(ea.max[2]>1.2);}
 for(let i=0;i<a.length;i++){assert.equal(a[i].mesh,t[i].mesh);assert.deepEqual(t[i].position,[3,2,-1]);}
 assert.throws(()=>createButterflyWings({spread:2}));assert.throws(()=>createButterflyWings({density:Infinity}));
});
test('all procedural wing objects pack into native scene exactly without discarded triangles',()=>{
 const objects=createButterflyWings({revision:'refined'}),packed=buildGpuScene({objects});
 assert.equal(packed.triangleCount,butterflyWingReport(objects).triangles);
});
test('fore and hind dihedral may differ; explicitly neutral overrides preserve exact geometry',()=>{
 const A=createButterflyWings({revision:'shape',seed:22,spread:.48}),N=createButterflyWings({revision:'shape',seed:22,spread:.48,foreSpread:.48,hindSpread:.48});
 const B=createButterflyWings({revision:'shape',seed:22,spread:.48,foreSpread:.92,hindSpread:.48});
 for(let j=0;j<A.length;j++){
  assert.equal(A[j].id,B[j].id);assert.deepEqual(A[j].mesh,N[j].mesh);assert.deepEqual(A[j].material,N[j].material);
  if(A[j].id.includes('-fore-'))assert.notDeepEqual(A[j].mesh.positions,B[j].mesh.positions);
  else assert.deepEqual(A[j].mesh,B[j].mesh);
 }
 assert.throws(()=>createButterflyWings({foreSpread:1.9}));
});
test('anatomy candidate broadens overlapping fore/hind silhouettes with positive sampled all-component vertical clearance',()=>{
 const old=butterflyWingOverlapReport(createButterflyWings({revision:'refined',foreSpread:.95,hindSpread:.50}),{step:.03});
 assert.ok(old.sides.left.projectedOverlapArea<.02);assert.ok(old.sides.right.projectedOverlapArea<.02);
 for(const [foreSpread,hindSpread] of [[.95,.5],[.48,.48],[.9,.9],[.35,.8]]){
  const A=createButterflyWings({revision:'anatomy',foreSpread,hindSpread}),result=butterflyWingOverlapReport(A,{step:.025});
  for(const s of Object.values(result.sides)){assert.ok(s.projectedOverlapArea>.30);assert.ok(s.minSampleClearance>.025);assert.equal(s.interpenetrationSamples,0);if(foreSpread>=hindSpread)assert.equal(s.foreAbove,s.overlapSamples);else assert.equal(s.hindAbove,s.overlapSamples);}
  const packed=buildGpuScene({objects:A});assert.equal(packed.triangleCount,butterflyWingReport(A).triangles);
 }
});
test('common pitch defaults exactly neutral and rigidly rotates all four wing geometry sets about thorax X',()=>{
 const A=createButterflyWings({revision:'anatomy',foreSpread:.55,hindSpread:.40}),N=createButterflyWings({revision:'anatomy',foreSpread:.55,hindSpread:.40,pitch:0}),P=createButterflyWings({revision:'anatomy',foreSpread:.55,hindSpread:.40,pitch:.38}),C=Math.cos(.38),S=Math.sin(.38);
 for(let j=0;j<A.length;j++){
  assert.equal(A[j].id,P[j].id);assert.deepEqual(A[j].mesh,N[j].mesh);assert.deepEqual(A[j].mesh.indices,P[j].mesh.indices);
  const a=A[j].mesh.positions,b=P[j].mesh.positions;
  // Ribbons, spots and scale plates are generated in differential frames
  // of the rotated surface. Float rounding and slight finite-difference
  // discretization tolerance, independent of geometry thresholds.
  for(let k=0;k<a.length;k+=3){assert.ok(Math.abs(a[k]-b[k])<.00015);assert.ok(Math.abs(a[k+1]*C-a[k+2]*S-b[k+1])<.00015);assert.ok(Math.abs(a[k+1]*S+a[k+2]*C-b[k+2])<.00015);}
 }
 const overlap=butterflyWingOverlapReport(P,{step:.025});for(const s of Object.values(overlap.sides)){assert.ok(s.projectedOverlapArea>.25);assert.equal(s.interpenetrationSamples,0);assert.ok(s.minSampleClearance>0);}
 assert.throws(()=>createButterflyWings({pitch:1.9}));
});
test('matched scale palette only re-partitions color assignments; every scale mesh primitive and all other objects remain exactly unchanged',()=>{
 const A=createButterflyWings({revision:'anatomy',foreSpread:.65,hindSpread:.42,pitch:-.30}),B=createButterflyWings({revision:'anatomy',foreSpread:.65,hindSpread:.42,pitch:-.30,scalePalette:'matched'});
 assert.equal(butterflyWingReport(A).triangles,butterflyWingReport(B).triangles);
 assert.deepEqual(A.filter(x=>!x.part.startsWith('wing-scales-')),B.filter(x=>!x.part.startsWith('wing-scales-')));
 const primitives=(objs)=>{
  let result=[];
  // Each scale has eight vertices and the same seven triangle index
  // pattern. Check exact Float32 bytes incl. normals and local topology,
  // independent of material grouping and object order.
  for(const o of objs.filter(x=>x.part.startsWith('wing-scales-'))){
   const {positions:p,normals:n,indices:i}=o.mesh;assert.equal(p.length%24,0);assert.equal(i.length/21,p.length/24);
   for(let j=0;j<p.length/24;j++){const v=p.subarray(j*24,j*24+24),vn=n.subarray(j*24,j*24+24),local=Array.from(i.subarray(j*21,j*21+21),x=>x-j*8);result.push(o.groupId+':'+Buffer.from(v.buffer,v.byteOffset,v.byteLength).toString('hex')+':'+Buffer.from(vn.buffer,vn.byteOffset,vn.byteLength).toString('hex')+':'+local.join(','));}
  }
  return result.sort();
 };
 assert.deepEqual(primitives(A),primitives(B));assert.ok(B.length>A.length);assert.notDeepEqual(A.filter(x=>x.part.startsWith('wing-scales-')).map(x=>x.material.color),B.filter(x=>x.part.startsWith('wing-scales-')).map(x=>x.material.color));
});

test('tapered is opt-in; four old geometry profiles retain v51 captured Float32/Uint32 bytes at frozen PAPILIO pose',()=>{
 const old={
  baseline:'91169f2be93334de27a27a563f5416dbeeb39b065af6a9d94d937c808ffc0752',
  shape:'20e12e6c0d80ad3644914cb6c04280b1d699cde5090725510e6da74e40f02cb6',
  refined:'86d8a661df54b33f591d4031581987b92800710706326b9e00b7b24e7cb1779a',
  anatomy:'9b7ecf694cf7ae5bcd71b328b86c369e7da14d383ad9e6237dcc1c19ae13d84c'
 };
 for(const [revision,expected] of Object.entries(old)){
  const a=createButterflyWings({revision,seed:511,foreSpread:.65,hindSpread:.42,pitch:-.30,scalePalette:'matched'});
  const h=createHash('sha256');for(const o of a){h.update(o.id);for(const arr of [o.mesh.positions,o.mesh.normals,o.mesh.indices])h.update(Buffer.from(arr.buffer,arr.byteOffset,arr.byteLength));}
  assert.equal(h.digest('hex'),expected,revision);
 }
});
test('tapered wing layers retain positive sampled clearance in frozen pose and alternate dihedrals; triangle budget bounded',()=>{
 for(const [foreSpread,hindSpread,pitch] of [[.65,.42,-.30],[.48,.48,0],[.95,.5,0],[.35,.8,0],[.9,.9,0]]){
  const A=createButterflyWings({revision:'tapered',foreSpread,hindSpread,pitch,scalePalette:'matched'});
  const report=butterflyWingOverlapReport(A,{step:.025});
  for(const s of Object.values(report.sides)){
   assert.equal(s.interpenetrationSamples,0); assert.ok(s.projectedOverlapArea>.29);
   assert.ok(s.minSampleClearance>.045);
   assert.equal(foreSpread>=hindSpread?s.foreAbove:s.hindAbove,s.overlapSamples);
  }
  assert.equal(A.filter(x=>x.part==='wing-membrane').length,4);
  assert.ok(butterflyWingReport(A).triangles<140000);
 }
});
test('fixed-pose tapered scene preserves non-wing elements, materials and camera/lighting exactly',async()=>{
 const {film:old}=await import('../examples/research-papilio-active.js');
 const {film:next}=await import('../examples/research-papilio-refine05-wing.js');
 const A=old.frame(4),B=next.frame(4);
 const isWing=o=>o.id?.startsWith('papilio-wing-');
 assert.deepEqual(A.objects.filter(o=>!isWing(o)),B.objects.filter(o=>!isWing(o)));
 const {objects:a,...fA}=A,{objects:b,...fB}=B;assert.deepEqual(fA,fB);
 const W=a.filter(isWing),N=b.filter(isWing);assert.equal(W.length,N.length);
 for(let i=0;i<W.length;i++){assert.equal(W[i].id,N[i].id);assert.deepEqual(W[i].material,N[i].material);}
 const packed=buildGpuScene(B);assert.equal(packed.triangleCount,b.reduce((n,o)=>n+o.mesh.indices.length/3,0));
});
test('tapered pose probes keep camera and scene settings fixed and positive sampled wing clearance',async()=>{
 const {film:old}=await import('../examples/research-papilio-refine05-wing.js');
 const a=old.frame(4),isWing=o=>o.id?.startsWith('papilio-wing-');
 for(const moduleName of ['pitch','spread','hind','hind2']){
  const {film:b}=await import('../examples/research-papilio-refine05-wing-'+moduleName+'-probe.js');
  const f=b.frame(4),{objects:oldObjects,...restA}=a,{objects:newObjects,...restB}=f;
  assert.deepEqual(restA,restB);
  assert.deepEqual(oldObjects.filter(o=>!isWing(o)),newObjects.filter(o=>!isWing(o)));
  const oldW=oldObjects.filter(isWing),newW=newObjects.filter(isWing);assert.equal(oldW.length,newW.length);
  for(let i=0;i<oldW.length;i++){assert.equal(oldW[i].id,newW[i].id);assert.deepEqual(oldW[i].material,newW[i].material);}
  for(const s of Object.values(butterflyWingOverlapReport(newW,{step:.025}).sides)){
   assert.equal(s.interpenetrationSamples,0); assert.ok(s.projectedOverlapArea>.28); assert.ok(s.minSampleClearance>.10);assert.equal(s.foreAbove,s.overlapSamples);
  }
 }
});
