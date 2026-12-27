import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createParameterPanel,colorToHex,hexToColor} from '../src/parameter-panel.js';
import {createProjectParameters,loadProjectParameters,exportProjectParameters,importProjectParameters} from '../src/project-parameters.js';
class Element {
 constructor(tag){this.tagName=tag;this.children=[];this.attrs={};this.events={};this.value='';this.dataset={};}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes}
 get firstChild(){return this.children[0]}
 setAttribute(k,v){this.attrs[k]=String(v)}
 addEventListener(event,fn){this.events[event]=fn}
 fire(event){this.events[event]?.({target:this})}
 get(id){if(this.id===id)return this;for(const c of this.children){const found=c.get?.(id);if(found)return found}}
 find(text){if(this.textContent===text)return this;for(const c of this.children){const found=c.find?.(text);if(found)return found}}
}
test('real parameter panel renders schema and supports instant B edits, A comparison, reset, local presets and project switching',()=>{
 globalThis.document={createElement:tag=>new Element(tag)};
 const storage=new Map;globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 const root=new Element('section');root.id='parameter-panel';const events=[];
 const panel=createParameterPanel(root,{projectId:'silvae',onChange:(state,meta)=>events.push({state,meta})});
 assert.equal(panel.getState().mode,'A');assert.equal(root.hidden,false);assert.equal(root.get('parameter-panel-body').hidden,true);
 panel.setVisible(true);assert.equal(root.get('parameter-panel-body').hidden,false);
 assert.equal(root.get('parameter-panel-group-lighting').hidden,false);
 assert.equal(root.get('parameter-panel-group-camera').hidden,true);
 const exposure=root.get('parameter-panel-exposure');exposure.value='1.8';exposure.fire('input');
 assert.equal(panel.getState().mode,'B');assert.equal(panel.getState().values.exposure,1.8);assert.equal(events.at(-1).meta.reason,'edit');
 panel.setMode('A');assert.equal(panel.getState().values.exposure,1.8);assert.equal(panel.getState().mode,'A');
 panel.setMode('B');assert.equal(panel.getState().mode,'B');
 const color=root.get('parameter-panel-sunTint');color.value='#ff8000';color.fire('input');assert.deepEqual(panel.getState().values.sunTint,[1,128/255,0]);
 const picker=root.get('parameter-panel-group');picker.value='camera';picker.fire('change');assert.equal(root.get('parameter-panel-group-camera').hidden,false);assert.equal(root.get('parameter-panel-group-lighting').hidden,true);
 const x=root.get('parameter-panel-cameraOffset-0');x.value='2';x.fire('input');assert.deepEqual(panel.getState().values.cameraOffset,[2,0,0]);
 for(const id of ['atmosphere','materials','interaction','lighting']){assert.ok(panel.selectGroup(id));assert.equal(root.get('parameter-panel-group-'+id).hidden,false);}
 panel.setDisabled(true);assert.ok(exposure.disabled);panel.setDisabled(false);assert.equal(exposure.disabled,false);
 const flatten=e=>[e,...e.children.flatMap(flatten)];const name=flatten(root).find(e=>e.placeholder==='Nombre del preset'),save=root.find('Guardar preset local');
 name.value='Luz A';save.fire('click');assert.ok(panel.getState().presets['Luz A']);assert.equal(events.at(-1).meta.reason,'save');
 assert.equal(events.at(-1).meta.renderChanged,false);assert.equal(storage.size,1);
 const promote=root.find('Fijar B como nuevo A');assert.equal(promote.disabled,false);promote.fire('click');
 assert.equal(panel.getState().mode,'A');assert.equal(panel.getState().baseValues.exposure,1.8);
 assert.equal(root.find('A · Base fijada').attrs['aria-pressed'],'true');
 assert.equal(events.at(-1).meta.reason,'commit-base');assert.equal(events.at(-1).meta.renderChanged,false);
 assert.equal(loadProjectParameters('silvae').baseValues.exposure,1.8);
 assert.deepEqual(importProjectParameters(exportProjectParameters(panel.getState()),'silvae'),panel.getState());
 exposure.value='2';exposure.fire('input');assert.equal(panel.getState().mode,'B');assert.equal(panel.getState().baseValues.exposure,1.8);
 panel.setMode('A');assert.equal(exposure.value,'2');assert.ok(root.find('A visible · abajo se muestran los valores de B; al editar se activa B.'));
 root.find('Copiar A a B').fire('click');assert.equal(panel.getState().mode,'B');assert.equal(panel.getState().values.exposure,1.8);
 assert.equal(events.at(-1).meta.reason,'reset-b');assert.equal(events.at(-1).meta.renderChanged,false);
 root.find('Restaurar original').fire('click');assert.equal(panel.getState().mode,'A');assert.equal(panel.getState().values.exposure,1);
 assert.equal(panel.getState().baseValues.exposure,1);assert.equal(root.find('A · Original').attrs['aria-pressed'],'true');assert.ok(panel.getState().presets['Luz A']);
 assert.equal(loadProjectParameters('silvae').baseValues.exposure,1);
 panel.setProject('alta');assert.equal(panel.getState().projectId,'alta');assert.equal(panel.getState().values.exposure,1);
 panel.setProject('silvae',loadProjectParameters('silvae'));assert.equal(panel.getState().values.exposure,1);assert.equal(panel.getState().presets['Luz A'].exposure,1.8);
 const previousEvents=events.length;panel.setState(createProjectParameters('silvae'));assert.equal(events.length,previousEvents);
 panel.dispose();assert.equal(root.hidden,true);delete globalThis.localStorage;delete globalThis.document;
});
test('RGB arrays round-trip between schema and native color controls',()=>{assert.equal(colorToHex([1,0,0.5]),'#ff0080');assert.deepEqual(hexToColor('#ff0080'),[1,0,128/255]);assert.equal(hexToColor('#abc'),null)});
test('direct edit query opens the same accessible panel, but export UI stays closed',()=>{
 globalThis.document={createElement:tag=>new Element(tag)};
 const root=new Element('section');root.id='parameter-panel';
 try{
  globalThis.location={search:'?film=silvae&edit=1'};
  const panel=createParameterPanel(root,{projectId:'silvae'});
  assert.equal(root.get('parameter-panel-body').hidden,false);
  assert.ok(root.find('Cerrar edición'));
  panel.setVisible(false);assert.equal(root.get('parameter-panel-body').hidden,true);panel.dispose();
  globalThis.location={search:'?edit=1&ui=0'};
  const exported=createParameterPanel(root,{projectId:'silvae'});assert.equal(root.get('parameter-panel-body').hidden,true);exported.dispose();
 }finally{delete globalThis.location;delete globalThis.document;}
});
test('a base commit still works in-session but never claims persistence when storage fails',()=>{
 globalThis.document={createElement:tag=>new Element(tag)};
 globalThis.localStorage={getItem:()=>null,setItem:()=>{throw Error('quota')}};
 const root=new Element('section');root.id='parameter-panel';
 try{
  const panel=createParameterPanel(root,{projectId:'silvae'}),exposure=root.get('parameter-panel-exposure');
  exposure.value='1.5';exposure.fire('input');root.find('Fijar B como nuevo A').fire('click');
  assert.equal(panel.getState().baseValues.exposure,1.5);
  const status=root.find('B fijado como A en esta sesión; no se pudo guardar en el navegador. Exporta JSON para conservarlo.');
  assert.ok(status);assert.equal(status.dataset.error,'true');panel.dispose();
 }finally{delete globalThis.localStorage;delete globalThis.document;}
});
test('local-light module is available only for projects explicitly declaring lights',()=>{
 globalThis.document={createElement:tag=>new Element(tag)};
 const root=new Element('section');root.id='parameter-panel';
 try{
  const panel=createParameterPanel(root,{projectId:'kinema'});
  const local=root.get('parameter-panel-group-localLights');assert.ok(local);assert.equal(local.hidden,true);assert.equal(panel.selectGroup('localLights'),false);
  panel.setProject('noctis',undefined,{localLights:true});
  assert.equal(panel.selectGroup('localLights'),true);assert.equal(local.hidden,false);
  const control=root.get('parameter-panel-localLightIntensity');assert.ok(control);control.value='2';control.fire('input');
  assert.equal(panel.getState().values.localLightIntensity,2);
  panel.setProject('alta');assert.equal(local.hidden,true);assert.equal(panel.selectGroup('localLights'),false);assert.equal(root.get('parameter-panel-group-lighting').hidden,false);
  panel.dispose();
 }finally{delete globalThis.document;}
});
test('third A|B comparison button toggles independently and A/B or close return to single view',()=>{
 globalThis.document={createElement:tag=>new Element(tag)};
 const root=new Element('section');root.id='parameter-panel';const events=[];
 try{
  const panel=createParameterPanel(root,{projectId:'silvae',onCompareChange:v=>events.push(v)});
  panel.setVisible(true);const button=root.find('A|B · Deslizar');assert.ok(button);
  button.fire('click');assert.equal(panel.comparing,true);assert.equal(button.attrs['aria-pressed'],'true');assert.equal(panel.getState().mode,'A');
  root.find('B · Editado').fire('click');assert.equal(panel.comparing,false);assert.equal(panel.getState().mode,'B');
  button.fire('click');panel.setVisible(false);assert.equal(panel.comparing,false);assert.deepEqual(events,[true,false,true,false]);panel.dispose();
 }finally{delete globalThis.document;}
});

