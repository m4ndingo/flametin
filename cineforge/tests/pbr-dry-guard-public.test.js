import test from 'node:test';
import assert from 'node:assert/strict';
import {box} from '../src/geometry.js';
import {MATERIAL_KIND,buildGpuScene} from '../src/gpu-scene.js';
import {energySubstrateFrameEnabled,buildEnergySubstrateScene,energySubstrateTraceWGSL,energySubstrateRasterSources} from '../src/pbr-substrate-energy.js';
import {clearcoatFrameEnabled,buildClearcoatScene} from '../src/pbr-clearcoat-study.js';
import {denyRestrictedExperimentalNative} from '../src/restricted-native-offline.js';
import {packGpuParams,WebGpuRenderer} from '../src/webgpu-renderer.js';
import {Renderer,rasterShaderSources} from '../src/renderer.js';
import {traceWGSL} from '../src/webgpu-shaders.js';
import {recordingGL} from './renderer-mesh-cache-harness.mjs';

// Generic procedural public fixtures only; no private projects or artwork.
const dry={kind:'default',color:[.55,.32,.2],roughness:.5,metallic:0,grain:0};
const pair={energySubstrate:'paired-fresnel'};
const optical=['leaf','foliage','leaf-surface-parity','leaf-thin-parity','leaf-reflect-parity','water','water-surface-parity','water-clear-pool','water-clear-droplet','planetary-surface','orbital-clouds','atmosphere-shell'];
const opticalNumbers=[12,12.25,12.999,13,13.4,13.999,39,39.25,40,40.5,40.999,41];
function fixture(companion={},active=true){
 const mesh=box(.7,.5,.5),other=box(.6,.4,.4);other.surfacePhase=new Float32Array(other.positions.length/3);
 return {objects:[{id:'sample',mesh,position:[-.5,.25,0],material:{...dry,...(active?pair:{})}},{id:'companion',mesh:other,position:[.5,.2,0],material:{...dry,color:[.19,.25,.32],...companion}}],camera:{eye:[0,2,4],target:[0,.3,0],fov:45},sun:{direction:[.3,1,.1],intensity:2,color:[1,1,1],angularRadius:0},lights:[],environment:{fogDensity:0,ambient:.2,exposure:1},time:0};
}
const bytes=x=>new Uint8Array(x instanceof ArrayBuffer?x:x.buffer,x.byteOffset??0,x.byteLength);
function samePack(a,b){for(const k of ['triangleCount','nodeCount','materialCount','skippedDegenerate','materialFloatStride','materialModel'])assert.equal(a[k],b[k],k);for(const k of ['triangles','nodes','materials'])assert.deepEqual(bytes(a[k]),bytes(b[k]),k);}
const reject=f=>{assert.throws(()=>energySubstrateFrameEnabled(f),/dry opaque/);assert.throws(()=>buildEnergySubstrateScene(f),/dry opaque/);};

