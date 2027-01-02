import test from 'node:test';
import assert from 'node:assert/strict';
import {listComponents,getComponent,recommendShelterMaterial,createMaterialComponent,materialFramePair} from '../experiments/component-library/index.mjs';
import {buildGpuScene,MATERIAL_KIND} from '../src/gpu-scene.js';
import {Renderer} from '../src/renderer.js';
import {box,material as engineMaterial} from '../src/engine.js';
import {film} from '../examples/shelter-materials.js';
import {assertShelterLiveFrame,assertShelterLiveScene,shelterKinds} from '../src/shelter-materials.js';
import {denyRestrictedExperimentalNative} from '../src/restricted-native-offline.js';
const good={fixedGeometry:true,ordinaryDry:true,openInterface:true,device:'desktop'};
const mesh=box();
test('all five new IDs are usable catalog entries, experimental not approved, without changing geometry',()=>{
 const entries=listComponents({kind:'material',status:'experimental'});
 assert.deepEqual(entries.filter(x=>Object.hasOwn(shelterKinds,x.id)).map(x=>x.id),Object.keys(shelterKinds));
 for(const [id,kind] of Object.entries(shelterKinds)){
  const meta=getComponent(id),{material,mesh:out}=createMaterialComponent(id,{},mesh);
  assert.equal(meta.qualityApproval,null);assert.deepEqual(meta.publishedUsage,[]);assert.equal(out,mesh);assert.equal(material.kind,id);assert.equal(material.metallic,0);assert.equal(buildGpuScene({objects:[{mesh,material}]}).materials[7],kind);
  assert.throws(()=>createMaterialComponent(id,{metallic:.5}),/Invalid metallic/);
  const frame={objects:[{id:'sample',mesh,material:{kind:'moss',color:[.2,.3,.1]}}]};
  const pair=materialFramePair(id,frame,{objectId:'sample'});assert.equal(pair.control,frame);assert.equal(pair.candidate.objects[0].mesh,mesh);assert.equal(pair.candidate.objects[0].material.kind,id);assert.equal(frame.objects[0].material.kind,'moss');
 }
});
test('automatic authorship selection requires positive evidence of scope, not a render fallback',()=>{
 const fallbacks={'mineral-translucent':'mineral-microfacet-varied','aged-ceramic':'tactile-glaze','porous-limestone':'weathered-limestone','crystal-membrane':'leaf-thin-parity','moss-cushion':'moss'};
 for(const [id,fallback] of Object.entries(fallbacks)){
  assert.equal(recommendShelterMaterial(id,good).kind,id);assert(recommendShelterMaterial(id,{...good,device:'software'}).shelter);
  for(const scope of [{},{...good,fixedGeometry:false},{...good,ordinaryDry:false},{...good,device:'mobile'},{...good,device:'unknown'}]){
   const choice=recommendShelterMaterial(id,scope);assert(!choice.shelter);assert.equal(choice.kind,fallback);assert(choice.reason.length>0);
  }
  if(id==='mineral-translucent'||id==='crystal-membrane'){assert.equal(recommendShelterMaterial(id,{...good,openInterface:false}).kind,fallback);}
 }
 assert.throws(()=>recommendShelterMaterial('moss',good),/Expected shelter/);
});
test('copyable authored-material example packs both admitted and fallback choices as real kinds',()=>{
 const color=[.557,.776,.776],props={color,roughness:.29,metallic:0,grain:1};
 for(const id of Object.keys(shelterKinds)){
  for(const scope of [good,{...good,fixedGeometry:false},{...good,device:'mobile'}]){
   const choice=recommendShelterMaterial(id,scope);
   const material=choice.shelter
    ? createMaterialComponent(choice.kind,props).material
    : engineMaterial(color,{kind:choice.kind,roughness:.29,grain:1});
   assert(Object.hasOwn(MATERIAL_KIND,choice.kind));
   assert.equal(buildGpuScene({objects:[{mesh,material}]}).materials[7],MATERIAL_KIND[choice.kind]);
  }
 }
});
test('actual PR20 fixed comparison frames admitted, isolated unsupported live combinations refused',()=>{
 for(const t of [0,1,2,3]){
  const f=film.frame(t),active=t>0;assert.equal(assertShelterLiveFrame(f),active);assert.equal(assertShelterLiveScene(buildGpuScene(f)),active);assert.equal(denyRestrictedExperimentalNative(f,'R'),f);
 }
 const dry=film.frame(1),stock=film.frame(0),withMaterial=(material)=>({...dry,objects:dry.objects.map((o,i)=>i===0?{...o,material:{...o.material,...material}}:o)});
 const invalid=[
  withMaterial({opacity:.75}),withMaterial({metallic:.25}),withMaterial({emissive:1}),withMaterial({transmission:.5}),withMaterial({subsurface:.5}),withMaterial({shelterCoordinateSpace:'object'}),withMaterial({coordinateSpace:'object'}),
  {...dry,objects:[...dry.objects,{mesh,material:{kind:'water',color:[.5,.5,.5]}}]},
  {...dry,environment:{...dry.environment,atmosphere:{enabled:true}}},
  {...dry,environment:{...dry.environment,volumetricFog:{enabled:true}}},
  {...dry,environment:{...dry.environment,bloom:{kernel:'gaussian',intensity:1}}},
  {...dry,camera:{...dry.camera,medium:'water'}},
 ];
 for(const f of invalid){
  assert.throws(()=>assertShelterLiveFrame(f),/Shelter materials require ordinary dry opaque/);
  let draws=0;assert.throws(()=>Renderer.prototype._renderScoped.call({_renderFrame(){draws++;}},f,{}));assert.equal(draws,0);
 }
 for(const f of invalid.slice(0,3))assert.throws(()=>assertShelterLiveScene(buildGpuScene(f)),/Shelter materials require ordinary dry opaque/);
 assert.equal(assertShelterLiveFrame({...stock,environment:{...stock.environment,volumetricFog:{enabled:true}}}),false);
 assert.equal(assertShelterLiveFrame({...dry,environment:{...dry.environment,volumetricFog:{enabled:false},atmosphere:{enabled:false},bloom:{kernel:'gaussian',intensity:0}}}),true);
 assert.throws(()=>assertShelterLiveFrame(dry,{inspection:true}),/Shelter materials require ordinary dry opaque/);
});
