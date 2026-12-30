import test from 'node:test';
import assert from 'node:assert/strict';
import {box} from '../src/engine.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {validateClearcoat,clearcoatFrameEnabled,buildClearcoatScene,clearcoatTraceWGSL,clearcoatRasterSources} from '../src/pbr-clearcoat-study.js';
import {validateEnergySubstrate,energySubstrateFrameEnabled,buildEnergySubstrateScene,energySubstrateTraceWGSL,energySubstrateRasterSources,ENERGY_SUBSTRATE_MODEL} from '../src/pbr-substrate-energy.js';
import {rasterShaderSources} from '../src/renderer.js';
import {traceWGSL,traceCompatibilityWGSL,traceNearCompatibilityWGSL,traceDirectionalCompatibilityWGSL} from '../src/webgpu-shaders.js';
import {prepareOrdinaryGpuFrame} from '../src/gpu-preparation-core.js';
import {prepareGpuAnimation} from '../src/gpu-animation.js';

// Generic dry two-volume synthetic CPU fixture. No art/scene files or native
// adapter required. Tests do not certify GPU compilation, P/R parity or beauty.
const base={kind:'default',color:[.55,.32,.2],roughness:.5,metallic:0,grain:0};
const coat={clearcoat:.6,clearcoatRoughness:.12},paired={energySubstrate:'paired-fresnel'};
function fixture(first={},second={}){
  return {
    objects:[{id:'sample',mesh:box(.8,.7,.5),position:[-.5,.35,0],material:{...base,...first}},
             {id:'control',mesh:box(.7,.5,.5),position:[.5,.25,0],material:{...base,color:[.19,.25,.32],...second}}],
    camera:{eye:[0,2,4],target:[0,.3,0],fov:45},
    sun:{direction:[.3,1,.1],angularRadius:0,intensity:2,color:[1,1,1]},
    lights:[],environment:{fogDensity:0,ambient:.2,exposure:1},time:0
  };
}
const shaders=[traceWGSL,traceCompatibilityWGSL,traceNearCompatibilityWGSL,traceDirectionalCompatibilityWGSL];
const bytes=x=>new Uint8Array(x instanceof ArrayBuffer?x:x.buffer,x.byteOffset??0,x.byteLength);
function sameGeometry(before,after){
  for(const key of ['triangleCount','nodeCount','materialCount','skippedDegenerate'])assert.equal(after[key],before[key],key);
  for(const key of ['triangles','nodes'])assert.deepEqual(bytes(after[key]),bytes(before[key]),key);
}
function samePack(before,after){
  sameGeometry(before,after);
  assert.deepEqual(bytes(before.materials),bytes(after.materials));
  assert.equal(after.materialFloatStride,undefined);
  assert.equal(after.materialModel,undefined);
}

test('clearcoat: bounded authored opt-in, exact OFF pack and geometry-preserving ABI12',()=>{
  assert.deepEqual(validateClearcoat(base),[0,.15]);
  for(const metallic of [0,.95,1])for(const roughness of [.35,.65])for(const clearcoatRoughness of [.08,.25]){
    const m={...base,metallic,roughness,clearcoat:1,clearcoatRoughness};
    assert.deepEqual(validateClearcoat(m),[1,clearcoatRoughness]);
  }
  assert.deepEqual(validateClearcoat({...base,...coat,color:'#987654'}),[.6,.12]);
  const stock=buildGpuScene(fixture());
  assert.equal(stock.materials.length,16);
  for(const off of [{},{clearcoat:0,clearcoatRoughness:.25}]){
    const f=fixture(off);
    assert.equal(clearcoatFrameEnabled(f),false);
    samePack(stock,buildClearcoatScene(f));
  }
  const f=fixture(coat),active=buildClearcoatScene(f);
  assert.equal(clearcoatFrameEnabled(f),true);
  assert.throws(()=>buildGpuScene(f),/explicit experimental material layout/);
  assert.equal(active.materialFloatStride,12);
  assert.equal(active.materialModel,undefined);
  assert.equal(active.materials.length,24);
  sameGeometry(stock,active);
  assert.deepEqual(active.materials.subarray(0,8),stock.materials.subarray(0,8));
  assert.deepEqual(active.materials.subarray(8,12),new Float32Array([.6,.12,0,0]));
  assert.deepEqual(active.materials.subarray(12,20),stock.materials.subarray(8,16));
  assert.deepEqual(active.materials.subarray(20,24),new Float32Array([0,.15,0,0]));
  const twins=base.color;
  const neutral=fixture({}, {color:twins});
  assert.equal(buildGpuScene(neutral).materialCount,1);
  // Same base but different opted-in coat fields must allocate distinct IDs.
  const sameCoat=fixture(coat,{...coat,color:twins});
  assert.equal(buildClearcoatScene(sameCoat).materialCount,1);
  sameCoat.objects[1].material.clearcoatRoughness=.25;
  assert.equal(buildClearcoatScene(sameCoat).materialCount,2);
});

