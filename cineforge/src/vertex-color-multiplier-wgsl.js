/** CPU/source-only explicit stock-fast shader variant. No bindings, uniform
 * version, material stride, geometry or BVH changes. Use ONLY after validated
 * whole-frame phase-free dry vertexColorMultiplierRoute build. OFF and fully validated encoded-zero use exact stock WGSL. Nonzero
 * whole-frame routes use this variant: untagged/neutral corners decode identity,
 * with no implicit default or per-triangle tag/bypass. */
import {traceWGSL} from './webgpu-shaders.js';
const decoder=/* wgsl */`
fn vertexRGBDelta(code:f32)->vec3f {
 let bits=u32(code);
 let bytes=vec3u(bits&255u,(bits>>8u)&255u,(bits>>16u)&255u);
 let signed=vec3i(bytes)-select(vec3i(0),vec3i(256),bytes>=vec3u(128u));
 return vec3f(signed)*(1.0/127.0);
}
fn vertexRGBMultiplier(tr:Tri,u:f32,v:f32)->vec3f {
 let delta=vertexRGBDelta(tr.n0.w)*(1.0-u-v)+vertexRGBDelta(tr.n1.w)*u+vertexRGBDelta(tr.n2.w)*v;
 return clamp(vec3f(1.0)+delta,vec3f(0.0),vec3f(2.0));
}
`;
function exactly(s,old,replacement){if(s.split(old).length!==2)throw Error('Vertex RGB multiplier stock WGSL anchor mismatch');return s.replace(old,replacement);}
export function makeVertexColorMultiplierTraceWGSL(scene){
 if(!scene?.vertexColorMultiplier)return traceWGSL;
 if(scene.vertexColorEncoding!=='signed-delta-rgb8-f32-phase-v1'||scene.rectLight||scene.materialFloatStride!==undefined&&scene.materialFloatStride!==8)throw Error('Vertex RGB multiplier requires exclusive ABI8 encoding');
 const entry='fn trace(o0:vec3f,d0:vec3f,s:ptr<function,u32>,pixel:u32,first:bool)->vec3f{';
 let shader=exactly(traceWGSL,entry,decoder+entry);
 const material='  let tr=tris[hit.index];let m=mats[u32(tr.v.w)];let kind=u32(m.props.w);';
 shader=exactly(shader,material,`  let tr=tris[hit.index];var m=mats[u32(tr.v.w)];let kind=u32(m.props.w);
  m.base=vec4f(clamp(m.base.xyz*vertexRGBMultiplier(tr,hit.u,hit.v),vec3f(0.0),vec3f(1.0)),m.base.w);`);
 // No real phase exists in this whole-frame route, even on uncolored faces.
 // All allowed kinds are non-phase; never interpret packed integers as phase.
 const phase='  let phase=tr.n0.w*(1.0-hit.u-hit.v)+tr.n1.w*hit.u+tr.n2.w*hit.v;';
 return exactly(shader,phase,'  let phase=0.0;');
}
