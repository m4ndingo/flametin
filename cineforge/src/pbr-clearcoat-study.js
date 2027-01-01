/** Experimental VITRA clearcoat R candidate, versioned 3x vec4 material ABI.
 * Runtime opt-in for dry static study only; not production-approved.
 * Zero coat chooses exactly the original packer + exact historical shader bytes.
 * Top coat is neutral dielectric microfacet, fixed IOR=1.5 (F0=.04).
 * Single-scatter two-interface attenuation, not a multiple-scattering layer.
 */
import {buildGpuScene} from './gpu-scene.js';
import {resolveRectLightRoute} from './rect-light-route.js';
const minR=.08,maxR=.25;
const kinds=new Set([undefined,'default','steel','copper','brass','orb']);
const dryExcluded=new Set(['water','water-surface-parity','water-clear-pool','water-clear-droplet','planetary-surface','orbital-clouds','atmosphere-shell']);
export function validateClearcoat(m={}){
  const w=m.clearcoat===undefined?0:m.clearcoat,r=m.clearcoatRoughness===undefined?.15:m.clearcoatRoughness;
  if(!Number.isFinite(w)||w<0||w>1||!Number.isFinite(r)||r<minR||r>maxR)throw Error('Study clearcoat [0,1] and clearcoatRoughness [.08,.25] must be finite');
  if(w>0){
    // Strict research domain, no claims for bright dielectric/anisotropy or
    // arbitrary material kinds. Base roughness unchanged; all fields scalar.
    const c=typeof m.color==='string'&&/^#[\da-f]{6}$/i.test(m.color)?[1,3,5].map(i=>parseInt(m.color.slice(i,i+2),16)/255):m.color;
    const metal=m.metallic??0,rough=m.roughness;
    if(!kinds.has(m.kind)||m.materialName!==undefined||!c||c.length!==3||!Array.from(c).every(x=>Number.isFinite(x)&&x>=0&&x<=.78)||
       !Number.isFinite(metal)||!(metal===0||(metal>=.95&&metal<=1))||
       !Number.isFinite(rough)||rough<.35||rough>.65||
       (m.grain??0)!==0||(m.emissive??0)!==0||(m.opacity!==undefined&&m.opacity!==1)||
       (m.transmission??0)!==0||(m.subsurface??0)!==0)
      throw Error('Experimental clearcoat domain: opaque isotropic, non-emissive default/metal, RGB <= .78 sRGB, roughness .35-.65, metallic 0 or .95-1, grain=0');
  }
  return [w,r];
}
export function clearcoatFrameEnabled(frame){
  let active=false;
  const objects=frame?.objects??[];
  for(const o of objects){
    if(!o||o.visible===false||!o.mesh)continue;
    const m=o.material;
    if(m&&(m.clearcoat!==undefined||m.clearcoatRoughness!==undefined)&&validateClearcoat(m)[0]>0)active=true;
  }
  if(!active)return false;
  const cam=frame.camera??{},env=frame.environment??{};
  if((cam.medium!==undefined&&cam.medium!=='air')||cam.guidedEntrancePort||cam.guidedEntrancePortCertificate||env.vacuum||(env.fogDensity??0)!==0||
     objects.some(o=>o&&o.visible!==false&&o.mesh&&(dryExcluded.has(o.material?.kind)||o.material?.planarReflection===true||(o.material?.opacity??1)<.999)))
    throw Error('Clearcoat study only supports dry opaque scenes with no volumetric/water/inspection optics');
  return true;
}
export function buildClearcoatScene(frame,options={}){
 // A strict active rectangle must be checked before any other variant scans.
 if(resolveRectLightRoute(frame))return buildGpuScene(frame,options);
  if(!clearcoatFrameEnabled(frame))return buildGpuScene(frame,options);
  return buildGpuScene(frame,{...options,materialExtension:(m,legacy)=>{
    const [w,r]=validateClearcoat(m);
    if(w>0&&(![0,4,5,6,7].includes(legacy[7])||legacy[5]!==0))
      throw Error('Clearcoat study pack invariant failed');
    return [w,r,0,0];
  }});
}
export const clearcoatFunctionsWGSL=`
fn coatFc(c:f32)->f32{
 return .04+.96*pow(1.0-clamp(c,0.,1.),5.0);
}
fn coatD(nh_:f32,a:f32)->f32{
 let nh=clamp(nh_,0.,1.);
 let a2=a*a;
 let d=(1.0-nh*nh)+a2*nh*nh;
 return a2/(PI*d*d);
}
fn coatAlpha(c:vec2f)->f32{return c.y*c.y;}
fn coatPick(c:vec2f)->f32{return .35*c.x;}
fn coatPdf(nh:f32,nv:f32,coat:vec2f)->f32{
 let ac=coatAlpha(coat);
 return coatD(nh,ac)*smith(nv,ac)/(4.0*nv);
}
fn layeredBrdf(n:vec3f,v:vec3f,l:vec3f,base:vec3f,metal:f32,a:f32,kind:u32,brush:BrushFrame,coat:vec2f)->vec3f{
 let under=brushedMaterialBrdf(n,v,l,base,metal,a,kind,brush);
 if(coat.x<=0.0){return under;}
 let nl=dot(n,l);
 let nv=dot(n,v);
 if(nl<=0.0||nv<=0.0){return vec3f(0);}
 let h=normalize(v+l);
 let ac=coatAlpha(coat);
 let top=coatFc(dot(v,h))*coatD(dot(n,h),ac)*smith(nv,ac)*smith(nl,ac)/max(1e-8,4.0*nv*nl);
 // A weighted covered-area mixture. Both directions cross the top dielectric
 // before/after base scattering. No emissive term and no global roughness override.
 let trans=(1.0-coatFc(nl))*(1.0-coatFc(nv));
 return under*mix(1.0,trans,coat.x)+vec3f(coat.x*top);
}
`;
const sampleOld=`  let specChance=clamp(0.18+0.68*metal,0.12,0.9);
  // Independent path dimensions avoid coupling every bounce to one R2
  // pair; VNDF reduces variance without correlated path integrals.
  let bsdfU=vec2f(rand(s),rand(s));
  var next=cosineDir(n,bsdfU);
  if(rand(s)<specChance){`;
