/** Bounded C75 single-rectangle MIS route, ordinary full-frame R only.
 * The strict authored contract is deliberately smaller than all stock opaque
 * transport. No alternate point proxy, no hidden material or media variants.
 * Geometry and radiometric packing retain the exact C39/C50 recipe. */
import {mesh} from './geometry.js';
import {vec3Cross,vec3Dot} from './math.js';
import {buildGpuScene} from './gpu-scene.js';
export const RECT_UNIFORM_BYTES=512;
const MAX_RECT_TRIANGLES=65536, MAX_RECT_OBJECTS=2048, MAX_RECT_WORLD_EXTENT=10100;
const check=(condition,message)=>{if(!condition)throw RangeError('Rectangle R: '+message);};
const own=(o,k)=>Object.hasOwn(o,k);
const scalar=(x,lo,hi)=>typeof x==='number'&&Number.isFinite(x)&&Number.isFinite(Math.fround(x))&&x>=lo&&x<=hi;
const standardObjectKeys=new Set(['constructor','__defineGetter__','__defineSetter__','hasOwnProperty','__lookupGetter__','__lookupSetter__','isPrototypeOf','propertyIsEnumerable','toString','valueOf','__proto__','toLocaleString']);
const cleanObjectPrototype=()=>Reflect.ownKeys(Object.prototype).every(k=>standardObjectKeys.has(k));
function shape(o,required,optional=[]){
  if(!o||Object.getPrototypeOf(o)!==Object.prototype||!cleanObjectPrototype())return false;
  const allowed=new Set([...required,...optional]);
  return required.every(k=>own(o,k))&&Reflect.ownKeys(o).every(k=>{const d=Object.getOwnPropertyDescriptor(o,k);return allowed.has(k)&&d.enumerable&&own(d,'value');});
}
function arrayData(a,min,max){
  if(!Array.isArray(a)||Object.getPrototypeOf(a)!==Array.prototype||a.length<min||a.length>max||Reflect.ownKeys(a).length!==a.length+1)return false;
  for(let i=0;i<a.length;i++){const d=Object.getOwnPropertyDescriptor(a,String(i));if(!d||!d.enumerable||!own(d,'value'))return false;}
  return true;
}
const tuple=(v,lo,hi)=>arrayData(v,3,3)&&v.every(x=>scalar(x,lo,hi));
const optional=(o,k,predicate)=>!own(o,k)||predicate(o[k]);
const plainBuffer=b=>b instanceof ArrayBuffer&&Object.getPrototypeOf(b)===ArrayBuffer.prototype&&Reflect.ownKeys(b).length===0&&!b.resizable;
const plainTyped=(a,T,max)=>a instanceof T&&Object.getPrototypeOf(a)===T.prototype&&plainBuffer(a.buffer)&&a.length<=max&&Reflect.ownKeys(a).length===a.length;
const srgb=x=>x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);
const scaled=(u,k)=>u.map(x=>x*k);
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const norm=u=>scaled(u,1/Math.hypot(...u));
const corners=r=>[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([u,v])=>add(r.center,add(scaled(r.axisU,r.width*u),scaled(r.axisV,r.height*v))));
function descriptor(lights){
  check(cleanObjectPrototype()&&arrayData(lights,0,1),'expected an own plain array containing zero or one rect descriptor');
  if(lights.length===0)return null;
  const r=lights[0];
  check(shape(r,['kind','id','center','axisU','axisV','width','height','color','radiance'])&&r.kind==='rect'&&typeof r.id==='string'&&r.id.length>0&&r.id.length<=256,'invalid rectangle descriptor');
  check(tuple(r.center,-10000,10000)&&tuple(r.axisU,-1.000001,1.000001)&&tuple(r.axisV,-1.000001,1.000001)&&tuple(r.color,0,1),'rectangle vectors');
  check(Math.abs(Math.hypot(...r.axisU)-1)<=1e-6&&Math.abs(Math.hypot(...r.axisV)-1)<=1e-6&&Math.abs(vec3Dot(r.axisU,r.axisV))<=1e-6,'orthonormal rectangle axes required');
  check(scalar(r.width,.005,100)&&scalar(r.height,.005,100)&&scalar(r.radiance,0,16),'rectangle dimensions or radiance');
  // Keep the double-precision construction and historical C39 f32 writes.
  const u=norm(r.axisU),v=norm(r.axisV),n=norm(vec3Cross(u,v));
  const result={id:r.id,center:r.center.slice(),axisU:u,axisV:v,normal:n,width:r.width,height:r.height,area:r.width*r.height,color:r.color.slice(),radiance:r.radiance,Le:r.color.map(x=>srgb(x)*r.radiance)};
  const u32=u.map(Math.fround),v32=v.map(Math.fround);
  check(Math.abs(Math.hypot(...u32)-1)<=1e-6&&Math.abs(Math.hypot(...v32)-1)<=1e-6&&Math.abs(vec3Dot(u32,v32))<=1e-6,'f32 rectangle axes');
  // Reject quantization that would make generated geometry cease to be the
  // rectangle described by the analytic light sampler. Do not repair it by
  // shifting/scaling the descriptor. Bounds intentionally limit tiny sources
  // at extreme coordinates; all historical fixtures remain byte-identical.
  const p=corners(result).map(q=>q.map(Math.fround));
  const e=[sub(p[1],p[0]),sub(p[2],p[1]),sub(p[3],p[2]),sub(p[0],p[3])];
  for(let i=0;i<4;i++){
    const d=i%2===0?r.width:r.height,axis=i%2===0?u:v,sign=i<2?1:-1;
    check(Math.hypot(...sub(e[i],scaled(axis,d*sign)))<=d*.001,'rectangle corners lose f32 precision');
  }
  for(const [a,b,c] of [[0,1,2],[0,2,3]]){const cross=vec3Cross(sub(p[b],p[a]),sub(p[c],p[a]));check(vec3Dot(cross,n)>0&&Math.abs(Math.hypot(...cross)/result.area-1)<=.002,'float rectangle collapse or invalid area');}
  for(const q of Object.values(result))if(Array.isArray(q))Object.freeze(q);
  return Object.freeze(result);
}
/** Validate an explicitly authored World array without evaluating a frame. */
export function validateRectAreaLights(lights){descriptor(lights);return lights;}
function descriptorOnFrame(frame){
  if(!frame||typeof frame!=='object'||!('areaLights' in frame))return null;
  const d=Object.getOwnPropertyDescriptor(frame,'areaLights');
  check(d&&d.enumerable&&own(d,'value'),'areaLights must be an explicit own enumerable data property');
  return descriptor(d.value);
}
/** Does not evaluate film/time or generate geometry; malformed input throws. */
export function hasRectLightDescriptor(frame){return descriptorOnFrame(frame)!==null;}
function validMesh(m){
  return shape(m,['positions','normals','indices'])&&
    plainTyped(m.positions,Float32Array,MAX_RECT_TRIANGLES*9)&&plainTyped(m.normals,Float32Array,MAX_RECT_TRIANGLES*9)&&plainTyped(m.indices,Uint32Array,MAX_RECT_TRIANGLES*3)&&
    m.positions.length>=9&&m.positions.length===m.normals.length&&m.positions.length%3===0&&m.indices.length>=3&&m.indices.length%3===0&&
    m.positions.every(x=>scalar(x,-10000,10000))&&m.normals.every(x=>scalar(x,-1.001,1.001))&&m.indices.every(i=>i<m.positions.length/3);
}
function validMaterial(m){
  return shape(m,['kind','color'],['roughness','metallic','grain','emissive','opacity'])&&m.kind==='default'&&tuple(m.color,0,1)&&
    optional(m,'roughness',x=>scalar(x,.11,1))&&optional(m,'metallic',x=>scalar(x,0,1))&&optional(m,'grain',x=>scalar(x,0,.06))&&optional(m,'emissive',x=>x===0)&&optional(m,'opacity',x=>x===1);
}
const scaleValid=s=>typeof s==='number'?scalar(s,-100,100)&&Math.abs(s)>=.000001:tuple(s,-100,100)&&s.every(x=>Math.abs(x)>=.000001);
/** Historical C39 emitter symbols are not accepted from authored objects,
 * even when a caller strips areaLights. Generated panel tagging is by exact
 * object identity inside the packer, never by trusting caller fields. */