test('clearcoat: authored invalid range/material and incompatible dry-frame guards',()=>{
  for(const props of [{clearcoat:-.01},{clearcoat:1.01},{clearcoat:NaN},{clearcoatRoughness:.079},
    {clearcoatRoughness:.251},{clearcoatRoughness:Infinity},{metallic:.5},{roughness:.34},{roughness:.66},
    {color:[.781,.1,.1]},{color:[.2,-.01,.1]},{color:[.2,.1,NaN]},{kind:'water'},
    {materialName:'steel'},{grain:.01},{emissive:.01},{opacity:.99},{transmission:.01},{subsurface:.01}]){
    assert.throws(()=>validateClearcoat({...base,...coat,...props}),/clearcoat/i,JSON.stringify(props));
  }
  assert.equal(clearcoatFrameEnabled({...fixture(),objects:[{...fixture(coat).objects[0],visible:false}]}),false);
  for(const set of [f=>{f.environment.fogDensity=.01;},f=>{f.environment.vacuum=true;},
    f=>{f.camera.medium='water';},f=>{f.camera.guidedEntrancePort={};},
    f=>{f.objects[1].material.kind='water';},f=>{f.objects[1].material.opacity=.8;},
    f=>{f.objects[1].material.planarReflection=true;}]){
    const f=fixture(coat);set(f);
    assert.throws(()=>clearcoatFrameEnabled(f),/dry opaque/);
    assert.throws(()=>buildClearcoatScene(f),/dry opaque/);
  }
});

test('paired Fresnel: bounded authored opt-in, exact legacy and separate ABI12 field',()=>{
  for(const energySubstrate of [undefined,'legacy'])assert.equal(validateEnergySubstrate({...base,energySubstrate}),false);
  for(const metallic of [0,.5,1])for(const roughness of [.11,1]){
    assert.equal(validateEnergySubstrate({...base,...paired,metallic,roughness,color:[0,.5,1]}),true);
  }
  assert.equal(validateEnergySubstrate({...base,...paired,color:'#ffffff'}),true);
  const stock=buildGpuScene(fixture()),legacy=fixture({energySubstrate:'legacy'});
  assert.equal(energySubstrateFrameEnabled(legacy),false);
  samePack(stock,buildEnergySubstrateScene(legacy));
  const f=fixture(paired),active=buildEnergySubstrateScene(f);
  assert.equal(energySubstrateFrameEnabled(f),true);
  assert.throws(()=>buildGpuScene(f),/explicit experimental material layout/);
  assert.equal(active.materialFloatStride,12);
  assert.equal(active.materialModel,ENERGY_SUBSTRATE_MODEL);
  assert.equal(active.materials.length,24);
  sameGeometry(stock,active);
  assert.deepEqual(active.materials.subarray(0,8),stock.materials.subarray(0,8));
  assert.deepEqual(active.materials.subarray(8,12),new Float32Array([0,.15,1,0]));
  assert.deepEqual(active.materials.subarray(12,20),stock.materials.subarray(8,16));
  assert.deepEqual(active.materials.subarray(20,24),new Float32Array([0,.15,0,0]));
  const twins=fixture(paired,{...paired,color:base.color});
  assert.equal(buildEnergySubstrateScene(twins).materialCount,1);
  twins.objects[1].material.energySubstrate='legacy';
  assert.equal(buildEnergySubstrateScene(twins).materialCount,2);
  const coatFrame=fixture(coat);assert.equal(energySubstrateFrameEnabled(coatFrame),false);
  assert.deepEqual(buildEnergySubstrateScene(coatFrame).materials,buildClearcoatScene(coatFrame).materials);
});

test('paired Fresnel: invalid ranges, overlap and incompatible camera/environment guards',()=>{
  for(const props of [{energySubstrate:null},{energySubstrate:'other'},{roughness:.109},
    {roughness:1.01},{metallic:-1},{metallic:1.01},{color:[1.01,.2,0]},{kind:'leaf'},
    {materialName:'steel'},{clearcoat:.1},{grain:.01},{opacity:.9},{emissive:.01},{transmission:1},{subsurface:1}]){
    assert.throws(()=>validateEnergySubstrate({...base,...paired,...props}),/substrate/i,JSON.stringify(props));
  }
  for(const set of [f=>{f.environment.fogDensity=.01;},f=>{f.environment.volumetricFog={enabled:true};},
    f=>{f.environment.atmosphere={enabled:true};},f=>{f.environment.caustics={intensity:1};},
    f=>{f.camera.medium='water';},f=>{f.camera.aperture=.1;},f=>{f.camera.shutter={};},
    f=>{f.camera.guidedEntrancePort={};},f=>{f.objects[1].material={...base,...coat};},
    f=>{f.objects[1].material.kind='water';},f=>{f.objects[1].material.transmission=.1;},
    f=>{f.objects[1].material.subsurface=.1;},f=>{f.objects[1].material.edgeWearStrength=.1;}]){
    const f=fixture(paired);set(f);
    assert.throws(()=>energySubstrateFrameEnabled(f),/dry opaque/);
    assert.throws(()=>buildEnergySubstrateScene(f),/dry opaque/);
  }
  const furnace=fixture(paired);furnace.environment.vacuum={};
  assert.equal(energySubstrateFrameEnabled(furnace),true); // controlled substrate experiment only
});

