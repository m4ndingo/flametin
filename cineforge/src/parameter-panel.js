import {
 PARAMETER_GROUPS,createProjectParameters,validateProjectParameters,updateProjectParameter,
 setParameterMode,resetProjectParameters,saveParameterPreset,loadParameterPreset,
 commitParameterBase,resetParameterBToBase,defaultParameterValues,parameterSettingsKey,
 exportProjectParameters,importProjectParameters,saveProjectParameters
} from './project-parameters.js';

const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function colorToHex(rgb){return '#'+rgb.map(v=>Math.round(Math.min(1,Math.max(0,Number(v)||0))*255).toString(16).padStart(2,'0')).join('');}
export function hexToColor(value){return /^#[0-9a-f]{6}$/i.test(value)?[1,3,5].map(i=>parseInt(value.slice(i,i+2),16)/255):null;}

export function createParameterPanel(root,{projectId,state:initialState,onChange=()=>{},onVisibilityChange=()=>{},onCompareChange=null,capabilities={}}={}){
 if(!root)throw TypeError('Se necesita el contenedor de ajustes.');
 let state=initialState?validateProjectParameters(initialState,projectId):createProjectParameters(projectId);
 let expanded=false,disabled=false,disposed=false,comparing=false;
 let rectOnly=false,contrastControl=null;
 let activeGroup=PARAMETER_GROUPS[0]?.id,localLightsAvailable=capabilities.localLights===true,cloudsAvailable=capabilities.clouds===true;
 const groupAvailable=id=>(id!=='localLights'||localLightsAvailable)&&(id!=='clouds'||cloudsAvailable);
 const controller=new AbortController(),listen=(e,event,fn)=>e.addEventListener(event,fn,{signal:controller.signal});
 const setters=[],editorButtons=[],groups=[];let waterControl=null;
 function message(text,error=false){status.textContent=text;status.dataset.error=String(error);}
 function replace(next,{notify=true,reason='edit'}={}){
  if(disposed)return false;
  const result=validateProjectParameters(next,state.projectId);
  if(equal(state,result)){refresh();return false;}
  const old=state;state=result;refresh();
  if(notify)onChange(state,{reason,renderChanged:parameterSettingsKey(old)!==parameterSettingsKey(state)});
  return true;
 }
 function tryAction(fn){try{fn();}catch(e){message(e?.message||String(e),true);}}
 const header=node('div','parameter-header'),headerText=node('div');
 const baseSummary=node('p','','A = base del proyecto · B = ajustes editables.');
 headerText.append(node('h2','','Dirección artística · A/B'),baseSummary);
 const expand=node('button','','Mostrar ajustes');expand.type='button';expand.setAttribute('aria-expanded','false');
 header.append(headerText,expand);
 const body=node('div','parameter-panel-body');body.hidden=true;body.id=root.id+'-body';expand.setAttribute('aria-controls',body.id);
 const modeRow=node('div','parameter-mode'),a=node('button','','A · Original'),b=node('button','','B · Editado');
 a.type=b.type='button';modeRow.append(a,b);editorButtons.push(a,b);
 const compare=typeof onCompareChange==='function'?node('button','parameter-compare','A|B · Deslizar'):null;
 if(compare){compare.type='button';compare.title='Comparar A a la izquierda y B a la derecha con dos vistas raster reales.';modeRow.append(compare);editorButtons.push(compare);}
 const baseActions=node('div','parameter-actions parameter-base-actions'),commit=node('button','','Fijar B como nuevo A'),resetB=node('button','','Copiar A a B');
 commit.type=resetB.type='button';commit.title='Guarda los ajustes actuales B como base A de este proyecto. Puedes restaurar el original cuando quieras.';resetB.title='Copia la base A al borrador B para seguir editando.';baseActions.append(commit,resetB);editorButtons.push(commit,resetB);
 const modeNote=node('p','parameter-note');modeNote.setAttribute('role','status');body.append(modeRow,baseActions,modeNote);
 // Keep the two common controls outside the scrollable advanced module.
 // They are still the exact same schema/state fields, not display filters or
 // duplicated values. A/B, presets and final WebGPU receive the same edit.
 const quick=node('section','parameter-quick'),quickHeading=node('div','parameter-quick-heading'),quickGrid=node('div','parameter-quick-grid');
 quick.setAttribute('aria-label','Ajuste rápido de imagen B');
 const quickReset=node('button','parameter-quick-reset','Copiar luz A');quickReset.type='button';quickReset.title='Copia solo exposición y contraste de A a B. Conserva los demás ajustes de B.';
 quickHeading.append(node('strong','','Ajuste rápido · B'),quickReset);quick.append(quickHeading,quickGrid);body.append(quick);editorButtons.push(quickReset);
 const quickIds=new Set(['exposure','lightContrast']);
 const selector=node('label','parameter-module-label','Módulo de ajustes B'),groupPicker=node('select');groupPicker.id=root.id+'-group';selector.htmlFor=groupPicker.id;selector.append(groupPicker);body.append(selector);
 function selectGroup(id){if(!groups.some(g=>g.id===id&&groupAvailable(id)))return false;activeGroup=id;groupPicker.value=id;for(const g of groups)g.fieldset.hidden=g.id!==id;return true;}
 function setCapabilities(next={}){
  rectOnly=next.rectOnly===true;
  // The R-only rectangle has no P, no other lighting/lobes and no camera
  // editing contract. Expose only safe relative exposure and reset/A/B.
  if(contrastControl)contrastControl.hidden=rectOnly;
  selector.hidden=groupsWrap.hidden=quickReset.hidden=rectOnly;
  if(compare)compare.hidden=rectOnly;
  file.hidden=true;importButton.hidden=rectOnly;presetActions.hidden=rectOnly;
  if(waterControl)waterControl.hidden=next.water!==true;localLightsAvailable=next.localLights===true;cloudsAvailable=next.clouds===true;for(const g of groups){const unavailable=!groupAvailable(g.id);g.option.hidden=unavailable;g.option.disabled=unavailable;if(unavailable)g.fieldset.hidden=true;}if(!groupAvailable(activeGroup))selectGroup(PARAMETER_GROUPS[0]?.id);}
 listen(groupPicker,'change',()=>selectGroup(groupPicker.value));
 listen(quickReset,'click',()=>{if(disabled)return;tryAction(()=>{
  const next={...state,mode:'B',values:{...state.values,exposure:state.baseValues.exposure,lightContrast:state.baseValues.lightContrast}};
  replace(next,{reason:'quick-light-base'});message('Exposición y contraste copiados de A a B. Los demás ajustes se conservan.');
 });});
 const groupsWrap=node('div','parameter-groups');body.append(groupsWrap);
 function edit(id,value){
  if(rectOnly&&id!=='exposure')return false;
  tryAction(()=>{
   const next=updateProjectParameter(setParameterMode(state,'B'),id,value);
   replace(next,{reason:'edit'});message('Ajustes B modificados. Los cambios aún no se han guardado en un archivo o preset.');
  });
 }
 for(const group of PARAMETER_GROUPS){
  const fieldset=node('fieldset'),legend=node('legend','',group.label),grid=node('div','parameter-group-grid');fieldset.id=root.id+'-group-'+group.id;fieldset.hidden=group.id!==activeGroup;fieldset.append(legend,grid);
  const option=node('option','',group.label);option.value=group.id;groupPicker.append(option);groups.push({id:group.id,fieldset,option});
  for(const control of group.controls){
   const {id,label,type,min,max,step}=control,wrap=node('div','parameter-control parameter-control-'+type);
   const cid=root.id+'-'+id;
   if(type==='range'||type==='number'){
    const input=node('input'),l=node('label','',label),out=node('output');
    input.type='range';input.id=cid;input.min=min;input.max=max;input.step=step??'any';l.htmlFor=cid;out.htmlFor=cid;l.append(out);wrap.append(l,input);
    listen(input,'input',()=>edit(id,Number(input.value)));
    setters.push(()=>{
     const value=state.values[id];input.value=String(value);out.textContent=String(value);input.disabled=disabled;
     if(id==='lightContrast')input.setAttribute('aria-valuetext',value===0?'Sin ajuste de contraste':`${value>0?'+':''}${value} ${Math.abs(value)===1?'paso':'pasos'}, ${value>0?'sombras más profundas':'sombras más abiertas'}`);
    });
   }else if(type==='color'){
    const l=node('label','',label),input=node('input');input.type='color';input.id=cid;l.htmlFor=cid;wrap.append(l,input);
    listen(input,'input',()=>{const v=hexToColor(input.value);if(v)edit(id,v);});
    setters.push(()=>{input.value=colorToHex(state.values[id]);input.disabled=disabled;});
   }else if(type==='vector'){
    const caption=node('span','',label),vec=node('div','parameter-vector');caption.id=cid+'-label';vec.setAttribute('role','group');vec.setAttribute('aria-labelledby',caption.id);
    for(let i=0;i<3;i++){
     const l=node('label','', ['X','Y','Z'][i]),out=node('output'),input=node('input');input.type='range';input.id=cid+'-'+i;input.min=Array.isArray(min)?min[i]:min;input.max=Array.isArray(max)?max[i]:max;input.step=Array.isArray(step)?step[i]:step??'any';l.htmlFor=input.id;out.htmlFor=input.id;l.append(out,input);vec.append(l);
     listen(input,'input',()=>{const v=state.values[id].slice();v[i]=Number(input.value);edit(id,v);});
     setters.push(()=>{input.value=String(state.values[id][i]);out.textContent=String(state.values[id][i]);input.disabled=disabled;});
    }
    wrap.append(caption,vec);
   }else if(type==='boolean'||type==='toggle'){
    const l=node('label','',label),input=node('input');input.type='checkbox';input.id=cid;l.htmlFor=cid;l.append(input);wrap.append(l);
    listen(input,'change',()=>edit(id,input.checked));setters.push(()=>{input.checked=Boolean(state.values[id]);input.disabled=disabled;});
   }else if(type==='select'){
    const l=node('label','',label),input=node('select');input.id=cid;l.htmlFor=cid;for(const opt of control.options||[]){const o=node('option','',opt.label);o.value=String(opt.value);input.append(o);}wrap.append(l,input);
    listen(input,'change',()=>{const v=control.options.find(o=>String(o.value)===input.value)?.value;edit(id,v);});setters.push(()=>{input.value=String(state.values[id]);input.disabled=disabled;});
   }else continue;
   if(id==='waterPreviewMode')waterControl=wrap;
   if(id==='lightContrast')contrastControl=wrap;
   if(control.description){wrap.title=control.description;wrap.append(node('small','',control.description));}
   if(quickIds.has(id))quickGrid.append(wrap);else grid.append(wrap);
  }groupsWrap.append(fieldset);
 }
 const fileActions=node('div','parameter-actions parameter-file-actions'),reset=node('button','','Restaurar original'),download=node('button','','Exportar JSON ↓'),importButton=node('button','','Importar JSON ↑'),file=node('input');
 for(const e of [reset,download,importButton]){e.type='button';editorButtons.push(e);}
 reset.title='Elimina la base personalizada y recupera los valores originales del motor. Conserva tus presets.';
 file.type='file';file.accept='.json,application/json';file.hidden=true;fileActions.append(reset,download,importButton,file);body.append(fileActions);
 const presetActions=node('div','parameter-actions parameter-preset-actions'),presetName=node('input'),save=node('button','','Guardar preset local'),presetPicker=node('select'),load=node('button','','Cargar preset');
 presetName.type='text';presetName.placeholder='Nombre del preset';presetName.maxLength=80;presetName.setAttribute('aria-label','Nombre del preset');
 presetPicker.setAttribute('aria-label','Preset de este proyecto');save.type=load.type='button';editorButtons.push(presetName,save,presetPicker,load);
 presetActions.append(presetName,save,presetPicker,load);body.append(presetActions,node('p','parameter-note','Los presets se guardan en este navegador para el proyecto actual. No se sincronizan entre dispositivos. Exporta JSON para llevarlos a otro lugar.'));
 const status=node('p','parameter-msg');status.setAttribute('role','status');body.append(status);root.replaceChildren(header,body);root.hidden=false;
 function refresh(){
  a.setAttribute('aria-pressed',String(state.mode==='A'&&!comparing));b.setAttribute('aria-pressed',String(state.mode==='B'&&!comparing));if(compare)compare.setAttribute('aria-pressed',String(comparing));
  for(const e of editorButtons)e.disabled=disabled;
  const baseFixed=!equal(state.baseValues,defaultParameterValues()),different=!equal(state.baseValues,state.values);
  a.textContent=baseFixed?'A · Base fijada':'A · Original';
  a.title=baseFixed?'Ver la base personalizada guardada en A':'Ver los valores originales del motor';
  baseSummary.textContent=baseFixed?'A = base personalizada · B = borrador editable.':'A = original del motor · B = borrador editable.';
  modeNote.textContent=rectOnly?'RectLight R experimental · solo exposición. Los cambios requieren pulsar Iniciar; sin P ni comparación.':comparing?'A|B raster · desliza el divisor. El render final usa '+state.mode+'. Editar activa B.':state.mode==='A'?'A visible · abajo se muestran los valores de B; al editar se activa B.':'B visible · puedes fijarlo como nuevo A. WebGPU recalcula; los vídeos ya exportados no cambian.';
  commit.disabled=disabled||state.mode!=='B'||!different;
  resetB.disabled=disabled||(!different&&state.mode==='B');
  quickReset.disabled=disabled||([...quickIds].every(id=>equal(state.baseValues[id],state.values[id]))&&state.mode==='B');
  for(const set of setters)set();
  const previous=presetPicker.value,opts=Object.keys(state.presets||{});
  presetPicker.replaceChildren(node('option','','Seleccionar preset…'));presetPicker.firstChild.value='';
  for(const name of opts){const o=node('option','',name);o.value=name;presetPicker.append(o);}
  if(opts.includes(previous))presetPicker.value=previous;
  load.disabled=disabled||!opts.length||!presetPicker.value;
 }
 function setCompare(value,{notify=true}={}){if(!compare)return false;const next=!!value;if(next===comparing)return true;if(next&&disabled)return false;comparing=next;refresh();if(notify&&onCompareChange(next)===false){comparing=false;refresh();return false;}return true;}
 function setMode(mode){if(disabled)return;setCompare(false);tryAction(()=>replace(setParameterMode(state,mode),{reason:'mode'}));}
 function setVisible(visible){expanded=!!visible;if(!expanded)setCompare(false);body.hidden=!expanded;expand.textContent=expanded?'Cerrar edición':'Mostrar ajustes';expand.setAttribute('aria-expanded',String(expanded));onVisibilityChange(expanded);}
 listen(expand,'click',()=>setVisible(!expanded));
 listen(a,'click',()=>setMode('A'));listen(b,'click',()=>setMode('B'));if(compare)listen(compare,'click',()=>setCompare(!comparing));
 listen(commit,'click',()=>tryAction(()=>{
  if(commit.disabled)return;
  const next=commitParameterBase(state),persisted=saveProjectParameters(next);
  replace(next,{reason:'commit-base'});
  message(persisted?'B fijado como nuevo A y guardado en este navegador. Puedes restaurar el original.':'B fijado como A en esta sesión; no se pudo guardar en el navegador. Exporta JSON para conservarlo.',!persisted);
 }));
 listen(resetB,'click',()=>tryAction(()=>{if(resetB.disabled)return;replace(resetParameterBToBase(state),{reason:'reset-b'});message('A copiado a B. Puedes seguir ajustando B sin cambiar A.');}));
 listen(reset,'click',()=>tryAction(()=>{
  const next=resetProjectParameters(state),persisted=saveProjectParameters(next);
  replace(next,{reason:'reset'});
  message(persisted?'Valores originales restaurados y guardados. Se conservan tus presets.':'Valores originales restaurados en esta sesión. No se pudo guardar el cambio en el navegador; se conservan tus presets.',!persisted);
 }));
 listen(download,'click',()=>tryAction(()=>{const blob=new Blob([exportProjectParameters(state)],{type:'application/json'}),url=URL.createObjectURL(blob),link=node('a');link.href=url;link.download='cineforge-'+encodeURIComponent(state.projectId)+'-ajustes.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);message('Archivo JSON preparado.');}));
 listen(importButton,'click',()=>file.click());
 listen(file,'change',async()=>{const source=file.files?.[0],project=state.projectId;file.value='';if(!source)return;
  try{if(source.size>1024*1024)throw Error('El archivo supera 1 MiB.');const text=await source.text();if(state.projectId!==project||disabled||disposed)return;replace(importProjectParameters(text,project),{reason:'import'});message('Ajustes importados para este proyecto.');}catch(e){message(e?.message||String(e),true);}
 });
 listen(save,'click',()=>tryAction(()=>{
  const name=presetName.value.trim();if(!name)throw Error('Escribe un nombre para el preset.');
  const next=saveParameterPreset(state,name);
  const persisted=saveProjectParameters(next);replace(next,{reason:'save'});presetPicker.value=name;load.disabled=false;message(persisted?'Preset «'+name+'» guardado en este navegador.':'No se pudo guardar en el navegador; el preset queda disponible en esta sesión. Exporta JSON para conservarlo.',!persisted);
 }));
 listen(presetPicker,'change',()=>{load.disabled=disabled||!presetPicker.value;});
 listen(load,'click',()=>tryAction(()=>{const name=presetPicker.value;if(!name)return;replace(loadParameterPreset(state,name),{reason:'preset'});message('Preset «'+name+'» cargado.');}));
 setCapabilities(capabilities);selectGroup(activeGroup);refresh();
 const query=new URLSearchParams(globalThis.location?.search||'');if(query.get('edit')==='1'&&query.get('ui')!=='0')setVisible(true);
 return {
  getState:()=>state,
  setProject(id,next,sceneCapabilities={}){setCompare(false,{notify:false});state=next?validateProjectParameters(next,id):createProjectParameters(id);setCapabilities(sceneCapabilities);presetName.value='';message('');refresh();return state;},
  setState(next,{notify=false}={}){return replace(next,{notify,reason:'external'});},
  setMode,setVisible,selectGroup,setCapabilities,setCompare,get comparing(){return comparing;},
  setDisabled(value){disabled=!!value;refresh();},
  dispose(){disposed=true;controller.abort();root.replaceChildren();root.hidden=true;}
 };
}