test('quick exposure and light contrast stay reachable in every module; copying light A never resets unrelated B settings or wipe',()=>{
 globalThis.document={createElement:tag=>new Element(tag)};
 const root=new Element('section');root.id='parameter-panel';const events=[],compareEvents=[];
 const flatten=e=>[e,...e.children.flatMap(flatten)];
 try{
  const panel=createParameterPanel(root,{projectId:'arcus',onChange:(state,meta)=>events.push({state,meta}),onCompareChange:v=>compareEvents.push(v)});
  panel.setVisible(true);assert.ok(panel.selectGroup('materials'));
  const quick=flatten(root).find(e=>e.className==='parameter-quick'),lighting=root.get('parameter-panel-group-lighting'),exposure=root.get('parameter-panel-exposure'),contrast=root.get('parameter-panel-lightContrast');
  assert.ok(quick);assert.equal(quick.get(exposure.id),exposure);assert.equal(quick.get(contrast.id),contrast);assert.equal(lighting.get(contrast.id),undefined);assert.equal(lighting.hidden,true);
  for(const id of [exposure.id,contrast.id])assert.equal(flatten(root).filter(e=>e.id===id).length,1,'no duplicate schema input');
  assert.ok(!quick.hidden);const roughness=root.get('parameter-panel-roughness');roughness.value='.25';roughness.fire('input');
  exposure.value='1.5';exposure.fire('input');contrast.value='1';contrast.fire('input');assert.equal(contrast.attrs['aria-valuetext'],'+1 paso, sombras más profundas');
  assert.equal(panel.getState().mode,'B');assert.equal(panel.getState().values.lightContrast,1);assert.equal(panel.getState().values.exposure,1.5);assert.equal(panel.getState().values.roughness,.25);
  root.find('Fijar B como nuevo A').fire('click');assert.equal(panel.getState().baseValues.lightContrast,1);
  roughness.value='.45';roughness.fire('input');exposure.value='2';exposure.fire('input');contrast.value='-.75';contrast.fire('input');assert.equal(contrast.attrs['aria-valuetext'],'-0.75 pasos, sombras más abiertas');
  root.find('A|B · Deslizar').fire('click');assert.ok(panel.comparing);assert.equal(panel.getState().baseValues.lightContrast,1);
  root.find('Copiar luz A').fire('click');const state=panel.getState();assert.ok(panel.comparing);assert.deepEqual(compareEvents,[true]);assert.equal(state.mode,'B');assert.equal(state.values.lightContrast,1);assert.equal(state.values.exposure,1.5);assert.equal(state.values.roughness,.45);assert.equal(state.baseValues.roughness,.25);assert.equal(events.at(-1).meta.reason,'quick-light-base');assert.equal(events.at(-1).meta.renderChanged,true);
  assert.equal(root.get('parameter-panel-group-materials').hidden,false);assert.equal(root.find('Copiar luz A').disabled,true);
  panel.setDisabled(true);assert.equal(exposure.disabled,true);assert.equal(contrast.disabled,true);assert.equal(root.find('Copiar luz A').disabled,true);
  assert.deepEqual(importProjectParameters(exportProjectParameters(state),'arcus'),state);
  panel.dispose();
 }finally{delete globalThis.document;}
});