export function assertNoAuthoredRectTag(frame){
  if(!frame||!Array.isArray(frame.objects))return;
  for(const o of frame.objects){
    if(!o||typeof o!=='object')continue;
    for(let x=o;x!==null;x=Object.getPrototypeOf(x)){
      check(!Object.getOwnPropertySymbols(x).some(k=>k.description==='study02a-rect-emitter'||k.description==='cineforge-rect-emitter'),'synthetic rectangle emitter marker is not an authored field');
    }
  }
}
/** Authored original frame is the sole route authority. OFF is only absence
 * or explicit []; unsupported requests do not fall through. */
export function resolveRectLightRoute(frame,{diagnostics=false,previewOptics=null,guided=false}={}){
  const rect=descriptorOnFrame(frame);
  if(!rect)return null;
  check(!diagnostics&&previewOptics===null&&!guided,'ordinary full-frame R only');
  check(shape(frame,['objects','camera','sun','environment','areaLights'],['time','lights','shadowTarget','shadowRadius'])&&optional(frame,'time',x=>scalar(x,-100000,100000))&&optional(frame,'shadowTarget',v=>tuple(v,-10000,10000))&&optional(frame,'shadowRadius',x=>scalar(x,.001,10000)),'frame or incompatible feature');
  check(optional(frame,'lights',x=>arrayData(x,0,0)),'point/spot/extended lights excluded');
  const c=frame.camera;
  check(shape(c,['eye','target','fov'],['near','far','medium'])&&tuple(c.eye,-10000,10000)&&tuple(c.target,-10000,10000)&&Math.hypot(...sub(c.eye,c.target))>=.001&&scalar(c.fov,1,175)&&optional(c,'near',x=>scalar(x,.0001,10000))&&optional(c,'far',x=>scalar(x,.001,100000))&&(!own(c,'near')||!own(c,'far')||c.far>c.near)&&optional(c,'medium',x=>x==='air'),'authored air pinhole camera required');
  const s=frame.sun;
  check(shape(s,['intensity'],['direction','color','angularRadius'])&&s.intensity===0&&optional(s,'direction',v=>tuple(v,-10000,10000)&&Math.hypot(...v)>0)&&optional(s,'color',v=>tuple(v,0,1))&&optional(s,'angularRadius',x=>scalar(x,0,.6)),'explicit sun intensity zero required');
  const e=frame.environment,modes=['rasterLightingMode','rasterSkyMode','rasterFogMode','rasterPointMode'];
  check(shape(e,['fogDensity'],['skyTop','skyHorizon','fogColor','ambient','exposure','bloom','reconstructionDetail',...modes])&&e.fogDensity===0&&['skyTop','skyHorizon','fogColor'].every(k=>optional(e,k,v=>tuple(v,0,1)))&&optional(e,'ambient',x=>scalar(x,0,1))&&optional(e,'exposure',x=>scalar(x,.1,4))&&optional(e,'bloom',x=>x===0)&&optional(e,'reconstructionDetail',x=>x===0)&&modes.every(k=>optional(e,k,x=>x==='physical-approx'||x==='legacy')),'dry stock environment without bloom/reconstruction required');
  check(arrayData(frame.objects,0,MAX_RECT_OBJECTS),'bounded authored object list required');
  const ids=new Set([rect.id]);let cap=2;
  for(const o of frame.objects){
    check(shape(o,['mesh','material'],['id','position','rotation','scale','castShadow','visible'])&&optional(o,'castShadow',x=>x===true)&&optional(o,'visible',x=>x===true)&&validMaterial(o.material)&&validMesh(o.mesh)&&optional(o,'position',v=>tuple(v,-10000,10000))&&optional(o,'rotation',v=>tuple(v,-10000,10000))&&optional(o,'scale',scaleValid),'explicit default dry opaque shadow-casting mesh/material required');
    if(own(o,'id')){check(typeof o.id==='string'&&o.id.length>0&&o.id.length<=256&&!ids.has(o.id),'duplicate or invalid object/emitter id');ids.add(o.id);}
    cap+=o.mesh.indices.length/3;
    check(cap<=MAX_RECT_TRIANGLES,'rectangle authored triangle budget');
  }
  return rect;
}
/** Exact historic panel world-space recipe; only the packer's generated object
 * identity receives the one tag. Its ordinary material is non-emissive. */
