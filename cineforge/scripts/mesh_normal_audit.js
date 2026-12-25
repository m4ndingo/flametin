#!/usr/bin/env node
/** Reusable local-mesh normal/face agreement audit, not a render-quality score.
 * Usage: node scripts/mesh_normal_audit.js --baseline <file> --current <file>
 *        [--time 0.28] [--limit 5] [--output report.json]
 * Archived scene source (proof/.../source-vN.js) uses relative ../src imports
 * authored from examples; remap those imports to this engine's local src.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
export function auditMeshNormals(mesh){
 const {positions:p,normals:n,indices:i}=mesh;
 let degenerateTriangles=0,backwardCorners=0,invalidCorners=0;
 const angles=[];
 for(let j=0;j<i.length;j+=3){
  const a=i[j]*3,b=i[j+1]*3,c=i[j+2]*3;
  const dx=[p[b]-p[a],p[b+1]-p[a+1],p[b+2]-p[a+2]];
  const dy=[p[c]-p[a],p[c+1]-p[a+1],p[c+2]-p[a+2]];
  const face=[dx[1]*dy[2]-dx[2]*dy[1],dx[2]*dy[0]-dx[0]*dy[2],dx[0]*dy[1]-dx[1]*dy[0]];
  const len=Math.hypot(...face);
  if(!Number.isFinite(len)||len<1e-10){degenerateTriangles++;continue;}
  for(const q of [a,b,c]){
   const mag=Math.hypot(n[q],n[q+1],n[q+2]);
   if(!Number.isFinite(mag)||mag<1e-10){invalidCorners++;continue;}
   const cosine=(n[q]*face[0]+n[q+1]*face[1]+n[q+2]*face[2])/(len*mag);
   if(cosine<0)backwardCorners++;
   angles.push(Math.acos(clamp(cosine,-1,1))*180/Math.PI);
  }
 }
 angles.sort((a,b)=>a-b);
 const pctl=q=>angles.length?angles[Math.min(angles.length-1,Math.floor(q*angles.length))]:null;
 return {triangles:i.length/3,vertices:p.length/3,degenerateTriangles,backwardCorners,invalidCorners,measuredCorners:angles.length,
   angleDegrees:{p50:pctl(.5),p95:pctl(.95),max:angles.at(-1)??null}};
}
async function loadFilm(file){
 const absolute=path.resolve(ROOT,file),original=await fs.readFile(absolute,'utf8');
 // Resolve the exact archived source's engine dependencies without copying
 // or editing the archive. Other imports keep their original local path.
 const archived=absolute.includes(path.sep+'proof'+path.sep);
 const base=archived?path.join(ROOT,'examples'):path.dirname(absolute);
 const source=original.replace(/(['"])(\.\.?\/[^'"]+)\1/g,(match,quote,spec)=>quote+pathToFileURL(path.resolve(base,spec)).href+quote);
 const module=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const film=module.film??module.default??module.films?.[0];
 if(!film?.frame)throw Error('Missing FilmDefinition in '+file);
 return {film,source:path.relative(ROOT,absolute),sha256:createHash('sha256').update(original).digest('hex')};
}
async function auditFilm(file,time,limit){
 const {film,source,sha256}=await loadFilm(file),frame=film.frame(time),cache=new Map();
 let sceneTriangleCount=0,sceneDegenerateTriangles=0,sceneBackwardCorners=0,sceneInvalidCorners=0;
 const objects=[];
 for(const [index,o] of frame.objects.entries()){
  let metrics=cache.get(o.mesh);if(!metrics){metrics=auditMeshNormals(o.mesh);cache.set(o.mesh,metrics);}
  sceneTriangleCount+=metrics.triangles;sceneDegenerateTriangles+=metrics.degenerateTriangles;
  sceneBackwardCorners+=metrics.backwardCorners;sceneInvalidCorners+=metrics.invalidCorners;
  if(index<limit)objects.push({index,material:o.material?.kind??'default',...metrics});
 }
 return {source,sha256,film:film.id,time,objectCount:frame.objects.length,uniqueMeshes:cache.size,
   sceneTriangleCount,sceneDegenerateTriangles,sceneBackwardCorners,sceneInvalidCorners,objects};
}
async function main(){
 const opts={time:.28,limit:5};for(let k=2;k<process.argv.length;k+=2){
  const key=process.argv[k].replace(/^--/,''),val=process.argv[k+1];
  if(!['baseline','current','time','limit','output'].includes(key)||val===undefined)throw Error('Invalid audit argument');
  opts[key]=key==='time'||key==='limit'?Number(val):val;
 }
 if(!opts.baseline||!opts.current||!Number.isFinite(opts.time)||!Number.isInteger(opts.limit)||opts.limit<1)throw Error('Required --baseline, --current; valid --time and --limit');
 const report={method:'Local mesh space. Per corner angle between geometric triangle normal and stored unit shading normal; angles >90° indicate disagreement. Near-zero face area (<1e-10 normal length) excluded. Not a visual quality or render-performance metric.',
   dependencyNote:'Archived module source loaded exactly with relative imports resolved from examples/ against current procedural engine; legacy profile default retained.',
   baseline:await auditFilm(opts.baseline,opts.time,opts.limit),
   current:await auditFilm(opts.current,opts.time,opts.limit)};
 const json=JSON.stringify(report,null,2)+'\n';
 if(opts.output)await fs.writeFile(path.resolve(ROOT,opts.output),json);
 process.stdout.write(json);
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
