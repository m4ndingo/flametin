import {finiteTaggedVolume} from './finite-medium-tag.js';
/** Guarded punctual-light and standalone shaft approximation. Legacy ≤8 omnis are unchanged.
 * 816-byte secondary uniform: vec4u count, two vec4s (only populated for standalone legacy shaft approximation), 16 records of three vec4f. */
import {MATERIAL_KIND} from './gpu-scene.js';
export const LEGACY_POINT_LIGHT_SLOTS=8;
export const MAX_EXTENDED_LIGHTS=16;
export const EXTENDED_LIGHTING_UNIFORM_BYTES=816;
const fail=msg=>{throw new RangeError('Extended lighting: '+msg);};
const finiteF32=n=>typeof n==='number'&&Number.isFinite(n)&&Number.isFinite(Math.fround(n));
const own=(o,k)=>Object.hasOwn(o??{},k);
const data=(o,k)=>Object.getOwnPropertyDescriptor(o??{},k);
const plain=o=>o&&typeof o==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(o));
const hasDataOnly=(o,keys)=>plain(o)&&Reflect.ownKeys(o).every(k=>typeof k==='string'&&keys.includes(k)&&data(o,k)?.enumerable&&own(data(o,k),'value'));
const dense=a=>Array.isArray(a)&&Object.getPrototypeOf(a)===Array.prototype&&Reflect.ownKeys(a).length===a.length+1&&Array.from({length:a.length},(_,i)=>data(a,String(i))).every(d=>d?.enumerable&&own(d,'value'));
const vec=(v,n=1e4)=>v?.length===3&&(dense(v)||((v instanceof Float32Array||v instanceof Float64Array)&&[Float32Array.prototype,Float64Array.prototype].includes(Object.getPrototypeOf(v))&&Reflect.ownKeys(v).length===3))&&Array.from(v).every(x=>finiteF32(x)&&Math.abs(x)<=n);
const hasCone=l=>l&&typeof l==='object'&&['direction','innerAngle','outerAngle'].some(k=>k in l);
const active=v=>!(v===undefined||v===null||v===false||v===0||(plain(v)&&data(v,'enabled')?.value===false));
const lightFields=['position','color','intensity','direction','innerAngle','outerAngle'];
const opaqueIds=new Set([0,1,2,3,4,5,6,7,8,9,10,11,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,44]);
/** A cone is explicitly authored with three fields. Complete, finite radians,
 * noncollapsed cosine separation after f32 packing. No volume or area source. */
export function normalizeSpotLight(light){
 if(!hasDataOnly(light,lightFields))fail('plain data light descriptor required');
 if(!hasCone(light))return {isSpot:false,direction:[0,-1,0],cosInner:-2,cosOuter:-2};
 if(!light||!['direction','innerAngle','outerAngle'].every(k=>own(light,k)))fail('spot requires direction, innerAngle and outerAngle (radians)');
 const d=light.direction,inner=light.innerAngle,outer=light.outerAngle;
 if(!vec(d,1e4))fail('spot direction must be a bounded finite 3-vector');
 const len=Math.hypot(...d);
 if(!Number.isFinite(len)||len<1e-8)fail('spot direction must be nonzero and finite');
 if(!finiteF32(inner)||!finiteF32(outer)||inner<0||outer<=inner||outer>Math.PI)fail('spot cone requires 0 <= innerAngle < outerAngle <= pi');
 const axis=Array.from(d,x=>Math.fround(x/len)),ci=Math.fround(Math.cos(inner)),co=Math.fround(Math.cos(outer));
 if(!axis.every(finiteF32)||Math.abs(Math.hypot(...axis)-1)>2e-7||ci-co<.0001)fail('spot cone collapses in GPU f32; separate inner/outer angle');
 return {isSpot:true,direction:axis,cosInner:ci,cosOuter:co};
}
function punctualRequested(frame){
 if(!frame||typeof frame!=='object'||!('lights' in frame))return false;
 const d=data(frame,'lights');
 if(!d||!own(d,'value'))fail('lights must be an own data array');
 const a=d.value;
 if(!Array.isArray(a))return false;
 // Detect suspect cone fields without invoking accessors in light descriptors.
 return a.length>LEGACY_POINT_LIGHT_SLOTS||Array.from({length:a.length},(_,i)=>data(a,String(i))).some(d=>d&&(!own(d,'value')||hasCone(d.value)));
}
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const parseRgb = (c, fallback) => {
  if (typeof c === 'string' && /^#[\da-f]{6}$/i.test(c)) {
    return [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255);
  }
  if (Array.isArray(c) || ArrayBuffer.isView(c)) {
    if (c.length === 3 && Array.from(c).every(Number.isFinite)) {
      return Array.from(c, v => clamp(v, 0, 1));
    }
  }
  return fallback.slice();
};

