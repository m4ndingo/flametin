import test from 'node:test';
import assert from 'node:assert/strict';
import {MAX_POINT_LIGHTS,validatePointLights} from '../src/engine.js';
import {LEGACY_POINT_LIGHT_SLOTS,MAX_EXTENDED_LIGHTS,EXTENDED_LIGHTING_UNIFORM_BYTES,normalizeSpotLight,extendedLightingRequested,extendedLightingRoute,packExtendedLighting,assertExtendedPackedScene} from '../src/extended-lighting.js';
import {packGpuParams,WebGpuRenderer} from '../src/webgpu-renderer.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {prepareGpuAnimation} from '../src/gpu-animation.js';
import {rasterShaderSources,Renderer} from '../src/renderer.js';
import {extendedLightingTraceWGSL} from '../src/extended-lighting-wgsl.js';
import {traceWGSL,traceCompatibilityWGSL,traceDirectionalCompatibilityWGSL,traceNearCompatibilityWGSL} from '../src/webgpu-shaders.js';
import {films} from '../examples/extended-lighting-regression.js';
const get=id=>films.find(f=>f.id==='extended-local-'+id).frame(2);
const copy=f=>({...f,camera:{...f.camera,eye:[...f.camera.eye],target:[...f.camera.target]},environment:{...f.environment},objects:f.objects.map(o=>({...o,position:[...o.position],material:{...o.material,color:[...o.material.color]}})),lights:f.lights.map(l=>({...l,position:[...l.position],color:[...l.color]}))});
const eq=(a,b)=>assert.deepEqual(new Uint8Array(a.buffer,a.byteOffset,a.byteLength),new Uint8Array(b.buffer,b.byteOffset,b.byteLength));
test('legacy 448 ABI fixed, 9th/16th actual secondary layout, independent sRGB and cone packing',()=>{
 assert.equal(MAX_POINT_LIGHTS,16);assert.equal(MAX_EXTENDED_LIGHTS,16);assert.equal(LEGACY_POINT_LIGHT_SLOTS,8);assert.equal(EXTENDED_LIGHTING_UNIFORM_BYTES,816);
 const L=get('legacy8'),old=packGpuParams(L,96,54,10);assert.equal(old.f32.byteLength,448);assert.equal(old.u32[44],8);assert.equal(old.lightingF32,undefined);assert.equal(extendedLightingRoute(L),null);
 for(const id of ['9-on','16-on','spot-center']){
  const f=get(id),p=packGpuParams(f,96,54,10),x=p.lightingF32,count=f.lights.length,u=new Uint32Array(x.buffer);
  assert.equal(x.byteLength,816);assert.equal(p.f32.byteLength,448);assert.equal(p.u32[44],Math.min(count,8));assert.equal(u[0],count);assert.deepEqual(Array.from(u.slice(1,12)),Array(11).fill(0));
  const l=f.lights.at(-1),i=12+(count-1)*12;assert.equal(x[i+3],l.intensity);assert.equal(x[i+4],1);assert.equal(x[i+5],Math.fround(Math.pow((l.color[1]+.055)/1.055,2.4)));
  if(l.direction){assert.equal(x[i+7],Math.fround(Math.cos(l.innerAngle)));assert.equal(x[i+11],Math.fround(Math.cos(l.outerAngle)));assert.equal(x[i+9],-1);}
  else assert.deepEqual(Array.from(x.slice(i+8,i+12)),[0,-1,0,-2]);
  assert(x.slice(i+12).every(v=>v===0));eq(x,packExtendedLighting(f));
  const firstEight={...f,lights:f.lights.slice(0,8).map(({direction,innerAngle,outerAngle,...l})=>l)};
  eq(p.f32,packGpuParams(firstEight,96,54,10).f32);
  assertExtendedPackedScene(buildGpuScene(f));
 }
});
test('invalid cones, sparse arrays, bad float/fields, inherited data and getters fail closed',()=>{
 const f=get('spot-center'),lamp=f.lights[0];let accessed=0;
 const getter={...lamp};Object.defineProperty(getter,'direction',{enumerable:true,get(){accessed++;return lamp.direction;}});
 for(const l of [{...lamp,direction:[0,0,0]},{...lamp,innerAngle:.6},{...lamp,innerAngle:.55},{...lamp,innerAngle:.549999999},{...lamp,outerAngle:Math.PI+1},{...lamp,direction:[1e308,1e308,1e308]},{...lamp,direction:null},{...lamp,direction:[0,NaN,0]},{...lamp,intensity:Infinity},{...lamp,color:[1.1,0,0]},Object.create(lamp),getter,{position:lamp.position,color:lamp.color,intensity:1,direction:[0,-1,0]}]){
  assert.throws(()=>extendedLightingRoute({...f,lights:[l]}),/Extended lighting/);
 }
 assert.equal(accessed,0);assert(extendedLightingRequested({...f,lights:[Object.create(lamp)]}));
 assert.throws(()=>validatePointLights(Array(17).fill(lamp)),/at most 16/);assert.throws(()=>extendedLightingRoute({...f,lights:Array(9)}),/Extended lighting/);
 const z={...f};Object.defineProperty(z,'lights',{enumerable:true,get(){accessed++;return f.lights;}});assert.throws(()=>extendedLightingRoute(z),/own data/);assert.equal(accessed,0);
 assert.equal(normalizeSpotLight(lamp).direction[1],-1);
});
test('P/R preflight denies unsupported coexistence; route not silently truncated',()=>{
 const f=get('16-on');
 const cases=[
  {...f,spotLight:{direction:[0,-1,0],innerDeg:10,outerDeg:30}},
  {...f,areaLights:[{}]},
  {...f,camera:{...f.camera,freeInspection:true}},
  {...f,camera:{...f.camera,aperture:.1}},
  {...f,camera:{...f.camera,shutter:{}}},
  {...f,camera:{...f.camera,medium:'water-clear-pool'}},
  ...['atmosphere','volumetricFog','vacuum','clouds','rasterAO','caustics','volumetricClouds','rasterRefractionProjection'].map(k=>({...f,environment:{...f.environment,[k]:{enabled:true}}})),
  {...f,environment:{...f.environment,reconstructionDetail:1}},
  {...f,environment:{...f.environment,bloom:{intensity:.3,radius:1.35}}},
  ...[{kind:'water-clear-pool'},{kind:'leaf'},{kind:'planetary-surface'},{clearcoat:1,clearcoatRoughness:.1},{energySubstrate:'paired-fresnel'},{opacity:.75},{planarReflection:true},{transmission:1}].map(m=>({...f,objects:[{...f.objects[0],material:{...f.objects[0].material,...m}}]}))
 ];
 for(const invalid of cases){
  assert.throws(()=>packGpuParams(invalid,64,32,1),/Extended lighting/);
  assert.throws(()=>Renderer.prototype.render.call({},invalid),/Extended lighting/);
 }
 for(const opts of [{diagnostics:true},{previewOptics:'split2'},{guided:true},{inspection:true},{reflection:true},{transmission:true}])assert.throws(()=>extendedLightingRoute(f,opts),/ordinary full-frame/);
 assert.equal(extendedLightingRoute(f).length,16);

});
test('all stock WGSL kernels exact OFF and explicit secondary binding; R finite segment, P no local shadow claim',()=>{
 for(const g of [traceWGSL,traceCompatibilityWGSL,traceDirectionalCompatibilityWGSL,traceNearCompatibilityWGSL]){
  assert.equal(extendedLightingTraceWGSL(g,false),g);
  const x=extendedLightingTraceWGSL(g),slot=g.includes('@binding(7)')?8:7;
  assert(x.includes('@binding('+slot+') var<uniform> extLight: ExtLighting'));
  assert(x.includes('intersect(origin,z/len,len-eps,true,source)'));assert(x.includes('array<ExtLight, 16>'));
  assert.throws(()=>extendedLightingTraceWGSL(x),/ordinary legacy trace/);
 }
 const raw=rasterShaderSources(false);assert(raw.FRAGMENT.includes('uPointPosition[8]'));
});
test('animation plan marks extended frames full upload incl late mutated static plan',()=>{
 const a=get('legacy8'),b=get('16-on'),plan=prepareGpuAnimation([a,b]);
 assert.equal(plan.optimized,false);assert.equal(plan.update(1).optimized,false);
 const late=[copy(a),copy(a)],old=prepareGpuAnimation(late);assert.equal(old.optimized,true);late[1].lights=b.lights;
 assert.equal(old.update(1).optimized,false);
});
function mockGpu(){
 globalThis.GPUTextureUsage={COPY_DST:2,RENDER_ATTACHMENT:16,COPY_SRC:1};globalThis.GPUBufferUsage={STORAGE:128,COPY_DST:8,COPY_SRC:4,UNIFORM:64,MAP_READ:1};
 const noop=()=>{},buffers=[],groups=[],modules=[];let hook=null;
 const dev={limits:{maxStorageBufferBindingSize:2**27,maxBufferSize:2**28,maxTextureDimension2D:8192},lost:new Promise(()=>{}),queue:{writeBuffer(b,o,d){b.bytes.set(d instanceof ArrayBuffer?new Uint8Array(d):new Uint8Array(d.buffer,d.byteOffset,d.byteLength),o);},submit:noop,async onSubmittedWorkDone(){}},createBuffer(o){const b={...o,bytes:new Uint8Array(o.size),destroy(){this.destroyed=true;}};buffers.push(b);return b;},createShaderModule(o){modules.push(o);return{async getCompilationInfo(){return {messages:[]};}};},async createComputePipelineAsync(){hook?.();return{getBindGroupLayout(){return {};}};},createTexture(o){return {...o,destroy(){this.destroyed=true;},createView(){return {};}};},createBindGroup(o){groups.push(o.entries);return {};},pushErrorScope:noop,async popErrorScope(){return null;},destroy:noop};
 const r=new WebGpuRenderer({width:64,height:32},{info:{}},dev,{configure:noop,unconfigure:noop},'rgba8unorm',noop,'fast');
 const legacy={getBindGroupLayout(){return {};}};r.tracePipeline=r.presentPipeline=r._legacyTracePipeline=legacy;r._baseClearcoatTrace=traceWGSL;
 return {r,buffers,groups,modules,legacy,setHook(fn){hook=fn;}};
}
test('R secondary pipeline lifecycle, actual 816-byte bind group and active→legacy, unchanged prior on invalid',async()=>{
 const m=mockGpu(),{r,buffers,groups,legacy}=m,off=get('legacy8'),on=get('16-on'),o={width:64,height:32,reuseKey:'same'};
 await r.setFrame(off,o);const before=r.uniform;assert.equal(before.size,448);assert.equal(r.tracePipeline,legacy);
 await r.setFrame(on,o);assert(before.destroyed);assert.equal(r.info.pointLightCount,16);assert.equal(r.info.lightingUniformBytes,816);assert.equal(r.info.geometryReused,false);assert.notEqual(r.tracePipeline,legacy);
 const l=r.lightingUniform;assert.equal(l.size,816);assert.equal(groups.at(-2).at(-1).resource.buffer,l);eq(new Float32Array(l.bytes.buffer),packExtendedLighting(on));
 const count=buffers.length,live=r.uniform;
 await assert.rejects(r.setFrame({...on,environment:{...on.environment,volumetricFog:true}},o),/Extended lighting/);assert.equal(buffers.length,count);assert(!live.destroyed);assert(!l.destroyed);
 await r.setFrame(off,o);assert(l.destroyed);assert.equal(r.lightingUniform,null);assert.equal(r.info.extendedLighting,undefined);assert.equal(r.info.pointLightCount,8);assert.equal(r.tracePipeline,legacy);assert.equal(r.uniform.size,448);
 r.dispose();
});
test('R lazy compilation rechecks mutated geometry/controls before destroying previous frame',async()=>{
 const m=mockGpu(),{r}=m,o={width:64,height:32},off=get('legacy8'),on=copy(get('9-on'));
 await r.setFrame(off,o);const old=r.uniform;
 m.setHook(()=>{on.objects[0].position[0]=.2;});
 await assert.rejects(r.setFrame(on,o),/changed during preparation/);assert(!old.destroyed);assert.equal(r.uniform,old);
 m.setHook(null);await r.setFrame(on,o);assert(old.destroyed);assert.equal(r.info.pointLightCount,9);r.dispose();
});
