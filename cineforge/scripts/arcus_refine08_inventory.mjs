import {writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {mat4TRS,mat4TransformPoint} from '../src/math.js';
import {film} from '../examples/research-arcus-active.js';
const f=film.frame(4),groups={arch:[],ground:[],chips:[],mesas:[],talus:[]};
const parts=f.objects.map(o=>{
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity],p=o.mesh.positions,mat=mat4TRS(o.position??[0,0,0],o.rotation??[0,0,0],o.scale??[1,1,1]);
 for(let i=0;i<p.length;i+=3){const v=mat4TransformPoint(mat,p.subarray(i,i+3));for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],v[j]);hi[j]=Math.max(hi[j],v[j]);}}
 const h=createHash('sha256');for(const a of [o.mesh.positions,o.mesh.normals,o.mesh.indices])h.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength));
 const group=o.groupId==='sandstone-talus'?'talus':o.groupId==='arcus-arch'?'arch':o.id==='arcus-ground'?'ground':o.id.startsWith('arcus-chip-')?'chips':o.id.startsWith('arcus-mesa-')?'mesas':null;
 if(!group)throw Error('Missing family '+o.id);
 groups[group].push(o.id);
 return {id:o.id,part:o.part,group,category:o.category,material:o.material,triangles:o.mesh.indices.length/3,vertices:p.length/3,worldBounds:{min:lo,max:hi},meshSha256:h.digest('hex')};
});
if(new Set(Object.values(groups).flat()).size!==f.objects.length)throw Error('Duplicate/missing ID');
const data={schema:1,sourceOnly:true,time:4,film:film.id,count:f.objects.length,triangleCount:parts.reduce((s,o)=>s+o.triangles,0),groups,parts,notes:{arch:'one continuous solid, supports and lintel not fake separately instantiated objects',ground:'unchanged selected original ripple field; high density experimental variant rejected',talus:'two low apron volumes with intended basal seam and 32 seated chips; stationary audit only'}};
writeFileSync('proof/research/arcus/refine08-review/inventory.json',JSON.stringify(data,null,2)+'\n');
console.log(data.count,data.triangleCount,Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,v.length])));
