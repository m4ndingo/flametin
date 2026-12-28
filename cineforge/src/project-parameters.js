import {denyVertexColorOffline} from './vertex-color-entry.js';
/** Project-scoped non-destructive live look adjustments. No DOM/GPU dependencies. */
import {CLOUD_DEFAULTS} from './clouds.js';
export const PARAMETER_VERSION = 1;
const range=(id,label,min,max,step,value,description='')=>({id,label,type:'range',min,max,step,default:value,description});
const vector=(id,label,min,max,step,description='')=>({id,label,type:'vector',min,max,step,default:[0,0,0],description});
const color=(id,label)=>({id,label,type:'color',default:[1,1,1],min:0,max:1,step:1/255,description:'Multiplicador RGB; blanco conserva el color original.'});
export const PARAMETER_GROUPS = [
  {id:'lighting',label:'Iluminación',controls:[
    range('exposure','Exposición',.1,4,.05,1,'Aclara u oscurece toda la imagen. Se aplica a preview y render.'),
    range('lightContrast','Contraste luz / sombra',-2,2,.05,0,'Más contraste (derecha): reduce relleno ambiental en pasos de luz sin subir el sol. Menos contraste: abre sombras. Preview y render.'),
    range('toneShadows','Recuperar sombras Δ',-1,1,.025,0,'Respuesta tonal de sombras sin alterar la luz; conserva negro absoluto.'),
    range('toneHighlights','Proteger altas luces Δ',-1,1,.025,0,'Comprime brillo antes de saturar; conserva detalle de las zonas claras.'),
    range('sunIntensity','Intensidad solar',0,4,.05,1,'Factor sobre la intensidad original.'),
    range('ambient','Luz ambiente',0,3,.05,1,'Factor sobre la iluminación ambiente, adicional al contraste.'),
    range('sunSpread','Apertura solar Δ°',-34,34,.25,0,'Radio angular de fuente direccional. Suaviza sombras y reflejos físicos; preview aproxima sombra e integración angular de luz; no visibilidad por muestra ni GI.'),
    range('sunAzimuth','Azimut solar Δ°',-180,180,1,0,'Gira el sol alrededor del eje vertical; positivo de +Z hacia +X.'),
    range('sunElevation','Altura solar Δ°',-80,80,1,0,'Eleva o baja el sol respecto al plano horizontal.'),
    vector('sunDirection','Dirección solar Δ XYZ',-2,2,.05,'Desplazamiento de la dirección original.'),
    color('sunTint','Tinte solar'),
    range('rasterParity','Calibración preview Δ',-1,1,1,0,'−1 legado · 0 valor del proyecto · +1 aproximación física. Solo cambia el preview, no el render.'),
  ]},
  {id:'toneMap',label:'Reconstrucción física avanzada',controls:[
    range('reconstructionDetail','Detalle físico Δ',-1,1,.05,0,'Reconstrucción guiada por confianza; 0 conserva el ajuste original, afecta solo al filtrado del render físico.'),
  ]},
  {id:'localLights',label:'Luces locales',controls:[
    range('rasterPointParity','Respuesta local preview Δ',-1,1,1,0,'−1 legado · 0 proyecto · +1 respuesta física aproximada, sin sombras locales en raster.'),
    range('localLightIntensity','Intensidad luces locales',0,4,.05,1,'Factor sobre luces puntuales existentes.'),
    color('localLightTint','Tinte luces locales'),
    vector('localLightOffset','Posición luces Δ XYZ',-20,20,.1,'Desplazamiento común de todas las luces puntuales.'),
  ]},
  {id:'atmosphere',label:'Atmósfera',controls:[
    range('rasterFogParity','Niebla preview Δ',-1,1,1,0,'−1 legado · 0 proyecto · +1 perspectiva aérea de primer impacto aproximada.'),
    range('rasterSkyParity','Cielo preview Δ',-1,1,1,0,'−1 legado · 0 proyecto · +1 radiancia de cielo sin nubes; no modifica nubes ni render físico.'),
    range('fogDensity','Densidad niebla Δ',-.1,.1,.001,0,'Suma a la densidad original.'),
    color('fogTint','Tinte de niebla'),color('skyTopTint','Tinte cielo alto'),color('skyHorizonTint','Tinte horizonte'),
  ]},
  {id:'clouds',label:'Nubes y luz de cielo',controls:[
    range('cloudProfile','Modelo de nubes',-1,1,1,0,'−1 cirros · 0 proyecto · 1 tormenta direccional. No simula sombras de nubes ni volumen físico.'),
    range('cloudCoverage','Cobertura Δ',-1,1,.025,0,'Suma a la cobertura procedural de la escena.'),
    range('cloudScale','Escala de nube',.25,3,.05,1,'Factor de frecuencia del patrón; no altera la geometría.'),
    range('cloudElevation','Altura del estrato',.25,3,.05,1,'Factor de altura relativa de la capa direccional.'),
    range('cloudAzimuth','Orientación de nubes Δ°',-180,180,1,0,'Gira el campo direccional de las nubes.'),
    range('cloudWindX','Viento X Δ',-.2,.2,.005,0,'Deriva horizontal por segundo.'),
    range('cloudWindZ','Viento Z Δ',-.2,.2,.005,0,'Deriva horizontal por segundo.'),
    range('cloudHaze','Bruma del horizonte Δ',-1,1,.025,0,'Suma a la bruma de la capa de cielo.'),
    range('cloudSunDisk','Disco y halo solar',0,4,.05,1,'Factor visible del sol real; la dirección/intensidad de luz se ajustan en Iluminación.'),
  ]},
  {id:'camera',label:'Cámara',controls:[
    range('fov','Ángulo de visión Δ°',-60,100,1,0,'Grados adicionales al ángulo del plano original.'),
    vector('cameraOffset','Posición Δ XYZ',-100,100,.1,'Desplazamiento en unidades del mundo.'),
    vector('targetOffset','Objetivo Δ XYZ',-100,100,.1,'Desplazamiento en unidades del mundo.'),
  ]},
  {id:'materials',label:'Materiales globales',controls:[
    range('roughness','Rugosidad Δ',-1,1,.025,0),
    range('metallic','Metalizado Δ',-1,1,.025,0),
    range('grain','Grano Δ',-1,1,.025,0),
    color('materialTint','Tinte de superficies'),
    range('emission','Emisión',0,5,.05,1,'Factor sobre emisión existente; no crea luces nuevas.'),
    range('leafPreviewMode','Respuesta de hoja preview',-1,3,1,0,'−1 legado · 0 proyecto · 1 superficie · 2 reflexión conservadora (denso) · 3 hoja fina (transmisión solar). No modifica R.'),
    range('waterPreviewMode','Respuesta de agua preview',-1,1,1,0,'−1 legado · 0 proyecto · 1 Fresnel y cielo procedural aproximado. No simula refracción, oclusión ni reflejo de otros objetos. R intacto.'),
  ]},
  {id:'interaction',label:'Interacción (visor 3D)',controls:[
    range('orbitSensitivity','Sensibilidad órbita',.1,4,.1,1),
    range('zoomSensitivity','Sensibilidad zoom',.1,4,.1,1),
  ]},
];
export const PROJECT_PARAMETER_SCHEMA={version:PARAMETER_VERSION,groups:PARAMETER_GROUPS};
const controls=PARAMETER_GROUPS.flatMap(g=>g.controls);
const fields=new Map(controls.map(c=>[c.id,c]));
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const plain=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const equal=(a,b)=>Array.isArray(a)?Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>x===b[i]):a===b;
const copy=v=>Array.isArray(v)?[...v]:v;
for(const c of controls){if(Array.isArray(c.default))Object.freeze(c.default);Object.freeze(c);}
for(const g of PARAMETER_GROUPS){Object.freeze(g.controls);Object.freeze(g);}
Object.freeze(PARAMETER_GROUPS);Object.freeze(PROJECT_PARAMETER_SCHEMA);
const assertId=id=>{if(typeof id!=='string'||!id.trim()||id.length>200)throw Error('Invalid project ID');return id;};
const assertMode=mode=>{if(mode!=='A'&&mode!=='B')throw Error('Invalid comparison mode');return mode;};
const assertName=name=>{if(typeof name!=='string'||!name.trim()||name.trim().length>80||['__proto__','prototype','constructor'].includes(name.trim()))throw Error('Invalid preset name');return name.trim();};
const normalizeValue=(c,v)=>{
  if(c.type==='range'){
    if(typeof v!=='number'||!Number.isFinite(v))throw Error('Invalid parameter: '+c.id);
    return clamp(v,c.min,c.max);
  }
  if(c.type==='color'&&typeof v==='string'&&/^#[a-f0-9]{6}$/i.test(v))v=[1,3,5].map(i=>parseInt(v.slice(i,i+2),16)/255);
  if(!Array.isArray(v)||v.length!==3||!v.every(x=>typeof x==='number'&&Number.isFinite(x)))throw Error('Invalid parameter: '+c.id);
  return v.map(x=>clamp(x,c.min,c.max));
};
export const defaultParameterValues=()=>Object.fromEntries(controls.map(c=>[c.id,copy(c.default)]));
export function normalizeParameterValues(values={}){
  if(!plain(values))throw Error('Invalid parameter values');
  const next=defaultParameterValues();
  // Only defined controls can enter a state. Unknown keys indicate a different schema.
  for(const key of Object.keys(values)){
    const c=fields.get(key);
    if(!c)throw Error('Unknown parameter: '+key);
    next[key]=normalizeValue(c,values[key]);
  }
  return next;
}
export function createProjectParameters(projectId){
  return {version:PARAMETER_VERSION,projectId:assertId(projectId),mode:'A',baseValues:defaultParameterValues(),values:defaultParameterValues(),presets:{}};
}
export function validateProjectParameters(state,projectId=state?.projectId){
  assertId(projectId);
  if(!plain(state)||state.version!==PARAMETER_VERSION||state.projectId!==projectId)throw Error('Incompatible project parameters (version or project ID)');
  if(!plain(state.presets??{}))throw Error('Invalid presets');
  const entries=Object.entries(state.presets??{});
  if(entries.length>100)throw Error('Too many presets');
  return {version:PARAMETER_VERSION,projectId,mode:assertMode(state.mode),
    baseValues:normalizeParameterValues(state.baseValues),values:normalizeParameterValues(state.values),presets:Object.fromEntries(entries.map(([name,values])=>[assertName(name),normalizeParameterValues(values)]))};
}
export function updateProjectParameter(state,id,value){
  const c=fields.get(id);if(!c)throw Error('Unknown parameter: '+id);
  return {...state,mode:'B',values:{...state.values,[id]:normalizeValue(c,value)}};
}
export const setParameterMode=(state,mode)=>({...state,mode:assertMode(mode)});
/** Restore the authored (neutral) look; named presets remain available. */
export const resetProjectParameters=state=>({...state,mode:'A',baseValues:defaultParameterValues(),values:defaultParameterValues()});
/** Promote the edited B look to A without changing the engine or film. */
export function commitParameterBase(state){
  const baseValues=normalizeParameterValues(state.values);
  return {...state,mode:'A',baseValues,values:normalizeParameterValues(baseValues)};
}
/** Discard B's draft alone and start editing the current A baseline. */
export function resetParameterBToBase(state){
  return {...state,mode:'B',values:normalizeParameterValues(state.baseValues)};
}
export function saveParameterPreset(state,name){
  name=assertName(name);
  if(!own(state.presets,name)&&Object.keys(state.presets).length>=100)throw Error('Too many presets');
  return {...state,presets:{...state.presets,[name]:normalizeParameterValues(effectiveValues(state))}};
}
export function loadParameterPreset(state,name){
  name=assertName(name);if(!own(state.presets,name))throw Error('Unknown preset');
  return {...state,mode:'B',values:normalizeParameterValues(state.presets[name])};
}
export function deleteParameterPreset(state,name){
  name=assertName(name);const presets={...state.presets};delete presets[name];return {...state,presets};
}
export const exportProjectParameters=state=>JSON.stringify(validateProjectParameters(state),null,2);
export function importProjectParameters(json,projectId){
  if(typeof json!=='string'||json.length>1_000_000)throw Error('Invalid project parameters JSON');
  return validateProjectParameters(JSON.parse(json),assertId(projectId));
}
export const parameterStorageKey=id=>'cineforge.project-parameters.v1:'+encodeURIComponent(assertId(id));
export const parameterDraftStorageKey=id=>'cineforge.project-parameters.draft.v1:'+encodeURIComponent(assertId(id));
function browserStorage(key){try{return globalThis[key];}catch{return undefined;}}
function readStorage(id,storage,key,fallback){
  try{const json=storage?.getItem(key(id));return json?importProjectParameters(json,id):fallback;}catch{return fallback;}
}
function writeStorage(state,storage,key){
  const json=exportProjectParameters(state);
  try{if(!storage)return false;storage.setItem(key(state.projectId),json);return true;}catch{return false;}
}
export const loadProjectParameters=(id,storage=browserStorage('localStorage'))=>readStorage(id,storage,parameterStorageKey,createProjectParameters(id));
export const saveProjectParameters=(state,storage=browserStorage('localStorage'))=>writeStorage(state,storage,parameterStorageKey);
export const loadParameterDraft=(id,storage=browserStorage('sessionStorage'))=>readStorage(id,storage,parameterDraftStorageKey,null);
export const saveParameterDraft=(state,storage=browserStorage('sessionStorage'))=>writeStorage(state,storage,parameterDraftStorageKey);
export function clearParameterDraft(id,storage=browserStorage('sessionStorage')){try{storage?.removeItem(parameterDraftStorageKey(id));return !!storage;}catch{return false;}}
// Older version-1 JSON omitted the A baseline, meaning neutral.
const effectiveValues=state=>state?.mode==='B'?state.values:state?.baseValues;
/** Copy of the currently displayed A or B controls, including defaults. */
export const effectiveParameterValues=state=>normalizeParameterValues(effectiveValues(state));
const modified=(v,id)=>v&&own(v,id)&&!equal(v[id],fields.get(id).default);
export function parameterSettingsKey(state){
  const v=effectiveValues(state);
  // Canonical key intentionally ignores inactive edits, preset metadata and interaction-only controls.
  return JSON.stringify(controls.filter(c=>!['orbitSensitivity','zoomSensitivity'].includes(c.id)&&modified(v,c.id)).map(c=>[c.id,v[c.id]]));
}
export function parameterMaterialKey(state){
  const v=effectiveValues(state);
  return JSON.stringify(PARAMETER_GROUPS.find(g=>g.id==='materials').controls.filter(c=>modified(v,c.id)).map(c=>[c.id,v[c.id]]));
}
export function parameterInteraction(state){
  const v=effectiveValues(state);
  return {orbitSensitivity:v?.orbitSensitivity??1,zoomSensitivity:v?.zoomSensitivity??1};
}
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const tint=(a,b)=>a.map((x,i)=>clamp(x*b[i],0,1));
const normalized=(a,fallback)=>{const len=Math.hypot(...a);return len>1e-8?a.map(x=>x/len):fallback;};
const nonneg=x=>Math.max(0,x);
function rotateSun(direction,yaw,elevation){
  const [x,y,z]=normalized(direction,[0,1,0]);
  const rad=Math.PI/180;
  const azimuth=Math.atan2(x,z)+yaw*rad;
  const pitch=clamp(Math.asin(clamp(y,-1,1))+elevation*rad,-89.5*rad,89.5*rad);
  const horizontal=Math.cos(pitch);
  return [horizontal*Math.sin(azimuth),Math.sin(pitch),horizontal*Math.cos(azimuth)];
}
export function applyProjectParameters(frame,state){
  denyVertexColorOffline(frame,'project parameter adapter');
  const v=effectiveValues(state);
  if(!v||parameterSettingsKey(state)==='[]')return frame;
  let result={...frame};
  if(['sunIntensity','sunDirection','sunAzimuth','sunElevation','sunTint','sunSpread'].some(id=>modified(v,id))){
    const s=frame.sun??{};const next={...s};
    if(modified(v,'sunIntensity'))next.intensity=nonneg((s.intensity??1.2)*v.sunIntensity);
    if(modified(v,'sunSpread'))next.angularRadius=clamp((s.angularRadius??Math.atan(.013))+v.sunSpread*Math.PI/180,0,.6);
    if(modified(v,'sunDirection'))next.direction=normalized(add(s.direction??[.3,1,.2],v.sunDirection),s.direction??[0,1,0]);
    if(modified(v,'sunAzimuth')||modified(v,'sunElevation'))next.direction=rotateSun(next.direction??[.3,1,.2],v.sunAzimuth??0,v.sunElevation??0);
    if(modified(v,'sunTint'))next.color=tint(s.color??[1,.86,.66],v.sunTint);
    result.sun=next;
  }
  if(frame.lights?.length&&['localLightIntensity','localLightTint','localLightOffset'].some(id=>modified(v,id))){
    result.lights=frame.lights.map(light=>{
      const next={...light};
      if(modified(v,'localLightIntensity'))next.intensity=nonneg(light.intensity*v.localLightIntensity);
      if(modified(v,'localLightTint'))next.color=tint(light.color,v.localLightTint);
      if(modified(v,'localLightOffset'))next.position=add(light.position,v.localLightOffset);
      return next;
    });
  }
  if(['ambient','lightContrast','exposure','fogDensity','fogTint','skyTopTint','skyHorizonTint'].some(id=>modified(v,id))){
    const e=frame.environment??{};const next={...e};
    if(modified(v,'ambient')||modified(v,'lightContrast'))next.ambient=nonneg((e.ambient??.38)*(v.ambient??1)*Math.pow(2,-(v.lightContrast??0)));
    if(modified(v,'exposure'))next.exposure=nonneg((e.exposure??1)*v.exposure);
    if(modified(v,'fogDensity'))next.fogDensity=nonneg((e.fogDensity??0)+v.fogDensity);
    if(modified(v,'fogTint'))next.fogColor=tint(e.fogColor??[.48,.42,.37],v.fogTint);
    if(modified(v,'skyTopTint'))next.skyTop=tint(e.skyTop??[.16,.27,.42],v.skyTopTint);
    if(modified(v,'skyHorizonTint'))next.skyHorizon=tint(e.skyHorizon??[.46,.40,.34],v.skyHorizonTint);
    result.environment=next;
  }
  for(const [id,key] of [['rasterParity','rasterLightingMode'],['rasterSkyParity','rasterSkyMode'],['rasterFogParity','rasterFogMode'],['rasterPointParity','rasterPointMode']])if(modified(v,id)){const env=result.environment??frame.environment??{};const orig=env[key]==='physical-approx'?1:0;result.environment={...env,[key]:(orig+v[id])>=.5?'physical-approx':'legacy'};}
  if(['toneShadows','toneHighlights'].some(id=>modified(v,id))){
    const env=result.environment??frame.environment??{};const orig=env.toneMap??{};
    result.environment={...env,toneMap:{shadows:clamp((orig.shadows??0)+v.toneShadows,0,1),highlights:clamp((orig.highlights??0)+v.toneHighlights,0,1)}};
  }
  if(modified(v,'reconstructionDetail')){const env=result.environment??frame.environment??{};result.environment={...env,reconstructionDetail:clamp((env.reconstructionDetail??0)+v.reconstructionDetail,0,1)};}
  const c0=frame.environment?.clouds;
  if(c0&&typeof c0==='object'&&c0.enabled!==false&&['cloudProfile','cloudCoverage','cloudScale','cloudElevation','cloudAzimuth','cloudWindX','cloudWindZ','cloudHaze','cloudSunDisk'].some(id=>modified(v,id))){
    const c={...c0};const d=CLOUD_DEFAULTS;
    if(modified(v,'cloudProfile'))c.mode=v.cloudProfile===1?'storm':'cirrus';
    if(modified(v,'cloudCoverage'))c.coverage=clamp((c0.coverage??d.coverage)+v.cloudCoverage,0,1);
    if(modified(v,'cloudScale'))c.scale=clamp((c0.scale??d.scale)*v.cloudScale,.2,10);
    if(modified(v,'cloudElevation'))c.elevation=clamp((c0.elevation??d.elevation)*v.cloudElevation,.2,3);
    if(modified(v,'cloudAzimuth'))c.azimuth=(c0.azimuth??d.azimuth)+v.cloudAzimuth;
    if(modified(v,'cloudWindX')||modified(v,'cloudWindZ'))c.wind=[clamp((c0.wind?.[0]??0)+v.cloudWindX,-2,2),clamp((c0.wind?.[1]??0)+v.cloudWindZ,-2,2)];
    if(modified(v,'cloudHaze'))c.haze=clamp((c0.haze??d.haze)+v.cloudHaze,0,1);
    if(modified(v,'cloudSunDisk'))c.sunDisk=clamp((c0.sunDisk??d.sunDisk)*v.cloudSunDisk,0,4);
    result.environment={...(result.environment??frame.environment),clouds:c};
  }
  if(['fov','cameraOffset','targetOffset'].some(id=>modified(v,id))){
    const c=frame.camera;const next={...c};
    if(modified(v,'fov'))next.fov=clamp((c.fov??38)+v.fov,1,175);
    if(modified(v,'cameraOffset'))next.eye=add(c.eye,v.cameraOffset);
    if(modified(v,'targetOffset'))next.target=add(c.target,v.targetOffset);
    // Keep an actual view direction even when independent offsets coincide.
    if(Math.hypot(...next.eye.map((x,i)=>x-next.target[i]))<1e-6)next.target=next.eye.map((x,i)=>x+c.target[i]-c.eye[i]);
    result.camera=next;
  }
  if(['roughness','metallic','grain','materialTint','emission'].some(id=>modified(v,id))){
    const cached=new Map();
    result.objects=frame.objects.map(o=>{
      const m=o.material;
      if(!cached.has(m)){
        const next={...m};
        if(modified(v,'roughness'))next.roughness=clamp((m.roughness??.65)+v.roughness,.025,1);
        if(modified(v,'metallic'))next.metallic=clamp((m.metallic??0)+v.metallic,0,1);
        if(modified(v,'grain'))next.grain=clamp((m.grain??0)+v.grain,0,1);
        if(modified(v,'materialTint'))next.color=tint(m.color??[.5,.5,.5],v.materialTint);
        if(modified(v,'emission'))next.emissive=clamp((m.emissive??0)*v.emission,0,20);
        cached.set(m,next);
      }
      return {...o,material:cached.get(m)};
    });
  }
  if(modified(v,'leafPreviewMode')){
    const kinds=['leaf','foliage','leaf-surface-parity','leaf-reflect-parity','leaf-thin-parity'];
    const target=({'-1':'leaf',1:'leaf-surface-parity',2:'leaf-reflect-parity',3:'leaf-thin-parity'})[v.leafPreviewMode];
    const current=result.objects??frame.objects;const cached=new Map();
    const mapped=current.map(o=>{const m=o.material;if(!kinds.includes(m?.kind)||m.kind===target)return o;if(!cached.has(m))cached.set(m,{...m,kind:target});return {...o,material:cached.get(m)};});
    if(mapped.some((o,i)=>o!==current[i]))result.objects=mapped;
  }
  if(modified(v,'waterPreviewMode')){
    const target=v.waterPreviewMode===1?'water-surface-parity':'water',current=result.objects??frame.objects,cached=new Map();
    const mapped=current.map(o=>{const m=o.material;if(!['water','water-surface-parity'].includes(m?.kind)||m.kind===target)return o;if(!cached.has(m))cached.set(m,{...m,kind:target});return {...o,material:cached.get(m)};});
    if(mapped.some((o,i)=>o!==current[i]))result.objects=mapped;
  }
  return Object.keys(result).every(key=>result[key]===frame[key])?frame:result;
}
export function parameterizedFilm(film,state){
  if(state.projectId!==film.id)throw Error('Project ID does not match film');
  if(parameterSettingsKey(state)==='[]')return film;
  const snapshot=validateProjectParameters(state,film.id);
  return {...film,frame:time=>applyProjectParameters(film.frame(time),snapshot)};
}
