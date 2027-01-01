import test from 'node:test';
import assert from 'node:assert/strict';
import {buildBvhEscapes,buildBvhParentLinks,buildBvhDirectionalEscapes,cpuAnyHit,chooseGpuTraversal,ESCAPE_END,PARENT_END,probePackedScene} from '../src/gpu-compat.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {packGpuParams} from '../src/webgpu-renderer.js';
import {traceCompatibilityWGSL,traceNearCompatibilityWGSL,traceDirectionalCompatibilityWGSL,traceWGSL} from '../src/webgpu-shaders.js';
import {diagnosticCompatibilityWGSL,diagnosticDirectionalWGSL} from '../src/webgpu-diagnostics.js';
import {box} from '../src/geometry.js';

test('threaded BVH traverses every allocated node once and agrees with independent stack rays',()=>{
 const mesh=box(),objects=Array.from({length:15},(_,i)=>({mesh,position:[i%5-2,Math.floor(i/5)-1,-i*.17],scale:[.72,.72,.72]}));
 const frame={objects,camera:{eye:[0,0,7],target:[0,0,0],fov:48}};
 const scene=buildGpuScene(frame,{leafSize:3}),links=buildBvhEscapes(scene.nodes,scene.nodeCount);
 assert.equal(links.length,scene.nodeCount);assert.equal(links[0],ESCAPE_END);
 const words=new Uint32Array(scene.nodes),seen=new Set();let i=0;
 while(i!==ESCAPE_END){
   assert(!seen.has(i));seen.add(i);
   i=words[i*8+7]?links[i]:words[i*8+3];
 }
 assert.equal(seen.size,scene.nodeCount);
 for(let y=-6;y<=6;y++)for(let x=-6;x<=6;x++){
   const d=[x*.075,y*.075,-1],l=Math.hypot(...d);for(let k=0;k<3;k++)d[k]/=l;
   assert.equal(cpuAnyHit(scene,[0,0,7],d,1e5,links),cpuAnyHit(scene,[0,0,7],d));
 }
 const probe=probePackedScene(scene,packGpuParams(frame,160,90,scene.nodeCount),160,90);
 assert.equal(probe.indices.length,144);assert(probe.expectedHitPixels>0);
 const broken=scene.nodes.slice(0);new Uint32Array(broken)[3]=0;new Uint32Array(broken)[7]=0;
 assert.throws(()=>buildBvhEscapes(broken,scene.nodeCount),/child graph/);
});

test('compatibility adapter selection and shader ABI preserve desktop route',()=>{
 assert.equal(chooseGpuTraversal({info:{vendor:'nvidia'}},'Windows'),'stack-bvh');
 assert.equal(chooseGpuTraversal({info:{vendor:'qualcomm',architecture:'Adreno 8xx'}},'Linux'),'threaded-compat');
 assert.equal(chooseGpuTraversal({info:{}},'Mozilla Android 15'),'threaded-compat');
 assert.equal(chooseGpuTraversal({info:{vendor_id:0x5143}},'Linux'),'threaded-compat');
 assert.equal(chooseGpuTraversal({info:{vendor:'qualcomm'}},'Android','fast'),'stack-bvh');
 assert.equal(chooseGpuTraversal({info:{vendor:'nvidia'}},'Windows','compat'),'threaded-compat');
 assert(traceWGSL.includes('var stack: array<u32,64>'));
 assert(!traceCompatibilityWGSL.includes('var stack: array<u32,64>'));
 assert(traceCompatibilityWGSL.includes('@binding(7) var<storage,read> escapeLinks'));
 assert(traceCompatibilityWGSL.includes('rawNodes: array<vec4u>'));
 assert(!/\btris\[|\bmats\[/.test(traceCompatibilityWGSL));
});

test('four directional ropes preserve every child exactly once and bounded memory',()=>{
 const m=box(),scene=buildGpuScene({objects:Array.from({length:12},(_,i)=>({mesh:m,position:[i%4,0,-Math.floor(i/4)]}))},{leafSize:3});
 const links=buildBvhDirectionalEscapes(scene.nodes,scene.nodeCount),parents=buildBvhParentLinks(scene.nodes,scene.nodeCount);
 assert.equal(links.length,scene.nodeCount*4);assert.equal(parents.length,scene.nodeCount);
 const words=new Uint32Array(scene.nodes);
 for(let direction=0;direction<4;direction++){
  const seen=new Set();let i=0;
  while(i!==PARENT_END){
    assert(i<scene.nodeCount&&!seen.has(i));seen.add(i);
    const link=links[i*4+direction];
    i=words[i*8+7]?link&PARENT_END:words[i*8+3]+(link>>>31);
  }
  assert.equal(seen.size,scene.nodeCount);
 }
 assert(traceDirectionalCompatibilityWGSL.includes('escapeLinks[index*4u+direction]'));
 assert(!traceDirectionalCompatibilityWGSL.includes('var stack: array<u32,64>'));
});

test('all mobile physical and diagnostic shader variants resolve compatibility material bindings',()=>{
 const shadowSkip=/if\(shadow\)\{let packed=loadMaterial\(u32\(tr\.v\.w\)\)\.props\.w;let k=u32\(packed\);if\(k==40u\|\|k==41u\|\|k==42u\|\|fract\(packed\)>0\.0005\)\{continue;\}\}/;
 for(const [name,source] of Object.entries({traceCompatibilityWGSL,traceNearCompatibilityWGSL,traceDirectionalCompatibilityWGSL,diagnosticCompatibilityWGSL,diagnosticDirectionalWGSL})){
  assert.match(source,/var<storage,read> rawMats: array<vec4f>;/,name);
  assert.doesNotMatch(source,/\b(?:mats|tris|nodes)\s*\[/,name);
  assert.match(source,shadowSkip,name);
  assert.doesNotMatch(source,/if\(shadow&&u32\(loadMaterial/,name);
 }
 assert.match(traceWGSL,/mats\[u32\(tr\.v\.w\)\]/);
});