export function makeRectLightPanel(r){
  return {id:r.id,mesh:mesh(corners(r),[0,1,2,0,2,3],Array.from({length:4},()=>r.normal)),material:{kind:'default',color:[.88,.90,.92],roughness:.80,metallic:0,grain:0},position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true};
}
function expectedTagRows(r){
  const q=corners(r).map(v=>v.map(Math.fround));
  return [[0,1,2],[0,2,3]].map(([a,b,c])=>[...q[a],...sub(q[b],q[a]).map(Math.fround),...sub(q[c],q[a]).map(Math.fround)]);
}
function verifyPack(rect,scene){
  check(shape(scene,['triangles','nodes','materials','triangleCount','nodeCount','materialCount','buildMs','skippedDegenerate','maxDepth','rectLight'])&&scene.rectLight===true&&scalar(scene.buildMs,0,1e9)&&Number.isInteger(scene.skippedDegenerate)&&scene.skippedDegenerate>=0&&Number.isInteger(scene.maxDepth)&&scene.maxDepth>=0&&scene.maxDepth<=64,'explicit rectangle packed scene marker and shape');
  const tc=scene.triangleCount,nc=scene.nodeCount,mc=scene.materialCount;
  check(Number.isInteger(tc)&&tc>=2&&tc<=MAX_RECT_TRIANGLES&&Number.isInteger(nc)&&nc>=1&&nc<=2*tc-1&&Number.isInteger(mc)&&mc>=1&&mc<=MAX_RECT_OBJECTS+1&&plainTyped(scene.triangles,Float32Array,tc*24)&&scene.triangles.length===tc*24&&plainTyped(scene.materials,Float32Array,mc*8)&&scene.materials.length===mc*8&&plainBuffer(scene.nodes)&&scene.nodes.byteLength===nc*32,'rectangle packed ABI8 and capacity');
  for(let i=0;i<scene.materials.length;i+=8){const m=scene.materials.subarray(i,i+8);check(m.every(Number.isFinite)&&m.subarray(0,4).every(x=>x>=0&&x<=1)&&m[4]>=Math.fround(.11)&&m[4]<=1&&m[5]===0&&m[6]>=0&&m[6]<=Math.fround(.06)&&m[7]===0,'packed default opaque material');}
  const expected=expectedTagRows(rect),seen=new Set();let tags=0;
  const panelMaterial=[...([.88,.90,.92].map(srgb)),0,.80,0,0,0].map(Math.fround);
  for(let i=0;i<tc;i++){
    const t=scene.triangles.subarray(i*24,i*24+24),mid=t[3];
    check(t.every(Number.isFinite)&&Number.isInteger(mid)&&mid>=0&&mid<mc&&(t[7]===0||t[7]===1)&&t[11]===0&&t[15]===0&&t[19]===0&&t[23]===0,'packed triangle/tag/phase');
    check([0,1,2].every(j=>[t[j],t[j]+t[4+j],t[j]+t[8+j]].every(x=>Math.abs(x)<=MAX_RECT_WORLD_EXTENT)),'packed world extent');
    if(t[7]===0)continue;
    tags++;
    const v=[...t.subarray(0,3),...t.subarray(4,7),...t.subarray(8,11)],index=expected.findIndex(row=>row.every((x,j)=>x===v[j]));
    check(index>=0&&!seen.has(index),'rectangle tag does not match exact panel geometry');seen.add(index);
    check(scene.materials.subarray(mid*8,mid*8+8).every((x,j)=>x===panelMaterial[j]),'rectangle panel surface must be the non-emissive ABI8 panel');
    const cross=vec3Cross(t.subarray(4,7),t.subarray(8,11));
    check(vec3Dot(cross,rect.normal)>0&&Math.abs(Math.hypot(...cross)/rect.area-1)<=.002&&[12,16,20].every(j=>vec3Dot(t.subarray(j,j+3),rect.normal)>.999999),'rectangle panel winding, area and normals');
  }
  check(tags===2&&seen.size===2,'exactly two unique rectangle panel tags required');
  // Audit the actual BVH: disjoint leaf ranges covering each triangle exactly
  // once, conservative bounds around all packed endpoints, no unreachable
  // nodes or cycles. This also establishes both tagged faces' coverage.
  const nf=new Float32Array(scene.nodes),nu=new Uint32Array(scene.nodes),visited=new Uint8Array(nc),covered=new Uint8Array(tc),todo=[0];
  let visitedCount=0,coveredCount=0;
  while(todo.length){
    const i=todo.pop();check(i<nc&&!visited[i],'rectangle BVH topology');visited[i]=1;visitedCount++;
    const j=i*8,lo=nf.subarray(j,j+3),hi=nf.subarray(j+4,j+7),first=nu[j+3],count=nu[j+7];
    check(lo.every((x,k)=>Number.isFinite(x)&&Number.isFinite(hi[k])&&x<=hi[k]),'rectangle BVH bounds');
    if(count===0){
      check(first>i&&first+1<nc,'rectangle BVH child range');
      for(const child of [first,first+1]){const k=child*8;check(lo.every((x,a)=>x<=nf[k+a]&&hi[a]>=nf[k+4+a]),'rectangle BVH parent bound');todo.push(child);}
    }else{
      check(first+count<=tc,'rectangle BVH leaf range');
      for(let k=first;k<first+count;k++){
        check(!covered[k],'rectangle BVH overlapping leaves');covered[k]=1;coveredCount++;
        const t=scene.triangles.subarray(k*24,k*24+24);
        for(let a=0;a<3;a++)for(const p of [t[a],t[a]+t[4+a],t[a]+t[8+a]])check(p>=lo[a]&&p<=hi[a],'rectangle BVH triangle bound');
      }
    }
  }
  check(visitedCount===nc&&coveredCount===tc,'rectangle BVH complete coverage');
  return rect;
}
/** Packed tag/geometry invariant used at generation and renderer boundaries. */
export function verifyRectLightPackedScene(frame,scene){
  const rect=resolveRectLightRoute(frame);check(rect,'active original rectangle frame required');return verifyPack(rect,scene);
}
/** Already-resolved original frame inside the deterministic packer only. */
export function verifyGeneratedRectScene(rect,scene){return verifyPack(rect,scene);}
export function appendRectLightParams(p,rect){
  if(!rect)return p;
  check(shape(p,['f32','u32','postF32'])&&plainTyped(p.f32,Float32Array,112)&&p.f32.byteLength===448&&plainTyped(p.u32,Uint32Array,112)&&p.u32.buffer===p.f32.buffer&&p.u32.byteOffset===p.f32.byteOffset&&p.u32.byteLength===448&&plainTyped(p.postF32,Float32Array,4)&&p.postF32.byteLength===16,'legacy 448-byte prefix and 16-byte post required');
  const f32=new Float32Array(128);
  // Preserve all prefix bits, including the integer views and signed zeros.
  new Uint8Array(f32.buffer).set(new Uint8Array(p.f32.buffer,p.f32.byteOffset,p.f32.byteLength));
  f32.set([...rect.center,rect.area,...rect.axisU,rect.width,...rect.axisV,rect.height,...rect.Le,1],112);
  check(f32.subarray(112).every(Number.isFinite),'rectangle parameter tail');
  return {...p,f32,u32:new Uint32Array(f32.buffer)};
}
const bytes=x=>x instanceof ArrayBuffer?new Uint8Array(x):new Uint8Array(x.buffer,x.byteOffset,x.byteLength);
const sameBytes=(x,y)=>{const a=bytes(x),b=bytes(y);return a.length===b.length&&a.every((v,i)=>v===b[i]);};
/** Independently regenerate all packed bytes, including deterministic BVH,
 * material and initial/post uniforms. This is data consistency, not a
 * cryptographic barrier to hostile code mutating JS objects. */