const sampleNew=sampleOld.replace('if(rand(s)<specChance){',`let cPick=coatPick(m.layer.xy);
  let choose=rand(s);
  if(choose<cPick){next=reflect(d,ggxVisibleHalf(n,v,coatAlpha(m.layer.xy),bsdfU));}
  else if(choose<cPick+(1.0-cPick)*specChance){`);
export function clearcoatTraceWGSL(input,scene){
 if(!scene.materialFloatStride)return input;
 if(scene.materialFloatStride!==12)throw Error('Unexpected material layout');
 const once=(old,newText)=>{
   if(!input.includes(old)||input.indexOf(old)!==input.lastIndexOf(old))throw Error('clearcoat shader anchor missing/ambiguous: '+old.slice(0,100));
   input=input.replace(old,newText);
 };
 once('struct Material { base: vec4f, props: vec4f }','struct Material { base: vec4f, props: vec4f, layer:vec4f }');
 if(input.includes('rawMats')){
   once('return Material(rawMats[i*2u],rawMats[i*2u+1u]);','return Material(rawMats[i*3u],rawMats[i*3u+1u],rawMats[i*3u+2u]);');
   once('(arrayLength(&rawMats)/2u)','(arrayLength(&rawMats)/3u)');
 }
 once('fn leafTransmit(base:',clearcoatFunctionsWGSL+'\nfn leafTransmit(base:');
 once('source:u32,brush:BrushFrame)->vec3f{','source:u32,brush:BrushFrame,coat:vec2f)->vec3f{');
 once('s:ptr<function,u32>,brush:BrushFrame)->vec3f{','s:ptr<function,u32>,brush:BrushFrame,coat:vec2f)->vec3f{');
 once('pointDirect(p.pointLights[i],q,n,gn,v,base,metal,a,kind,source,brush)','pointDirect(p.pointLights[i],q,n,gn,v,base,metal,a,kind,source,brush,coat)');
 once('pointDirect(p.pointLights[chosen],q,n,gn,v,base,metal,a,kind,source,brush)','pointDirect(p.pointLights[chosen],q,n,gn,v,base,metal,a,kind,source,brush,coat)');
 once('pointLights(q,n,gn,v,base,metal,a,kind,hit.index,bounce,s,brush)','pointLights(q,n,gn,v,base,metal,a,kind,hit.index,bounce,s,brush,m.layer.xy)');
 once('brushedMaterialBrdf(n,v,l,base,metal,a,kind,brush)*ni','layeredBrdf(n,v,l,base,metal,a,kind,brush,coat)*ni');
 once('brushedMaterialBrdf(n,v,l,base,metal,a,kind,brush)*nl','layeredBrdf(n,v,l,base,metal,a,kind,brush,m.layer.xy)*nl');
 once('brushedMaterialBrdf(n,v,insideDir,base,metal,a,kind,brush)*insideNL','layeredBrdf(n,v,insideDir,base,metal,a,kind,brush,m.layer.xy)*insideNL');
 once(sampleOld,sampleNew);
 once('throughput*=brushedMaterialBrdf(n,v,next,base,metal,a,kind,brush)*ldot/max(pdf,0.0001);',
 `if(cPick>0.0){pdf=(1.0-cPick)*pdf+cPick*coatPdf(nh,nv,m.layer.xy);}
  throughput*=layeredBrdf(n,v,next,base,metal,a,kind,brush,m.layer.xy)*ldot/max(pdf,0.0001);`);
 return input;
}

