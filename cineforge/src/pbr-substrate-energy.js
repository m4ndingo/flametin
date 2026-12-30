/** C42 opt-in opaque substrate energy experiment.
 * Fixed IOR=1.5 dielectric Fresnel for both interface reflection and the
 * incoming/outgoing diffuse transit. Metallic pixels are a separate area
 * fraction of conductor GGX. No emission, albedo clamp, or tone-map fix.
 * Single scattering approximation, no internal multiple scattering.
 * Legacy and the separate C41 clearcoat route remain byte-identical.
 */
import {buildGpuScene,MATERIAL_KIND} from './gpu-scene.js';
import {resolveRectLightRoute} from './rect-light-route.js';
import {buildClearcoatScene} from './pbr-clearcoat-study.js';
export const ENERGY_SUBSTRATE_MODEL='paired-fresnel';
const kinds=new Set([undefined,'default','steel','copper','brass','orb']);
// Untagged companions retain legacy transport under the scene-wide ABI12.
// Reject their actual packed optical kind, including fallback aliases and
// fractional numeric kinds. Do not coerce malformed kind objects.
const excludedKinds=new Set([12,13,39,40,41,42,43]);
function excludedMaterial(m={}){
 const k=m?.kind??m?.materialName;
 if(k!=null&&typeof k!=='string'&&typeof k!=='number')return true;
 const code=typeof k==='number'&&k>=0&&k<=41?Math.floor(k):typeof k==='string'&&Object.hasOwn(MATERIAL_KIND,k)?MATERIAL_KIND[k]:null;
 return excludedKinds.has(code);
}
export function validateEnergySubstrate(m={}){
 const flag=m.energySubstrate;
 if(flag===undefined||flag==='legacy')return false;
 if(flag!==ENERGY_SUBSTRATE_MODEL)throw Error('Unknown experimental energySubstrate model');
 const c=typeof m.color==='string'&&/^#[\da-f]{6}$/i.test(m.color)?[1,3,5].map(i=>parseInt(m.color.slice(i,i+2),16)/255):m.color;
 const rough=m.roughness,metal=m.metallic??0;
 if(!kinds.has(m.kind)||m.materialName!==undefined||!c||c.length!==3||!Array.from(c).every(x=>Number.isFinite(x)&&x>=0&&x<=1)||
    !Number.isFinite(metal)||metal<0||metal>1||!Number.isFinite(rough)||rough<.11||rough>1||
    (m.grain??0)!==0||(m.emissive??0)!==0||(m.opacity!==undefined&&m.opacity!==1)||
    (m.transmission??0)!==0||(m.subsurface??0)!==0||(m.clearcoat??0)!==0)
   throw Error('Experimental paired-Fresnel substrate requires opaque isotropic non-emissive default/metal, roughness .11–1, RGB and metallic [0,1], grain=0, clearcoat=0');
 return true;
}
export function energySubstrateFrameEnabled(frame){
 let active=false;const objs=frame?.objects??[];
 for(const o of objs){if(o&&o.visible!==false&&o.mesh&&o.material?.energySubstrate!==undefined&&validateEnergySubstrate(o.material))active=true;}
 if(!active)return false;
 const env=frame.environment??{},cam=frame.camera??{};
 // Uniform vacuum is deliberately permitted as a controlled white furnace;
 // existing water/atmosphere/volume/inspection and coat routes are separate.
 if((cam.medium!==undefined&&cam.medium!=='air')||cam.guidedEntrancePort||cam.guidedEntrancePortCertificate||(env.fogDensity??0)!==0||
    env.volumetricFog||(env.atmosphere&&env.atmosphere.enabled!==false)||(env.caustics?.enabled!==false&&(env.caustics?.intensity??0)>0)||(frame.areaLights?.length??0)>0||(cam.aperture??0)>0||cam.shutter||'spotLight' in frame||
    objs.some(o=>o&&o.visible!==false&&o.mesh&&(excludedMaterial(o.material)||o.material?.planarReflection===true||(o.material?.opacity??1)<.999||(o.material?.clearcoat??0)>0||
      (o.material?.transmission??0)>0||(o.material?.subsurface??0)>0||(o.material?.edgeWearStrength??0)>0)))
   throw Error('Paired-Fresnel study requires dry opaque scenes; clearcoat and optics remain separate');
 return true;
}
export function buildEnergySubstrateScene(frame,options={}){
 // A strict active rectangle must be checked before any other variant scans.
 if(resolveRectLightRoute(frame))return buildGpuScene(frame,options);
 if(!energySubstrateFrameEnabled(frame))return buildClearcoatScene(frame,options);
 const scene=buildGpuScene(frame,{...options,materialExtension:(m,legacy)=>{
  const active=validateEnergySubstrate(m);
  if(excludedKinds.has(Math.floor(legacy[7])))throw Error('Paired-Fresnel study requires dry opaque scenes; clearcoat and optics remain separate');
  if(active&&(![0,4,5,6,7].includes(legacy[7])||legacy[5]!==0))throw Error('Paired-Fresnel substrate pack invariant failed');
  // z is a reserved opt-in flag; x/y remain neutral and no clearcoat lobe
  // is evaluated in this separate shader. Do not mix ABI12 variants.
  return [0,.15,active?1:0,0];
 }});
 return {...scene,materialModel:ENERGY_SUBSTRATE_MODEL};
}
export const energySubstrateFunctionsWGSL=`
// Unpolarised air-to-dielectric Fresnel, eta = 1.5. Fixed dielectric
// interface, separate Schlick conductor coverage with authored F0 color.
fn substrateFresnel(c_:f32)->f32{
 let c=clamp(c_,0.0,1.0);
 let t=sqrt(max(0.0,1.0-(1.0-c*c)/2.25));
 let rs=(c-1.5*t)/(c+1.5*t);
 let rp=(1.5*c-t)/(1.5*c+t);
 return 0.5*(rs*rs+rp*rp);
}
fn substrateDiffuse(nv:f32,nl:f32,base:vec3f,metal:f32)->vec3f{
 return base*(1.0-metal)*(1.0-substrateFresnel(nv))*(1.0-substrateFresnel(nl))/PI;
}
fn substrateSpecular(n:vec3f,v:vec3f,l:vec3f,base:vec3f,metal:f32,a:f32)->vec3f{
 let nl=dot(n,l);
 let nv=dot(n,v);
 if(nl<=0.0||nv<=0.0){return vec3f(0);}
 let h=normalize(v+l);
 let nh=max(0.0,dot(n,h));
 let vh=clamp(dot(v,h),0.0,1.0);
 let fd=vec3f(substrateFresnel(vh));
 let fm=fresnel(vh,base);
 // Linear area-coverage mixture: a pure conductor has no diffuse lobe.
 let f=mix(fd,fm,metal);
 return f*ggxD(nh,a)*smith(nv,a)*smith(nl,a)/max(1e-8,4.0*nv*nl);
}
fn energySubstrateBrdf(n:vec3f,v:vec3f,l:vec3f,base:vec3f,metal:f32,a:f32,kind:u32,brush:BrushFrame,substrateMode:f32)->vec3f{
 if(substrateMode<=0.0){return brushedMaterialBrdf(n,v,l,base,metal,a,kind,brush);}
 let nl=dot(n,l);let nv=dot(n,v);
 if(nl<=0.0||nv<=0.0){return vec3f(0);}
 return substrateDiffuse(nv,nl,base,metal)+substrateSpecular(n,v,l,base,metal,a);
}
`;
export function energySubstrateTraceWGSL(input,scene){
 if(scene.materialModel!==ENERGY_SUBSTRATE_MODEL)return input;
 if(scene.materialFloatStride!==12)throw Error('Unexpected substrate ABI');
 const once=(old,newText)=>{if(!input.includes(old)||input.indexOf(old)!==input.lastIndexOf(old))throw Error('Substrate shader anchor missing/ambiguous: '+old.slice(0,100));input=input.replace(old,newText);};
 once('struct Material { base: vec4f, props: vec4f }','struct Material { base: vec4f, props: vec4f, substrate:vec4f }');
 if(input.includes('rawMats')){
   once('return Material(rawMats[i*2u],rawMats[i*2u+1u]);','return Material(rawMats[i*3u],rawMats[i*3u+1u],rawMats[i*3u+2u]);');
   once('(arrayLength(&rawMats)/2u)','(arrayLength(&rawMats)/3u)');
 }
 once('fn leafTransmit(base:',energySubstrateFunctionsWGSL+'\nfn leafTransmit(base:');
 once('source:u32,brush:BrushFrame)->vec3f{','source:u32,brush:BrushFrame,substrate:f32)->vec3f{');
 once('s:ptr<function,u32>,brush:BrushFrame)->vec3f{','s:ptr<function,u32>,brush:BrushFrame,substrate:f32)->vec3f{');
 once('pointDirect(p.pointLights[i],q,n,gn,v,base,metal,a,kind,source,brush)','pointDirect(p.pointLights[i],q,n,gn,v,base,metal,a,kind,source,brush,substrate)');
 once('pointDirect(p.pointLights[chosen],q,n,gn,v,base,metal,a,kind,source,brush)','pointDirect(p.pointLights[chosen],q,n,gn,v,base,metal,a,kind,source,brush,substrate)');
 once('pointLights(q,n,gn,v,base,metal,a,kind,hit.index,bounce,s,brush)','pointLights(q,n,gn,v,base,metal,a,kind,hit.index,bounce,s,brush,m.substrate.z)');
 once('brushedMaterialBrdf(n,v,l,base,metal,a,kind,brush)*ni','energySubstrateBrdf(n,v,l,base,metal,a,kind,brush,substrate)*ni');
 once('brushedMaterialBrdf(n,v,l,base,metal,a,kind,brush)*nl','energySubstrateBrdf(n,v,l,base,metal,a,kind,brush,m.substrate.z)*nl');
 once('brushedMaterialBrdf(n,v,insideDir,base,metal,a,kind,brush)*insideNL','energySubstrateBrdf(n,v,insideDir,base,metal,a,kind,brush,m.substrate.z)*insideNL');
 once('brushedMaterialBrdf(n,v,next,base,metal,a,kind,brush)*ldot','energySubstrateBrdf(n,v,next,base,metal,a,kind,brush,m.substrate.z)*ldot');
 return input;
}
export const energySubstrateFunctionsGLSL=`
float substrateFresnel(float c_){
 float c=clamp(c_,0.,1.);float t=sqrt(max(0.,1.-(1.-c*c)/2.25));
 float rs=(c-1.5*t)/(c+1.5*t),rp=(1.5*c-t)/(1.5*c+t);
 return .5*(rs*rs+rp*rp);
}
float substrateSmith(float nv,float a){
 float a2=a*a;return 2.*nv/max(1e-5,nv+sqrt(a2+(1.-a2)*nv*nv));
}
vec3 substrateLayer(vec3 legacy,vec3 n,vec3 v,vec3 l,vec3 base,float metal,float a){
 if(uEnergySubstrate<=0.)return legacy;
 float nl=dot(n,l),nv=dot(n,v);
 if(nl<=0.||nv<=0.)return vec3(0.);
 vec3 h=normalize(v+l);
 float nh=clamp(dot(n,h),0.,1.),vh=clamp(dot(v,h),0.,1.);
 vec3 fd=vec3(substrateFresnel(vh)),fm=base+(1.-base)*pow(1.-vh,5.);
 float a2=a*a,den=(1.-nh*nh)+a2*nh*nh;
 vec3 spec=mix(fd,fm,metal)*a2/(3.141592653589793*den*den)*substrateSmith(nv,a)*substrateSmith(nl,a)/max(1e-8,4.*nv*nl);
 vec3 diffuse=base*(1.-metal)*(1.-substrateFresnel(nv))*(1.-substrateFresnel(nl))/3.141592653589793;
 return diffuse+spec;
}
`;
export function energySubstrateRasterSources(sources,active=false){
 if(!active)return sources;
 let src=sources.FRAGMENT;
 const once=(old,newText)=>{if(!src.includes(old)||src.indexOf(old)!==src.lastIndexOf(old))throw Error('Substrate raster anchor missing/ambiguous: '+old.slice(0,100));src=src.replace(old,newText);};
 once('uniform float uRough,uMetal,uEmissive,uGrain,uSunIntensity,uAmbient,uFogDensity,uExposure,uTransparency;','uniform float uRough,uMetal,uEmissive,uGrain,uSunIntensity,uAmbient,uFogDensity,uExposure,uTransparency;\nuniform float uEnergySubstrate;');
 once('void main(){',energySubstrateFunctionsGLSL+'\nvoid main(){');
 once('vec3 directed=(diffuse+spec)*','vec3 directed=substrateLayer(diffuse+spec,n,v,l,base,m,a)*');
 once('disk+=((1.-sf)*(1.-m)*base/PI+sd*sg*sf/max(4.*ndv*nl,.001))*nl;',
 'disk+=substrateLayer((1.-sf)*(1.-m)*base/PI+sd*sg*sf/max(4.*ndv*nl,.001),n,v,sl,base,m,a)*nl;');
 once('if(uPointParity==1)col+=(pd+ps)*incident*pnl;','if(uPointParity==1)col+=substrateLayer(pd+ps,n,v,pl,base,m,a)*incident*pnl;');
 once('else col+=(pd+ps)*incident*pnl;','else col+=substrateLayer(pd+ps,n,v,pl,base,m,a)*incident*pnl;');
 once('vec3 col=directed*((uMaterialKind==31||uMaterialKind==32)?.76:1.)+amb+reflection',
 `if(uEnergySubstrate>0.){
   // Analytic hemispheric sky, not a directional integral. For an isotropic
   // incident hemisphere integral T(l) cosine/pi = .90822204067 for eta=1.5.
   float tr=(1.-substrateFresnel(ndv))*.90822204;
   amb*=tr/(uLightingParity==1?.96:1.);
 }
 vec3 col=directed*((uMaterialKind==31||uMaterialKind==32)?.76:1.)+amb+reflection`);
 return {...sources,FRAGMENT:src};
}