export function assertRectLightPair(frame,scene,p,packGpuParams){
  const rect=verifyRectLightPackedScene(frame,scene);
  const fresh=buildGpuScene(frame);
  check(['triangleCount','nodeCount','materialCount','skippedDegenerate','maxDepth'].every(k=>scene[k]===fresh[k])&&['triangles','nodes','materials'].every(k=>sameBytes(scene[k],fresh[k])),'stale frame or packed geometry bytes');
  check(shape(p,['f32','u32','postF32'])&&plainTyped(p.f32,Float32Array,128)&&plainTyped(p.u32,Uint32Array,128)&&p.f32.byteLength===RECT_UNIFORM_BYTES&&p.u32.byteLength===RECT_UNIFORM_BYTES&&p.u32.buffer===p.f32.buffer&&p.u32.byteOffset===p.f32.byteOffset&&plainTyped(p.postF32,Float32Array,4)&&p.postF32.byteLength===16&&p.f32[127]===1,'rectangle uniform ABI / MIS only');
  const width=p.u32[36],height=p.u32[37];check(width>=1&&width<=8192&&height>=1&&height<=8192,'resolution');
  const expected=packGpuParams(frame,width,height,fresh.nodeCount);check(sameBytes(p.f32,expected.f32)&&sameBytes(p.postF32,expected.postF32),'stale or modified rectangle parameters');
  return rect;
}