/** P approximation for the same coat lobe, on the dry opaque fixture only.
 * Shared directional/disk and point evaluation; analytic sky, not a traced
 * reflection. Source/ABI unchanged when the entire frame has zero coat.
 */
export function clearcoatRasterSources(sources,active=false){
 if(!active)return sources;
 let src=sources.FRAGMENT;
 const once=(old,newText)=>{
   if(!src.includes(old)||src.indexOf(old)!==src.lastIndexOf(old))throw Error('clearcoat raster anchor missing/ambiguous: '+old.slice(0,100));
   src=src.replace(old,newText);
 };
 once('uniform float uRough,uMetal,uEmissive,uGrain,uSunIntensity,uAmbient,uFogDensity,uExposure,uTransparency;',
 'uniform float uRough,uMetal,uEmissive,uGrain,uSunIntensity,uAmbient,uFogDensity,uExposure,uTransparency;\nuniform vec2 uClearcoat;');
 const coat=`
float coatFc(float c){return .04+.96*pow(1.-clamp(c,0.,1.),5.);}
float coatSmith(float nx,float ac){
 float a2=ac*ac;
 return 2.*nx/max(.00001,nx+sqrt(a2+(1.-a2)*nx*nx));
}
vec3 coatLayer(vec3 under,vec3 n,vec3 v,vec3 l){
 if(uClearcoat.x<=0.)return under;
 float nl=dot(n,l),nv=dot(n,v);
 if(nl<=0.||nv<=0.)return vec3(0.);
 vec3 h=normalize(v+l);
 float ac=uClearcoat.y*uClearcoat.y,nh=clamp(dot(n,h),0.,1.);
 float  a2=ac*ac,den=(1.-nh*nh)+a2*nh*nh;
 float d=a2/(3.141592653589793*den*den);
 float top=coatFc(dot(v,h))*d*coatSmith(nv,ac)*coatSmith(nl,ac)/max(1e-8,4.*nv*nl);
 return under*mix(1.,(1.-coatFc(nl))*(1.-coatFc(nv)),uClearcoat.x)+vec3(top*uClearcoat.x);
}
`;
 // The only main in this isolated fragment stage.
 once('void main(){',coat+'\nvoid main(){');
 once('vec3 directed=(diffuse+spec)*','vec3 directed=coatLayer(diffuse+spec,n,v,l)*');
 once('disk+=((1.-sf)*(1.-m)*base/PI+sd*sg*sf/max(4.*ndv*nl,.001))*nl;',
 'disk+=coatLayer((1.-sf)*(1.-m)*base/PI+sd*sg*sf/max(4.*ndv*nl,.001),n,v,sl)*nl;');
 once('if(uPointParity==1)col+=(pd+ps)*incident*pnl;','if(uPointParity==1)col+=coatLayer(pd+ps,n,v,pl)*incident*pnl;');
 once('else col+=(pd+ps)*incident*pnl;','else col+=coatLayer(pd+ps,n,v,pl)*incident*pnl;');
 once('vec3 col=directed*((uMaterialKind==31||uMaterialKind==32)?.76:1.)+amb+reflection',
 `if(uClearcoat.x>0.){
  float outF=coatFc(ndv);
  // Approximate diffuse irradiance by representative cosine of .67; unlike
  // R there is no directional visibility integral nor env prefilter.
  amb*=mix(1.,(1.-outF)*(1.-coatFc(.67)),uClearcoat.x);
  float tr=(1.-outF)*(1.-outF);
  vec3 coatEnv=skyRadiance(reflect(-v,n),uClearcoat.y,sun)*outF*max(.28,uAmbient);
  reflection=reflection*mix(1.,tr,uClearcoat.x)+coatEnv*uClearcoat.x;
  rimLight*=mix(1.,tr,uClearcoat.x);
 }
 vec3 col=directed*((uMaterialKind==31||uMaterialKind==32)?.76:1.)+amb+reflection`);
 return {...sources,FRAGMENT:src};
}
