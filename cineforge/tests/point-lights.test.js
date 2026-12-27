import test from 'node:test';
import assert from 'node:assert/strict';
import {Film,MAX_POINT_LIGHTS,validatePointLights} from '../src/engine.js';
import * as p from '../src/project-parameters.js';
const camera={eye:[0,1,3],target:[0,0,0],fov:40};
const film=()=>new Film({id:'local-light-test',duration:2}).shot(0,2,camera);
const lamp={position:[1,2,3],color:[.8,.5,.3],intensity:12};
const fill={position:[-1,2,1],color:[.3,.5,1],intensity:4};
test('old Film frames do not gain any property, optional static/temporal lights and capabilities',()=>{
  let f=film();
  assert.ok(!Object.hasOwn(f.frame(1),'lights'));
  assert.ok(!Object.hasOwn(f.descriptor(),'hasLocalLights'));
  f.world.lights=[lamp,fill];
  assert.deepEqual(f.frame(1).lights,[lamp,fill]);
  assert.equal(f.descriptor().hasLocalLights,true);
  f.world.lights=t=>[{...lamp,position:[t,2,3]}];
  assert.deepEqual(f.frame(.5).lights[0].position,[.5,2,3]);
  assert.deepEqual(f.descriptor().frame(5).lights[0].position,[2,2,3]);
  f.world.lights=[];
  assert.deepEqual(f.frame(1).lights,[]);
  assert.ok(!Object.hasOwn(f.descriptor(),'hasLocalLights'));
});
test('light maximum and authored descriptors validation',()=>{
  assert.equal(MAX_POINT_LIGHTS,16);
  assert.equal(validatePointLights(Array(16).fill(lamp)).length,16);
  for(const invalid of [Array(17).fill(lamp),{},[null],[{...lamp,intensity:-1}],[{...lamp,position:[NaN,2,3]}],[{...lamp,color:[1.1,0,0]}],[{...lamp,direction:[0,0,0]}],[{...lamp,innerAngle:.2}],[{...lamp,direction:[0,-1,0],innerAngle:.8,outerAngle:.4}]]){
    assert.throws(()=>validatePointLights(invalid),/light/i);
  }
  const f=film();f.world.lights=()=>Array(17).fill(lamp);
  assert.throws(()=>f.frame(1),/Point lights/);
});
test('point-light edits are uniform only and immutable, neutral and old imports preserved',()=>{
  const f=film();f.world.lights=[lamp,fill];
  const base=f.frame(1),original=structuredClone(base);
  let state=p.createProjectParameters(f.id);
  assert.equal(p.applyProjectParameters(base,state),base);
  for(const [id,value] of Object.entries({localLightIntensity:2,localLightTint:[.5,1,0],localLightOffset:[1,-1,2]}))
    state=p.updateProjectParameter(state,id,value);
  const updated=p.applyProjectParameters(base,state);
  assert.deepEqual(updated.lights,[
    {position:[2,1,5],color:[.4,.5,0],intensity:24},
    {position:[0,1,3],color:[.15,.5,0],intensity:8},
  ]);
  assert.equal(updated.objects,base.objects);
  assert.equal(updated.sun,base.sun);
  assert.deepEqual(base,original);
  assert.notEqual(p.parameterSettingsKey(state),'[]');
  assert.equal(p.parameterMaterialKey(state),'[]');
  assert.deepEqual(p.applyProjectParameters(base,p.commitParameterBase(state)),updated);
  assert.equal(p.applyProjectParameters(base,p.setParameterMode(state,'A')),base);
  const unlit=film().frame(1);
  assert.equal(p.applyProjectParameters(unlit,state),unlit);
  const old=structuredClone(state);for(const id of ['localLightIntensity','localLightTint','localLightOffset']){delete old.values[id];delete old.baseValues[id]}
  const restored=p.importProjectParameters(JSON.stringify(old),f.id);
  assert.equal(p.applyProjectParameters(base,restored),base);
});
