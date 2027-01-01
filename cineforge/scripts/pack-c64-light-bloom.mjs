import fs from 'node:fs/promises';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';
import {films} from '../examples/c64-light-bloom-combined.js';
import {packGpuParams} from '../src/webgpu-renderer.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {extendedLightingRoute,assertExtendedPackedScene} from '../src/extended-lighting.js';
import {extendedLightingTraceWGSL} from '../src/extended-lighting-wgsl.js';
import {denseBloomRequested,packDenseBloom,denseBloomComputeWGSL,denseBloomPresentWGSL,denseBloomDispatch} from '../src/bloom-gaussian.js';
import {traceWGSL,traceCompatibilityWGSL,traceDirectionalCompatibilityWGSL,traceNearCompatibilityWGSL,presentWGSL} from '../src/webgpu-shaders.js';
import {buildBvhEscapes,buildBvhDirectionalEscapes,buildBvhParentLinks,probePackedScene} from '../src/gpu-compat.js';
const out=path.resolve(process.argv[2]),base=process.argv[3]?path.resolve(process.argv[3]):null,W=128,H=72,S=4;
const sha=x=>crypto.createHash('sha256').update(typeof x==='string'?x:x instanceof ArrayBuffer?Buffer.from(x):Buffer.from(x.buffer,x.byteOffset,x.byteLength)).digest('hex');
const write=(p,v)=>fs.writeFile(p,typeof v==='string'?v:v instanceof ArrayBuffer?Buffer.from(v):Buffer.from(v.buffer,v.byteOffset,v.byteLength));
const eq=(a,b)=>assert.equal(sha(a),sha(b));
await fs.mkdir(out,{recursive:true});const shaders=path.join(out,'shaders');await fs.mkdir(shaders,{recursive:true});
const traces={fast:traceWGSL,compat:traceCompatibilityWGSL,directional:traceDirectionalCompatibilityWGSL,near:traceNearCompatibilityWGSL};const sourceHashes={};
for(const [variant,src] of Object.entries(traces))for(const ext of [false,true]){const n=(ext?'ext-':'legacy-')+variant+'.wgsl',s=extendedLightingTraceWGSL(src,ext);await write(path.join(shaders,n),s);sourceHashes[n]=sha(s);}
for(const [n,s] of Object.entries({'H.wgsl':denseBloomComputeWGSL('horizontal'),'V.wgsl':denseBloomComputeWGSL('vertical'),'present-off.wgsl':presentWGSL,'present-gaussian.wgsl':denseBloomPresentWGSL(presentWGSL)})){await write(path.join(shaders,n),s);sourceHashes[n]=sha(s);}
const old=base?await import(pathToFileURL(path.join(base,'src/webgpu-renderer.js'))):null,oldScene=base?await import(pathToFileURL(path.join(base,'src/gpu-scene.js'))):null;const baselineResults=[],cases=[];
const rend=(v)=>v==='directional'?buildBvhDirectionalEscapes:v==='near'?buildBvhParentLinks:v==='compat'?buildBvhEscapes:null;
async function pack(film,traversal){
 const frame=film.frame(2),scene=buildGpuScene(frame),p=packGpuParams(frame,W,H,scene.nodeCount),ext=extendedLightingRoute(frame),gaussian=denseBloomRequested(frame.environment),dense=gaussian?packDenseBloom(gaussian,W,H,p.f32[41]):null;
 assert(p.f32.byteLength===448);if(ext){assertExtendedPackedScene(scene);assert.equal(p.lightingF32.byteLength,816);}
 const key=film.id+(traversal==='directional'?'':'-'+traversal),dir=path.join(out,'cases',key);await fs.mkdir(dir,{recursive:true});
 const probe=probePackedScene(scene,p,W,H);
 const items={'tri.bin':scene.triangles,'nodes.bin':scene.nodes,'mat.bin':scene.materials,'main.bin':p.f32,'post.bin':p.postF32,'probeIndices.bin':probe.indices,'probeHits.bin':probe.hits};
 if(ext)items['lighting.bin']=p.lightingF32;if(dense)items['dense.bin']=dense.f32;
 const links=rend(traversal);if(links)items['escapes.bin']=links(scene.nodes,scene.nodeCount);
 for(const [name,v] of Object.entries(items))await write(path.join(dir,name),v);
 const meta={id:film.id,key,traversal,width:W,height:H,samples:S,time:2,ext:!!ext,gaussian:!!dense,pointLightCount:ext?.length??p.u32[44],scene:{triangles:scene.triangleCount,nodes:scene.nodeCount,materials:scene.materialCount,stride:scene.materialFloatStride??8},shader:(ext?'ext-':'legacy-')+traversal+'.wgsl',camera:frame.camera,sun:frame.sun,environment:frame.environment,lights:frame.lights,objects:frame.objects.map(({mesh,...o})=>o),probeCount:probe.indices.length,files:Object.fromEntries(Object.entries(items).map(([name,v])=>[name,sha(v)])),dense:dense?{support:dense.support,sigma:dense.sigma,extraBytes:dense.extraBytes,H:denseBloomDispatch(W,H,'horizontal'),V:denseBloomDispatch(W,H,'vertical')}:null,combinedExtraBytes:ext&&dense?816+dense.extraBytes:null};
 await fs.writeFile(path.join(dir,'case.json'),JSON.stringify(meta,null,2)+'\n');cases.push(meta);
 if(old&&traversal==='directional'&&(!ext||!gaussian)&&!film.id.endsWith('underflow')){
  const os=oldScene.buildGpuScene(frame),op=old.packGpuParams(frame,W,H,os.nodeCount);
  for(const k of ['triangles','nodes','materials'])eq(scene[k],os[k]);eq(p.f32,op.f32);eq(p.postF32,op.postF32);if(ext)eq(p.lightingF32,op.lightingF32);
  baselineResults.push({id:film.id,baseline:'0aa618b265d986674ebae4bc643cf250e16649c9',exact:true,main:sha(p.f32),post:sha(p.postF32),lights:ext?sha(p.lightingF32):null});
 }
}
for(const film of films)await pack(film,'directional');const center=films.find(f=>f.id==='c64-lb-spot-center-gaussian');
for(const kind of ['fast','compat','near'])await pack(center,kind);
for(const c of cases.filter(c=>c.traversal==='directional'&&c.gaussian)){const x=cases.find(x=>x.key===c.key.replace(/-gaussian$/,'-off'));assert(x);for(const n of ['tri.bin','nodes.bin','mat.bin','main.bin','lighting.bin','escapes.bin','probeIndices.bin','probeHits.bin'])assert.equal(c.files[n],x.files[n]);}
await fs.writeFile(path.join(out,'pack-manifest.json'),JSON.stringify({width:W,height:H,samples:S,baselineResults,shaderHashes:sourceHashes,cases:cases.map(c=>({id:c.id,key:c.key,traversal:c.traversal,gaussian:c.gaussian,ext:c.ext,files:c.files})),shaCaseFiles:await Promise.all(cases.map(async c=>[c.key,sha(await fs.readFile(path.join(out,'cases',c.key,'case.json')))]))},null,2)+'\n');
console.log(cases.length+' native-ready cases, '+baselineResults.length+' stock/separate exact baseline CPU pack comparisons, all active/off trace input bytes equal.');
