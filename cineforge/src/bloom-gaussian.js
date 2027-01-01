/** Scoped full-resolution WebGPU HDR PSF. Separate from legacy sparse post.
 * Fixed normalized discrete Gaussian, zero outside crop. No Bayer/phase.
 * Per-axis sigma matches the legacy lattice's nominal Gaussian envelope,
 * rather than its aliased sparse grid; extend support to three sigma.
 */
import {bloomUniforms} from './bloom.js';
export const DENSE_BLOOM_SIGMA=4.5/Math.sqrt(.48);
export const DENSE_BLOOM_MAX_SUPPORT=59;
export const DENSE_BLOOM_TILE=64;
export const DENSE_BLOOM_TILE_STORAGE=DENSE_BLOOM_TILE+2*DENSE_BLOOM_MAX_SUPPORT;
export const DENSE_BLOOM_PARAM_BYTES=272;
export const DENSE_BLOOM_MAX_PIXELS=1920*1080;
export function denseBloomRequested(environment={}){
 if(environment?.bloom?.kernel!=='gaussian')return null;
 const bloom=bloomUniforms(environment);
 // Float32 intensity is what the shader receives; underflow is OFF too.
 return Math.fround(bloom.intensity)>0?bloom:null;
}
export function gaussianBloomWeights(radius){
 if(!Number.isFinite(radius)||radius<.25||radius>3)throw RangeError('Gaussian bloom radius must be in [.25,3]');
 const sigma=radius*DENSE_BLOOM_SIGMA,support=Math.ceil(3*sigma);
 const raw=Array.from({length:support+1},(_,i)=>Math.exp(-.5*(i/sigma)**2));
 const total=raw[0]+2*raw.slice(1).reduce((a,b)=>a+b,0);
 return {sigma,support,weights:Float32Array.from(raw,w=>w/total)};
}
export function denseBloomBudget(width,height,limits){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>DENSE_BLOOM_MAX_PIXELS)throw RangeError('Gaussian bloom supports at most 1920×1080 pixels; use a smaller render or legacy bloom');
 const bufferBytes=width*height*16;
 if(limits){
  if(bufferBytes>Math.min(limits.maxBufferSize,limits.maxStorageBufferBindingSize)||DENSE_BLOOM_PARAM_BYTES>(limits.maxUniformBufferBindingSize??65536))throw RangeError('Gaussian bloom scratch storage exceeds WebGPU adapter limits');
  if((limits.maxComputeWorkgroupSizeX??256)<DENSE_BLOOM_TILE||(limits.maxComputeInvocationsPerWorkgroup??256)<DENSE_BLOOM_TILE||(limits.maxComputeWorkgroupStorageSize??16384)<DENSE_BLOOM_TILE_STORAGE*16||Math.max(width,height)>limits.maxComputeWorkgroupsPerDimension)throw RangeError('Gaussian bloom workgroup exceeds WebGPU adapter limits');
  if((limits.maxStorageBuffersPerShaderStage??8)<4)throw RangeError('Gaussian bloom present storage binding exceeds WebGPU adapter limits');
 }
 return {bufferBytes,extraBytes:bufferBytes*2+DENSE_BLOOM_PARAM_BYTES};
}
export function packDenseBloom(bloom,width,height,exposure,limits){
 const budget=denseBloomBudget(width,height,limits);
 // Bound exposure to finite safe float32, exactly the exposure of the trace
 // frame (already packed). This does not change legacy exposure behavior.
 if(!Number.isFinite(exposure)||exposure<.09999999||exposure>1e4)throw RangeError('Gaussian bloom exposure outside finite supported range [.1,10000]');
 if(!bloom||!Number.isFinite(bloom.threshold)||bloom.threshold<.1||bloom.threshold>8)throw RangeError('Gaussian bloom invalid threshold');
 const {sigma,support,weights}=gaussianBloomWeights(bloom.radius);
 const f32=new Float32Array(DENSE_BLOOM_PARAM_BYTES/4),u32=new Uint32Array(f32.buffer);
 u32.set([width,height,support,0],0);f32.set([exposure,bloom.threshold,0,0],4);f32.set(weights,8);
 return {f32,support,sigma,...budget};
}
export function denseBloomDispatch(width,height,axis){
 if(axis==='horizontal')return [Math.ceil(width/DENSE_BLOOM_TILE),height];
 if(axis==='vertical')return [Math.ceil(height/DENSE_BLOOM_TILE),width];
 throw RangeError('Gaussian bloom axis invalid');
}
export function denseBloomComputeWGSL(axis){
 if(!['horizontal','vertical'].includes(axis))throw RangeError('Gaussian bloom axis invalid');
 const horizontal=axis==='horizontal';
 return /* wgsl */`
struct DenseParams { dimsSupport:vec4u, response:vec4f, weights:array<vec4f,15> }
@group(0) @binding(0) var<uniform> p:DenseParams;
@group(0) @binding(1) var<storage,read> source:array<vec4f>;
@group(0) @binding(2) var<storage,read_write> dest:array<vec4f>;
var<workgroup> tile:array<vec4f,${DENSE_BLOOM_TILE_STORAGE}>;
fn tapWeight(i:u32)->f32{return p.weights[i/4u][i%4u];}
fn at(q:vec2i)->vec4f {
 if(any(q<vec2i(0))||any(q>=vec2i(p.dimsSupport.xy))){return vec4f(0);}
 let v=source[u32(q.y)*p.dimsSupport.x+u32(q.x)];
 ${horizontal?`// Extraction before convolution, in exposed linear HDR; invalid
 // accumulations cannot contaminate neighboring halo pixels.
 if(!(v.w>=1.0&&v.w<=1e9)){return vec4f(0);}
 let rgb=v.xyz/v.w;
 if(!all(rgb>=vec3f(0))||!all(rgb<=vec3f(1e6))){return vec4f(0);}
 let bc=clamp(rgb,vec3f(0),vec3f(64))*p.response.x;
 let threshold=p.response.y;
 let peak=max(bc.x,max(bc.y,bc.z));let knee=threshold*0.35;
 let soft=clamp(peak-threshold+knee,0.0,2.0*knee);
 let fraction=max(peak-threshold,soft*soft/max(4.0*knee,1e-5))/max(peak,1e-5);
 return vec4f(max(bc*fraction,vec3f(0)),0);`:'return v;'}
}
fn pixel(axisCoord:i32,line:i32)->vec2i{return ${horizontal?'vec2i(axisCoord,line)':'vec2i(line,axisCoord)'};}
@compute @workgroup_size(${DENSE_BLOOM_TILE},1,1)
fn main(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_id) local:vec3u){
 let lane=local.x;let support=p.dimsSupport.z;
 let start=i32(group.x*${DENSE_BLOOM_TILE}u);
 let line=i32(group.y);
 let count=${DENSE_BLOOM_TILE}u+2u*support;
 // Shared halo loading, including inactive lanes of partial end groups.
 // Every invocation reaches the same barrier; zero extension is explicit.
 for(var j=lane;j<count;j+=${DENSE_BLOOM_TILE}u){tile[j]=at(pixel(start+i32(j)-i32(support),line));}
 workgroupBarrier();
 let q=pixel(start+i32(lane),line);
 if(any(q>=vec2i(p.dimsSupport.xy))){return;}
 let mid=lane+support;
 var sum=tile[mid].xyz*tapWeight(0u);
 // Symmetric pair accumulation preserves reflection parity and includes
 // every integer offset, with one constant normalized kernel per axis.
 for(var d=1u;d<=support;d+=1u){sum+=(tile[mid-d].xyz+tile[mid+d].xyz)*tapWeight(d);}
 dest[u32(q.y)*p.dimsSupport.x+u32(q.x)]=vec4f(sum,0);
}
`;
}
export function denseBloomPresentWGSL(legacy){
 const binding='@group(0) @binding(4) var<uniform> bloom:vec4f;';
 const start=' // Optional linear-HDR isotropic optical bloom PSF before display tone mapping;';
 const end=' let uv=(pos.xy/vec2f(p.settings.xy)-.5)*2.0;';
 if(typeof legacy!=='string'||legacy.split(binding).length!==2||legacy.split(start).length!==2||legacy.split(end).length!==2||legacy.indexOf(start)>=legacy.indexOf(end))throw Error('Gaussian bloom requires exact known legacy present shader anchors');
 const expanded=legacy.replace(binding,binding+'\n@group(0) @binding(5) var<storage,read> denseHalo:array<vec4f>;');
 return expanded.slice(0,expanded.indexOf(start))+' // Dense normalized halo from two prior full-image compute passes.\n c+=denseHalo[idx].xyz*bloom.x;\n'+expanded.slice(expanded.indexOf(end));
}