/** Parse opt-in volumetric fog / light shaft settings. Zero/falsy retains exact legacy output. */
export function volumetricFogUniforms(environment = {}) {
  const desc=environment&&typeof environment==='object'?data(environment,'volumetricFog'):null;
  if(environment&&typeof environment==='object'&&'volumetricFog' in environment&&(!desc||!own(desc,'value')))fail('volumetricFog must be an own data field');
  const raw=desc?.value;
  const tagged=finiteTaggedVolume(raw);
  if(tagged?.active)fail('finite profile requires its separate bounded dry renderer; not the artistic shaft approximation');
  const fallbackColor = parseRgb(environment?.fogColor, [0.45, 0.5, 0.58]);
  if (tagged!==null || raw === undefined || raw === null || raw === false || raw === 0) {
    return {
      enabled: false,
      density: 0,
      scattering: 0,
      anisotropy: 0.62,
      color: fallbackColor,
      maxDistance: 35,
      heightFalloff: 0.06,
      steps: 16,
      sunShafts: true,
      localShafts: true,
    };
  }
  if (raw === true) {
    return {
      enabled: true,
      density: 0.025,
      scattering: 1.0,
      anisotropy: 0.62,
      color: fallbackColor,
      maxDistance: 35,
      heightFalloff: 0.06,
      steps: 16,
      sunShafts: true,
      localShafts: true,
    };
  }
  if (!hasDataOnly(raw,['enabled','density','scattering','anisotropy','color','maxDistance','heightFalloff','steps','sunShafts','localShafts'])) {
    throw new TypeError('volumetricFog requires a boolean or configuration object');
  }
  for(const k of ['enabled','sunShafts','localShafts'])if(own(raw,k)&&typeof raw[k]!=='boolean')fail('volumetricFog flags must be booleans');
  if(raw.color!==undefined&&!(typeof raw.color==='string'&&/^#[\da-f]{6}$/i.test(raw.color))&&!(vec(raw.color,1)&&Array.from(raw.color).every(x=>x>=0)))fail('volumetricFog color must be normalized RGB or #RRGGBB');
  if (raw.enabled === false) {
    return {
      enabled: false,
      density: 0,
      scattering: 0,
      anisotropy: 0.62,
      color: fallbackColor,
      maxDistance: 35,
      heightFalloff: 0.06,
      steps: 16,
      sunShafts: true,
      localShafts: true,
    };
  }
  const density = raw.density === undefined ? 0.025 : raw.density;
  const scattering = raw.scattering === undefined ? 1.0 : raw.scattering;
  const anisotropy = raw.anisotropy === undefined ? 0.62 : raw.anisotropy;
  const maxDistance = raw.maxDistance === undefined ? 35 : raw.maxDistance;
  const heightFalloff = raw.heightFalloff === undefined ? 0.06 : raw.heightFalloff;
  const steps = raw.steps === undefined ? 16 : raw.steps;
  const sunShafts = raw.sunShafts !== false;
  const localShafts = raw.localShafts !== false;
  if (
    ![density, scattering, anisotropy, maxDistance, heightFalloff, steps].every(Number.isFinite) ||
    density < 0 || scattering < 0 || anisotropy < -0.92 || anisotropy > 0.92 ||
    maxDistance <= 0.1 || heightFalloff < 0 || !Number.isInteger(steps) || steps < 4 || steps > 32
  ) {
    throw new RangeError('Invalid volumetricFog options');
  }
  const color = raw.color === undefined ? fallbackColor : parseRgb(raw.color, fallbackColor);
  const enabled = density > 0 && scattering > 0 && (sunShafts || localShafts);
  return {
    enabled,
    density: clamp(density, 0, 2),
    scattering: clamp(scattering, 0, 8),
    anisotropy: clamp(anisotropy, -0.92, 0.92),
    color,
    maxDistance: clamp(maxDistance, 0.5, 250),
    heightFalloff: clamp(heightFalloff, 0, 2),
    steps,
    sunShafts,
    localShafts,
  };
}

function fogRequested(frame){
 if(!frame||typeof frame!=='object'||!('environment' in frame))return false;
 const ed=data(frame,'environment');if(!ed||!own(ed,'value'))fail('environment must be an own data field');
 const env=ed.value;
 if(!env||typeof env!=='object'||!('volumetricFog' in env))return false;
 const d=data(env,'volumetricFog');
 if(!d||!own(d,'value'))fail('volumetricFog must be an own data field');
 return volumetricFogUniforms(env).enabled;
}
export function extendedLightingRequested(frame){return punctualRequested(frame)||fogRequested(frame);}
export function normalizeExtendedLights(lights){
 if(!Array.isArray(lights)||lights.length>MAX_EXTENDED_LIGHTS||!dense(lights))fail('at most 16 lights');
 return lights.map(l=>{
  if(!hasDataOnly(l,lightFields)||!vec(l.position)||!vec(l.color,1)||Array.from(l.color).some(x=>x<0)||!finiteF32(l.intensity)||l.intensity<0||l.intensity>1e4)fail('local light: finite position/color/intensity, positions and intensity bounded to 10000');
  return {position:Array.from(l.position),color:Array.from(l.color),intensity:l.intensity,...normalizeSpotLight(l)};
 });
}
const frameFields=['objects','camera','sun','environment','lights','time','shadowTarget','shadowRadius'];
const cameraFields=['eye','target','fov','near','far','medium'];
const envFields=['skyTop','skyHorizon','fogColor','fogDensity','ambient','exposure','toneMap','bloom','reconstructionDetail','rasterLightingMode','rasterSkyMode','rasterFogMode','rasterPointMode','atmosphere','volumetricFog','vacuum','clouds','volumetricClouds','caustics','rasterAO','rasterPlanarOverscan','rasterWaterShadows','rasterRefractionProjection','rasterWaterBedApprox'];
const inertEnvironment=['atmosphere','vacuum','clouds','volumetricClouds','caustics','rasterAO','rasterPlanarOverscan','rasterWaterShadows','rasterRefractionProjection','rasterWaterBedApprox'];
const bloomKeys=['kernel','intensity','threshold','radius'];
/** Only this explicit Gaussian post contract may coexist with extended
 * punctual lighting. Old positive bloom/Vogel remains a distinct route. */
function extendedGaussianBloom(v){
 if(v===undefined||v===null||v===false||v===0)return false;
 if(!hasDataOnly(v,bloomKeys))fail('active bloom requires an explicit plain-data Gaussian descriptor');
 if(v.intensity===0)return false; // exact previous OFF, no active kernel
 if(Reflect.ownKeys(v).length!==4||v.kernel!=='gaussian'||
    !finiteF32(v.intensity)||v.intensity<0||v.intensity>1||
    !finiteF32(v.threshold)||v.threshold<.1||v.threshold>8||
    !finiteF32(v.radius)||v.radius<.25||v.radius>3)fail('only explicit Gaussian bloom with intensity [0,1], threshold [.1,8], radius [.25,3] may coexist; legacy positive bloom is separate');
 return Math.fround(v.intensity)>0;
}
/** P has only the prior approximate bloom. Float32-zero explicit Gaussian
 * requests on the extended route must not select its HDR allocation path. */
export function extendedLightingPreviewBloom(environment,bloom,extended){
 return extended&&environment?.bloom?.kernel==='gaussian'&&Math.fround(bloom.intensity)===0?{...bloom,intensity:0}:bloom;
}
const allowedMaterial=['kind','materialName','color','roughness','metallic','emissive','grain','opacity','clearcoat','clearcoatRoughness','energySubstrate'];
function checkOpaque(obj){
 if(!obj||!hasDataOnly(obj,['id','groupId','category','part','mesh','material','position','rotation','scale','castShadow','visible']))return false;
 if(obj.visible===false)return true;
 const m=obj.material??{};
 if(!obj.mesh||!hasDataOnly(m,allowedMaterial))return false;
 const k=m.kind??m.materialName;
 if(k!==undefined&&(!Object.hasOwn(MATERIAL_KIND,k)||!opaqueIds.has(MATERIAL_KIND[k])))return false;
 return (m.opacity===undefined||m.opacity===1)&&(m.clearcoat===undefined||m.clearcoat===0)&&(m.energySubstrate===undefined||m.energySubstrate==='legacy');
}
/** Opt-in selection by >8 lights or explicit cone properties; ordinary ≤8
 * frames retain exact prior contract. Both renderers call this before dispatch. */
export function extendedLightingRoute(frame,{diagnostics=false,previewOptics=null,guided=false,inspection=false,reflection=false,transmission=false}={}){
 if(!extendedLightingRequested(frame))return null;
 const punctual=punctualRequested(frame),fog=fogRequested(frame);
 if(punctual&&fog)fail('volumetric shafts and 9–16 lights/spot cones are separate until combined validation');
 const lights=normalizeExtendedLights(frame.lights??[]);
 if(diagnostics||previewOptics!==null||guided||inspection||reflection||transmission)fail('ordinary full-frame dry P/R only; no inspection or diagnostics');
 if(!hasDataOnly(frame,frameFields))fail('exclusive route; other transport/frame extensions unsupported');
 if(!hasDataOnly(frame.camera,cameraFields)||(frame.camera.medium!==undefined&&frame.camera.medium!=='air')||!vec(frame.camera.eye)||!vec(frame.camera.target)||Math.hypot(...Array.from(frame.camera.eye,(x,i)=>x-frame.camera.target[i]))<1e-5||!finiteF32(frame.camera.fov)||frame.camera.fov<1||frame.camera.fov>175)fail('ordinary pinhole camera required');
 const e=frame.environment??{};
 if(fog&&e.fogDensity!==0)fail('standalone volumetric shaft approximation requires fogDensity:0 (no legacy double fog)');
 if(!hasDataOnly(e,envFields)||inertEnvironment.some(k=>active(e[k]))||(e.reconstructionDetail??0)!==0)fail('ordinary legacy air only; atmosphere, vacuum, clouds, optics and experimental reconstruction are separate');
 const combined=extendedGaussianBloom(e.bloom);
 if(combined&&(!punctual||fog))fail('active Gaussian bloom and standalone volumetric shafts are separate');
 if(combined&&e.fogDensity!==0)fail('combined Gaussian bloom and extended lights require explicit fogDensity:0');
 if(!dense(frame.objects)||!frame.objects.length||!frame.objects.every(checkOpaque))fail('ordinary opaque ABI8 material only; no clearcoat, paired-Fresnel, transparency, water, leaves, planetary or unsupported material extensions');
 return lights;
}
export function extendedLightingFrameEnabled(frame){return extendedLightingRoute(frame)!==null;}
const srgb=x=>x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);
export function packExtendedLighting(frame){
 const lights=extendedLightingRoute(frame);
 if(!lights)fail('secondary uniform requested for legacy OFF frame');
 const buf=new Float32Array(EXTENDED_LIGHTING_UNIFORM_BYTES/4),u=new Uint32Array(buf.buffer);
 u[0]=lights.length;
 const vol=volumetricFogUniforms(frame.environment);
 if(vol.enabled){
  u[1]=vol.steps;u[2]=(vol.sunShafts?1:0)|(vol.localShafts?2:0);
  buf.set([vol.density,vol.anisotropy,vol.maxDistance,vol.heightFalloff],4);
  buf.set([...vol.color.map(srgb),vol.scattering],8);
 }
 for(let i=0;i<lights.length;i++){
  const l=lights[i],off=12+i*12;
  buf.set([...l.position,l.intensity],off);
  buf.set([...l.color.map(srgb),l.cosInner],off+4);
  buf.set([...l.direction,l.cosOuter],off+8);
 }
 if(!buf.every(Number.isFinite))fail('secondary uniform nonfinite');
 return buf;
}
/** Internal finite dry secondary uniform with legacy shaft lanes exactly zero. */
export function packNormalizedExtendedLights(lights){
 const buf=new Float32Array(EXTENDED_LIGHTING_UNIFORM_BYTES/4),u=new Uint32Array(buf.buffer);
 u[0]=lights.length;
 for(let i=0;i<lights.length;i++){
  const l=lights[i],off=12+i*12;
  buf.set([...l.position,l.intensity],off);
  buf.set([...l.color.map(srgb),l.cosInner],off+4);
  buf.set([...l.direction,l.cosOuter],off+8);
 }
 if(!buf.every(Number.isFinite))fail('secondary uniform nonfinite');
 return buf;
}
export function assertExtendedPackedScene(scene){
 if((scene.materialFloatStride??8)!==8||scene.materialModel!==undefined||!(scene.materials instanceof Float32Array)||scene.materials.length%8!==0)fail('packed material ABI must be exactly legacy 8 f32');
 for(let i=0;i<scene.materials.length;i+=8){
  if(!opaqueIds.has(scene.materials[i+7])||!scene.materials.subarray(i,i+8).every(Number.isFinite))fail('packed material outside ordinary opaque domain');
 }
}
