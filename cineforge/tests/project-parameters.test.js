import test from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../src/project-parameters.js';
const mesh={positions:new Float32Array([0,1,2])};
const material={color:[.8,.5,.3],roughness:.5,metallic:.3,grain:.25,emissive:2,kind:'steel'};
const frame={time:2,objects:[{mesh,material},{mesh,material}],
  sun:{intensity:3,direction:[0,1,0],color:[1,.8,.6]},
  environment:{ambient:.3,exposure:1,fogDensity:.01,fogColor:[.6,.7,.8],skyTop:[.1,.2,.3],skyHorizon:[.4,.5,.6]},
  camera:{eye:[0,1,2],target:[0,1,0],fov:40},shadowRadius:8};
const fresh=()=>p.createProjectParameters('silvae');
const set=(state,values)=>Object.entries(values).reduce((s,[id,value])=>p.updateProjectParameter(s,id,value),state);
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};
test('neutral A and B preserve full frame and film reference; key ignores interaction',()=>{
  const state=fresh(),film={id:'silvae',frame:()=>frame};
  assert.equal(p.applyProjectParameters(frame,state),frame);
  const b=p.setParameterMode(state,'B');
  assert.equal(p.applyProjectParameters(frame,b),frame);
  assert.equal(p.parameterizedFilm(film,b),film);
  const i=set(b,{orbitSensitivity:2});
  assert.equal(p.parameterSettingsKey(i),'[]');
  assert.equal(p.applyProjectParameters(frame,i),frame);
  assert.deepEqual(p.parameterInteraction(i),{orbitSensitivity:2,zoomSensitivity:1});
  assert.equal(p.parameterInteraction(p.setParameterMode(i,'A')).orbitSensitivity,1);
});
test('all overrides work on shallow copies, do not modify authored scene',()=>{
  const original=structuredClone(frame);
  const state=set(fresh(),{sunIntensity:2,sunDirection:[1,0,0],sunTint:[.5,1,1],ambient:2,exposure:.5,
    fogDensity:.02,fogTint:[1,0,1],skyTopTint:[1,1,0],skyHorizonTint:[0,1,1],fov:10,cameraOffset:[1,0,0],targetOffset:[0,2,0],
    roughness:.25,metallic:.2,grain:-.1,materialTint:[.5,1,0],emission:2});
  const result=p.applyProjectParameters(frame,state);
  assert.equal(result.sun.intensity,6);
  assert.deepEqual(result.sun.direction,[1/Math.sqrt(2),1/Math.sqrt(2),0]);
  assert.deepEqual(result.sun.color,[.5,.8,.6]);
  assert.equal(result.environment.fogDensity,.03);
  assert.equal(result.environment.ambient,.6);
  assert.equal(result.environment.exposure,.5);
  assert.deepEqual(result.environment.fogColor,[.6,0,.8]);
  assert.deepEqual(result.environment.skyTop,[.1,.2,0]);
  assert.deepEqual(result.environment.skyHorizon,[0,.5,.6]);
  assert.equal(result.camera.fov,50);
  assert.deepEqual(result.camera.eye,[1,1,2]);
  assert.deepEqual(result.camera.target,[0,3,0]);
  assert.equal(result.objects[0].mesh,mesh);
  assert.equal(result.objects[0].material,result.objects[1].material);
  assert.deepEqual(result.objects[0].material,{color:[.4,.5,0],roughness:.75,metallic:.5,grain:.15,emissive:4,kind:'steel'});
  assert.equal(result.time,frame.time);assert.equal(result.shadowRadius,8);
  assert.deepEqual(frame,original);
  assert.equal(p.applyProjectParameters(frame,p.setParameterMode(state,'A')),frame);
  assert.equal(p.parameterSettingsKey(p.setParameterMode(state,'A')),'[]');
});
test('numeric safety, coincidence safeguards, and clamped values',()=>{
  assert.throws(()=>set(fresh(),{fov:NaN}),/Invalid parameter/);
  assert.throws(()=>set(fresh(),{foo:2}),/Unknown parameter/);
  assert.throws(()=>set(fresh(),{sunTint:[1,2]}),/Invalid parameter/);
  const s=set(fresh(),{sunIntensity:-2,fov:500,fogDensity:-10,roughness:3,cameraOffset:[0,0,-2],sunDirection:[0,-1,0]});
  const r=p.applyProjectParameters(frame,s);
  assert.equal(r.sun.intensity,0);
  assert.deepEqual(r.sun.direction,frame.sun.direction);
  assert.equal(r.camera.fov,140);
  assert.notDeepEqual(r.camera.eye,r.camera.target);
  assert.equal(r.environment.fogDensity,0);
  assert.equal(r.objects[0].material.roughness,1);
});
test('presets, persistence, draft separate, project isolation, schema validation',()=>{
  let s=set(fresh(),{sunTint:[.2,.3,.4],sunIntensity:2});
  s=p.saveParameterPreset(s,'Luz nocturna');
  assert.equal(p.resetProjectParameters(s).mode,'A');
  assert.deepEqual(p.loadParameterPreset(p.resetProjectParameters(s),'Luz nocturna').values,s.values);
  assert.throws(()=>p.saveParameterPreset(s,'__proto__'),/Invalid preset/);
  const saved=memory(),draft=memory();
  assert.ok(p.saveProjectParameters(s,saved));
  const d=set(s,{sunIntensity:3});
  assert.ok(p.saveParameterDraft(d,draft));
  assert.deepEqual(p.loadProjectParameters('silvae',saved),s);
  assert.deepEqual(p.loadParameterDraft('silvae',draft),d);
  assert.equal(p.loadParameterDraft('alta',draft),null);
  assert.deepEqual(p.loadProjectParameters('alta',saved),p.createProjectParameters('alta'));
  assert.ok(p.clearParameterDraft('silvae',draft));
  assert.equal(p.loadParameterDraft('silvae',draft),null);
  const json=p.exportProjectParameters(s);
  assert.deepEqual(p.importProjectParameters(json,'silvae'),s);
  assert.throws(()=>p.importProjectParameters(json,'alta'),/Incompatible/);
  assert.throws(()=>p.importProjectParameters(json.replace('"version": 1','"version": 2'),'silvae'),/Incompatible/);
  assert.equal(p.saveProjectParameters(s,null),false);
  assert.equal(p.loadParameterDraft('silvae',null),null);
});
test('parameterized film snapshots settings, preserves timeline and unmodified meshes',()=>{
  const film={id:'silvae',duration:8,fps:24,frame:time=>({...frame,time})};
  const s=set(fresh(),{sunIntensity:2});
  const f=p.parameterizedFilm(film,s);
  s.values.sunIntensity=4;
  assert.equal(f.duration,8);assert.equal(f.fps,24);
  assert.equal(f.frame(3.2).time,3.2);assert.equal(f.frame(3.2).sun.intensity,6);
  assert.equal(f.frame(3.2).objects,frame.objects);
  assert.throws(()=>p.parameterizedFilm({...film,id:'alta'},s),/does not match/);
});
test('material key isolates only active material edits; tint accepts six-digit hex',()=>{
  let state=set(fresh(),{sunIntensity:2,materialTint:'#FF0080'});
  assert.deepEqual(state.values.materialTint,[1,0,128/255]);
  const key=p.parameterMaterialKey(state);
  assert.notEqual(key,'[]');
  state=set(state,{cameraOffset:[10,0,0],orbitSensitivity:2});
  assert.equal(p.parameterMaterialKey(state),key);
  assert.equal(p.parameterMaterialKey(p.setParameterMode(state,'A')),'[]');
  assert.equal(p.parameterMaterialKey(set(fresh(),{materialTint:'#FFFFFF'})),'[]');
  assert.throws(()=>set(fresh(),{materialTint:'#xyz123'}),/Invalid parameter/);
});
test('sun azimuth and elevation are relative world angles after XYZ; neutral/old presets stay exact',()=>{
  const base={...frame,sun:{...frame.sun,direction:[0,0,1]}};
  const close=(actual,expected)=>actual.forEach((v,i)=>assert.ok(Math.abs(v-expected[i])<1e-8));
  close(p.applyProjectParameters(base,set(fresh(),{sunAzimuth:90})).sun.direction,[1,0,0]);
  close(p.applyProjectParameters(base,set(fresh(),{sunElevation:45})).sun.direction,[0,Math.SQRT1_2,Math.SQRT1_2]);
  close(p.applyProjectParameters(base,set(fresh(),{sunDirection:[0,1,-1],sunElevation:-45})).sun.direction,[0,Math.SQRT1_2,Math.SQRT1_2]);
  const max=p.applyProjectParameters(frame,set(fresh(),{sunElevation:80})).sun.direction;
  assert.ok(max[1]<1&&max[1]>.99);
  assert.ok(Math.abs(Math.hypot(...max)-1)<1e-8);
  const edited=set(fresh(),{sunAzimuth:90});
  assert.notEqual(p.parameterSettingsKey(edited),'[]');
  assert.equal(p.parameterMaterialKey(edited),'[]');
  assert.equal(p.applyProjectParameters(base,p.setParameterMode(edited,'A')),base);
  const neutral=p.setParameterMode(fresh(),'B');
  delete neutral.values.sunAzimuth;delete neutral.values.sunElevation;
  const restored=p.importProjectParameters(JSON.stringify(neutral),'silvae');
  assert.equal(restored.values.sunAzimuth,0);
  assert.equal(restored.values.sunElevation,0);
  assert.equal(p.applyProjectParameters(base,restored),base);
});
test('promoting edited B to A preserves effective render and material identity, and starts a fresh comparison',()=>{
  let edited=set(fresh(),{sunIntensity:2,materialTint:'#507090',cameraOffset:[1,2,3],zoomSensitivity:2});
  const before=p.applyProjectParameters(frame,edited);
  const renderKey=p.parameterSettingsKey(edited),materialKey=p.parameterMaterialKey(edited);
  const committed=p.commitParameterBase(edited);
  assert.equal(committed.mode,'A');
  assert.equal(p.parameterSettingsKey(committed),renderKey);
  assert.equal(p.parameterMaterialKey(committed),materialKey);
  assert.deepEqual(p.parameterInteraction(committed),{orbitSensitivity:1,zoomSensitivity:2});
  assert.deepEqual(p.applyProjectParameters(frame,committed),before);
  assert.deepEqual(p.effectiveParameterValues(committed),edited.values);
  assert.notEqual(committed.values,committed.baseValues);
  assert.notEqual(committed.values.materialTint,committed.baseValues.materialTint);
  edited=set(committed,{sunIntensity:3,materialTint:'#aaaaaa'});
  assert.equal(p.applyProjectParameters(frame,edited).sun.intensity,9);
  assert.deepEqual(p.applyProjectParameters(frame,p.setParameterMode(edited,'A')),before);
  assert.deepEqual(p.applyProjectParameters(frame,p.resetParameterBToBase(edited)),before);
  assert.equal(p.parameterSettingsKey(p.resetParameterBToBase(edited)),renderKey);
  assert.equal(p.applyProjectParameters(frame,p.resetProjectParameters(committed)),frame);
  const film={id:'silvae',duration:8,fps:24,frame:()=>frame};
  assert.deepEqual(p.parameterizedFilm(film,committed).frame(5),before);
});
test('committed baseline persists, old v1 JSON stays neutral, presets can save A',()=>{
  let state=p.commitParameterBase(set(fresh(),{exposure:2,sunAzimuth:45}));
  let draft=set(state,{exposure:3});
  let a=p.setParameterMode(draft,'A');
  a=p.saveParameterPreset(a,'Baseline A');
  assert.deepEqual(a.presets['Baseline A'],state.baseValues);
  const store=memory();
  assert.ok(p.saveProjectParameters(a,store));
  assert.deepEqual(p.loadProjectParameters('silvae',store),a);
  assert.deepEqual(p.importProjectParameters(p.exportProjectParameters(a),'silvae'),a);
  const restored=p.resetProjectParameters(a);
  assert.deepEqual(restored.presets,a.presets);
  assert.deepEqual(restored.baseValues,p.defaultParameterValues());
  assert.deepEqual(restored.values,p.defaultParameterValues());
  const old={...a};delete old.baseValues;
  const legacy=p.importProjectParameters(JSON.stringify(old),'silvae');
  assert.deepEqual(legacy.baseValues,p.defaultParameterValues());
  assert.equal(p.applyProjectParameters(frame,legacy),frame);
  assert.equal(p.applyProjectParameters(frame,p.loadParameterPreset(restored,'Baseline A')).environment.exposure,2);
  assert.throws(()=>p.validateProjectParameters({...state,baseValues:null}),/Invalid parameter values/);
});