test('paired dry guard maps all optical aliases including fallback kind and fractional packed numeric kinds',()=>{
 assert.deepEqual(new Set(optical.map(k=>MATERIAL_KIND[k])),new Set([12,13,39,40,41,42]));
 let cases=0;
 for(const kind of [...optical,...opticalNumbers])for(const companion of [{kind},{kind:undefined,materialName:kind},{kind:null,materialName:kind}]){
  const off=fixture(companion,false);assert.equal(energySubstrateFrameEnabled(off),false);
  const old=buildGpuScene(off);assert.ok([12,13,39,40,41,42].includes(Math.floor(old.materials[15])),'actual optical packed ID');
  samePack(buildEnergySubstrateScene(off),old);reject(fixture(companion));cases++;
 }
 for(const companion of [{kind:'water-clear-pool',absorption:[.5,.1,.04]},{kind:'water-clear-droplet',absorption:[.1,.2,.3]}]){
  const f=fixture(companion,false),s=buildGpuScene(f);assert.ok([42,43].includes(s.materials[15]));samePack(buildEnergySubstrateScene(f),s);reject(fixture(companion));cases++;
 }
 assert.equal(cases,74);
});
test('packed companion guard refuses coercion of malformed optical kind values',()=>{
 let coerced=0;const bad={toString(){coerced++;return 'leaf';}};
 for(const value of [bad,[],true,Symbol('leaf'),()=>12,12n])for(const props of [{kind:value},{kind:undefined,materialName:value}])reject(fixture(props));
 assert.equal(coerced,0);
});
test('defensive packed kind check rejects an optical companion after authored-kind mutation',()=>{
 const f=fixture();let reads=0;
 // Only the first authored guard read is dry; an invalid mutable getter
 // then supplies the actual packed leaf kind. This is diagnostic only.
 Object.defineProperty(f.objects[1].material,'kind',{enumerable:true,get(){return ++reads===1?'default':'leaf';}});
 assert.equal(energySubstrateFrameEnabled(f),true);assert.equal(reads,1);reads=0;
 assert.throws(()=>buildEnergySubstrateScene(f),/dry opaque/);assert.ok(reads>1,'the actual pack must have inspected the changed kind');
});
test('paired active isolates explicit spotLight marker, including orphan, without changing ordinary OFF',()=>{
 for(const value of [undefined,null,false,{}, {position:[0,2,0],direction:[0,-1,0]}]){
  const f=fixture();f.spotLight=value;reject(f);
  const off=fixture({},false);off.spotLight=value;assert.equal(energySubstrateFrameEnabled(off),false);samePack(buildEnergySubstrateScene(off),buildGpuScene(off));
 }
 const inherited=Object.assign(Object.create({spotLight:undefined}),fixture());reject(inherited);
});
test('valid paired companions, ignored secondary aliases, invisible objects and old clearcoat/OFF remain as before',()=>{
 for(const props of [{},{kind:'default',materialName:'leaf'},{kind:'steel',materialName:'water'},{kind:'',materialName:12},{kind:undefined,materialName:'steel'},
  {kind:42},{kind:43},{kind:41.5},{kind:18},{kind:'wood',grain:.3},{kind:'ice'}]){
  const f=fixture(props),legacy=fixture(props,false),s=buildEnergySubstrateScene(f),l=buildGpuScene(legacy);
  assert.equal(energySubstrateFrameEnabled(f),true);assert.equal(s.materialFloatStride,12);assert.equal(s.materialModel,'paired-fresnel');
  assert.deepEqual(bytes(s.triangles),bytes(l.triangles));assert.deepEqual(bytes(s.nodes),bytes(l.nodes));
  assert.deepEqual(bytes(s.materials.subarray(0,8)),bytes(l.materials.subarray(0,8)));assert.deepEqual(bytes(s.materials.subarray(12,20)),bytes(l.materials.subarray(8,16)));
  assert.deepEqual(Array.from(s.materials.subarray(8,12)),Array.from(new Float32Array([0,.15,1,0])));
  assert.deepEqual(Array.from(s.materials.subarray(20,24)),Array.from(new Float32Array([0,.15,0,0])));
 }
 for(const mode of ['hidden','no-mesh']){const f=fixture({kind:'leaf'});if(mode==='hidden')f.objects[1].visible=false;else f.objects[1].mesh=null;
  assert.equal(energySubstrateFrameEnabled(f),true);
  if(mode==='hidden')assert.equal(buildEnergySubstrateScene(f).materialFloatStride,12);
 }
 const coated=fixture({},false);coated.objects[0].material={...dry,clearcoat:.6,clearcoatRoughness:.12};assert.equal(energySubstrateFrameEnabled(coated),false);assert.equal(clearcoatFrameEnabled(coated),true);samePack(buildEnergySubstrateScene(coated),buildClearcoatScene(coated));
 const stock=fixture({},false),s=buildGpuScene(stock);assert.equal(energySubstrateTraceWGSL(traceWGSL,s),traceWGSL);assert.equal(energySubstrateRasterSources(rasterShaderSources(false),false).FRAGMENT,rasterShaderSources(false).FRAGMENT);
 const f=fixture();assert.throws(()=>denyRestrictedExperimentalNative(f,'P'),/legacy native P cannot render/);assert.throws(()=>denyRestrictedExperimentalNative(f,'R'),/legacy native R cannot render/);
 assert.throws(()=>denyRestrictedExperimentalNative(fixture({kind:undefined,materialName:'leaf'}),'P'),/dry opaque/);
 assert.equal(denyRestrictedExperimentalNative(stock,'R'),stock);
});

