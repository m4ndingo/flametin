// Literal public PR7 ordinary setFrame/#uploadScene CPU sequence.
import {buildEnergySubstrateScene} from '../src/pbr-substrate-energy.js';
import {packGpuParams} from '../src/webgpu-renderer.js';
import {buildBvhDirectionalEscapes,buildBvhEscapes,probePackedScene,probePixels} from '../src/gpu-compat.js';
export function baselinePrepare(frame,{width,height,traversalDetail}){
  const start=performance.now(),scene=buildEnergySubstrateScene(frame),built=performance.now();
  const params=packGpuParams(frame,width,height,scene.nodeCount),packed=performance.now();
  const escapes=traversalDetail==='directional-xz-ropes'?buildBvhDirectionalEscapes(scene.nodes,scene.nodeCount):traversalDetail==='escape-left-first'?buildBvhEscapes(scene.nodes,scene.nodeCount):null;
  const ropes=performance.now(),expected=probePackedScene(scene,params,width,height),done=performance.now();
  return {scene,params,escapes,expected,compactProbeBytes:escapes?probePixels(width,height).length*16:0,
    ms:{buildMs:built-start,paramsMs:packed-built,escapesMs:ropes-packed,probeMs:done-ropes,totalMs:done-start}};
}
