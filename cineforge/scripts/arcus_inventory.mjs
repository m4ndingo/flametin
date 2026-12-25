/** Enumerate original procedural scene instances and actual world bounds.
 * The hero is one connected volume (left support, right support, lintel are
 * semantic regions, not fabricated separate objects). */
import {writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {mat4TRS,mat4TransformPoint} from '../src/math.js';
import {inspectArcus} from '../examples/arcus-scene.js';
const records=[];
for(const detail of ['baseline','eroded','fractured']){
 const {objects,arch,terrain}=inspectArcus(detail);
 const parts=objects.map(o=>{
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity],p=o.mesh.positions,trs=mat4TRS(o.position??[0,0,0],o.rotation??[0,0,0],o.scale??[1,1,1]);
  for(let i=0;i<p.length;i+=3){const v=mat4TransformPoint(trs,p.subarray(i,i+3)); for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],v[j]);hi[j]=Math.max(hi[j],v[j]);}}
  const h=createHash('sha256');for(const a of [o.mesh.positions,o.mesh.normals,o.mesh.indices])h.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength));
  return {id:o.id,part:o.part,groupId:o.groupId??null,category:o.category??null,material:o.material,triangles:o.mesh.indices.length/3,vertices:p.length/3,worldBounds:{min:lo,max:hi},meshSha256:h.digest('hex')};
 });
 const groups=[{id:'arcus-hero',label:'Arco continuo, dos pilas y puente',objectIds:arch.map(o=>o.id),regions:['Pilar izquierdo macizo','Puente rocoso irregular','Pilar derecho estrecho','Superficie de estratos y erosión'],generator:'src/sandstone-arch.js',phase:'geometry',note:'Una sola malla cerrada; regiones semánticas, no instancias separadas. A/B neutro de ambas caras.'},
 {id:'arcus-ground',label:'Suelo eólico y rizaduras',objectIds:[terrain.ground.id],generator:'src/desert-wind-terrain.js',phase:'geometry',note:'Campo de alturas matemático, único mesh real; control idéntico durante A/B del arco.'},
 {id:'arcus-stones',label:'Fragmentos de arenisca en apoyo',objectIds:terrain.stones.map(o=>o.id),generator:'src/desert-wind-terrain.js',phase:'geometry',note:'Instancias deterministas, piedra representativa neutra; el muestreo exacto da apoyo.'},
 {id:'arcus-mesas',label:'Mesas de roca distantes',objectIds:terrain.mesas.map(o=>o.id),generator:'src/desert-wind-terrain.js',phase:'geometry',note:'Volúmenes separados, silueta y profundidad reales; prueba de mesa representativa. Apariencia atmosférica pendiente.'}];
 if(new Set(groups.flatMap(g=>g.objectIds)).size!==objects.length)throw Error('inventory does not cover all objects');
 records.push({detail,counts:{objects:objects.length,triangles:parts.reduce((s,o)=>s+o.triangles,0)},groups,parts,terrain:terrain.metadata});
}
writeFileSync('proof/research/arcus/inventory.json',JSON.stringify({schema:1,sourceOnly:true,time:4,records},null,2)+'\n');
console.log(records.map(r=>r.counts));