test('dynamic range controls are additive, immutable, bounded, and preserve original encoded preset behavior',()=>{
 const original={...frame,environment:{...frame.environment,toneMap:{shadows:.7,highlights:.8}}};
 const s=set(fresh(),{toneShadows:.2,toneHighlights:-.35});
 const a=p.applyProjectParameters(original,p.setParameterMode(s,'A'));assert.equal(a,original);
 const b=p.applyProjectParameters(original,s);assert.equal(b.objects,original.objects);assert.equal(b.sun,original.sun);assert.equal(b.camera,original.camera);
 assert.ok(Math.abs(b.environment.toneMap.shadows-.9)<1e-8);assert.ok(Math.abs(b.environment.toneMap.highlights-.45)<1e-8);
 assert.deepEqual(original.environment.toneMap,{shadows:.7,highlights:.8});
 const copy=p.importProjectParameters(p.exportProjectParameters(s),'silvae');assert.deepEqual(p.applyProjectParameters(original,copy),b);
 const promoted=p.commitParameterBase(s);assert.deepEqual(p.applyProjectParameters(original,promoted),b);
 assert.equal(p.applyProjectParameters(original,set(fresh(),{toneShadows:-1})).environment.toneMap.shadows,0);
 assert.equal(p.applyProjectParameters(original,set(fresh(),{toneHighlights:1})).environment.toneMap.highlights,1);
});