test('material shader routes: neutral exact sources, distinct active GLSL and 4 WGSL stock traversals',()=>{
  const stock=buildGpuScene(fixture()),coatScene=buildClearcoatScene(fixture(coat)),pairedScene=buildEnergySubstrateScene(fixture(paired));
  for(const source of shaders){
    assert.equal(clearcoatTraceWGSL(source,stock),source);
    assert.equal(energySubstrateTraceWGSL(source,stock),source);
    const c=clearcoatTraceWGSL(source,coatScene),p=energySubstrateTraceWGSL(source,pairedScene);
    assert.notEqual(c,source);assert.notEqual(p,source);assert.notEqual(c,p);
    assert.match(c,/props: vec4f, layer:vec4f/);assert.match(c,/fn layeredBrdf\(/);assert.match(c,/coatPdf\(nh,nv,m.layer.xy\)/);
    assert.match(p,/props: vec4f, substrate:vec4f/);assert.match(p,/fn substrateDiffuse\(/);assert.match(p,/energySubstrateBrdf\(/);
    for(const pattern of [/layeredBrdf.*brush,coat\)\*ni/,/layeredBrdf.*brush,m.layer.xy\)\*nl/,/layeredBrdf.*brush,m.layer.xy\)\*ldot/])assert.match(c,pattern);
    for(const pattern of [/energySubstrateBrdf.*brush,substrate\)\*ni/,/energySubstrateBrdf.*brush,m.substrate.z\)\*nl/,/energySubstrateBrdf.*brush,m.substrate.z\)\*ldot/])assert.match(p,pattern);
    assert.ok(!c.includes('fn energySubstrateBrdf('));assert.ok(!p.includes('fn layeredBrdf('));
    if(source.includes('rawMats')){
      for(const s of [c,p]){assert.match(s,/rawMats\[i\*3u\+2u\]/);assert.match(s,/arrayLength\(&rawMats\)\/3u/);}
    }
  }
  // These are actual transformation inputs from the stock raster renderer.
  const source=rasterShaderSources(false),c=clearcoatRasterSources(source,true),p=energySubstrateRasterSources(source,true);
  assert.equal(clearcoatRasterSources(source,false),source);assert.equal(energySubstrateRasterSources(source,false),source);
  assert.match(c.FRAGMENT,/uniform vec2 uClearcoat;/);assert.match(c.FRAGMENT,/coatLayer\(diffuse\+spec,n,v,l\)/);
  assert.match(p.FRAGMENT,/uniform float uEnergySubstrate;/);assert.match(p.FRAGMENT,/substrateLayer\(diffuse\+spec,n,v,l,base,m,a\)/);
  assert.match(c.FRAGMENT,/disk\+=coatLayer/);assert.match(c.FRAGMENT,/coatLayer\(pd\+ps,n,v,pl\)/);
  assert.match(p.FRAGMENT,/disk\+=substrateLayer/);assert.match(p.FRAGMENT,/substrateLayer\(pd\+ps,n,v,pl,base,m,a\)/);
  assert.ok(!c.FRAGMENT.includes('uniform float uEnergySubstrate;'));assert.ok(!p.FRAGMENT.includes('uniform vec2 uClearcoat;'));
  for(const stage of ['VERTEX','SHADOW_VERT','SHADOW_FRAG']){assert.equal(c[stage],source[stage]);assert.equal(p[stage],source[stage]);}
  assert.throws(()=>clearcoatTraceWGSL('',coatScene),/anchor/);
  assert.throws(()=>energySubstrateTraceWGSL('',pairedScene),/anchor/);
  assert.throws(()=>clearcoatRasterSources({...source,FRAGMENT:''},true),/anchor/);
  assert.throws(()=>energySubstrateRasterSources({...source,FRAGMENT:''},true),/anchor/);
});

test('material experiments refuse ordinary packed Worker and optimized animation ABI8 paths',()=>{
  const options={width:64,height:32,traversalDetail:'stack-near-first'};
  assert.equal(prepareOrdinaryGpuFrame(fixture(),options).scene.materialFloatStride,undefined);
  for(const material of [coat,paired]){
    const f=fixture(material);
    assert.throws(()=>prepareOrdinaryGpuFrame(f,options),/outside ordinary legacy authored-camera ABI8 scope/);
    assert.throws(()=>prepareGpuAnimation([f]),/optimized animation unavailable/);
  }
});
