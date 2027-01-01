import test from 'node:test';
import assert from 'node:assert/strict';
import {box,material} from '../src/engine.js';
import {rasterMaterialKind,rasterShaderSources} from '../src/renderer.js';
import {buildGpuScene,MATERIAL_KIND,GPU_MATERIAL_FLOATS} from '../src/gpu-scene.js';
import {prepareGpuAnimation} from '../src/gpu-animation.js';
import {denyRestrictedExperimentalNative} from '../src/restricted-native-offline.js';
import {traceWGSL,traceCompatibilityWGSL,traceDirectionalCompatibilityWGSL,traceNearCompatibilityWGSL} from '../src/webgpu-shaders.js';
import {shelterKinds,shelterFrame,shelterScene,shelterRaster,shelterTrace} from '../src/shelter-materials.js';

const mesh=box();
function frame(kind,opacity=1){
  const mat=material('#b99074',{kind,grain:.95,roughness:.4,opacity});
  return {objects:[{mesh,material:mat,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]}]};
}
test('shelter IDs agree in P, R and actual packed ABI8, including fractional opacity',()=>{
  assert.equal(GPU_MATERIAL_FLOATS,8);
  assert.deepEqual(Object.values(shelterKinds),[51,52,53,54,55]);
  const legacy=buildGpuScene(frame('weathered-limestone'));
  for(const [kind,id] of Object.entries(shelterKinds)){
    assert.equal(rasterMaterialKind(kind),id);
    assert.equal(MATERIAL_KIND[kind],id);
    for(const opacity of [1,.75]){
      const f=frame(kind,opacity),scene=buildGpuScene(f);
      assert.equal(scene.materials.length,8);
      assert.equal(Math.floor(scene.materials[7]),id);
      assert.deepEqual(scene.materials.slice(0,7),legacy.materials.slice(0,7));
      assert.deepEqual(scene.triangles,legacy.triangles);
      assert(shelterScene(scene)&&shelterFrame(f));
      assert.throws(()=>denyRestrictedExperimentalNative(f,'P'),/Shelter materials/);
      f.objects[0].visible=false;
      assert(!shelterFrame(f));
    }
  }
});
test('existing materials and numeric fallback do not select shelter shaders',()=>{
  for(const kind of ['moss','weathered-cut-stone','weathered-limestone','tactile-glaze','mineral-microfacet-varied','leaf-thin-parity',54,undefined]){
    const f=frame(kind);
    assert(!shelterFrame(f));
    assert(!shelterScene(buildGpuScene(f)));
    assert.equal(denyRestrictedExperimentalNative(f,'R'),f);
  }
  assert.equal(rasterMaterialKind('weathered-cut-stone'),50);
  assert.equal(MATERIAL_KIND['weathered-cut-stone'],44);
});
test('P and every R traversal share five fields and partition direct and indirect thin light',()=>{
  const base=rasterShaderSources().FRAGMENT;
  const raster=shelterRaster(base);
  assert.doesNotMatch(base,/float sheet=/);
  assert.match(raster,/col-=sheet\*directed/);
  assert.match(raster,/\(1\.-sheet\)\*linearColor/);
  for(const trace of [traceWGSL,traceCompatibilityWGSL,traceDirectionalCompatibilityWGSL,traceNearCompatibilityWGSL]){
    const r=shelterTrace(trace);
    assert.doesNotMatch(trace,/shelterSurface/);
    assert.match(r,/rand\(s\)<thinWeight\(kind\)/);
    assert.equal(r.split('1.0-thinWeight(kind)').length,3);
    assert.match(r,/thinTint\(base,kind\)\*thinWeight\(kind\)\*\(-ni\)/);
    assert.match(r,/thinTint\(base,kind\)\*thinWeight\(kind\)\*\(-dot\(n,l\)\)/);
    for(const source of [raster,r]){
      for(const field of ['phase=dot','stain=','pore=','vein=gate','tuft=','cutStoneBand(42.0,fp)'])assert(source.includes(field));
    }
  }
  assert.throws(()=>shelterTrace(''),/anchor/);
  assert.throws(()=>shelterRaster(base+base),/anchor/);
});
test('animated change of material family requires repacking instead of stale shader',()=>{
  const film={duration:1,fps:2,frame:t=>frame(t?'crystal-membrane':'moss')};
  const plan=prepareGpuAnimation({film,count:2,start:0,fps:2});
  assert.equal(plan.optimized,false);
  assert.match(plan.reason,/Shelter/);
  assert(!shelterScene(plan.initialScene));
  assert(shelterScene(plan.update(1).scene));
});
test('native R has the shelter shader, native P and Cycles reject silent substitution',()=>{
  const f=frame('crystal-membrane');
  assert.equal(denyRestrictedExperimentalNative(f,'R'),f);
  for(const name of ['P','Cycles'])assert.throws(()=>denyRestrictedExperimentalNative(f,name),/Shelter materials/);
});

test('unsupported shelter materialName alias fails closed in all authored/packing routes',()=>{
  const makeAlias=(kind,alias)=>{
    const f=frame(kind);f.objects[0].material.materialName=alias;return f;
  };
  for(const f of [makeAlias(undefined,'aged-ceramic'),makeAlias('moss','moss-cushion')]){
    assert.throws(()=>shelterFrame(f),/explicit matching material.kind/);
    assert.throws(()=>buildGpuScene(f),/explicit matching material.kind/);
    assert.throws(()=>prepareGpuAnimation([f,f]),/explicit matching material.kind/);
    for(const backend of ['P','R','Cycles'])assert.throws(()=>denyRestrictedExperimentalNative(f,backend),/explicit matching material.kind/);
    const mixed=frame('moss-cushion');mixed.objects.push(f.objects[0]);
    assert.throws(()=>shelterFrame(mixed),/explicit matching material.kind/);
  }
  assert(shelterFrame(makeAlias('aged-ceramic','aged-ceramic')));
  assert(shelterScene(buildGpuScene(makeAlias('aged-ceramic','aged-ceramic'))));
  const old=makeAlias(undefined,'moss');assert(!shelterFrame(old));assert(!shelterScene(buildGpuScene(old)));
  assert.equal(buildGpuScene(old).materials[7],10);
});