test('sky, fog and point preview parity are independent and reversible',()=>{
  const flags=[['rasterSkyParity','rasterSkyMode'],['rasterFogParity','rasterFogMode'],['rasterPointParity','rasterPointMode']];
  for(const [id,key] of flags){
    const enabled=p.applyProjectParameters(frame,set(fresh(),{[id]:1}));
    assert.equal(enabled.environment[key],'physical-approx');
    for(const [,other] of flags)if(other!==key)assert.equal(enabled.environment[other],undefined);
    assert.equal(enabled.objects,frame.objects);assert.equal(enabled.camera,frame.camera);assert.equal(enabled.sun,frame.sun);
    const disabled=p.applyProjectParameters(enabled,set(fresh(),{[id]:-1}));
    assert.equal(disabled.environment[key],'legacy');
    assert.equal(p.applyProjectParameters(enabled,fresh()),enabled);
    const reimport=p.importProjectParameters(JSON.stringify(set(fresh(),{[id]:1})),'silvae');
    assert.equal(p.applyProjectParameters(frame,reimport).environment[key],'physical-approx');
  }
});
test('leaf preview profiles target foliage only and preserve physical material values',()=>{
 const leaf={...frame.objects[0],material:{...material,kind:'leaf',color:[.2,.3,.1]}},other=frame.objects[1],f={...frame,objects:[leaf,other]};
 for(const [mode,kind] of [[1,'leaf-surface-parity'],[2,'leaf-reflect-parity'],[3,'leaf-thin-parity']]){
  const state=set(fresh(),{leafPreviewMode:mode});const g=p.applyProjectParameters(f,state);
  assert.deepEqual(g.objects[0].material,{...leaf.material,kind});assert.equal(g.objects[1],other);assert.equal(g.objects[0].mesh,leaf.mesh);
  assert.equal(p.applyProjectParameters(g,set(fresh(),{leafPreviewMode:-1})).objects[0].material.kind,'leaf');
 }
 assert.equal(p.applyProjectParameters(f,fresh()),f);
});

test('quick light/shadow contrast is neutral by default and changes ambient independently of exposure and sun',()=>{
 const original={sun:{intensity:3},environment:{ambient:.8,exposure:1.2}};
 const high=p.applyProjectParameters(original,p.updateProjectParameter(p.createProjectParameters('contrast'),'lightContrast',1));
 const low=p.applyProjectParameters(original,p.updateProjectParameter(p.createProjectParameters('contrast'),'lightContrast',-1));
 assert.equal(high.environment.ambient,.4);assert.equal(low.environment.ambient,1.6);
 assert.equal(high.environment.exposure,1.2);assert.strictEqual(high.sun,original.sun);
 assert.strictEqual(p.applyProjectParameters(original,p.createProjectParameters('contrast')),original);
});