test('actual WebGL2 host rejects dry guard violations before drawing on cold and warm paired path',()=>{
 const m=recordingGL({useHashes:false}),r=new Renderer(m.canvas);m.attach(r);try{
  m.begin();r.render(fixture({},false),{quality:'draft'});assert.ok(m.finish().draws>0);assert.equal(r.energySubstrateProgram,null);
  for(const props of [{kind:'leaf'},{kind:undefined,materialName:'foliage'},{kind:13.7},{kind:null,materialName:'atmosphere-shell'}]){
   m.begin();assert.throws(()=>r.render(fixture(props),{quality:'draft'}),/dry opaque/);const measured=m.finish();assert.equal(measured.draws,0);assert.equal(measured.uploadBytes,0);assert.equal(r.energySubstrateProgram,null);
  }
  m.begin();const ok=r.render(fixture(),{quality:'draft'});assert.equal(ok.experimentalSubstrateEnergy,true);assert.ok(m.finish().draws>0);assert.ok(r.energySubstrateProgram);
  const warm=r.energySubstrateProgram;const f=fixture();f.spotLight={};m.begin();assert.throws(()=>r.render(f,{quality:'draft'}),/dry opaque/);assert.equal(m.finish().draws,0);assert.equal(r.energySubstrateProgram,warm);
 }finally{r.dispose();}
});
function mockGpu(){
 globalThis.GPUTextureUsage={COPY_DST:2,RENDER_ATTACHMENT:16,COPY_SRC:1};globalThis.GPUBufferUsage={STORAGE:128,COPY_DST:8,COPY_SRC:4,UNIFORM:64,MAP_READ:1};
 const noop=()=>{},buffers=[],groups=[],modules=[];
 const dev={limits:{maxStorageBufferBindingSize:2**27,maxBufferSize:2**28,maxTextureDimension2D:8192,maxComputeWorkgroupsPerDimension:65535},lost:new Promise(()=>{}),queue:{writeBuffer(b,o,d){b.bytes.set(d instanceof ArrayBuffer?new Uint8Array(d):new Uint8Array(d.buffer,d.byteOffset,d.byteLength),o);},submit:noop,async onSubmittedWorkDone(){}},createBuffer(o){const b={...o,bytes:new Uint8Array(o.size),destroy(){this.destroyed=true;}};buffers.push(b);return b;},createShaderModule(o){modules.push(o);return{async getCompilationInfo(){return {messages:[]};}};},async createComputePipelineAsync(){return{getBindGroupLayout(){return {};}};},createTexture(o){return {...o,destroy(){this.destroyed=true;},createView(){return {};}};},createBindGroup(o){groups.push(o.entries);return {};},pushErrorScope:noop,async popErrorScope(){return null;},destroy:noop};
 const r=new WebGpuRenderer({width:64,height:32},{info:{}},dev,{configure:noop,unconfigure:noop},'rgba8unorm',noop,'fast');const legacy={getBindGroupLayout(){return {};}};r.tracePipeline=r.presentPipeline=r._legacyTracePipeline=legacy;r._baseClearcoatTrace=traceWGSL;
 return {r,buffers,groups,modules,legacy};
}
test('actual WebGPU host rejects before allocating or compiling and preserves the prior frame',async()=>{
 const m=mockGpu(),{r,buffers,modules,legacy}=m,o={width:64,height:32};try{
  await r.setFrame(fixture({},false),o);assert.equal(r.tracePipeline,legacy);
  const before=r.uniform,count=buffers.length,compiled=modules.length;
  const invalid=[fixture({kind:'leaf'}),fixture({kind:undefined,materialName:'water-clear-droplet'}),fixture({kind:40.9}),fixture()];invalid.at(-1).spotLight={};
  for(const f of invalid){await assert.rejects(r.setFrame(f,o),/dry opaque/);assert.equal(buffers.length,count);assert.equal(modules.length,compiled);assert.equal(r.uniform,before);assert(!before.destroyed);}
  await r.setFrame(fixture(),o);assert.equal(r.info.experimentalSubstrateEnergy,true);assert.equal(r.info.materialFloatStride,12);assert(before.destroyed);
  const warm=r.uniform,after=buffers.length,newCompiled=modules.length;
  await assert.rejects(r.setFrame(fixture({kind:null,materialName:'planetary-surface'}),o),/dry opaque/);assert.equal(buffers.length,after);assert.equal(modules.length,newCompiled);assert.equal(r.uniform,warm);assert(!warm.destroyed);
  await r.setFrame(fixture({},false),o);assert(warm.destroyed);assert.equal(r.tracePipeline,legacy);assert.equal(r.info.experimentalSubstrateEnergy,undefined);
 }finally{r.dispose();}
});
