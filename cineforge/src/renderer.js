/**
 * CineForge — standalone WebGL2 forward rasterizer.
 * No external textures or dependencies. Model geometry is retained on the GPU.
 * Shadow map, sky, physically inspired direct lighting, distance fog, aerial
 * perspective and tone mapping run in independent passes. All colors in the
 * public material API are sRGB triples; calculations run in linear RGB.
 */
import {mat4Multiply, mat4TRS, mat4LookAt, mat4Perspective, mat4Ortho} from './math.js';
import {cloudUniforms} from './clouds.js';
import {toneMapUniforms} from './tone-map.js';
import {bloomUniforms} from './bloom.js';
import {vacuumUniforms} from './vacuum.js';
import {planarReflectionForFrame} from './planar-reflection.js';
import {causticUniforms} from './caustics.js';
import {waterOpticalCoefficients,waterRefractionCamera,waterShadowPlan,clearWaterCamera,waterBedApproximation} from './water-optics.js';
import {rasterAoUniforms} from './raster-ao.js';
import {clearcoatFrameEnabled,clearcoatRasterSources,validateClearcoat} from './pbr-clearcoat-study.js';
import {energySubstrateFrameEnabled,energySubstrateRasterSources,validateEnergySubstrate} from './pbr-substrate-energy.js';
import {atmosphereFrameEnabled,packAtmosphere} from './physical-atmosphere.js';
import {physicalAtmosphereRasterSources,rasterAtmosphereUniforms} from './raster-physical-atmosphere.js';
import {LEGACY_POINT_LIGHT_SLOTS,normalizeExtendedLights,volumetricFogUniforms,extendedLightingRequested,extendedLightingRoute,extendedLightingPreviewBloom} from './extended-lighting.js';
import {hasRectLightDescriptor,assertNoAuthoredRectTag} from './rect-light-route.js';
import {RECT_PREVIEW_UNAVAILABLE} from './rect-light-entry.js';
import {finiteDryPreview} from './finite-dry-route.js';
import {makeProgramsAsync,awaitProgramJob} from './webgl-program-async.js';
import {GENERIC_OPAQUE_PROFILE,assertGenericOpaqueFrame,genericOpaqueFragment} from './opaque-raster-profile-v1.js';
import {rasterBeamUniforms,rasterBeamPreviewFrame,rasterBeamUniformBindings,rasterLightBeamShaderSources} from './raster-light-beams.js';
const genericOpaqueRenderers=new WeakSet();

function assertOrdinaryRasterRectScope(frame,options){
  if(frame&&typeof frame==='object'&&'areaLights' in frame){
    try{if(hasRectLightDescriptor(frame))throw Error(RECT_PREVIEW_UNAVAILABLE);}
    catch(error){
      // Preserve the established extended punctual/shaft error family on
      // coactivation, without reading an authored environment/fog getter.
      let conflict=false;
      try{const ld=Object.getOwnPropertyDescriptor(frame,'lights');if(ld&&Object.hasOwn(ld,'value'))conflict=extendedLightingRequested({lights:ld.value});}catch{}
      const ed=Object.getOwnPropertyDescriptor(frame,'environment'),env=ed?.value,fd=env&&Object.getOwnPropertyDescriptor(env,'volumetricFog');
      if(fd&&Object.hasOwn(fd,'value')&&fd.value!==undefined&&fd.value!==null&&fd.value!==0&&fd.value!==false)conflict=true;
      if(conflict)throw new RangeError('Extended lighting / '+error.message);throw error;
    }
  }
  assertNoAuthoredRectTag(frame);
}
import {vertexColorPreviewRoute,vertexColorRasterSources,assertVertexColorPreviewDataBeforeRect} from './vertex-color-preview.js';
import {vertexColorNeedsShader} from './vertex-color-multiplier.js';
const VERTEX = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in float aGrowth;
uniform mat4 uModel,uVP,uLightVP;
out vec3 vNormal,vWorld,vLocal;
out float vGrowth;
out vec4 vShadow;
void main(){
  vec4 w=uModel*vec4(aPos,1.);
  vWorld=w.xyz; vLocal=aPos;vGrowth=aGrowth;
  vNormal=transpose(inverse(mat3(uModel)))*aNormal;
  vShadow=uLightVP*w;
  gl_Position=uVP*w;
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec3 vNormal,vWorld,vLocal;
in float vGrowth;
in vec4 vShadow;
out vec4 fragColor;
uniform vec3 uColor,uEye,uLight,uSunColor,uFogColor,uHorizon,uSkyTop,uResolution;
uniform vec4 uCloudA,uCloudB,uVacuum,uCausticParams,uCausticRegion;
uniform float uToneShadows,uToneHighlights;
uniform float uRough,uMetal,uEmissive,uGrain,uSunIntensity,uAmbient,uFogDensity,uExposure,uTransparency;
uniform int uLightingParity,uFogParity,uPointParity,uHdrOutput;
uniform sampler2D uShadow,uOpaqueScene,uPlanarScene;
uniform highp sampler2D uOpaqueDepth,uSurfaceDepth;
uniform vec3 uAORight,uAOUp;uniform float uAORadius,uAOStrength;
uniform int uReceiverOptics;uniform vec3 uReceiverAbsorption;
// 1 actual clear-pool camera, 2 mirrored virtual eye viewing underwater half.
uniform int uInspectionOptics;uniform int uCameraMedium;uniform float uCameraWaterLevel;uniform vec3 uCameraAbsorption,uCameraWaterNormal;uniform vec4 uWaterBedApprox;
uniform int uWaterShadowMode;uniform float uWaterShadowLevel;uniform sampler2D uSubmergedShadow;uniform mat4 uSubmergedShadowVP;
uniform vec3 uWaterAbsorption;uniform vec3 uCameraForward;uniform int uDepthAvailable;
uniform int uPlanarEnabled,uReflectPass;uniform float uReflectClipY,uPlanarLevel;uniform mat4 uPlanarVP;
uniform mat4 uVP,uRefractionVP,uLightVP;uniform float uRefractionScale,uWaterDepth;
uniform float uShadowTexel,uSunDiskTangent,uShadowDepthToUv;
uniform int uPCF,uWire,uShadowEnabled,uPointCount,uMaterialKind;
uniform vec3 uPointPosition[8];
uniform vec4 uPointColorIntensity[8];
const float PI=3.14159265359;
float hash(vec3 p){
  p=fract(p*0.3183099+vec3(.11,.33,.79));
  p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));
}
float noise3(vec3 p){
  vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),
                 mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),
                 mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
vec3 linearize(vec3 c){return pow(max(c,vec3(0.)),vec3(2.2));}
float toneShoulder(float x){
 float k=.85;
 if(x<=k)return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);
 float nk=k*(2.51*k+.03),dk=k*(2.43*k+.59)+.14,yk=nk/dk;
 float slope=((5.02*k+.03)*dk-nk*(4.86*k+.59))/(dk*dk);
 return 1.-(1.-yk)*pow(1.+(x-k)*slope/(.40*(1.-yk)),-.40);
}
vec3 dynamicTone(vec3 x,float shadows,float highlights){
 vec3 mapped=clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);
 if(highlights>0.){
  float peak=max(x.x,max(x.y,x.z));vec3 shaped=vec3(toneShoulder(x.x),toneShoulder(x.y),toneShoulder(x.z));
  if(peak>.85){vec3 hue=x*(toneShoulder(peak)/peak);shaped=mix(shaped,hue,.65*smoothstep(.85,2.4,peak));}
  mapped=mix(mapped,shaped,highlights);
 }
 if(shadows>0.){
  float y=dot(mapped,vec3(.2126,.7152,.0722));
  if(y>0.&&y<.22){float z=1.-y/.22,peak=max(mapped.x,max(mapped.y,mapped.z));float gain=min(1.+2.4*shadows*z*z,1./max(peak,1e-8));mapped*=gain;}
 }
 return clamp(mapped,0.,1.);
}
vec3 grade(vec3 x){
  x=max(x*uExposure,vec3(0.));
  // Filmic shoulder and gently lifted blacks, no clipping until tone map.
  if(uToneShadows>0.||uToneHighlights>0.)x=dynamicTone(x,uToneShadows,uToneHighlights);
  else x=clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);
  vec2 uv=gl_FragCoord.xy/max(uResolution.xy,vec2(1.));
  float edge=smoothstep(.22,.72,length((uv-.5)*vec2(1.,.75)));
  x*=1.-edge*.13;
  return pow(x,vec3(1./2.2));
}
// Same deterministic value field used by the worn-phase physical shader.
float phaseNoise(vec3 q){
  vec3 i=floor(q),f=fract(q),u=f*f*(3.-2.*f);float k=dot(i,vec3(1.,57.,113.));
  vec4 a=fract(sin(vec4(k,k+1.,k+57.,k+58.))*43758.5453);
  vec4 b=fract(sin(vec4(k+113.,k+114.,k+170.,k+171.))*43758.5453);
  return mix(mix(mix(a.x,a.y,u.x),mix(a.z,a.w,u.x),u.y),mix(mix(b.x,b.y,u.x),mix(b.z,b.w,u.x),u.y),u.z);
}
// Continuous spherical planetary field, orbital clouds and Rayleigh/Mie
// atmosphere shell. Identical deterministic math to the WebGPU tracer.
vec3 planetCoord(vec3 n,float phase){
  if(phase>.5){
    float lz=clamp(phase-2.,-1.,1.),lx=clamp(n.x,-1.,1.);
    float ly=sqrt(max(0.,1.-lx*lx-lz*lz));
    return normalize(vec3(lx,ly,lz));
  }
  return normalize(n);
}
float pFbm3(vec3 q){
  float a=.5,sum=0.,tot=0.;
  for(int i=0;i<3;i++){sum+=a*phaseNoise(q);tot+=a;a*=.5;q=q*2.03+vec3(1.7,3.1,2.3);}
  return sum/tot;
}
float pFbm4(vec3 q){
  float a=.5,sum=0.,tot=0.;
  for(int i=0;i<4;i++){sum+=a*phaseNoise(q);tot+=a;a*=.5;q=q*2.04+vec3(2.3,1.1,3.7);}
  return sum/tot;
}
vec2 shadowSampleOffset(vec2 uv,vec2 offset,bool snap){
  // The split-water depth target is NEAREST. Reconstruct the actual texel
  // center for slope correction, otherwise fractional offsets cause self-
  // shadow bands across flat submerged receivers.
  if(!snap)return offset;
  return (floor(clamp(uv+offset,vec2(0.),vec2(1.-uShadowTexel*.5))/uShadowTexel)+.5)*uShadowTexel-uv;
}
float shadowAt(vec3 p,vec3 n,vec3 l,sampler2D depthTex,bool snap){
  if(uShadowEnabled==0)return 1.;
  // Receiver-plane depth bias removes stepping on sloped receivers without
  // requiring an excessive constant bias, improving contact and shallow sun.
  vec3 dx=dFdx(p),dy=dFdy(p);
  float det=dx.x*dy.y-dx.y*dy.x;
  vec2 slope=vec2(0.);
  if(abs(det)>1e-10)slope=clamp(vec2(dx.z*dy.y-dx.y*dy.z,dx.x*dy.z-dx.z*dy.x)/det,vec2(-10.),vec2(10.));
  if(any(lessThanEqual(p,vec3(0.)))||any(greaterThanEqual(p,vec3(1.))))return 1.;
  float bias=.00008+uShadowTexel*(.16+.42*(1.-max(dot(n,l),0.)));
  if(uPCF==0&&uSunDiskTangent<=0.)return p.z+dot(slope,shadowSampleOffset(p.xy,vec2(0.),snap))-bias<=texture(depthTex,p.xy).r?1.:0.;
  // Approximate contact-hardening shadow for authored directional disk.
  // Stable radial samples; draft uses fewer taps. Shared visibility proxy.
  if(uSunDiskTangent>0.){
    float search=clamp(p.z*uShadowDepthToUv*uSunDiskTangent,2.*uShadowTexel,.05),blockers=0.,gap=0.;
    int blockerCount=uPCF==0?12:24,filterCount=uPCF==0?24:48;
    for(int i=0;i<24;i++){if(i>=blockerCount)break;float q=(float(i)+.5)/float(blockerCount),theta=float(i)*2.39996323;
      vec2 off=vec2(cos(theta),sin(theta))*sqrt(q)*search;float z=texture(depthTex,p.xy+off).r,g=p.z+dot(slope,shadowSampleOffset(p.xy,off,snap))-z;float wt=(1.-q)*smoothstep(bias,2.*bias,g);gap+=max(0.,g)*wt;blockers+=wt;}
    float spread=max(uShadowTexel*(uPCF==2?4.:1.5),min(.10,gap/max(blockers,1e-6)*uShadowDepthToUv*uSunDiskTangent));
    float sum=0.;for(int i=0;i<48;i++){if(i>=filterCount)break;float q=(float(i)+.5)/float(filterCount),theta=float(i)*2.39996323+1.125;
      vec2 off=vec2(cos(theta),sin(theta))*sqrt(q)*spread;float z=texture(depthTex,p.xy+off).r;sum+=p.z+dot(slope,shadowSampleOffset(p.xy,off,snap))-bias<=z?1.:0.;}
    return sum/float(filterCount);
  }
  float s=0.,count=0.;
  // Stable disk-shaped weighted PCF, no rotating per-frame jitter.
  int radius=uPCF==2?3:1;
  for(int x=-3;x<=3;x++){for(int y=-3;y<=3;y++){
    if(abs(x)>radius||abs(y)>radius)continue;
    float r=length(vec2(float(x),float(y)))/float(radius);
    if(r>1.5)continue;
    vec2 d=vec2(float(x),float(y))*uShadowTexel*(uPCF==2?1.35:1.15);
    float z=texture(depthTex,p.xy+d).r;
    float weight=exp(-r*r);
    s+=(p.z+dot(slope,shadowSampleOffset(p.xy,d,snap))-bias<=z?1.:0.)*weight;count+=weight;
  }}
  return s/max(count,.001);
}
float shadow(vec3 n,vec3 l){return shadowAt(vShadow.xyz/vShadow.w*.5+.5,n,l,uShadow,false);}
float waterShadowVisibility(vec3 n,vec3 airL,vec3 waterL){
 // Test air-path occluders from the flat interface toward the sun rather
 // than extending the straight air ray down to the receiver. Water-path
 // occluders are separately projected along the refracted direction.
 float depth=uWaterShadowLevel-vWorld.y;
 vec3 exitPoint=vWorld+waterL*(max(0.,depth)/max(.001,waterL.y));
 vec4 a=uLightVP*vec4(exitPoint,1.);
 float airVisible=shadowAt(a.xyz/a.w*.5+.5,vec3(0.,1.,0.),airL,uShadow,false);
 if(uWaterShadowMode!=2)return airVisible;
 vec4 b=uSubmergedShadowVP*vec4(vWorld,1.);
 return airVisible*shadowAt(b.xyz/b.w*.5+.5,n,waterL,uSubmergedShadow,true);
}
float cirrusHash(vec2 x){
 vec3 p3=fract(vec3(x.x,x.y,x.x)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);
}
float cirrusNoise(vec2 q){
 vec2 i=floor(q),f=fract(q),u=f*f*(3.-2.*f);
 return mix(mix(cirrusHash(i),cirrusHash(i+vec2(1,0)),u.x),mix(cirrusHash(i+vec2(0,1)),cirrusHash(i+vec2(1,1)),u.x),u.y);
}
float cirrusBand(float frequency,float footprint){return 1.-smoothstep(.35,1.5,frequency*footprint);}
float cirrusOpacity(vec3 d,vec4 cloudA,vec4 cloudB,float angular){
 float coverage=cloudA.x,scale=cloudA.y,elevation=cloudA.z;
 if(coverage<=0.||elevation<=0.||d.y<=0.)return 0.;
 float denom=max(.20,d.y+.12);vec2 xy=d.xz*(elevation*scale/denom);
 float az=cloudB.z;vec2 axis=vec2(cos(az),sin(az)),side=vec2(-axis.y,axis.x);
 vec2 q=vec2(dot(xy,axis),dot(xy,side))*vec2(.45,2.65)+cloudB.xy;
 vec2 warp=vec2(cirrusNoise(q*.63+vec2(4.7,1.3)),cirrusNoise(q*.63+vec2(-3.1,7.2)))-.5;
 q+=warp*vec2(.80,1.45);
 float fp=angular*elevation*scale*2.65/(denom*denom);
 float n=.52*cirrusNoise(q)+.26*mix(.5,cirrusNoise(q*2.03+vec2(3.1,-1.7)),cirrusBand(2.03,fp))+.15*mix(.5,cirrusNoise(q*4.07+vec2(-5.3,1.4)),cirrusBand(4.07,fp))+.07*mix(.5,cirrusNoise(q*8.15+vec2(6.7,9.1)),cirrusBand(8.15,fp));
 float streak=mix(.5,cirrusNoise(q*vec2(.48,2.15)+warp*1.1),cirrusBand(2.15,fp));
 float threshold=mix(.81,.30,coverage),mask=smoothstep(threshold-.085,threshold+.105,n);
 return clamp(mask*(.62+.38*smoothstep(.32,.65,streak))*.84*smoothstep(.005,.09,d.y)*smoothstep(0.,.15,coverage),0.,1.);
}
float stormField(vec2 q,float fp){vec2 warp=vec2(cirrusNoise(q*.67+vec2(4.7,1.3)),cirrusNoise(q*.67+vec2(-3.1,7.2)))-.5;q+=warp*1.1;return .48*cirrusNoise(q)+.29*mix(.5,cirrusNoise(q*2.03+vec2(2.7,-1.7)),cirrusBand(2.03,fp))+.16*mix(.5,cirrusNoise(q*4.07+vec2(-5.3,1.4)),cirrusBand(4.07,fp))+.07*mix(.5,cirrusNoise(q*8.15+vec2(3.2,9.1)),cirrusBand(8.15,fp));}
vec3 stormSky(vec3 d,vec3 sunDir,vec3 sunColor,vec3 top,vec3 horizon,vec4 cloudA,vec4 cloudB,float angular){float y=max(d.y,0.),a=max(dot(d,sunDir),0.);vec3 sky=mix(horizon*.30,mix(horizon,top,pow(y,.45)),smoothstep(-.2,0.,d.y));float opening=pow(a,14.)*exp(-3.5*y)*clamp(cloudB.w,0.,1.);vec3 warm=mix(horizon,vec3(.39,.30,.21),.8);sky=mix(sky,warm,opening*.85);if(d.y<=0.||cloudA.x<=0.)return sky;float denom=max(.14,y+.09),elev=abs(cloudA.z),scale=elev*cloudA.y*1.7;vec2 axis=vec2(cos(cloudB.z),sin(cloudB.z)),side=vec2(-axis.y,axis.x);vec2 q=vec2(dot(d.xz,axis),dot(d.xz,side))*scale/denom*vec2(.82,1.24)+cloudB.xy;float fp=angular*scale*1.24/(denom*denom);vec2 litDir=vec2(dot(sunDir.xz,axis),dot(sunDir.xz,side));litDir*=inversesqrt(max(dot(litDir,litDir),.05));vec2 q2=q*.57+vec2(6.7,-3.3);float f2=stormField(q2,fp*.57),f1=stormField(q,fp);float threshold=mix(.76,.30,cloudA.x)+.20*opening;float mask2=smoothstep(threshold-.12,threshold+.10,f2)*smoothstep(0.,.16,cloudA.x);float mask1=smoothstep(threshold-.065,threshold+.11,f1)*smoothstep(0.,.16,cloudA.x);float shade2=clamp(.5+(cirrusNoise(q2+litDir*.42)-cirrusNoise(q2))*.95,0.,1.);float shade1=clamp(.5+(cirrusNoise(q+litDir*.45)-cirrusNoise(q))*1.45,0.,1.);float p2=clamp((f2-threshold+.08)/.32,0.,1.);float p1=clamp((f1-threshold+.08)/.32,0.,1.);vec3 dark=mix(vec3(.024,.033,.044),top*.25,.45),light=mix(vec3(.125,.151,.184),horizon*.30,.32);vec3 c2=mix(dark,light,clamp(.68-.55*p2+.40*shade2,0.,1.));vec3 c1=mix(dark,light,clamp(.60-.65*p1+.58*shade1,0.,1.));c2=mix(c2,warm,opening*(1.-p2)*.40);c1=mix(c1,warm,opening*(1.-p1)*.52);float fade=smoothstep(.008,.10,y);vec3 clouded=mix(mix(sky,c2,mask2*.76*fade),c1,mask1*.96*fade);float haze=cloudA.w*exp(-7.*y);return mix(clouded,horizon*.72,haze*.42);}
vec3 waterSky(vec3 d,float angular){if(uVacuum.w>0.)return uVacuum.rgb*max(0.,uAmbient)*1.45;float strength=max(.08,clamp(uAmbient,.15,1.)*1.45),a=max(dot(d,normalize(uLight)),0.);if(uCloudA.z<0.)return stormSky(d,normalize(uLight),uSunColor,uSkyTop,uHorizon,uCloudA,uCloudB,angular)*strength;vec3 sky=mix(uHorizon*.30,mix(uHorizon,uSkyTop,pow(clamp(d.y,0.,1.),.45)),smoothstep(-.2,0.,d.y));if(uCloudA.z<=0.)return (sky+uSunColor*pow(a,18.)*.25)*strength;float opacity=cirrusOpacity(d,uCloudA,uCloudB,angular),haze=uCloudA.w*exp(-6.*max(0.,d.y))*smoothstep(-.1,0.,d.y);vec3 hazeTint=mix(vec3(.63,.72,.82),vec3(.93,.83,.65),pow(a,14.)*.58);vec3 cloudTint=mix(vec3(.64,.73,.86),vec3(.96,.94,.89),.43+.57*pow(a,16.));vec3 radiance=mix(mix(sky,hazeTint,haze),cloudTint,opacity);float solar=(.16*pow(a,20.)+.48*pow(a,150.)+.90*pow(a,1000.))*uCloudB.w;return (radiance+uSunColor*solar*clamp(uSunIntensity*.99,0.,8.))*strength;}
vec3 skyRadiance(vec3 direction,float rough,vec3 sun){
  if(uVacuum.w>0.)return uVacuum.rgb;
  if(uCloudA.z<0.)return stormSky(direction,normalize(uLight),uSunColor,uSkyTop,uHorizon,uCloudA,uCloudB,max(2./max(1.,uResolution.y),rough*.12));
  float up=max(direction.y,0.);
  vec3 top=linearize(uSkyTop)*1.5+.045;
  vec3 horizon=linearize(uHorizon)*1.6+.12;
  vec3 low=vec3(.11,.085,.065)+horizon*.12;
  vec3 sky=mix(horizon,top,pow(up,.45));
  sky=mix(sky,low,(1.-smoothstep(-.45,0.,direction.y)));
  // Analytic broad light lobes approximate a filtered environment map:
  // softer glossy sky reflection, horizon bounce, sun and opposite fill.
  float a=max(dot(direction,normalize(uLight)),0.);
  float key=pow(a,mix(160.,2.,rough))*mix(2.5,.28,rough);
  vec3 fill=normalize(vec3(-uLight.x,.38,-uLight.z));
  float rim=pow(max(dot(direction,fill),0.),mix(45.,2.,rough))*.7;
  if(uCloudA.z>0.&&rough<.75&&direction.y>0.){
    float opacity=cirrusOpacity(direction,uCloudA,uCloudB,max(2./max(1.,uResolution.y),rough*.018))*(1.-smoothstep(.35,.75,rough));
    vec3 cloudTint=mix(vec3(.64,.73,.86),vec3(.96,.94,.89),.43+.57*pow(a,16.));
    sky=mix(sky,cloudTint,opacity);
  }
  return sky+sun*key*.45+rim*vec3(.38,.56,.76);
}
// Analytic value/gradient identical to the new physical stone field.
vec4 rockNoiseGradient(vec3 q){
 vec3 i=floor(q),f=fract(q),u=f*f*(3.-2.*f),du=6.*f*(1.-f);float k=dot(i,vec3(1.,57.,113.));
 vec4 a=fract(sin(vec4(k,k+1.,k+57.,k+58.))*43758.5453);
 vec4 b=fract(sin(vec4(k+113.,k+114.,k+170.,k+171.))*43758.5453);
 float x0=mix(a.x,a.y,u.x),x1=mix(a.z,a.w,u.x),x2=mix(b.x,b.y,u.x),x3=mix(b.z,b.w,u.x);
 float z0=mix(x0,x1,u.y),z1=mix(x2,x3,u.y);
 float dx=mix(mix(a.y-a.x,a.w-a.z,u.y),mix(b.y-b.x,b.w-b.z,u.y),u.z)*du.x;
 float dy=mix(x1-x0,x3-x2,u.z)*du.y;
 return vec4(mix(z0,z1,u.z),dx,dy,(z1-z0)*du.z);
}
float rockBand(float f,float footprint){return 1.-smoothstep(.35,1.5,f*footprint);}
vec3 rockBump(vec3 n,vec3 gn,vec3 v,vec3 gradient){
 vec3 tang=gradient-n*dot(gradient,n);float slope=length(tang);
 vec3 perturbed=normalize(n-tang*min(1.,.65/max(slope,1e-5)));
 float correction=1.-smoothstep(.05,.40,min(dot(perturbed,gn),dot(perturbed,v)));
 return normalize(mix(perturbed,n,correction));
}
// Same continuous, faceted mineral field as the physical path (different
// projected-footprint estimate appropriate to raster derivatives).
vec4 mineralFacet(vec3 q){
 vec3 f=fract(q),i=floor(q),stride=vec3(1.,57.,113.);
 vec3 a=vec3(1.,0.,0.),b=vec3(0.,1.,0.),c=vec3(0.,0.,1.);
 if(dot(f,a)<dot(f,b)){vec3 tmp=a;a=b;b=tmp;}
 if(dot(f,b)<dot(f,c)){vec3 tmp=b;b=c;c=tmp;}
 if(dot(f,a)<dot(f,b)){vec3 tmp=a;a=b;b=tmp;}
 float k=dot(i,stride);vec4 h=fract(sin(vec4(k,k+dot(a,stride),k+dot(a+b,stride),k+171.))*43758.5453);
 vec3 slope=(h.y-h.x)*a+(h.z-h.y)*b+(h.w-h.z)*c;
 return vec4(h.x+dot(slope,f),slope);
}
vec3 mineralRotate(vec3 q){return vec3(dot(q,vec3(.8,.6,0.)),dot(q,vec3(-.36,.48,.8)),dot(q,vec3(.48,-.64,.6)));}
vec3 mineralUnrotate(vec3 q){return q.x*vec3(.8,.6,0.)+q.y*vec3(-.36,.48,.8)+q.z*vec3(.48,-.64,.6);}
// Exactly the same integer lattice/hash and metre-scale mineral profile
// as kind44 in the physical backend. Legacy materials remain untouched.
float cutStoneHash(highp ivec3 i,highp uint salt){
 highp uvec3 c=uvec3(i);
 highp uint h=(c.x*73856093u)^(c.y*19349663u)^(c.z*83492791u)^salt;
 h=(h^(h>>16u))*0x7feb352du;h=(h^(h>>15u))*0x846ca68bu;h=h^(h>>16u);
 return float(h&0xffffffu)*(1./16777215.);
}
vec4 cutStoneNoise(vec3 q,highp uint salt){
 highp ivec3 i=ivec3(floor(q));vec3 f=fract(q),u=f*f*(3.-2.*f),du=6.*f*(1.-f);
 vec4 a=vec4(cutStoneHash(i,salt),cutStoneHash(i+ivec3(1,0,0),salt),cutStoneHash(i+ivec3(0,1,0),salt),cutStoneHash(i+ivec3(1,1,0),salt));
 vec4 b=vec4(cutStoneHash(i+ivec3(0,0,1),salt),cutStoneHash(i+ivec3(1,0,1),salt),cutStoneHash(i+ivec3(0,1,1),salt),cutStoneHash(i+ivec3(1,1,1),salt));
 float x0=mix(a.x,a.y,u.x),x1=mix(a.z,a.w,u.x),x2=mix(b.x,b.y,u.x),x3=mix(b.z,b.w,u.x);
 float z0=mix(x0,x1,u.y),z1=mix(x2,x3,u.y);
 float dx=mix(mix(a.y-a.x,a.w-a.z,u.y),mix(b.y-b.x,b.w-b.z,u.y),u.z)*du.x;
 float dy=mix(x1-x0,x3-x2,u.z)*du.y;
 return vec4(mix(z0,z1,u.z),dx,dy,(z1-z0)*du.z);
}
vec4 cutStoneFacet(vec3 q,highp uint salt){
 highp ivec3 i=ivec3(floor(q));vec3 f=fract(q),a=vec3(1,0,0),b=vec3(0,1,0),c=vec3(0,0,1);
 if(dot(f,a)<dot(f,b)){vec3 tmp=a;a=b;b=tmp;}
 if(dot(f,b)<dot(f,c)){vec3 tmp=b;b=c;c=tmp;}
 if(dot(f,a)<dot(f,b)){vec3 tmp=a;a=b;b=tmp;}
 vec4 h=vec4(cutStoneHash(i,salt),cutStoneHash(i+ivec3(a),salt),cutStoneHash(i+ivec3(a+b),salt),cutStoneHash(i+ivec3(1),salt));
 vec3 slope=(h.y-h.x)*a+(h.z-h.y)*b+(h.w-h.z)*c;
 return vec4(h.x+dot(slope,f),slope);
}
float cutStoneBand(float frequency,float footprint){return 1.-smoothstep(.30,1.05,frequency*footprint);}

// Integer-hashed 3D fine craze cells, equivalent to physical glaze field.
vec3 glazeCellHash(highp ivec3 i){
 highp uvec3 v=uvec3(i);highp uint h=(v.x*73856093u)^(v.y*19349663u)^(v.z*83492791u);
 h=(h^(h>>16u))*0x7feb352du;h=(h^(h>>15u))*0x846ca68bu;h=h^(h>>16u);
 return vec3(float(h&1023u),float((h>>10u)&1023u),float((h>>20u)&1023u))*(1./1023.);
}
float glazeCellEdge(vec3 q){
 highp ivec3 cell=ivec3(floor(q));vec3 f=fract(q);float one=1e9,two=1e9;vec3 a=vec3(0.),b=vec3(0.);
 for(int z=-1;z<=1;z++){for(int y=-1;y<=1;y++){for(int x=-1;x<=1;x++){
  ivec3 off=ivec3(x,y,z);vec3 d=vec3(off)+vec3(.22)+.56*glazeCellHash(cell+off)-f;float dd=dot(d,d);
  if(dd<one){two=one;b=a;one=dd;a=d;}else if(dd<two){two=dd;b=d;}
 }}}
 return max(0.,(two-one)/(2.*max(length(b-a),.0001)));
}
float glazeLineCoverage(float d,float halfWidth,float pixelHalf){return max(0.,min(halfWidth,d+pixelHalf)-max(-halfWidth,d-pixelHalf))/(2.*pixelHalf);}
// Exact overlap of an oxide spot and circular pixel approximation.
float glazeDiskCoverage(float d,float r,float pixel){
 if(r<=0.||d>=r+pixel)return 0.;
 if(d<=abs(r-pixel))return min(1.,(r*r)/(pixel*pixel));
 float d2=d*d,r2=r*r,p2=pixel*pixel;
 float a=acos(clamp((d2+r2-p2)/(2.*d*r),-1.,1.));
 float b=acos(clamp((d2+p2-r2)/(2.*d*pixel),-1.,1.));
 float radical=max(0.,(-d+r+pixel)*(d+r-pixel)*(d-r+pixel)*(d+r+pixel));
 return clamp((r2*a+p2*b-.5*sqrt(radical))/(PI*p2),0.,1.);
}
float glazeOxideSpot(vec3 q,vec3 gn,float pixel){
 highp ivec3 cell=ivec3(floor(q));vec3 f=fract(q);float reach=.225+pixel,spot=0.;
 for(int z=-1;z<=1;z++){for(int y=-1;y<=1;y++){for(int x=-1;x<=1;x++){
  ivec3 off=ivec3(x,y,z);vec3 boxDist=max(abs(f-(vec3(off)+vec3(.5)))-vec3(.22),vec3(0.));
  if(dot(boxDist,boxDist)>reach*reach)continue;
  vec3 rnd=glazeCellHash(cell+off+ivec3(11,83,127));if(rnd.x>=.56)continue;
  float radius=.095+.130*pow(rnd.y,1.8);vec3 d=vec3(off)+vec3(.28)+.44*glazeCellHash(cell+off)-f;
  float w=dot(d,gn),rs=radius*radius-w*w;if(rs<=0.)continue;
  float lateral=sqrt(max(0.,dot(d,d)-w*w));float coverage=glazeDiskCoverage(lateral,sqrt(rs),pixel);
  spot=max(spot,coverage*(.65+.35*rnd.z));
 }}}
 return spot;
}
// Same volume-preserving ellipsoid/tangent-plane oxide model as WGSL.
float tactileOxideSpot(vec3 q,vec3 gn,float pixel){
 highp ivec3 cell=ivec3(floor(q));vec3 f=fract(q);float reach=.42+pixel,spot=0.;
 for(int z=-1;z<=1;z++){for(int y=-1;y<=1;y++){for(int x=-1;x<=1;x++){
  highp ivec3 off=ivec3(x,y,z);vec3 boxDist=max(abs(f-(vec3(off)+vec3(.5)))-vec3(.22),vec3(0.));
  if(dot(boxDist,boxDist)>reach*reach)continue;
  vec3 rnd=glazeCellHash(cell+off+ivec3(11,83,127));if(rnd.x>=.56)continue;
  float radius=.095+.130*pow(rnd.y,1.8);vec3 d=vec3(off)+vec3(.28)+.44*glazeCellHash(cell+off)-f;
  vec3 orient=glazeCellHash(cell+off+ivec3(157,27,73))*2.-1.;vec3 axis=normalize(orient+vec3(.0001,.0002,.0003));
  vec3 shape=glazeCellHash(cell+off+ivec3(181,59,103));float elong=.72+.93*shape.x,perp=sqrt(elong),axial=1./elong;
  vec3 dt=perp*d+(axial-perp)*axis*dot(axis,d);
  vec3 nt=gn/perp+(1./axial-1./perp)*axis*dot(axis,gn);
  float nScale=max(.001,length(nt)),w=dot(d,gn)/nScale;
  float resolve=1.-smoothstep(.18,.65,pixel/max(.001,radius));
  float lobe=sin(dot(d,vec3(23.,-17.,13.))+2.*PI*shape.y)*sin(dot(d,vec3(-12.,21.,19.))+2.*PI*shape.z);
  float rim=radius*(1.+.11*lobe*resolve),rs=rim*rim-w*w;if(rs<=0.)continue;
  float lateral=sqrt(max(0.,dot(dt,dt)-w*w));
  float coverage=glazeDiskCoverage(lateral,sqrt(rs),max(.001,pixel*sqrt(nScale)));
  spot=max(spot,coverage*(.65+.35*rnd.z));
 }}}
 return spot;
}
vec3 bumpNormal(vec3 n,float height){
  // Surface-gradient bump in world space; derivatives make this independent
  // of UVs and valid for arbitrary procedural geometry.
  vec3 dpdx=dFdx(vWorld),dpdy=dFdy(vWorld);
  vec3 r1=cross(dpdy,n),r2=cross(n,dpdx);
  float d=dot(dpdx,r1);
  if(abs(d)<1e-10)return n;
  vec3 grad=(dFdx(height)*r1+dFdy(height)*r2)/d;
  return normalize(n-grad);
}
// Elliptical GGX microfacet lobe, paired with the physical tracer's
// opt-in tangent from phase gradient. Analytic sky remains approximate.
float brushD(vec3 n,vec3 h,vec3 tx,vec3 ty,vec2 widths){
 vec3 local=vec3(dot(h,tx)/widths.x,dot(h,ty)/widths.y,dot(h,n));
 float den=dot(local,local);return 1./max(PI*widths.x*widths.y*den*den,1e-14);
}
float brushSmith(vec3 n,vec3 v,vec3 tx,vec3 ty,vec2 widths){
 float nv=max(0.,dot(n,v));vec2 tang=widths*vec2(dot(v,tx),dot(v,ty));
 return 2.*nv/max(1e-5,nv+sqrt(nv*nv+dot(tang,tang)));
}
// Bounded moving Voronoi approximation to concentrated transmitted sun.
vec2 causticRandom(vec2 i){return fract(sin(vec2(dot(i,vec2(127.1,311.7)),dot(i,vec2(269.5,183.3))))*43758.5453);}
float causticLine(vec2 q,float phase){
 vec2 cell=floor(q);float d1=1e9,d2=1e9;
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=cell+vec2(float(x),float(y)),r=causticRandom(g);vec2 pt=g+.5+.38*sin(6.283*r+vec2(phase*.73,phase*.61));float d=dot(pt-q,pt-q);if(d<d1){d2=d1;d1=d;}else if(d<d2)d2=d;}
 return 1.-smoothstep(.027,.14,sqrt(d2)-sqrt(d1));
}
float causticFocus(vec2 xz,float depth,float intensity,float phase,float scale){
 vec2 a=xz*scale,q=a+vec2(.39*sin(a.y*1.37+phase*.97)+.23*sin(a.x*.79-phase*.71)+.11*sin((a.x+a.y)*3.1+phase),.42*sin(a.x*1.03-phase*.84)+.20*sin(a.y*.75+phase*.63)+.12*sin((a.x-a.y)*2.7-phase));
 float l1=causticLine(q,phase),l2=causticLine(vec2(.61*q.x+.43*q.y+.46,.61*q.y-.43*q.x-.62),phase*.83+1.36);
 float m=.32+.68*smoothstep(-.62,.76,sin(.73*a.x+1.14*a.y+phase*.9)+.55*cos(a.x*1.35-a.y*.63-phase*.5));
 float ridges=l1*m+.31*l2*(1.-.45*m);
 return max(.25,1.+intensity*(ridges*2.35-.31)*exp(-max(0.,depth)*.33));
}
// A real opaque-depth buffer is captured only when clear water is present.
bool waterUV(vec2 uv){return all(greaterThan(uv,vec2(.002)))&&all(lessThan(uv,vec2(.998)));}
vec3 opaqueWorld(vec2 uv,mat4 invVP){
 float depth=texture(uOpaqueDepth,uv).r;
 vec4 q=invVP*vec4(uv*2.-1.,depth*2.-1.,1.);
 return q.xyz/max(q.w,1e-8);
}
// Cosine-weighted local horizon visibility. In each azimuth, the square
// of the maximum positive elevation sine estimates the blocked diffuse
// irradiance (integral cos(theta)*sin(theta)); sample actual opaque world
// depths at three metric radii. Flat/convex surfaces do not self-darken.
float ambientVisibility(vec3 gn){
 if(uAOStrength<=0.||uAORadius<=0.)return 1.;
 mat4 invVP=inverse(uVP);
 float blocked=0.;
 int directions=uPCF==0?6:12;
 for(int i=0;i<12;i++){
  if(i>=directions)break;
  float angle=float(i)*6.283185307/float(directions);
  vec3 axis=uAORight*cos(angle)+uAOUp*sin(angle);
  float horizon=0.;
  for(int j=0;j<3;j++){
   float extent=uAORadius*(.20+.40*float(j));
   vec4 proj=uVP*vec4(vWorld+axis*extent,1.);
   vec2 uv=proj.xy/max(1e-6,proj.w)*.5+.5;
   if(proj.w<=0.||!waterUV(uv)||texture(uOpaqueDepth,uv).r>=.99999)continue;
   vec3 q=opaqueWorld(uv,invVP),delta=q-vWorld;
   float len=length(delta);
   if(len<max(.002,uAORadius*.008)||len>uAORadius)continue;
   float elevation=max(0.,dot(gn,delta/len)-.035);
   float range=1.-smoothstep(uAORadius*.55,uAORadius,len);
   horizon=max(horizon,elevation*range);
  }
  blocked+=horizon*horizon;
 }
 return clamp(1.-uAOStrength*blocked/float(directions),.0,1.);
}
// Integrate uniform transmitted sky over Snell's window. Solid-angle
// midpoint quadrature: no manual darkening by material or object identity.
float transmittedSky(vec3 n){
 float cosLimit=sqrt(1.-1./(1.333*1.333)),sum=0.;
 for(int i=0;i<12;i++){
  float u=(float(i)+.5)/12.,cy=1.-u*(1.-cosLimit);
  float st=sqrt(max(0.,1.-cy*cy)),a=float(i)*2.39996323;
  vec3 ray=vec3(st*cos(a),cy,st*sin(a));
  sum+=max(0.,dot(n,ray));
 }
 return sum/12.*2.*(1.-cosLimit);
}
float dielectricAirFresnel(float ci){
 float eta=1./1.333,ct=sqrt(max(0.,1.-eta*eta*(1.-ci*ci)));
 float rs=(eta*ci-ct)/max(1e-8,eta*ci+ct),rp=(ci-eta*ct)/max(1e-8,ci+eta*ct);
 return clamp(.5*(rs*rs+rp*rp),0.,1.);
}
void main(){
  if((uReflectPass==1&&vWorld.y<uReflectClipY)||(uReflectPass==2&&vWorld.y>uReflectClipY))discard;
  if(uWire==1){fragColor=vec4(.22,.91,.94,1.);return;}
  vec3 geomN=normalize(vNormal);if(!gl_FrontFacing)geomN=-geomN;
  vec3 n=geomN,l=normalize(uLight),v=normalize(uEye-vWorld);
  vec3 airL=l;
  bool viewUnderwater=uCameraMedium==1||(uCameraMedium==3&&dot(-v,uCameraWaterNormal)<0.);
  float submergedDepth=0.;
  // Water-only camera depth: compare the actual surface in front of this
  // opaque receiver. A dry side of a rock or floating object is unchanged.
  if(uMaterialKind!=43&&uMaterialKind!=46){
   if(viewUnderwater){
    // Eye already in water: geometry BEFORE the actual exit (or below
    // nominal level when no exit is in the pixel) is submerged. The view
    // ray is already inside the medium; only the solar direction refracts.
    vec2 uv=gl_FragCoord.xy/max(uResolution.xy,vec2(1.));
    float wd=uReceiverOptics==1?texture(uSurfaceDepth,uv).r:1.;
    if(wd<.99999&&wd>=gl_FragCoord.z-1e-7){
      vec4 w=inverse(uVP)*vec4(uv*2.-1.,wd*2.-1.,1.);
      submergedDepth=max(.00001,w.y/max(w.w,1e-8)-vWorld.y);
    }else if(wd>=.99999&&vWorld.y<uCameraWaterLevel)submergedDepth=uCameraWaterLevel-vWorld.y;
    if(submergedDepth>0.)l=-refract(-airL,vec3(0.,1.,0.),1./1.333);
   }else if(uCameraMedium==2){
    submergedDepth=max(.00001,uCameraWaterLevel-vWorld.y);
    l=-refract(-airL,vec3(0.,1.,0.),1./1.333);
   }else if(uReceiverOptics==1){
    vec2 uv=gl_FragCoord.xy/max(uResolution.xy,vec2(1.));
    float wd=texture(uSurfaceDepth,uv).r;
    if(wd<.99999&&wd<gl_FragCoord.z-1e-7){
      vec4 w=inverse(uVP)*vec4(uv*2.-1.,wd*2.-1.,1.);
      submergedDepth=max(0.,w.y/max(w.w,1e-8)-vWorld.y);
      if(submergedDepth>0.){
        l=-refract(-airL,vec3(0.,1.,0.),1./1.333);
        v=-refract(-v,vec3(0.,1.,0.),1./1.333);
      }
    }
   }
  }
  bool submerged=submergedDepth>0.;
  vec3 h=normalize(l+v+vec3(0.,.00001,0.));
  float rough=clamp(uRough,.09,1.);
  vec3 base=linearize(clamp(uColor,0.,1.));
  float m=clamp(uMetal,0.,1.);
  float outAlpha=clamp(1.-uTransparency,0.,1.);
  vec3 planetExtra=vec3(0.);
  if(uMaterialKind==49){
    if(!gl_FrontFacing)discard;
    float mu=abs(dot(geomN,v)),sunCos=dot(geomN,l);
    float edgeFade=smoothstep(0.,.17,mu);
    float limbPeak=exp(-pow(max(0.,mu-.18)/.12,1.5))*edgeFade;
    float veil=pow(1.-mu,3.8)*smoothstep(.15,.38,mu)*.14;
    float dayMask=smoothstep(-.24,.28,sunCos);
    float twilight=exp(-pow((sunCos+.03)*5.2,2.));
    vec3 atmoCol=mix(base,vec3(.46,.82,1.),smoothstep(.06,.24,mu));
    atmoCol=mix(atmoCol,vec3(.96,.48,.24),twilight*.44);
    float alpha=clamp((limbPeak+veil)*(.06+.86*dayMask)*outAlpha,0.,.92);
    if(alpha<.002)discard;
    vec3 rad=atmoCol*(.35+1.35*limbPeak)*(.08+.92*dayMask)*max(.35,uEmissive);
    fragColor=uHdrOutput==1?vec4(max(rad*uExposure,vec3(0.)),alpha):vec4(grade(rad),alpha);
    return;
  }
  if(uMaterialKind==48){
    if(!gl_FrontFacing)discard;
    vec3 sp=planetCoord(geomN,vGrowth);float grain=clamp(uGrain,0.,1.);
    float sw=pFbm3(sp*vec3(3.2,3.2,5.8)+vec3(3.1,7.4,1.8))-.5;
    vec3 cq=sp+vec3(sw*.30,sw*.14,-sw*.24);
    float band=pFbm4(cq*vec3(4.2,4.2,9.2)+vec3(6.2,1.9,4.7));
    float detail=pFbm3(sp*19.5+vec3(2.4,8.1,5.3));
    float fine=phaseNoise(sp*42.+vec3(7.1,2.3,9.4));
    float dx=sp.x+.16,dz=sp.z+.10,vd=sqrt(dx*dx+dz*dz);
    float ang=atan(dz,dx)+4.5*exp(-vd*7.5);
    float eyeMask=smoothstep(.018,.065,vd);
    float cyclone=(.5+.5*sin(ang*3.+vd*38.))*exp(-vd*7.)*eyeMask*.20;
    float density=band*.58+detail*.28+fine*.14+cyclone;
    float cov=smoothstep(.545,.78,density)*smoothstep(.03,.22,abs(dot(geomN,v)));
    outAlpha=clamp(cov*(.48+.52*mix(.35,1.,grain))*outAlpha,0.,.94);
    if(outAlpha<.004)discard;
    float twilight=exp(-pow((dot(geomN,l)+.02)*6.,2.));
    base=mix(base*(.82+.18*smoothstep(.58,.82,density)),base*vec3(1.05,.68,.42),twilight*.42);
    rough=.92;m=0.;
  }else if(uMaterialKind==47){
    vec3 sp=planetCoord(geomN,vGrowth);float grain=clamp(uGrain,0.,1.);
    vec3 w=vec3(pFbm3(sp*3.2+vec3(1.7,9.2,3.4)),pFbm3(sp*3.2+vec3(8.3,2.8,5.1)),pFbm3(sp*3.2+vec3(4.1,6.5,1.9)))-vec3(.5);
    float macroH=pFbm4(sp*3.6+w*.76);
    float coast=pFbm3(sp*12.5+w*.42);
    float ridge=pow(1.-abs(pFbm3(sp*8.5+vec3(5.2,1.3,7.8))*2.-1.),2.5);
    float basin=-.060*exp(-((sp.x-.02)*(sp.x-.02)*10.+(sp.z+.02)*(sp.z+.02)*10.));
    float east=.082*exp(-((sp.x-.22)*(sp.x-.22)*10.+(sp.z+.06)*(sp.z+.06)*8.));
    float west=.070*exp(-((sp.x+.24)*(sp.x+.24)*11.+(sp.z-.10)*(sp.z-.10)*8.));
    float elev=macroH*.70+coast*.30-.532+ridge*.105+basin+east+west;
    float moist=pFbm3(sp*4.4+vec3(11.3,4.7,2.1));
    float lat=abs(sp.z);
    float depth=clamp(-elev*8.5,0.,1.);
    vec3 tint=mix(vec3(1.),max(vec3(.2),base*2.4),.28);
    vec3 oceanCol=mix(vec3(.024,.125,.205),mix(vec3(.009,.044,.118),vec3(.003,.014,.048),smoothstep(.20,.90,depth)),smoothstep(0.,.32,depth))*tint;
    vec3 landCol=mix(vec3(.165,.124,.076),mix(vec3(.058,.076,.042),vec3(.020,.052,.028),smoothstep(.46,.64,moist)),smoothstep(.32,.50,moist));
    landCol=mix(landCol,vec3(.092,.085,.078),smoothstep(.055,.135,elev));
    landCol=mix(landCol,vec3(.54,.60,.68),max(smoothstep(.135,.20,elev),smoothstep(.76,.90,lat+elev*.35)));
    float landMask=smoothstep(-.004,.006,elev);
    base=mix(oceanCol,landCol,landMask);
    rough=mix(.19+.08*(1.-depth),.86+.08*smoothstep(.04,.15,elev),landMask);m=0.;
    float pNdv=clamp(dot(geomN,v),0.,1.),pDay=smoothstep(-.18,.28,dot(geomN,l));
    float pHaze=pow(1.-pNdv,3.0)*(.12+.88*pDay)*mix(.35,1.,grain);
    vec3 rayleigh=mix(vec3(.12,.32,.66),vec3(.36,.68,.96),pow(1.-pNdv,1.6));
    base=mix(base,rayleigh*.46,pHaze*.58);
    float night=(1.-smoothstep(-.22,.02,dot(geomN,l)))*landMask*(1.-smoothstep(.05,.13,elev));
    float cityCluster=smoothstep(.56,.72,pFbm3(sp*12.+vec3(4.2,1.9,6.7)))*smoothstep(.62,.80,phaseNoise(sp*54.));
    planetExtra=rayleigh*pow(1.-pNdv,3.8)*pDay*.26*mix(.35,1.,grain)+vec3(1.,.72,.34)*night*cityCluster*.85;
  }else
  // Opt-in thin foliage surface, pigment/roughness/normal only. Physical
  // material remains kind 12; all other raster lighting/transport untouched.
  // Same projected metric weave as the physical path, with actual screen
  // derivatives for footprint. vGrowth is an optional constant warp angle.
  // Planed walnut: X longitudinal axis, same fields as physical surface.
  if(uMaterialKind==41){
 float grain=clamp(uGrain,0.,1.);if(grain>0.){
  float t=vGrowth;vec3 dpdx=dFdx(vWorld),dpdy=dFdy(vWorld);
  float tx=dFdx(t),ty=dFdy(t);
  vec3 face=cross(dpdx,dpdy);float faceLen=length(face);
  if(faceLen>1e-10){
   vec3 gn=face/faceLen;if(dot(gn,geomN)<0.)gn=-gn;
   vec3 r1=cross(dpdy,gn),r2=cross(gn,dpdx);float det=dot(dpdx,r1);
   if(abs(det)>1e-12){
    vec3 g=(tx*r1+ty*r2)/det;float gl=length(g);
    if(gl>1e-8){
     float pixel=max(abs(tx),abs(ty))*.159154943,b0=rockBand(1.,pixel),b1=rockBand(2.46,pixel),bl=rockBand(.137,pixel);
     float a=t+.42*sin(.17*t+1.3)+.19*sin(.071*t-3.1),b=2.39*t+.65*sin(.097*t+2.7),sa=sin(a),sb=sin(b);
     float da=1.+.0714*cos(.17*t+1.3)+.01349*cos(.071*t-3.1),db=2.39+.06305*cos(.097*t+2.7);
     float slope=grain*(.065*cos(a)*da*b0+.023*cos(b)*db*b1);
     base*=1.+grain*(.060*sa*b0+.025*sb*b1);
     rough=clamp(rough+grain*(.035*sa*b0+.022*sb*b1+.018*sin(.137*t)*bl),.11,.98);
     n=rockBump(geomN,gn,v,g*(slope/gl));
    }
   }
  }
 }
}else
  if(uMaterialKind==46){base=vec3(.0204);rough=clamp(uRough,.025,.16);m=1.;}else if((uMaterialKind==40||uMaterialKind==43)){vec3 c=clamp(uColor,0.,1.);base=mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));vec3 q=vWorld;float footprint=max(length(dFdx(q)),length(dFdy(q)));float grain=uMaterialKind==43?clamp(uGrain,0.,1.):max(.15,clamp(uGrain,0.,1.));vec2 f1=vec2(16.,7.),f2=vec2(-8.,24.);float b1=rockBand(16.,footprint),b2=rockBand(24.,footprint);vec2 g1=vec2(0.),g2=vec2(0.);if(b1>0.)g1=f1*cos(dot(q.xz,f1)+2.*phaseNoise(q*.8)+(uMaterialKind==43?vGrowth:0.))*.004*b1;if(b2>0.)g2=f2*cos(dot(q.xz,f2)+1.4*phaseNoise(q*1.3)-(uMaterialKind==43?vGrowth*.83:0.))*.0026*b2;n=rockBump(n,geomN,v,vec3(g1.x+g2.x,0.,g1.y+g2.y)*grain);rough=clamp(uRough,uMaterialKind==43?.035:.11,.16);m=1.;}else if(uMaterialKind==35||uMaterialKind==37){
    float grain=clamp(uGrain,0.,1.);
    if(grain>0.){
      vec3 q=vWorld;float footprint=max(length(dFdx(q)),length(dFdy(q)));
      vec3 driftFreq=vec3(.85,2.1,6.7);vec4 drift=rockNoiseGradient(q*driftFreq);
      float z=q.z+.009*(drift.x-.5);vec3 zg=vec3(0.,0.,1.)+.009*drift.yzw*driftFreq;
      float wb=rockBand(9.2,footprint),sb=rockBand(34.,footprint),pb=rockBand(96.,footprint);
      vec4 wide=rockNoiseGradient(vec3(q.x*.76,q.y*4.6,z*9.2)),stripe=vec4(.5,0.,0.,0.),pore=vec4(.5,0.,0.,0.);
      if(sb>0.)stripe=rockNoiseGradient(vec3(q.x*1.65,q.y*9.,z*34.)+vec3(4.1,7.2,13.8));
      if(pb>0.)pore=rockNoiseGradient(vec3(q.x*5.2,q.y*14.,z*96.)+vec3(17.2,5.1,8.4));
      float late=smoothstep(.52,.81,stripe.x),vessel=1.-smoothstep(.11,.32,pore.x);
      float factor=1.+grain*(.16*(wide.x-.5)*wb+.19*(stripe.x-.5)*sb-.28*late*sb+.11*(pore.x-.5)*pb-.12*vessel*pb);
      vec3 tint=mix(vec3(1.),vec3(.89,.80,.71),grain*late*sb*.45);
      if(uMaterialKind==37){
        float hb=rockBand(178.,footprint),hair=.5;
        if(hb>0.)hair=rockNoiseGradient(vec3(q.x*7.1,q.y*17.,z*178.)+vec3(2.8,15.2,6.6)).x;
        float vein=1.-smoothstep(.055,.19,abs(stripe.x-.52)),filament=smoothstep(.58,.86,hair);
        float pigment=.95*(wide.x-.5)*wb+.82*(stripe.x-.5)*sb-.34*(vein-.28)*sb+.64*(pore.x-.5)*pb-.22*(vessel-.17)*pb+.45*(hair-.5)*hb-.22*(filament-.18)*hb;
        factor=clamp(exp(grain*pigment),.38,1.78);
        float warm=grain*clamp(.26*vein*sb+.16*vessel*pb+.10*filament*hb,0.,1.);
        tint=mix(vec3(1.),vec3(.94,.88,.79),warm);
      }
      base=max(vec3(.0005),base*factor*tint);
      rough=clamp(rough+grain*(.035*late*sb+.020*vessel*pb-.045*(wide.x-.5)*wb),.40,.94);
      vec3 wg=vec3(wide.y*.76,wide.z*4.6,0.)+wide.w*9.2*zg;
      vec3 sg=vec3(stripe.y*1.65,stripe.z*9.,0.)+stripe.w*34.*zg;
      vec3 pg=vec3(pore.y*5.2,pore.z*14.,0.)+pore.w*96.*zg;
      vec3 grad=grain*(.00015*wg*wb+.000065*sg*sb+.000035*pg*pb);
      vec3 face=cross(dFdx(q),dFdy(q));float faceLen=length(face);vec3 gn=faceLen>1e-10?face/faceLen:geomN;if(dot(gn,geomN)<0.)gn=-gn;
      n=rockBump(geomN,gn,v,grad);
    }
  }else
  if(uMaterialKind==34||uMaterialKind==39){
    float grain=clamp(uGrain,0.,1.);
    if(grain>0.){
      vec3 q=vWorld;float angle=vGrowth;vec3 warp=vec3(cos(angle),0.,-sin(angle)),weft=vec3(sin(angle),0.,cos(angle)),yAxis=vec3(0.,1.,0.);
      float x=dot(q,warp),z=dot(q,weft),footprint=max(length(dFdx(q)),length(dFdy(q)));
      vec3 face=cross(dFdx(q),dFdy(q));float faceLen=length(face);vec3 gn=faceLen>1e-10?face/faceLen:geomN;if(dot(gn,geomN)<0.)gn=-gn;
      float facing=smoothstep(.18,.58,abs(gn.y));float cb=rockBand(6.7,footprint),ab=rockBand(74.,footprint)*facing,bb=rockBand(64.,footprint)*facing;
      vec4 coarse=rockNoiseGradient(vec3(x*6.7,q.y*2.7,z*6.7)),a=vec4(.5,0,0,0),b=vec4(.5,0,0,0);
      if(ab>0.)a=rockNoiseGradient(vec3(x*74.,q.y*2.1,z*8.)+vec3(3.1,11.4,8.2));
      if(bb>0.)b=rockNoiseGradient(vec3(x*8.,q.y*2.1,z*64.)+vec3(13.1,4.7,2.4));
      vec3 cg=coarse.y*6.7*warp+coarse.z*2.7*yAxis+coarse.w*6.7*weft;
      vec3 ag=a.y*74.*warp+a.z*2.1*yAxis+a.w*8.*weft;
      vec3 bg=b.y*8.*warp+b.z*2.1*yAxis+b.w*64.*weft;
      float fu=720.,fv=655.,wb=(1.-smoothstep(.20,.49,max(fu,fv)*footprint))*facing;
      float height=.52,interlace=0.;vec2 yarnGrad=vec2(0.);
      if(wb>0.){
        float U=2.*PI*fu*x,V=2.*PI*fv*z;
        float pu=.5+.5*cos(U),pv=.5+.5*cos(V),dpu=-PI*fu*sin(U),dpv=-PI*fv*sin(V);
        float checker=cos(.5*U)*cos(.5*V);
        vec2 cg2=vec2(-PI*fu*sin(.5*U)*cos(.5*V),-PI*fv*cos(.5*U)*sin(.5*V));
        float h0=pv*(.64+.30*checker),h1=pu*(.64-.30*checker);
        vec2 g0=vec2(0.,dpv)*(.64+.30*checker)+.30*pv*cg2;
        vec2 g1=vec2(dpu,0.)*(.64-.30*checker)-.30*pu*cg2;
        float delta=h0-h1,den=sqrt(delta*delta+.0016);
        height=.5*(h0+h1+den);interlace=delta;yarnGrad=mix(g1,g0,.5+.5*delta/den);
      }
      float factor=1.+grain*(.13*(coarse.x-.5)*cb+.19*(a.x-.5)*ab+.16*(b.x-.5)*bb+.22*(height-.52)*wb+.06*interlace*wb);
      rough=clamp(rough+grain*(.028*(a.x-.5)*ab+.025*(b.x-.5)*bb-.05*(height-.5)*wb),.40,.99);
      vec3 grad=grain*(.00032*cg*cb+.00025*ag*ab+.00022*bg*bb+.000055*(yarnGrad.x*warp+yarnGrad.y*weft)*wb);
      if(uMaterialKind==39){
        float ub=rockBand(138.,footprint)*facing,vb=rockBand(121.,footprint)*facing,uf=rockBand(242.,footprint)*facing,vf=rockBand(213.,footprint)*facing;
        vec4 slubU=vec4(.5,0.,0.,0.),slubV=vec4(.5,0.,0.,0.),fuzzU=vec4(.5,0.,0.,0.),fuzzV=vec4(.5,0.,0.,0.);
        if(ub>0.)slubU=rockNoiseGradient(vec3(x*18.,q.y*3.,z*138.)+vec3(2.7,6.1,13.3));
        if(vb>0.)slubV=rockNoiseGradient(vec3(x*121.,q.y*3.,z*15.)+vec3(13.9,8.4,1.3));
        if(uf>0.)fuzzU=rockNoiseGradient(vec3(x*48.,q.y*5.,z*242.)+vec3(8.7,4.6,3.8));
        if(vf>0.)fuzzV=rockNoiseGradient(vec3(x*213.,q.y*5.,z*42.)+vec3(6.2,12.7,9.3));
        float pigment=.28*(coarse.x-.5)*cb+.34*(a.x-.5)*ab+.32*(b.x-.5)*bb+.78*(slubU.x-.5)*ub+.70*(slubV.x-.5)*vb+.35*(fuzzU.x-.5)*uf+.35*(fuzzV.x-.5)*vf;
        factor*=clamp(exp(grain*pigment),.70,1.33);
        vec3 su=slubU.y*18.*warp+slubU.z*3.*yAxis+slubU.w*138.*weft;
        vec3 sv=slubV.y*121.*warp+slubV.z*3.*yAxis+slubV.w*15.*weft;
        vec3 fu2=fuzzU.y*48.*warp+fuzzU.z*5.*yAxis+fuzzU.w*242.*weft;
        vec3 fv2=fuzzV.y*213.*warp+fuzzV.z*5.*yAxis+fuzzV.w*42.*weft;
        grad+=grain*(.00056*su*ub+.00051*sv*vb+.00016*fu2*uf+.00016*fv2*vf);
        rough=clamp(rough+grain*(.04+.04*(slubU.x-.5)*ub+.035*(slubV.x-.5)*vb),.40,.99);
      }
      base=max(vec3(.0005),base*factor);
      n=rockBump(geomN,gn,v,grad);
    }
  }else
  if(uMaterialKind==33||uMaterialKind==36||uMaterialKind==38){
    float grain=clamp(uGrain,0.,1.);
    if(grain>0.){
      vec3 q=vWorld;float footprint=max(length(dFdx(q)),length(dFdy(q)));
      float cb=rockBand(6.4,footprint),mb=rockBand(29.,footprint),fb=rockBand(105.,footprint),kb=rockBand(96.,footprint);
      vec4 coarse=rockNoiseGradient(q*6.4),mid=vec4(.5,0,0,0),fine=vec4(.5,0,0,0);
      if(mb>0.)mid=rockNoiseGradient(q*29.+vec3(9.3,1.7,4.2));
      if(fb>0.)fine=rockNoiseGradient(q*105.+vec3(13.1,7.8,2.4));
      float thickness=smoothstep(.18,.82,.5+(coarse.x-.5)*cb+.28*(mid.x-.5)*mb);
      float pigment=1.+.22*(coarse.x-.5)*cb+.19*(mid.x-.5)*mb+.10*(fine.x-.5)*fb;
      float crackle=0.;
      if(kb>0.){
        float d=glazeCellEdge(mineralRotate(q)*96.+vec3(.32,-.21,.38)*(mid.x-.5)+vec3(5.3,12.7,2.1));
        crackle=glazeLineCoverage(d,.010,max(.001,footprint*96.*.55))*kb;
      }
      float grey=dot(base,vec3(.2126,.7152,.0722));
      vec3 glaze=mix(vec3(grey),base,1.+.12*(thickness-.5))*pigment*mix(1.09,.86,thickness);
      float clayMask=(1.-smoothstep(.18,.32,coarse.x+.18*(mid.x-.5)))*smoothstep(.72,.93,fine.x)*fb*.65;
      vec3 clay=max(vec3(.006),mix(base,vec3(grey)*vec3(1.38,1.08,.82),.78));
      base=max(vec3(.0005),mix(base,mix(glaze,clay,clayMask)*(1.-.33*crackle),grain));
      float glazeRough=clamp(rough+grain*(.10*(.5-thickness)+.035*(fine.x-.5)*fb+.14*crackle),.07,.95);
      rough=mix(glazeRough,max(.72,glazeRough),grain*clayMask);
      vec3 grad=grain*(.0012*6.4*coarse.yzw*cb+.00048*29.*mid.yzw*mb+.00016*105.*fine.yzw*fb);
      vec3 face=cross(dFdx(q),dFdy(q));float faceLen=length(face);vec3 gn=faceLen>1e-10?face/faceLen:geomN;if(dot(gn,geomN)<0.)gn=-gn;
      n=rockBump(geomN,gn,v,grad);
      if(uMaterialKind==36){
        float sb=rockBand(170.,footprint);
        if(sb>0.){
          float spot=glazeOxideSpot(mineralRotate(q)*170.+vec3(23.4,8.1,17.6),mineralRotate(gn),max(.001,footprint*170.*.55))*sb;
          float strength=spot*grain*(1.3-.3*grain);
          base=max(vec3(.0005),base*mix(vec3(1.),vec3(.16,.12,.08),strength));
          rough=clamp(rough+.13*strength,.07,.99);
        }
      }else if(uMaterialKind==38){
        float pb=rockBand(22.,footprint),mnb=rockBand(79.,footprint),fnb=rockBand(151.,footprint);
        float kiln=mix(.5,phaseNoise(q*22.+vec3(3.1,14.2,7.8)),pb),mineral=.5,micro=.5;
        if(mnb>0.)mineral=phaseNoise(q*79.+vec3(.28,-.43,.57)*(kiln-.5)+vec3(17.2,6.3,9.1));
        if(fnb>0.)micro=phaseNoise(mineralRotate(q)*151.+vec3(22.1,3.8,14.7));
        vec3 ash=mix(vec3(.87,.94,1.04),vec3(1.11,1.025,.87),smoothstep(.20,.80,kiln));
        float mottling=1.+.22*(kiln-.5)+.42*(mineral-.5)*mnb+.21*(micro-.5)*fnb;
        base*=mix(vec3(1.),mix(vec3(1.),ash,pb)*mottling,grain);
        float sb=rockBand(170.,footprint),spot=0.;
        if(sb>0.)spot=tactileOxideSpot(mineralRotate(q)*170.+vec3(23.4,8.1,17.6),mineralRotate(gn),max(.001,footprint*170.*.55))*sb;
        float strength=spot*grain*(1.3-.3*grain);
        base=max(vec3(.0005),base*mix(vec3(1.),vec3(.16,.12,.08),strength));
        rough=clamp(rough+grain*(.045*(.5-mineral)*mnb+.022*(micro-.5)*fnb)+.13*strength,.07,.99);
      }

    }
  }else
  if(uMaterialKind==30||uMaterialKind==31||uMaterialKind==32){
    vec3 q=vWorld;float grain=clamp(uGrain,0.,1.);
    float footprint=max(length(dFdx(q)),length(dFdy(q)));
    float colorNoise=rockNoiseGradient(q*5.5).x;
    float fw=rockBand(35.,footprint);vec4 fine=vec4(.5,0,0,0);
    if(fw>0.)fine=rockNoiseGradient(q*35.);
    base*=mix(.60,1.40,colorNoise)*(1.+(fine.x-.5)*grain*.65*fw);
    float grey=dot(base,vec3(.2126,.7152,.0722));
    base=max(vec3(.0005),mix(base,vec3(grey)*vec3(.83,1.08,.64),.13));
    rough=clamp(rough*.88+.14*colorNoise,.52,.9);
    vec3 face=cross(dFdx(q),dFdy(q));float faceLen=length(face);vec3 gn=faceLen>1e-10?face/faceLen:geomN;if(dot(gn,geomN)<0.)gn=-gn;
    n=rockBump(geomN,gn,v,fine.yzw*.055*grain*fw);
  }else
  if(uMaterialKind==28){
    float grain=clamp(uGrain,0.,1.);
    if(grain>0.){
      vec3 q=vWorld;float footprint=max(length(dFdx(q)),length(dFdy(q)));
      vec3 cf=vec3(2.1,2.7,2.3);vec4 coarse=rockNoiseGradient(q*cf);vec3 cg=coarse.yzw*cf;
      float cb=rockBand(2.7,footprint),mb=rockBand(19.,footprint),fb=rockBand(57.,footprint);
      vec3 mw=vec3(.49,-.28,.37),fw=vec3(-.45,.31,.52);
      vec4 mid=vec4(.5,0,0,0),fine=vec4(.5,0,0,0);
      if(mb>0.)mid=mineralFacet(mineralRotate(q)*19.+mw*(coarse.x-.5)+vec3(13.13,7.41,21.28));
      if(fb>0.)fine=mineralFacet(mineralRotate(q.zxy)*57.+fw*(coarse.x-.5)+vec3(32.71,5.63,9.17));
      vec3 mg=mineralUnrotate(mid.yzw)*19.+dot(mid.yzw,mw)*cg;
      vec3 fg=mineralUnrotate(fine.yzw).yzx*57.+dot(fine.yzw,fw)*cg;
      float pu=clamp((mid.x-.15)/.29,0.,1.),pit=1.-pu*pu*(3.-2.*pu);
      vec3 pitGrad=mg*(-6.*pu*(1.-pu)/.29);
      vec3 tint=mix(vec3(.82,.93,1.045),vec3(1.13,1.02,.86),smoothstep(.15,.83,coarse.x));
      float pigment=1.+.21*(coarse.x-.5)*cb+.62*(mid.x-.5)*mb+.40*(fine.x-.5)*fb-.23*pit*mb;
      base*=mix(vec3(1.),mix(vec3(1.),tint,cb)*pigment,grain);
      rough=clamp(rough+grain*(.13*pit*mb-.09*(mid.x-.5)*mb+.09*(fine.x-.5)*fb),.50,.99);
      vec3 grad=grain*(.008*cg*cb+.019*mg*mb+.0085*fg*fb-.003*pitGrad*mb);
      vec3 face=cross(dFdx(q),dFdy(q));float faceLen=length(face);vec3 gn=faceLen>1e-10?face/faceLen:geomN;if(dot(gn,geomN)<0.)gn=-gn;
      n=rockBump(geomN,gn,v,grad);
    }
  }else
  if(uMaterialKind==29){
    float grain=clamp(uGrain,0.,1.);
    if(grain>0.){
      vec3 q=vWorld;float footprint=max(length(dFdx(q)),length(dFdy(q)));
      vec3 cf=vec3(2.1,2.7,2.3);vec4 coarse=rockNoiseGradient(q*cf);vec3 cg=coarse.yzw*cf;
      float cb=rockBand(2.7,footprint),mb=rockBand(19.,footprint),nb=rockBand(23.,footprint),fb=rockBand(57.,footprint);
      vec3 mw=vec3(.49,-.28,.37),nw=vec3(-.37,.54,.42),fw=vec3(-.45,.31,.52);
      vec4 mid0=vec4(.5,0,0,0),mid1=vec4(.5,0,0,0),fine=vec4(.5,0,0,0);
      if(mb>0.)mid0=mineralFacet(mineralRotate(q)*19.+mw*(coarse.x-.5)+vec3(13.13,7.41,21.28));
      if(nb>0.)mid1=mineralFacet(mineralRotate(q.yzx)*23.+nw*(coarse.x-.5)+vec3(6.7,33.3,18.9));
      if(fb>0.)fine=mineralFacet(mineralRotate(q.zxy)*57.+fw*(coarse.x-.5)+vec3(32.71,5.63,9.17));
      vec3 g0=mineralUnrotate(mid0.yzw)*19.+dot(mid0.yzw,mw)*cg;
      vec3 g1=mineralUnrotate(mid1.yzw).zxy*23.+dot(mid1.yzw,nw)*cg;
      float wu=clamp((coarse.x-.20)/.60,0.,1.),blend=.22+.56*wu*wu*(3.-2.*wu);
      vec3 blendGrad=cg*(.56*6.*wu*(1.-wu)/.60);
      float m0=.5+(mid0.x-.5)*mb,m1=.5+(mid1.x-.5)*nb,midValue=mix(m0,m1,blend);
      vec3 mg=mix(g0*mb,g1*nb,blend)+(m1-m0)*blendGrad;
      vec3 fg=mineralUnrotate(fine.yzw).yzx*57.+dot(fine.yzw,fw)*cg;
      float pu=clamp((midValue-.15)/.29,0.,1.),pit=1.-pu*pu*(3.-2.*pu);
      vec3 pitGrad=mg*(-6.*pu*(1.-pu)/.29);
      vec3 tint=mix(vec3(.78,.93,1.08),vec3(1.15,1.025,.84),smoothstep(.15,.83,coarse.x+.22*(midValue-.5)));
      float pigment=1.+.21*(coarse.x-.5)*cb+.79*(midValue-.5)+.40*(fine.x-.5)*fb-.23*pit;
      base*=mix(vec3(1.),mix(vec3(1.),tint,cb)*pigment,grain);
      rough=clamp(rough+grain*(.13*pit-.09*(midValue-.5)+.09*(fine.x-.5)*fb),.50,.99);
      vec3 grad=grain*(.008*cg*cb+.021*mg+.0085*fg*fb-.003*pitGrad);
      vec3 face=cross(dFdx(q),dFdy(q));float faceLen=length(face);vec3 gn=faceLen>1e-10?face/faceLen:geomN;if(dot(gn,geomN)<0.)gn=-gn;
      n=rockBump(geomN,gn,v,grad);
    }
  }else
  if(uMaterialKind==50){
    float grain=clamp(uGrain,0.,1.);
    if(grain>0.){
      vec3 q=vWorld;float footprint=max(length(dFdx(q)),length(dFdy(q)));
      vec3 cf=vec3(43.,51.,47.);vec4 coarse=cutStoneNoise(q*cf+vec3(3.21,11.67,7.89),0x6a09e667u);vec3 cg=coarse.yzw*cf;
      float cb=cutStoneBand(51.,footprint),mb=cutStoneBand(190.,footprint),gb=cutStoneBand(365.,footprint),pb=cutStoneBand(680.,footprint),fb=cutStoneBand(1280.,footprint);
      vec3 mw=vec3(.37,-.29,.34),gw=vec3(-.51,.27,.39),pw=vec3(.22,.31,-.27),fw=vec3(-.27,.41,.16);
      vec4 mid=vec4(.5,0,0,0),grit=vec4(.5,0,0,0),pore=vec4(.5,0,0,0),fine=vec4(.5,0,0,0);
      if(mb>0.)mid=cutStoneFacet(mineralRotate(q)*190.+mw*(coarse.x-.5)+vec3(13.13,7.41,21.28),0xbb67ae85u);
      if(gb>0.)grit=cutStoneNoise(mineralRotate(q.zxy)*365.+gw*(coarse.x-.5)+vec3(6.7,33.3,18.9),0x3c6ef372u);
      vec3 mg=mineralUnrotate(mid.yzw)*190.+dot(mid.yzw,mw)*cg;
      vec3 gg=mineralUnrotate(grit.yzw).yzx*365.+dot(grit.yzw,gw)*cg;
      if(pb>0.)pore=cutStoneNoise(mineralRotate(q.yzx)*680.+pw*(grit.x-.5)+vec3(1.7,24.3,9.1),0xa54ff53au);
      if(fb>0.)fine=cutStoneFacet(mineralRotate(q.zxy)*1280.+fw*(mid.x-.5)+vec3(32.71,5.63,9.17),0x510e527fu);
      vec3 pg=mineralUnrotate(pore.yzw).zxy*680.+dot(pore.yzw,pw)*gg;
      vec3 fg=mineralUnrotate(fine.yzw).yzx*1280.+dot(fine.yzw,fw)*mg;
      float pu=clamp((pore.x-.16)/.27,0.,1.),pit=1.-pu*pu*(3.-2.*pu);
      vec3 pitGrad=pg*(-6.*pu*(1.-pu)/.27);
      float pale=smoothstep(.64,.89,grit.x);
      vec3 tint=mix(vec3(.91,.97,1.04),vec3(1.09,1.025,.90),smoothstep(.2,.8,coarse.x+.22*(mid.x-.5)));
      float factor=clamp(1.+.20*(coarse.x-.5)*cb+.55*(mid.x-.5)*mb+.48*(grit.x-.5)*gb-.43*(pit-.10)*pb+.31*(pale-.10)*gb+.25*(fine.x-.5)*fb,.55,1.62);
      float lum=dot(base,vec3(.2126,.7152,.0722));
      vec3 mineral=mix(base,vec3(lum)*vec3(1.05,1.01,.92),.40*pale*gb*grain);
      base=max(vec3(.002),mineral*mix(vec3(1.),mix(vec3(1.),tint,cb)*factor,grain));
      rough=clamp(rough+grain*(.10*(pit-.10)*pb+.06*(.5-mid.x)*mb-.045*(pale-.10)*gb+.035*(fine.x-.5)*fb),.50,.99);
      vec3 grad=grain*(.00036*cg*cb+.00028*mg*mb+.00013*gg*gb-.00012*pitGrad*pb+.000055*fg*fb);
      vec3 face=cross(dFdx(q),dFdy(q));float faceLen=length(face);vec3 gn=faceLen>1e-10?face/faceLen:geomN;if(dot(gn,geomN)<0.)gn=-gn;
      n=rockBump(geomN,gn,v,grad);
    }
  }else
  if(uMaterialKind==26||uMaterialKind==27){
    bool fineProfile=uMaterialKind==27;
    float grain=clamp(uGrain,0.,1.);
    if(grain>0.){
      vec3 q=vWorld;float footprint=max(length(dFdx(q)),length(dFdy(q)));
      vec3 cf=vec3(1.05,1.6,1.15);vec4 coarse=rockNoiseGradient(q*cf);vec3 cg=coarse.yzw*cf;
      float cb=rockBand(1.6,footprint);vec3 sf=vec3(1.1,6.3,1.35),sw=vec3(.09,.82,.14);
      float sb=rockBand(6.3,footprint);vec4 strata=vec4(.5,0,0,0);
      if(sb>0.)strata=rockNoiseGradient(q*sf+sw*(coarse.x-.5));
      vec3 sg=strata.yzw*sf+dot(strata.yzw,sw)*cg;
      float layerU=clamp((strata.x-.27)/.52,0.,1.),slab=layerU*layerU*(3.-2.*layerU);
      vec3 layerGrad=sg*(6.*layerU*(1.-layerU)/.52);
      vec3 ff=vec3(3.4,6.7,3.8),fw=vec3(.37,.22,-.18);float fb=rockBand(6.7,footprint);
      float crack=0.;vec3 crackGrad=vec3(0.);
      if(fb>0.){
        vec4 fracture=rockNoiseGradient(q*ff+fw*(coarse.x-.5));vec3 fg=fracture.yzw*ff+dot(fracture.yzw,fw)*cg;
        float away=abs(fracture.x-.50),e=clamp((away-.021)/.068,0.,1.),groove=1.-e*e*(3.-2.*e);
        vec3 grooveGrad=fg*(-6.*e*(1.-e)/.068)*(fracture.x>=.50?1.:-1.);
        float gu=clamp((coarse.x+.22*(strata.x-.5)-.30)/.44,0.,1.),gate=gu*gu*(3.-2.*gu);
        vec3 gateGrad=(cg+.22*sg)*(6.*gu*(1.-gu)/.44);
        float resolved=fb*(1.-smoothstep(.04,.19,footprint*length(fg)));
        crack=groove*gate*resolved;crackGrad=(grooveGrad*gate+groove*gateGrad)*resolved;
      }
      float gb=rockBand(19.,footprint),pb=rockBand(52.,footprint);
      vec4 grit=vec4(.5,0,0,0),fine=vec4(.5,0,0,0);
      if(gb>0.)grit=rockNoiseGradient(q*19.+coarse.x*.36);
      if(pb>0.)fine=rockNoiseGradient(q*52.);
      vec3 gg=grit.yzw*19.+dot(grit.yzw,vec3(.36))*cg;
      float pu=clamp((grit.x-.12)/.28,0.,1.),pit=1.-pu*pu*(3.-2.*pu);
      vec3 pitGrad=gg*(-6.*pu*(1.-pu)/.28);
      vec3 mineral=mix(vec3(1.10,1.055,.94),vec3(.91,.975,1.06),smoothstep(.20,.81,coarse.x));
      float factor=1.+(fineProfile?.14:.30)*(coarse.x-.5)*cb+(fineProfile?.10:.24)*(slab-.5)*sb+(fineProfile?.42:.27)*(grit.x-.5)*gb-.15*pit*gb+(fineProfile?.24:.13)*(fine.x-.5)*pb;
      base*=mix(vec3(1.),mix(vec3(1.),mineral,cb)*factor*(1.-(fineProfile?.16:.46)*crack),grain);
      rough=clamp(rough+grain*(.15*crack+.075*pit*gb-.09*slab*sb+.055*(coarse.x-.5)*cb),.50,.99);
      vec3 grad=grain*((fineProfile?.012:.034)*cg*cb+(fineProfile?.009:.028)*layerGrad*sb+(fineProfile?.0085:.0034)*gg*gb-(fineProfile?.0060:.0032)*pitGrad*gb+(fineProfile?.0032:.0013)*52.*fine.yzw*pb-(fineProfile?.0035:.0085)*crackGrad);
      vec3 face=cross(dFdx(q),dFdy(q));float faceLen=length(face);vec3 gn=faceLen>1e-10?face/faceLen:geomN;if(dot(gn,geomN)<0.)gn=-gn;
      n=rockBump(geomN,gn,v,grad);
    }
  }else
  if(uMaterialKind==24||uMaterialKind==25){
    float grain=clamp(uGrain,0.,1.);
    if(grain>0.){
      vec3 q=vWorld;float footprint=max(length(dFdx(q)),length(dFdy(q)));
      float cb=1.-smoothstep(.35,1.5,footprint*2.6),sb=1.-smoothstep(.35,1.5,footprint*6.1);
      float ab=1.-smoothstep(.35,1.5,footprint*18.),pb=1.-smoothstep(.35,1.5,footprint*55.);
      float coarse=phaseNoise(q*2.6);
      float strata=sb>0.?phaseNoise(q*vec3(1.3,6.1,1.3)+vec3(.28,.45,.28)*coarse):.5;
      float aggregate=ab>0.?phaseNoise(q*18.+coarse*.42):.5;
      float pores=pb>0.?phaseNoise(q*55.):.5;
      vec3 mineralTint=mix(vec3(1.10,1.045,.92),vec3(.91,1.015,1.065),smoothstep(.24,.76,coarse));
      float dryFactor=(.91+.32*coarse)*(1.+.28*(strata-.5)*sb+.25*(aggregate-.5)*ab-.10*(1.-smoothstep(.14,.40,pores))*pb);
      base*=mix(vec3(1.),mix(vec3(1.),mineralTint,cb)*mix(1.,dryFactor,cb),grain);
      float vertical=1.-smoothstep(.30,.78,abs(geomN.y));
      float catchment=phaseNoise(q*vec3(.82,.43,.82));
      float channel=phaseNoise(q*vec3(3.6,.31,3.6)+vec3(.53,.19,-.36)*catchment);
      bool rain=uMaterialKind==25;
      float stainPatch=smoothstep(rain?.26:.36,rain?.65:.72,catchment),track=smoothstep(rain?.46:.53,rain?.66:.80,channel),wb=1.-smoothstep(.35,1.5,footprint*3.6);
      float damp=grain*vertical*stainPatch*(rain?(.12+.88*track):(.19+.81*track))*wb;
      float deposit=grain*vertical*stainPatch*(1.-smoothstep(.022,.11,abs(channel-.53)))*.20*wb;
      base*=mix(vec3(1.),vec3(1.28,1.24,1.16),deposit);
      base*=mix(vec3(1.),rain?vec3(.27,.30,.28):vec3(.40,.52,.39),damp);
      rough=clamp(rough+grain*(.08*(strata-.5)*sb+.12*(aggregate-.5)*ab)+.05*deposit-.27*damp,.34,1.);
      n=bumpNormal(geomN,grain*(.017*coarse*cb+.010*strata*sb+.0028*aggregate*ab+.00072*pores*pb));
    }
  }else
  if(uMaterialKind==22||uMaterialKind==23){
    float grain=clamp(uGrain,0.,1.);vec3 q=vWorld;
    float footprint=max(length(dFdx(q)),length(dFdy(q)));
    float aa=max(abs(dFdx(vGrowth)),abs(dFdy(vGrowth)));
    float broad=phaseNoise(q*4.3),medium=phaseNoise(q*16.1),fine=phaseNoise(q*51.7);
    float mb=1.-smoothstep(.35,1.5,footprint*16.1),fb=1.-smoothstep(.35,1.5,footprint*51.7);
    float dm=(medium-.5)*mb,df=(fine-.5)*fb;
    float phase=vGrowth+grain*(1.*(broad-.5)+.65*dm+.20*df);
    float edge=max(.065,min(.72,aa*.52)),threshold=.36+grain*(.52*(broad-.5)+.15*dm);
    float pigment=smoothstep(threshold-edge,threshold+edge,sin(phase));
    pigment=mix(.38,pigment,1.-smoothstep(.8,2.4,aa));
    float a=vGrowth*2.85+1.6*medium+1.2*broad,b=vGrowth*5.7+1.1*medium;
    float ra=clamp((sin(a)-.15)/.78,0.,1.),rb=clamp((sin(b)-.20)/.73,0.,1.);
    float ab=1.-smoothstep(.35,1.5,aa*2.85),bb=1.-smoothstep(.35,1.5,aa*5.7);
    float ridgeA=ra*ra*(3.-2.*ra)*ab,ridgeB=rb*rb*(3.-2.*rb)*bb;
    float wear=smoothstep(.37,.69,broad+.37*dm),spots=smoothstep(.06,.25,dm+.30*df)*(.35+.65*wear);
    float exposed=grain*clamp(.22*wear+.48*wear*ridgeA+.20*wear*ridgeB+.24*spots,0.,.78);
    pigment*=1.-exposed;if(uMaterialKind==23)pigment=0.;
    vec3 cream=base*(.86+.22*broad)*vec3(.99,1.015,1.055);
    vec3 amber=cream*vec3(.36,.135,.060)*(.73+.48*medium+.18*df);
    base=mix(cream,amber,pigment)*(1.+grain*(.10*(ridgeA-.25*ab)+.06*(ridgeB-.24*bb)+.13*dm+.10*df));
    float nacre=.5+.5*sin(vGrowth*.72+2.2*broad);
    base*=mix(vec3(.95,1.,1.04),vec3(1.045,1.,.94),nacre*(1.-pigment)+.5*pigment);
    rough=clamp(rough+grain*(.13*pigment+.22*exposed+.12*dm+.06*ridgeA-.025),.23,.68);
    n=bumpNormal(geomN,grain*(.00072*ridgeA+.00030*ridgeB+.00085*medium*mb+.00030*fine*fb));
  }else
  if(uMaterialKind==20||uMaterialKind==21){
    // Same continuous growth-pigment coordinate as physical tracer.
    float grain=clamp(uGrain,0.,1.);vec3 q=vWorld;
    float footprint=max(length(dFdx(q)),length(dFdy(q)));
    float phaseAA=max(abs(dFdx(vGrowth)),abs(dFdy(vGrowth)));
    float broad=noise3(q*4.3),medium=noise3(q*16.1),fine=noise3(q*51.7);
    float mb=1.-smoothstep(.35,1.5,footprint*16.1),fb=1.-smoothstep(.35,1.5,footprint*51.7);
    float phase=vGrowth+.65*(broad-.5)+.30*(medium-.5)*mb+.12*(fine-.5)*fb;
    float edge=max(.065,min(.72,phaseAA*.52)),threshold=.36+.30*(broad-.5);
    float pigment=smoothstep(threshold-edge,threshold+edge,sin(phase));
    pigment=mix(.38,pigment,1.-smoothstep(.8,2.4,phaseAA));
    if(uMaterialKind==21)pigment=0.;
    vec3 cream=base*(.82+.25*broad);
    vec3 amber=cream*vec3(.36,.135,.060)*(.72+.49*medium);
    float ridgeBand=1.-smoothstep(.35,1.5,phaseAA*5.2);
    float ring=sin(vGrowth*5.2+.52*medium)*ridgeBand;
    base=mix(cream,amber,pigment)*(1.+grain*(.11*ring+.16*(medium-.5)*mb+.12*(fine-.5)*fb));
    float nacre=.5+.5*sin(vGrowth*.72+2.2*broad);
    base*=mix(vec3(.94,1.01,1.05),vec3(1.05,1.,.92),nacre*(1.-pigment)+.5*pigment);
    rough=clamp(rough+grain*(.17*pigment+.15*(medium-.5)*mb+.055*ring),.25,.65);
    n=bumpNormal(geomN,grain*(.00055*ring+.0011*medium*mb+.00038*fine*fb));
  }else if(uMaterialKind==42&&uGrain>0.){
    // Match the physical brush surface without the legacy raster-only large
    // world bump, which otherwise breaks clean directional highlights.
    vec3 c=clamp(uColor,0.,1.);base=mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));
    rough=clamp(uRough,.11,1.);
    if(uGrain>=.01){vec3 q=vWorld;float detail=phaseNoise(q*.55)*.55+phaseNoise(q*3.1)*.30+phaseNoise(q*16.)*.15;
     if(m<.2&&uRough>.65){float strata=.5+.5*sin(q.y*13.+phaseNoise(q*1.6)*7.+phaseNoise(q*.3)*10.);detail=mix(detail,strata,.48);}
     base=max(vec3(.003),base*(1.+uGrain*(detail-.5)*.7));}
  }else
  if(uMaterialKind==18){
    // Glacial ice: opaque spectral depth proxy, not refracted/volumetric ice.
    // Warped strata and pockets modulate both the diffuse proxy and normals;
    // frost is sparse instead of whitening every wall.
    float grain=clamp(uGrain,0.,1.);vec3 q=vWorld;
    float footprint=max(length(dFdx(q)),length(dFdy(q)));
    float warp=noise3(q*vec3(.72,1.15,.72)),pocket=noise3(q*1.25+warp*1.7);
    float phase=q.y*7.2+q.z*.49+warp*5.2;
    float layer=.5+.5*sin(phase),layerBand=1.-smoothstep(.20,.75,footprint*7.2);
    float fracture=noise3(q*vec3(15.,6.,15.)+warp*2.7);
    float fractureBand=1.-smoothstep(.20,.75,footprint*15.);
    float crack=(1.-smoothstep(.018,.082,abs(fracture-.51)))*fractureBand;
    float fine=noise3(q*32.),fineBand=1.-smoothstep(.20,.75,footprint*32.);
    float bubbles=smoothstep(.69,.88,fine)*fineBand;
    float density=mix(.25,1.8,smoothstep(.16,.85,pocket))*(.82+.42*layer*layerBand);
    vec3 clearIce=base*exp(-vec3(1.58,.53,.17)*density)*(.42+.70*warp)*mix(.72,1.10,smoothstep(.15,.83,pocket));
    float frost=clamp(.035+.10*crack+.28*smoothstep(.72,.96,layer)*layerBand*smoothstep(.40,.81,pocket)+.22*bubbles,0.,.78);
    vec3 whiteIce=mix(base,vec3(.45,.64,.78),.54);
    base=mix(base,mix(clearIce,whiteIce,frost),grain);
    rough=clamp(rough*(1.-.27*grain)+grain*(.47*frost+.07*pocket),.08,.82);
    float relief=grain*(.032*layer*layerBand+.022*warp+.004*crack+.004*fine*fineBand);
    n=bumpNormal(geomN,relief);
  }else if(uMaterialKind==19){
    float grain=clamp(uGrain,0.,1.);vec3 q=vWorld;
    float footprint=max(length(dFdx(q)),length(dFdy(q)));
    float drift=noise3(q*2.5),granule=noise3(q*20.),fine=noise3(q*48.);
    float gb=1.-smoothstep(.2,.75,footprint*20.),fb=1.-smoothstep(.2,.75,footprint*48.);
    base*=mix(1.,.84+.24*drift+.28*(granule-.5)*gb+.15*(fine-.5)*fb,grain);
    base=mix(base,base*vec3(.92,.97,1.05),grain*.35);
    rough=clamp(rough+.12*grain*(1.-drift),.65,1.);
    n=bumpNormal(geomN,grain*(.018*drift+.006*granule*gb+.002*fine*fb));
  }else if(uGrain>0.&&uMaterialKind!=47&&uMaterialKind!=48){
    vec3 wp=vWorld*.8;
    float broad=noise3(wp*1.6),ridge=noise3(vec3(wp.x*.5,wp.y*6.,wp.z*.5)+broad*.45);
    float micro=noise3(wp*17.),fine=uPCF==2?noise3(wp*47.):micro;
    float strata=sin(wp.y*13.+broad*4.+ridge*2.)*.5+.5;
    float pattern=mix(.7*broad+.3*ridge,.6*ridge+.4*strata,(1.-m)*.45);
    float detail=pattern*.5+micro*.36+fine*.14;
    base*=mix(1.,.48+detail*1.05,clamp(uGrain,0.,1.));
    rough=clamp(rough+(micro-.5)*uGrain*.28,.08,1.);
    if(uPCF>0)n=bumpNormal(geomN,uGrain*(1.-m*.4)*(.075*pattern+.012*micro+.003*fine));
  }
  float ndl=max(dot(n,l),0.),ndv=max(dot(n,v),.001),ndh=max(dot(n,h),.001),hdv=max(dot(h,v),0.);
  vec3 f0=uMaterialKind==18?vec3(.018):mix(vec3(.04),base,m);
  if((uMaterialKind==40||uMaterialKind==43||uMaterialKind==46))f0=vec3(.0204);
  vec3 fres=f0+(1.-f0)*pow(1.-hdv,5.);
  float a=rough*rough,a2=a*a,d0=ndh*ndh*(a2-1.)+1.;
  float D=a2/(PI*max(d0*d0,(uMaterialKind==40||uMaterialKind==43||uMaterialKind==46)?1e-12:.0001));
  float k=pow(rough+1.,2.)*.125;
  float G=(ndv/(ndv*(1.-k)+k))*(ndl/(ndl*(1.-k)+k));
  if(uLightingParity==1) G=(2.*ndv/max(.00001,ndv+sqrt(a2+(1.-a2)*ndv*ndv)))*(2.*ndl/max(.00001,ndl+sqrt(a2+(1.-a2)*ndl*ndl)));
  vec3 brushTX=vec3(0.),brushTY=vec3(0.);vec2 brushWidths=vec2(a);bool brushed=false;
  if(uMaterialKind==42&&uGrain>0.){
   vec3 dpdx=dFdx(vWorld),dpdy=dFdy(vWorld),face=cross(dpdx,dpdy);
   float fl=length(face);if(fl>1e-10){vec3 fn=face/fl;vec3 r1=cross(dpdy,fn),r2=cross(fn,dpdx);float det=dot(dpdx,r1);
    if(abs(det)>1e-12){vec3 g=(dFdx(vGrowth)*r1+dFdy(vGrowth)*r2)/det;g-=n*dot(g,n);float gl=length(g);
     if(gl>1e-7){brushTX=g/gl;brushTY=cross(n,brushTX);float aspect=sqrt(1.-min(.86,uGrain*2.7));brushWidths=clamp(vec2(a/aspect,a*aspect),vec2(.0121),vec2(1.));brushed=true;}
    }
   }
  }
  if(brushed){D=brushD(n,h,brushTX,brushTY,brushWidths);G=brushSmith(n,v,brushTX,brushTY,brushWidths)*brushSmith(n,l,brushTX,brushTY,brushWidths);}
  vec3 spec=D*G*fres/max(4.*ndv*ndl,.001);
  vec3 diffuse=(1.-fres)*(1.-m)*base/PI;
  vec3 sun=linearize(uSunColor)*uSunIntensity;
  float lit=shadow(geomN,airL);
  if(submerged&&uWaterShadowMode>0&&vWorld.y<uWaterShadowLevel&&airL.y>.05)lit=waterShadowVisibility(geomN,airL,l);
  if(uLightingParity==1&&uSunDiskTangent<=0.&&dot(geomN,l)<=0.)lit=0.;
  // Directional sky/ground bounce, deliberately nonzero neutral fill for
  // dark palettes. Environment shading is analytic, not image-based GI.
  float hemi=clamp(n.y*.5+.5,0.,1.);
  vec3 sky=mix(linearize(uHorizon)*.55+.10,linearize(uSkyTop)*.70+.22,hemi);
  vec3 fillDir=normalize(vec3(-l.x,.45,-l.z));
  vec3 bounce=vec3(.21,.17,.13)*max(-n.y,0.);
  vec3 sideFill=vec3(.23,.30,.40)*(.1+.65*max(dot(n,fillDir),0.));
  vec3 amb=base*(1.-m*.72)*(sky+bounce+sideFill)*uAmbient*1.9;
  // Match physical tracer radiometric convention; approximate hemispheric sky, not GI.
  if(uLightingParity==1){vec3 envAvg=mix(uHorizon*.30,mix(uHorizon,uSkyTop,.65),hemi);amb=base*(1.-m)*.96*envAvg*clamp(uAmbient,.15,1.)*1.45;}
  vec3 env=skyRadiance(reflect(-v,n),rough,sun);
  vec3 envF=f0+(max(vec3(1.-rough),f0)-f0)*pow(1.-ndv,5.);
  vec3 reflection=env*envF*(.22+.95*m)*(1.-rough*.62)*max(.28,uAmbient);
  float rimLight=pow(1.-ndv,2.4)*max(dot(n,fillDir),0.)*(.06+.13*m);
  if(uVacuum.w>0.){amb=base*(1.-m)*.96*uVacuum.rgb*clamp(uAmbient,0.,1.)*1.45;reflection=env*envF*(.22+.95*m)*(1.-rough*.62)*clamp(uAmbient,0.,1.)*1.45;rimLight=0.;}
  // Analytic sky fill is deliberately reduced for ice cave surfaces. The
  // raster pass has no indirect visibility, transmission or local shadows;
  // treating the enclosing ice as exposed sky washed out its depth.
  if(uMaterialKind==18){amb*=.18;reflection*=mix(.28,.65,smoothstep(.35,.8,n.y));rimLight*=.22;}
  else if(uMaterialKind==19){amb*=.62;reflection*=.55;rimLight*=.40;}
  if((uMaterialKind==40||uMaterialKind==43)){float F=.0204+.9796*pow(1.-clamp(dot(v,n),0.,1.),5.);vec3 rd=reflect(-v,n);if(dot(rd,geomN)<=0.)rd=reflect(-v,geomN);float fp=max(2./max(1.,uResolution.y),max(length(dFdx(rd)),length(dFdy(rd))));amb=sqrt(base)*.10*(1.-F);reflection=waterSky(rd,fp)*F;rimLight=0.;}
  // The authored disk uses distributed light directions, instead of a
  // punctual highlight on a wide penumbra. PCSS remains a shared visibility
  // approximation; not per-direction ray tracing, area geometry, or GI.
  vec3 directed=(diffuse+spec)*(uLightingParity==1?uSunColor*(uSunIntensity*2.2):sun)*ndl*lit;
  if(uSunDiskTangent>0.){
    vec3 bx=normalize(cross(abs(l.y)>.95?vec3(1.,0.,0.):vec3(0.,1.,0.),l)),by=cross(l,bx),disk=vec3(0.);
    int count=uPCF==0?12:24;
    for(int si=0;si<24;si++){
      if(si>=count)break;
      float q=(float(si)+.5)/float(count),az=float(si)*2.39996323;
      vec3 sl=normalize(l+uSunDiskTangent*sqrt(q)*(bx*cos(az)+by*sin(az)));
      float nl=max(dot(n,sl),0.);if(nl<=0.||dot(geomN,sl)<=0.)continue;
      vec3 sh=normalize(v+sl+vec3(0.,.00001,0.)),sf=f0+(1.-f0)*pow(1.-clamp(dot(sh,v),0.,1.),5.);
      float nh=max(dot(n,sh),.001),dd=nh*nh*(a2-1.)+1.,sd=a2/(PI*max(dd*dd,1e-12));
      float sg=(ndv/(ndv*(1.-k)+k))*(nl/(nl*(1.-k)+k));
      if(uLightingParity==1)sg=(2.*ndv/max(.00001,ndv+sqrt(a2+(1.-a2)*ndv*ndv)))*(2.*nl/max(.00001,nl+sqrt(a2+(1.-a2)*nl*nl)));
      if(brushed){sd=brushD(n,sh,brushTX,brushTY,brushWidths);sg=brushSmith(n,v,brushTX,brushTY,brushWidths)*brushSmith(n,sl,brushTX,brushTY,brushWidths);}
      disk+=((1.-sf)*(1.-m)*base/PI+sd*sg*sf/max(4.*ndv*nl,.001))*nl;
    }
    directed=(disk/float(count))*(uLightingParity==1?uSunColor*(uSunIntensity*2.2):sun)*lit;
  }
  if(submerged){
    // Transmitted incident light follows Snell direction (above), incurs
    // real vertical receiver depth and Fresnel entry. P still has one air
    // shadow map; R performs the actual underwater visibility connection.
    vec3 incoming=exp(-uReceiverAbsorption*submergedDepth/max(.1,l.y));
    directed*=incoming*(1.-dielectricAirFresnel(clamp(airL.y,0.,1.)));
    float airSky=max(.15,.5*(1.+n.y));
    float skyWindow=transmittedSky(n);
    // Small diffuse bed bounce approximation; exactly the same for every
    // material. Snell cone illumination itself is geometrically integrated.
    amb*=clamp((skyWindow+.035)/airSky,.05,1.)*exp(-uReceiverAbsorption*submergedDepth*1.35);
    // Explicit, bounded diffuse floor irradiance estimate: authored mean
    // linear albedo and depth, solar transmission down and one up leg.
    // Approximate extended Lambertian rough bed; no local GI visibility.
    if(uWaterBedApprox.w>0.){
      float depth=max(.02,uWaterBedApprox.w);
      float path=depth/max(.1,l.y)+max(.02,depth-submergedDepth);
      float downHemi=.5*(1.-n.y);
      vec3 bedIrradiance=sun*clamp(uWaterBedApprox.rgb,0.,.9)*exp(-uReceiverAbsorption*path)*max(0.,l.y)*(1.-dielectricAirFresnel(clamp(airL.y,0.,1.)));
      amb+=base*(1.-m)*.96*bedIrradiance*downHemi*.32;
    }
    vec3 rr=reflect(-v,n);
    float crit=sqrt(1.-1./(1.333*1.333));
    float escaped=smoothstep(crit-.10,crit+.10,rr.y);
    reflection*=mix(.12,1.,escaped)*exp(-uReceiverAbsorption*submergedDepth/max(.20,rr.y));
    rimLight*=.12;
  }
  if(uAOStrength>0.&&uMaterialKind!=43&&uMaterialKind!=46&&uMaterialKind!=40&&uTransparency<=.001){
    // Occlusion affects only locally indirect terms. Preserve authored direct
    // sun, point lights, emissive intensity, Fresnel and final exposure.
    float visibility=ambientVisibility(geomN);
    amb*=visibility;
    reflection*=mix(1.,visibility,rough*rough);
    rimLight*=visibility;
  }
  if(uCausticParams.x>0.&&(uReflectPass==0||uCameraMedium==2)&&uMaterialKind!=40&&uMaterialKind!=43&&uMaterialKind!=46&&vWorld.y<uCausticParams.w){
    float radius=length((vWorld.xz-uCausticRegion.xy)/max(vec2(.01),uCausticRegion.zw));
    float mask=(1.-smoothstep(.90,1.,radius))*smoothstep(0.,.06,uCausticParams.w-vWorld.y);
    directed*=causticFocus(vWorld.xz,uCausticParams.w-vWorld.y,uCausticParams.x*mask,uCausticParams.y,uCausticParams.z);
  }
  vec3 col=directed*((uMaterialKind==31||uMaterialKind==32)?.76:1.)+amb+reflection+vec3(.42,.58,.76)*rimLight+base*max(0.,uEmissive)+planetExtra;
  // Thin leaf direct solar reflection/transmission approximation. This
  // remains a shadow-map visibility approximation (not indirect light).
  if(uMaterialKind==31&&dot(geomN,l)<0.&&dot(n,l)<0.){
    vec3 transmit=min(base*vec3(1.22,1.08,.58),vec3(.9));
    col+=transmit*.24*(-dot(n,l))/PI*(uLightingParity==1?uSunColor*(uSunIntensity*2.2):sun)*shadow(-geomN,l);
  }

  // Authored local lights: same inverse-square irradiance as physical mode,
  // but no local shadow rays, reflections of emitters or bounced local light.
  for(int i=0;i<8;i++){
    if(i>=uPointCount||(uCameraMedium>0&&submerged))break;
    vec3 delta=uPointPosition[i]-vWorld;
    float dist2=dot(delta,delta);
    if(dist2<1e-10)continue;
    vec3 pl=delta*inversesqrt(dist2);
    float pnl=max(dot(n,pl),0.);
    if(pnl<=0.||(uPointParity==1&&dot(geomN,pl)<=0.))continue;
    vec3 ph=normalize(pl+v+vec3(0.,.00001,0.));
    float pnh=max(dot(n,ph),.001),phv=max(dot(ph,v),0.);
    vec3 pf=f0+(1.-f0)*pow(1.-phv,5.);
    float pd0=pnh*pnh*(a2-1.)+1.;
    float pD=a2/(PI*max(pd0*pd0,(uMaterialKind==40||uMaterialKind==43||uMaterialKind==46)?1e-12:.0001));
    float pG=(ndv/(ndv*(1.-k)+k))*(pnl/(pnl*(1.-k)+k));
    if(uPointParity==1)pG=(2.*ndv/max(.00001,ndv+sqrt(a2+(1.-a2)*ndv*ndv)))*(2.*pnl/max(.00001,pnl+sqrt(a2+(1.-a2)*pnl*pnl)));
    if(brushed){pD=brushD(n,ph,brushTX,brushTY,brushWidths);pG=brushSmith(n,v,brushTX,brushTY,brushWidths)*brushSmith(n,pl,brushTX,brushTY,brushWidths);}
    vec3 ps=pD*pG*pf/max(4.*ndv*pnl,.001);
    vec3 pd=(1.-pf)*(1.-m)*base/PI;
    vec3 c=clamp(uPointColorIntensity[i].rgb,0.,1.);
    vec3 linearColor=mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));
    vec3 incident=linearColor*uPointColorIntensity[i].a/max(dist2,.0625);
    if(uPointParity==1)col+=(pd+ps)*incident*pnl;
    else {
    if(uMaterialKind==18)col+=(pd*.52+ps*1.25)*incident*pnl;
    else if(uMaterialKind==19)col+=(pd+ps)*incident*pnl*.70;
    else col+=(pd+ps)*incident*pnl;
    }
  }
  // Exponential height-dependent aerial perspective, analytic line integral
  // through a density field; stronger extinction at ground than high up.
  float dist=length(uEye-vWorld);
  float eyeHeight=max(uEye.y,-10.),worldHeight=max(vWorld.y,-10.);
  float d0h=exp(clamp(-eyeHeight*.045,-6.,2.)),d1h=exp(clamp(-worldHeight*.045,-6.,2.));
  float hIntegral=abs(worldHeight-eyeHeight)>0.01?(d0h-d1h)/((worldHeight-eyeHeight)*.045):d0h;
  float optical=dist*max(uFogDensity,0.)*(.35+.8*max(0.,hIntegral));
  float fog=1.-exp(-optical);
  vec3 dir=normalize(vWorld-uEye);
  float scattering=pow(max(dot(dir,l),0.),7.)*.14;
  vec3 air=linearize(uFogColor)*1.18+sun*scattering;
  // Match first-hit aerial perspective, not volumetric transport/GI.
  if(uFogParity==1){fog=1.-exp(-max(0.,uFogDensity)*dist*.30);air=uFogColor;}
  if(uMaterialKind==43&&viewUnderwater){
    // Exit from clear water. True TIR and exact dielectric reflectivity;
    // air colors and reflected submerged geometry are actual captured
    // scene receivers, not an above-camera inverted sphere or painted mask.
    float eta=1.333,ci=clamp(dot(n,v),0.,1.);
    vec3 tr=refract(-v,n,eta),rd=reflect(-v,n);
    if(dot(rd,geomN)<=0.)rd=reflect(-v,geomN);
    if(dot(tr,geomN)>=0.)tr=refract(-v,geomN,eta);
    bool tir=length(tr)<.1;
    float ct=sqrt(max(0.,1.-eta*eta*(1.-ci*ci)));
    float rs=(eta*ci-ct)/max(1e-8,eta*ci+ct),rp=(ci-eta*ct)/max(1e-8,ci+eta*ct);
    float F=tir?1.:clamp(.5*(rs*rs+rp*rp),0.,1.);
    vec3 transmitted=vec3(0.),reflected=vec3(0.);
    if(!tir){
      tr=normalize(tr);
      float footprint=max(2./max(1.,uResolution.y),max(length(dFdx(tr)),length(dFdy(tr))));
      // Actual ray direction in analytic air sky if there is no resolvable
      // air geometry. Avoid reusing a foreground underwater surface color.
      transmitted=linearize(grade(waterSky(tr,footprint)));
      if(uDepthAvailable==1&&tr.y>0.){
       mat4 invVP=inverse(uRefractionVP);
       float previous=0.;
       for(int i=1;i<=36;i++){
        float f=float(i)/36.,t=.04+18.*f*f;
        vec3 q=vWorld+tr*t;vec4 pp=uRefractionVP*vec4(q,1.);
        if(pp.w<=0.)break;
        vec2 uv=pp.xy/pp.w*.5+.5;if(!waterUV(uv))break;
        float dp=texture(uOpaqueDepth,uv).r;
        if(dp<.99999&&pp.z/pp.w*.5+.5>=dp){
         vec3 rec=opaqueWorld(uv,invVP);
         bool airReceiver=rec.y>=vWorld.y-.015&&dot(rec-vWorld,tr)>.01;
         if(airReceiver&&distance(q,rec)<.04+(t-previous)*1.8){
          float lo=previous,hi=t;
          for(int j=0;j<6;j++){
           float mid=(lo+hi)*.5;vec4 mp=uRefractionVP*vec4(vWorld+tr*mid,1.);
           vec2 mu=mp.xy/max(1e-6,mp.w)*.5+.5;float md=texture(uOpaqueDepth,mu).r;
           vec3 mr=opaqueWorld(mu,invVP);
           if(md<.99999&&mp.z/mp.w*.5+.5>=md&&mr.y>=vWorld.y-.015)hi=mid;else lo=mid;
          }
          vec4 hp=uRefractionVP*vec4(vWorld+tr*hi,1.);
          vec2 uvh=hp.xy/max(1e-6,hp.w)*.5+.5;vec3 hq=opaqueWorld(uvh,invVP);
          if(waterUV(uvh)&&texture(uOpaqueDepth,uvh).r<.99999&&hq.y>=vWorld.y-.015&&distance(hq,vWorld+tr*hi)<.03+hi*.02){transmitted=linearize(texture(uOpaqueScene,uvh).rgb);break;}
         }
        }previous=t;
       }
      }
    }
    if(uPlanarEnabled==1){
     // Virtual eye on the other side of the nominal plane: reflected
     // receiver pass is clipped to submerged geometry, lit and attenuated
     // along its water-only segment. Disturbance is a finite projected ray.
     vec4 rpnt=uPlanarVP*vec4(vWorld+rd*.6,1.);
     vec2 ruv=rpnt.xy/max(1e-6,rpnt.w)*.5+.5;
     if(rpnt.w>0.&&waterUV(ruv))reflected=linearize(texture(uPlanarScene,ruv).rgb);
     else if(uInspectionOptics==1){
      // Conservative nominal-plane fallback samples actual submerged
      // receiver geometry from the same mirrored capture. No fabricated sky.
      vec4 rq=uPlanarVP*vec4(vWorld.x,uPlanarLevel,vWorld.z,1.);vec2 uv0=rq.xy/max(1e-6,rq.w)*.5+.5;
      if(rq.w>0.&&waterUV(uv0))reflected=linearize(texture(uPlanarScene,uv0).rgb);
     }
    }
    vec3 result=(transmitted*(1.-F)+reflected*F)*exp(-uCameraAbsorption*dist);
    fragColor=vec4(pow(clamp(result,0.,1.),vec3(1./2.2)),1.);return;
  }
  if(uMaterialKind==43||uMaterialKind==46){
    bool drop=uMaterialKind==46;
    // Open pool: real receiver depth + bounded screen-space reverse trace.
    // Closed spray: short authored chord approximation (never pool depth).
    float ci=clamp(dot(n,v),0.,1.),eta=1./1.333,ct=sqrt(max(0.,1.-eta*eta*(1.-ci*ci)));
    float rs=(eta*ci-ct)/max(1e-8,eta*ci+ct),rp=(ci-eta*ct)/max(1e-8,ci+eta*ct);
    float F=clamp(.5*(rs*rs+rp*rp),0.,1.);
    vec3 tr=refract(-v,n,eta),rd=reflect(-v,n);
    float depth=clamp(uWaterDepth,.001,8.);
    float len=drop?depth/max(.35,ct):depth/max(.18,abs(tr.y));
    vec2 mainUV=gl_FragCoord.xy/max(uResolution.xy,vec2(1.));
    vec2 uv=(mainUV-.5)/max(1.,uRefractionScale)+.5,refrUV=uv;
    mat4 invVP=inverse(uRefractionVP);
    float zSurface=dot(vWorld-uEye,uCameraForward);
    if(uDepthAvailable==1&&!drop&&tr.y<-.01){
      vec3 receiver=opaqueWorld(uv,invVP);
      // Actual first opaque surface, not a scene-wide thickness. Far/sky
      // samples are deliberately bounded by fallback depth.
      float z=dot(receiver-uEye,uCameraForward);
      bool valid=texture(uOpaqueDepth,uv).r<.99999&&z>zSurface+1e-4&&receiver.y<=vWorld.y+.015;
      if(valid){
        float dz=max(.0,vWorld.y-receiver.y);
        len=clamp(dz/max(.06,-tr.y),.0,12.);
        // A foreground object is NOT a bound on the transmitted ray.
        // Search beyond its screen-space silhouette until a true receiver
        // crossing; reject discontinuity jumps instead of accepting an
        // unrefracted foreground sample (e.g. duplicated floating sphere).
        float maxT=clamp(max(len*2.+.50,depth/max(.08,-tr.y)*1.8+.35),.65,12.),previous=0.;
        bool found=false;float bestDistance=1e9,bestT=len;vec2 bestUV=uv;
        for(int i=1;i<=28;i++){
          float u=float(i)/28.,t=maxT*u*u;
          vec3 rayPoint=vWorld+tr*t;
          vec4 projected=uRefractionVP*vec4(rayPoint,1.);
          vec2 probe=projected.xy/max(1e-6,projected.w)*.5+.5;
          if(projected.w<=0.||!waterUV(probe))break;
          float d=texture(uOpaqueDepth,probe).r;
          if(d<.99999){
            vec3 q=opaqueWorld(probe,invVP);
            bool below=q.y<=vWorld.y+.015&&dot(q-uEye,uCameraForward)>zSurface+1e-4;
            if(below){
              // Keep a plausible deeper receiver for screen disocclusion
              // only; preference is minimum geometric ray-to-point error.
              float qt=dot(q-vWorld,tr),err=length(q-(vWorld+tr*qt));
              if(qt>max(.025,len*.8)&&q.y<vWorld.y-.01&&err<bestDistance){bestDistance=err;bestUV=probe;bestT=qt;}
              if(projected.z/projected.w*.5+.5>=d&&distance(q,rayPoint)<.02+(t-previous)*1.5){
                float lo=previous,hi=t;
                for(int j=0;j<6;j++){
                  float mid=(lo+hi)*.5;vec4 p=uRefractionVP*vec4(vWorld+tr*mid,1.);
                  vec2 puv=p.xy/max(1e-6,p.w)*.5+.5;float pd=texture(uOpaqueDepth,puv).r;
                  if(pd<.99999&&p.z/p.w*.5+.5>=pd)hi=mid;else lo=mid;
                }
                vec4 hp=uRefractionVP*vec4(vWorld+tr*hi,1.);vec2 huv=hp.xy/max(1e-6,hp.w)*.5+.5;
                vec3 hq=opaqueWorld(huv,invVP);
                if(hq.y<=vWorld.y+.015&&dot(hq-uEye,uCameraForward)>zSurface+1e-4&&distance(hq,vWorld+tr*hi)<.018+hi*.012){
                  refrUV=huv;len=hi;found=true;break;
                }
              }
            }
          }
          previous=t;
        }
        // Occluded/off-screen transport is inherently approximate in P.
        // Use the nearest actual opaque world point to the Snell ray, not
        // a copied air-view silhouette, when a crossing is hidden.
        if(!found&&bestDistance<.16){refrUV=bestUV;len=bestT;}
      }
    }else if(drop){
      vec4 projected=uRefractionVP*vec4(vWorld+tr*len,1.);
      vec2 probe=projected.xy/max(1e-6,projected.w)*.5+.5;
      if(projected.w>0.&&waterUV(probe)&&length(probe-uv)<.07){
        if(uDepthAvailable==0||dot(opaqueWorld(probe,invVP)-uEye,uCameraForward)>zSurface+1e-4)refrUV=probe;
      }
    }else{
      // Fallback when no receiver depth is resolvable.
      vec4 projected=uRefractionVP*vec4(vWorld+tr*len,1.);
      vec2 probe=projected.xy/max(1e-6,projected.w)*.5+.5;
      if(projected.w>0.&&waterUV(probe)&&length(probe-uv)<.04)refrUV=probe;
    }
    vec3 transRGB=linearize(texture(uOpaqueScene,refrUV).rgb);
    bool explicitAbsorption=uWaterAbsorption.x>=0.;
    vec3 absorption=explicitAbsorption?uWaterAbsorption:mix(vec3(.22),(1.-sqrt(max(base,vec3(0.))))*1.1,.90);
    vec3 trans=exp(-absorption*len);
    // Opaque P receiver color is already lit in air; approximate the extra
    // incident optical path for submerged direct light (R traces it).
    // Blend in display-linear space, so HDR/GI parity is not asserted.
    if(explicitAbsorption&&!drop&&uReceiverOptics==0){
      vec3 incident=refract(-l,vec3(0.,1.,0.),eta);
      float sunLen=max(0.,-tr.y)*len/max(.15,-incident.y);
      trans*=mix(vec3(1.),exp(-absorption*sunLen),.80);
    }
    // Display-linear approximation; explicit coefficients do not add tint.
    transRGB=transRGB*trans+(explicitAbsorption?vec3(0.):sqrt(max(base,vec3(0.)))*.055*(1.-trans));
    float footprint=max(2./max(1.,uResolution.y),max(length(dFdx(rd)),length(dFdy(rd))));
    vec3 skyRGB=linearize(grade(waterSky(rd,footprint)));
    if(!drop&&uPlanarEnabled==1){
      vec4 rq=uPlanarVP*vec4(vWorld.x,uPlanarLevel,vWorld.z,1.);
      vec4 tilted=uPlanarVP*vec4(vWorld.x+n.x*.27,uPlanarLevel,vWorld.z+n.z*.27,1.);
      vec2 reflectedUV=rq.xy/max(1e-6,rq.w)*.5+.5;
      vec2 distortion=tilted.xy/max(1e-6,tilted.w)*.5-rq.xy/max(1e-6,rq.w)*.5;
      reflectedUV+=clamp(distortion,vec2(-.025),vec2(.025));
      if(rq.w>0.&&all(greaterThan(reflectedUV,vec2(.001)))&&all(lessThan(reflectedUV,vec2(.999))))
       skyRGB=linearize(texture(uPlanarScene,reflectedUV).rgb);
    }
    vec3 glintRGB=linearize(grade(directed));
    if(drop)F=2.*F/(1.+F);
    vec3 display=clamp(transRGB*(1.-F)+skyRGB*F+glintRGB,0.,1.);
    fragColor=vec4(pow(display,vec3(1./2.2)),1.);return;
  }
  vec3 finalCol=mix(col,air,fog);
  if((viewUnderwater||uCameraMedium==2)&&submerged){
   float pathLength=viewUnderwater?dist:dist*clamp(submergedDepth/max(.0001,uEye.y-vWorld.y),0.,1.);
   finalCol=col*exp(-uCameraAbsorption*pathLength);
  }
  fragColor=uHdrOutput==1?vec4(max(finalCol*uExposure,vec3(0.)),outAlpha):vec4(grade(finalCol),outAlpha);

}`;

const SHADOW_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uMVP,uDepthModel;
out float vDepthWorldY;
void main(){gl_Position=uMVP*vec4(aPos,1.);vDepthWorldY=(uDepthModel*vec4(aPos,1.)).y;}`;
const SHADOW_FRAG = `#version 300 es
precision highp float;
in float vDepthWorldY;uniform int uDepthClip;uniform float uDepthClipY;
void main(){if((uDepthClip==1&&vDepthWorldY<uDepthClipY)||(uDepthClip==2&&vDepthWorldY>uDepthClipY))discard;}`;

const SKY_VERT = `#version 300 es
precision highp float;
out vec2 vUV;
void main(){
 vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
 vUV=p*2.-1.;gl_Position=vec4(vUV,1.,1.);
}`;

// Water color targets are display-encoded RGBA8. Exact texel fetch avoids
// any extra grading, driver-dependent framebuffer copies or filtering.
const WATER_COLOR_PRESENT_FRAG = `#version 300 es
precision highp float;
uniform highp sampler2D uSource;
out vec4 fragColor;
void main(){fragColor=texelFetch(uSource,ivec2(gl_FragCoord.xy),0);}`;

const SKY_FRAG = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 fragColor;
uniform vec3 uForward,uRight,uUp,uSun,uSunColor,uSkyTop,uHorizon;
uniform vec4 uCloudA,uCloudB,uVacuum;
uniform float uToneShadows,uToneHighlights;
uniform float uAspect,uTanHalf,uExposure,uIntensity,uAmbient,uVacuumSunCos;
uniform int uSkyParity,uHdrOutput,uSkyMedium;uniform vec3 uSkyWaterNormal;
vec3 linearize(vec3 c){return pow(max(c,vec3(0.)),vec3(2.2));}
float cirrusHash(vec2 x){
 vec3 p3=fract(vec3(x.x,x.y,x.x)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);
}
float cirrusNoise(vec2 q){
 vec2 i=floor(q),f=fract(q),u=f*f*(3.-2.*f);
 return mix(mix(cirrusHash(i),cirrusHash(i+vec2(1,0)),u.x),mix(cirrusHash(i+vec2(0,1)),cirrusHash(i+vec2(1,1)),u.x),u.y);
}
float cirrusBand(float frequency,float footprint){return 1.-smoothstep(.35,1.5,frequency*footprint);}
float cirrusOpacity(vec3 d,vec4 cloudA,vec4 cloudB,float angular){
 float coverage=cloudA.x,scale=cloudA.y,elevation=cloudA.z;
 if(coverage<=0.||elevation<=0.||d.y<=0.)return 0.;
 float denom=max(.20,d.y+.12);vec2 xy=d.xz*(elevation*scale/denom);
 float az=cloudB.z;vec2 axis=vec2(cos(az),sin(az)),side=vec2(-axis.y,axis.x);
 vec2 q=vec2(dot(xy,axis),dot(xy,side))*vec2(.45,2.65)+cloudB.xy;
 vec2 warp=vec2(cirrusNoise(q*.63+vec2(4.7,1.3)),cirrusNoise(q*.63+vec2(-3.1,7.2)))-.5;
 q+=warp*vec2(.80,1.45);
 float fp=angular*elevation*scale*2.65/(denom*denom);
 float n=.52*cirrusNoise(q)+.26*mix(.5,cirrusNoise(q*2.03+vec2(3.1,-1.7)),cirrusBand(2.03,fp))+.15*mix(.5,cirrusNoise(q*4.07+vec2(-5.3,1.4)),cirrusBand(4.07,fp))+.07*mix(.5,cirrusNoise(q*8.15+vec2(6.7,9.1)),cirrusBand(8.15,fp));
 float streak=mix(.5,cirrusNoise(q*vec2(.48,2.15)+warp*1.1),cirrusBand(2.15,fp));
 float threshold=mix(.81,.30,coverage),mask=smoothstep(threshold-.085,threshold+.105,n);
 return clamp(mask*(.62+.38*smoothstep(.32,.65,streak))*.84*smoothstep(.005,.09,d.y)*smoothstep(0.,.15,coverage),0.,1.);
}
float stormField(vec2 q,float fp){vec2 warp=vec2(cirrusNoise(q*.67+vec2(4.7,1.3)),cirrusNoise(q*.67+vec2(-3.1,7.2)))-.5;q+=warp*1.1;return .48*cirrusNoise(q)+.29*mix(.5,cirrusNoise(q*2.03+vec2(2.7,-1.7)),cirrusBand(2.03,fp))+.16*mix(.5,cirrusNoise(q*4.07+vec2(-5.3,1.4)),cirrusBand(4.07,fp))+.07*mix(.5,cirrusNoise(q*8.15+vec2(3.2,9.1)),cirrusBand(8.15,fp));}
vec3 stormSky(vec3 d,vec3 sunDir,vec3 sunColor,vec3 top,vec3 horizon,vec4 cloudA,vec4 cloudB,float angular){float y=max(d.y,0.),a=max(dot(d,sunDir),0.);vec3 sky=mix(horizon*.30,mix(horizon,top,pow(y,.45)),smoothstep(-.2,0.,d.y));float opening=pow(a,14.)*exp(-3.5*y)*clamp(cloudB.w,0.,1.);vec3 warm=mix(horizon,vec3(.39,.30,.21),.8);sky=mix(sky,warm,opening*.85);if(d.y<=0.||cloudA.x<=0.)return sky;float denom=max(.14,y+.09),elev=abs(cloudA.z),scale=elev*cloudA.y*1.7;vec2 axis=vec2(cos(cloudB.z),sin(cloudB.z)),side=vec2(-axis.y,axis.x);vec2 q=vec2(dot(d.xz,axis),dot(d.xz,side))*scale/denom*vec2(.82,1.24)+cloudB.xy;float fp=angular*scale*1.24/(denom*denom);vec2 litDir=vec2(dot(sunDir.xz,axis),dot(sunDir.xz,side));litDir*=inversesqrt(max(dot(litDir,litDir),.05));vec2 q2=q*.57+vec2(6.7,-3.3);float f2=stormField(q2,fp*.57),f1=stormField(q,fp);float threshold=mix(.76,.30,cloudA.x)+.20*opening;float mask2=smoothstep(threshold-.12,threshold+.10,f2)*smoothstep(0.,.16,cloudA.x);float mask1=smoothstep(threshold-.065,threshold+.11,f1)*smoothstep(0.,.16,cloudA.x);float shade2=clamp(.5+(cirrusNoise(q2+litDir*.42)-cirrusNoise(q2))*.95,0.,1.);float shade1=clamp(.5+(cirrusNoise(q+litDir*.45)-cirrusNoise(q))*1.45,0.,1.);float p2=clamp((f2-threshold+.08)/.32,0.,1.);float p1=clamp((f1-threshold+.08)/.32,0.,1.);vec3 dark=mix(vec3(.024,.033,.044),top*.25,.45),light=mix(vec3(.125,.151,.184),horizon*.30,.32);vec3 c2=mix(dark,light,clamp(.68-.55*p2+.40*shade2,0.,1.));vec3 c1=mix(dark,light,clamp(.60-.65*p1+.58*shade1,0.,1.));c2=mix(c2,warm,opening*(1.-p2)*.40);c1=mix(c1,warm,opening*(1.-p1)*.52);float fade=smoothstep(.008,.10,y);vec3 clouded=mix(mix(sky,c2,mask2*.76*fade),c1,mask1*.96*fade);float haze=cloudA.w*exp(-7.*y);return mix(clouded,horizon*.72,haze*.42);}
float toneShoulder(float x){
 float k=.85;
 if(x<=k)return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);
 float nk=k*(2.51*k+.03),dk=k*(2.43*k+.59)+.14,yk=nk/dk;
 float slope=((5.02*k+.03)*dk-nk*(4.86*k+.59))/(dk*dk);
 return 1.-(1.-yk)*pow(1.+(x-k)*slope/(.40*(1.-yk)),-.40);
}
vec3 dynamicTone(vec3 x,float shadows,float highlights){
 vec3 mapped=clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);
 if(highlights>0.){
  float peak=max(x.x,max(x.y,x.z));vec3 shaped=vec3(toneShoulder(x.x),toneShoulder(x.y),toneShoulder(x.z));
  if(peak>.85){vec3 hue=x*(toneShoulder(peak)/peak);shaped=mix(shaped,hue,.65*smoothstep(.85,2.4,peak));}
  mapped=mix(mapped,shaped,highlights);
 }
 if(shadows>0.){
  float y=dot(mapped,vec3(.2126,.7152,.0722));
  if(y>0.&&y<.22){float z=1.-y/.22,peak=max(mapped.x,max(mapped.y,mapped.z));float gain=min(1.+2.4*shadows*z*z,1./max(peak,1e-8));mapped*=gain;}
 }
 return clamp(mapped,0.,1.);
}
void main(){
 vec3 d=normalize(uForward+uTanHalf*(uRight*vUV.x*uAspect+uUp*vUV.y));
 if(uSkyMedium==1||uSkyMedium==2||(uSkyMedium==3&&dot(d,uSkyWaterNormal)<0.)){fragColor=vec4(0.,0.,0.,1.);return;}
 vec3 base=mix(linearize(uHorizon),linearize(uSkyTop),pow(clamp(d.y,0.,1.),.45));
 float a=max(dot(d,normalize(uSun)),0.);
 float glow=pow(a,18.)*.18+pow(a,180.)*.46+smoothstep(.99935,.99985,a)*3.;
 vec3 x=(base+linearize(uSunColor)*uIntensity*glow)*uExposure;
 // Match the no-cloud primary sky convention; cloud mode is unchanged.
 if(uSkyParity==1&&uCloudA.z<=0.) x=(mix(uHorizon*.30,mix(uHorizon,uSkyTop,pow(clamp(d.y,0.,1.),.45)),smoothstep(-.2,0.,d.y))+uSunColor*pow(a,18.)*.25)*clamp(uAmbient,.15,1.)*1.45*uExposure;
 if(uCloudA.z<0.)x=stormSky(d,normalize(uSun),uSunColor,uSkyTop,uHorizon,uCloudA,uCloudB,max(length(dFdx(d)),length(dFdy(d))))*uExposure;
 if(uCloudA.z>0.){
  // New cloud-enabled sky shares linear RGB convention and direct sun direction with WGSL.
  float angular=max(length(dFdx(d)),length(dFdy(d)));
  float opacity=cirrusOpacity(d,uCloudA,uCloudB,angular);
  float haze=uCloudA.w*exp(-6.*max(0.,d.y))*smoothstep(-.1,0.,d.y);
  vec3 horizon=mix(uHorizon*.30,mix(uHorizon,uSkyTop,pow(clamp(d.y,0.,1.),.45)),smoothstep(-.2,0.,d.y));
  vec3 hazeTint=mix(vec3(.63,.72,.82),vec3(.93,.83,.65),pow(a,14.)*.58);
  vec3 cloudTint=mix(vec3(.64,.73,.86),vec3(.96,.94,.89),.43+.57*pow(a,16.));
  vec3 radiance=mix(mix(horizon,hazeTint,haze),cloudTint,opacity);
  float solar=(.16*pow(a,20.)+.48*pow(a,150.)+.90*pow(a,1000.)+smoothstep(.999982,.999993,a)*5.5*(1.-opacity*.75))*uCloudB.w;
  x=(radiance+uSunColor*solar*clamp(uIntensity*.99,0.,8.))*uExposure;
 }
 if(uVacuum.w>0.){float disk=(uVacuumSunCos<1.&&a>=uVacuumSunCos)?1.:0.;x=(uVacuum.rgb+uSunColor*max(0.,uIntensity)*2.2*disk)*uExposure;}
 if(uHdrOutput==1){fragColor=vec4(max(x,vec3(0.)),1.);return;}
 if(uToneShadows>0.||uToneHighlights>0.)x=dynamicTone(max(x,vec3(0.)),uToneShadows,uToneHighlights);
 else x=clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);
 fragColor=vec4(pow(x,vec3(1./2.2)),1.);
}`;

const BLOOM_BRIGHT_FRAG = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 fragColor;
uniform sampler2D uScene;
uniform float uThreshold;
void main(){
 vec2 uv=vUV*.5+.5;
 vec3 c=texture(uScene,uv).rgb;
 float peak=max(c.r,max(c.g,c.b));
 float knee=uThreshold*.35;
 float soft=clamp(peak-uThreshold+knee,0.,2.*knee);
 soft=soft*soft/max(4.*knee,1e-5);
 float contrib=max(peak-uThreshold,soft)/max(peak,1e-5);
 fragColor=vec4(max(c*contrib,vec3(0.)),1.);
}`;

const BLOOM_BLUR_FRAG = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 fragColor;
uniform sampler2D uSource;
uniform vec2 uStep;
void main(){
 vec2 uv=vUV*.5+.5;
 vec3 sum=texture(uSource,uv).rgb*.227027;
 sum+=(texture(uSource,uv+uStep*1.384615).rgb+texture(uSource,uv-uStep*1.384615).rgb)*.316216;
 sum+=(texture(uSource,uv+uStep*3.230769).rgb+texture(uSource,uv-uStep*3.230769).rgb)*.070270;
 fragColor=vec4(sum,1.);
}`;

const BLOOM_COMPOSITE_FRAG = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 fragColor;
uniform sampler2D uScene,uBloom;
uniform float uBloomIntensity,uToneShadows,uToneHighlights;
float toneShoulder(float x){
 float k=.85;
 if(x<=k)return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);
 float nk=k*(2.51*k+.03),dk=k*(2.43*k+.59)+.14,yk=nk/dk;
 float slope=((5.02*k+.03)*dk-nk*(4.86*k+.59))/(dk*dk);
 return 1.-(1.-yk)*pow(1.+(x-k)*slope/(.40*(1.-yk)),-.40);
}
vec3 dynamicTone(vec3 x,float shadows,float highlights){
 vec3 mapped=clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);
 if(highlights>0.){
  float peak=max(x.x,max(x.y,x.z));vec3 shaped=vec3(toneShoulder(x.x),toneShoulder(x.y),toneShoulder(x.z));
  if(peak>.85){vec3 hue=x*(toneShoulder(peak)/peak);shaped=mix(shaped,hue,.65*smoothstep(.85,2.4,peak));}
  mapped=mix(mapped,shaped,highlights);
 }
 if(shadows>0.){
  float y=dot(mapped,vec3(.2126,.7152,.0722));
  if(y>0.&&y<.22){float z=1.-y/.22,peak=max(mapped.x,max(mapped.y,mapped.z));float gain=min(1.+2.4*shadows*z*z,1./max(peak,1e-8));mapped*=gain;}
 }
 return clamp(mapped,0.,1.);
}
void main(){
 vec2 uv=vUV*.5+.5;
 vec3 x=max(texture(uScene,uv).rgb+texture(uBloom,uv).rgb*uBloomIntensity,vec3(0.));
 if(uToneShadows>0.||uToneHighlights>0.)x=dynamicTone(x,uToneShadows,uToneHighlights);
 else x=clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);
 float edge=smoothstep(.22,.72,length((uv-.5)*vec2(1.,.75)));
 x*=1.-edge*.13;
 fragColor=vec4(pow(x,vec3(1./2.2)),1.);
}`;

// Flat-interface receiver shaders are generated and linked only when an
// explicitly validated opt-in requests this projection. The base GLSL
// strings above are unmodified; no extra branches, compiler work or
// uniforms on the default preview path. Keep each transformation anchored
// once so a future renderer edit cannot silently lose part of the optics.
// Atmosphere lazily compiles an independent color+sky program pair.
export function rasterLightBeamProgramSources(){
 return rasterLightBeamShaderSources({VERTEX,FRAGMENT,SKY_VERT,SKY_FRAG,SHADOW_VERT,SHADOW_FRAG});
}
export function rasterAtmosphereShaderSources(active=false){
 return physicalAtmosphereRasterSources({VERTEX,FRAGMENT,SKY_VERT,SKY_FRAG,SHADOW_VERT,SHADOW_FRAG},active);
}
let snellShaderSources;
export function rasterShaderSources(flatSnell=false){
 const sources={VERTEX,FRAGMENT,SHADOW_VERT,SHADOW_FRAG};
 if(!flatSnell)return sources;
 if(snellShaderSources)return snellShaderSources;
 const edits={
  VERTEX: [
    [`uniform mat4 uModel,uVP,uLightVP;
out vec3 vNormal,vWorld,vLocal;
`,`uniform mat4 uModel,uVP,uLightVP;
uniform highp int uSnellReceiver;uniform float uTransmissionLevel;uniform vec3 uEye;
vec3 waterWarp(vec3 q,vec3 eye,float level){
  if(q.y>=level||eye.y<=level+.001)return q;
  vec2 h=q.xz-eye.xz;float d=length(h),ha=eye.y-level,hw=level-q.y;
  if(d<1e-6)return q;
  float lo=0.,hi=d;
  for(int j=0;j<14;j++){float x=(lo+hi)*.5,y=d-x;float a=x/sqrt(x*x+ha*ha),b=1.333*y/sqrt(y*y+hw*hw);if(a<b)lo=x;else hi=x;}
  float x=(lo+hi)*.5;vec2 hx=h*x/d;
  vec3 airRay=vec3(hx.x,-ha,hx.y);
  float waterLen=sqrt((d-x)*(d-x)+hw*hw);
  return eye+normalize(airRay)*(length(airRay)+waterLen);
}
out vec3 vNormal,vWorld,vLocal;
`],
    [`  vShadow=uLightVP*w;
  gl_Position=uVP*w;
}`,`  vShadow=uLightVP*w;
  gl_Position=uSnellReceiver==1?uVP*vec4(waterWarp(w.xyz,uEye,uTransmissionLevel),1.):uVP*w;
}`]
  ],
  FRAGMENT: [
    [`uniform vec3 uWaterAbsorption;uniform vec3 uCameraForward;uniform int uDepthAvailable;
uniform int uPlanarEnabled,uReflectPass;uniform float uReflectClipY,uPlanarLevel;uniform mat4 uPlanarVP;
`,`uniform vec3 uWaterAbsorption;uniform vec3 uCameraForward;uniform int uDepthAvailable;
uniform highp int uSnellReceiver;uniform int uSnellProjection;uniform float uTransmissionLevel;
uniform int uPlanarEnabled,uReflectPass;uniform float uReflectClipY,uPlanarLevel;uniform mat4 uPlanarVP;
`],
    [`  if((uReflectPass==1&&vWorld.y<uReflectClipY)||(uReflectPass==2&&vWorld.y>uReflectClipY))discard;
  if(uWire==1){fragColor=vec4(.22,.91,.94,1.);return;}
`,`  if((uReflectPass==1&&vWorld.y<uReflectClipY)||(uReflectPass==2&&vWorld.y>uReflectClipY))discard;
  if(uSnellReceiver==1&&vWorld.y>uTransmissionLevel)discard;
  if(uWire==1){fragColor=vec4(.22,.91,.94,1.);return;}
`],
    [`  if(uMaterialKind!=43&&uMaterialKind!=46){
   if(viewUnderwater){
    // Eye already in water: geometry BEFORE the actual exit (or below
`,`  if(uMaterialKind!=43&&uMaterialKind!=46){
   if(uSnellReceiver==1){
    // True flat-interface receiver projection (not a mirrored camera):
    // vWorld remains the actual opaque point and only clip position warps.
    submergedDepth=max(.00001,uTransmissionLevel-vWorld.y);
    l=-refract(-airL,vec3(0.,1.,0.),1./1.333);
    vec2 uv=gl_FragCoord.xy/max(uResolution.xy,vec2(1.));
    vec4 nearPoint=inverse(uVP)*vec4(uv*2.-1.,-1.,1.);
    vec3 airRay=normalize(nearPoint.xyz/max(1e-8,nearPoint.w)-uEye);
    v=-refract(airRay,vec3(0.,1.,0.),1./1.333);
   }else if(viewUnderwater){
    // Eye already in water: geometry BEFORE the actual exit (or below
`],
    [`    float zSurface=dot(vWorld-uEye,uCameraForward);
    if(uDepthAvailable==1&&!drop&&tr.y<-.01){
      vec3 receiver=opaqueWorld(uv,invVP);
`,`    float zSurface=dot(vWorld-uEye,uCameraForward);
    if(uDepthAvailable==1&&!drop&&uSnellProjection==1){
      // The receiver depth stores the apparent distance from the eye
      // along the air ray; subtract the air leg to recover water length.
      vec3 apparent=opaqueWorld(uv,invVP),ad=normalize(apparent-uEye);
      float ta=(uTransmissionLevel-uEye.y)/min(-.0001,ad.y);
      if(texture(uOpaqueDepth,uv).r<.99999)len=max(.00001,length(apparent-uEye)-ta);
    }else if(uDepthAvailable==1&&!drop&&tr.y<-.01){
      vec3 receiver=opaqueWorld(uv,invVP);
`]
  ],
  SHADOW_VERT: [
    [`layout(location=0) in vec3 aPos;
uniform mat4 uMVP,uDepthModel;
out float vDepthWorldY;
void main(){gl_Position=uMVP*vec4(aPos,1.);vDepthWorldY=(uDepthModel*vec4(aPos,1.)).y;}`,`layout(location=0) in vec3 aPos;
uniform mat4 uMVP,uDepthModel,uWarpVP;uniform highp int uDepthClip;uniform float uDepthClipY;uniform vec3 uWarpEye;
vec3 waterWarp(vec3 q,vec3 eye,float level){
  if(q.y>=level||eye.y<=level+.001)return q;
  vec2 h=q.xz-eye.xz;float d=length(h),ha=eye.y-level,hw=level-q.y;
  if(d<1e-6)return q;
  float lo=0.,hi=d;
  for(int j=0;j<14;j++){float x=(lo+hi)*.5,y=d-x;float a=x/sqrt(x*x+ha*ha),b=1.333*y/sqrt(y*y+hw*hw);if(a<b)lo=x;else hi=x;}
  float x=(lo+hi)*.5;vec2 hx=h*x/d;
  vec3 airRay=vec3(hx.x,-ha,hx.y);
  float waterLen=sqrt((d-x)*(d-x)+hw*hw);
  return eye+normalize(airRay)*(length(airRay)+waterLen);
}
out float vDepthWorldY;
void main(){vec4 w=uDepthModel*vec4(aPos,1.);gl_Position=uDepthClip==3?uWarpVP*vec4(waterWarp(w.xyz,uWarpEye,uDepthClipY),1.):uMVP*vec4(aPos,1.);vDepthWorldY=w.y;}`]
  ],
  SHADOW_FRAG: [
    [`precision highp float;
in float vDepthWorldY;uniform int uDepthClip;uniform float uDepthClipY;
void main(){if((uDepthClip==1&&vDepthWorldY<uDepthClipY)||(uDepthClip==2&&vDepthWorldY>uDepthClipY))discard;}`,`precision highp float;
in float vDepthWorldY;uniform highp int uDepthClip;uniform float uDepthClipY;
void main(){if((uDepthClip==1&&vDepthWorldY<uDepthClipY)||((uDepthClip==2||uDepthClip==3)&&vDepthWorldY>uDepthClipY))discard;}`]
  ]
 };
 for(const [name,changes] of Object.entries(edits)){
  for(const [from,to] of changes){
   if(sources[name].split(from).length!==2)throw Error('CineForge flat Snell shader anchor changed: '+name);
   sources[name]=sources[name].replace(from,to);
  }
 }
 return snellShaderSources=Object.freeze(sources);
}

function compile(gl, kind, source){
 const shader=gl.createShader(kind);gl.shaderSource(shader,source);gl.compileShader(shader);
 if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){const log=gl.getShaderInfoLog(shader);gl.deleteShader(shader);throw Error('CineForge shader: '+log);}
 return shader;
}
function makeProgram(gl, vs, fs){
 const v=compile(gl,gl.VERTEX_SHADER,vs),f=compile(gl,gl.FRAGMENT_SHADER,fs);
 const p=gl.createProgram();gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);
 gl.deleteShader(v);gl.deleteShader(f);
 if(!gl.getProgramParameter(p,gl.LINK_STATUS)){const log=gl.getProgramInfoLog(p);gl.deleteProgram(p);throw Error('CineForge link: '+log);}
 const uniforms={};
 const n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);
 for(let i=0;i<n;i++){const u=gl.getActiveUniform(p,i);uniforms[u.name]=gl.getUniformLocation(p,u.name);}
 return {p,uniforms};
}
// Only the lazily requested experimental program uses this transactional
// allocator: a failed fragment compile/link cannot leak optional shaders.
function makeInspectionProgram(gl,vs,fs){
 let v=null,f=null,p=null;try{
  v=compile(gl,gl.VERTEX_SHADER,vs);f=compile(gl,gl.FRAGMENT_SHADER,fs);
  p=gl.createProgram();if(!p)throw Error('Receptor experimental: reserva del programa');gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error('Receptor experimental: '+gl.getProgramInfoLog(p));
  const uniforms={};const n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);
  for(let i=0;i<n;i++){const u=gl.getActiveUniform(p,i);uniforms[u.name]=gl.getUniformLocation(p,u.name);}
  return {p,uniforms};
 }catch(error){if(p)gl.deleteProgram(p);throw error;}
 finally{if(v)gl.deleteShader(v);if(f)gl.deleteShader(f);}
}
const sub=(a,b)=>a.map((v,i)=>v-b[i]), add=(a,b)=>a.map((v,i)=>v+b[i]),mul=(a,s)=>a.map(v=>v*s);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>{const len=Math.hypot(...a);return len>1e-8?mul(a,1/len):[0,1,0];};
const vec=(v,def)=>v && v.length===3?v:def;
const identityScale=[1,1,1],zero=[0,0,0];
const srgb=(c,def=[.5,.5,.5])=>{
 if(typeof c==='string' && /^#[0-9a-f]{6}$/i.test(c))return [parseInt(c.slice(1,3),16)/255,parseInt(c.slice(3,5),16)/255,parseInt(c.slice(5,7),16)/255];
 return vec(c,def);
};
/** Native GLES and browser WebGL2 consume exactly the same packed light data. */
export function rasterPointLights(lights){
 const result=[];
 if(!Array.isArray(lights))return result;
 if(extendedLightingRequested({lights}))return normalizeExtendedLights(lights);
 for(const light of lights.slice(0,LEGACY_POINT_LIGHT_SLOTS)){
  const position=light?.position,color=srgb(light?.color,[1,1,1]),intensity=light?.intensity;
  if(!position||position.length!==3||!Array.from(position).every(Number.isFinite)||!Array.from(color).every(Number.isFinite)||!Number.isFinite(intensity)||intensity<0)continue;
  result.push({position:Array.from(position),color:Array.from(color,c=>Math.max(0,Math.min(1,c))),intensity});
 }
 return result;
}
const finite=(v,def)=>Number.isFinite(v)?v:def;
const isClearWater=kind=>kind==='water-clear-pool'||kind==='water-clear-droplet';
const opticalAbsorption=mat=>waterOpticalCoefficients(mat)??[-1,-1,-1];
const radians=x=>x*Math.PI/180;
export const rasterMaterialKind=kind=>kind==='ice'||kind==='glacial-ice'?18:kind==='snow'?19:kind==='shell-nacre'?20:kind==='shell-nacre-interior'?21:kind==='phase-pigment-worn'?22:kind==='phase-laminate-worn'?23:kind==='weathered-masonry'||kind==='stained-masonry'?24:kind==='rain-stained-masonry'?25:kind==='sedimentary-rock'||kind==='weathered-limestone'?26:kind==='sedimentary-rock-grain'?27:kind==='mineral-microfacet'?28:kind==='mineral-microfacet-varied'?29:kind==='leaf-surface-parity'?30:kind==='leaf-thin-parity'?31:kind==='leaf-reflect-parity'?32:kind==='glazed-ceramic'?33:kind==='woven-linen'?34:kind==='tactile-linen'?39:kind==='planed-wood'?35:kind==='speckled-glaze'?36:kind==='planed-wood-varied'?37:kind==='tactile-glaze'?38:kind==='water-surface-parity'?40:kind==='machined-metal'?41:kind==='brushed-metal'?42:kind==='water-clear-pool'?43:kind==='water-clear-droplet'?46:kind==='planetary-surface'?47:kind==='orbital-clouds'?48:kind==='atmosphere-shell'?49:kind==='weathered-cut-stone'?50:0;
// Keep recently hidden/A-B geometry warm, but never let retired animation
// frames retain unlimited buffers. Current-frame geometry is never budgeted
// down: this is retention only, not a quality or triangle limit.
const MESH_GRACE_EPOCHS=2, MESH_STALE_BYTES=32*1024*1024, MESH_STALE_ENTRIES=512;
const GL_ERROR_NAMES={0x0500:'GL_INVALID_ENUM',0x0501:'GL_INVALID_VALUE',0x0502:'GL_INVALID_OPERATION',0x0505:'GL_OUT_OF_MEMORY',0x0506:'GL_INVALID_FRAMEBUFFER_OPERATION',0x9242:'CONTEXT_LOST_WEBGL'};


export class Renderer {
 /** Viewer-facing asynchronous startup. The old synchronous constructor is
  * still supported by direct callers, tests and native source consumers. */
 static async createAsync(canvas,{signal,onStatus,yieldToMain,maxWaitMs,shaderProfile=null,initialFrame,abandonSignal}={}){
  let r;try{
   if(shaderProfile!==null&&shaderProfile!==GENERIC_OPAQUE_PROFILE)throw Error('Unknown experimental raster shader profile');
   const generic=shaderProfile===GENERIC_OPAQUE_PROFILE;
   if(generic)assertGenericOpaqueFrame(initialFrame);
   if(signal?.aborted||abandonSignal?.aborted)throw Object.assign(Error('Preparación WebGL cancelada'),{name:'AbortError'});
   try{onStatus?.({state:'initializing',message:'Inicializando WebGL2…'});}catch{}
   await (yieldToMain??(ms=>new Promise(resolve=>setTimeout(resolve,ms))))(0);
   if(signal?.aborted||abandonSignal?.aborted)throw Object.assign(Error('Preparación WebGL cancelada'),{name:'AbortError'});
   if(generic)assertGenericOpaqueFrame(initialFrame);
   r=new Renderer(canvas,{deferPrograms:true});
   if(generic)genericOpaqueRenderers.add(r);
   await r._prepareBaseProgramsAsync({signal,onStatus,yieldToMain,maxWaitMs,abandonSignal});
   if(generic)assertGenericOpaqueFrame(initialFrame);
   return r;
  }catch(error){r?.dispose();throw error;}
 }
 constructor(canvas,{deferPrograms=false}={}){
  this.canvas=canvas;
  this.gl=canvas.getContext('webgl2',{alpha:false,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'})||canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true,powerPreference:'default'});
  if(!this.gl)throw Error('WebGL2 is required (hardware acceleration may be disabled).');
  const g=this.gl;
  this._disposed=false;this._asyncProgramMode=deferPrograms;this._programJobs=new Map();this._programAbort=new AbortController();
  this._waterPresentProgram=null;this._bloomProgramBundle=null;
  this.program=deferPrograms?null:makeProgram(g,VERTEX,FRAGMENT);
  this.depth=deferPrograms?null:makeProgram(g,SHADOW_VERT,SHADOW_FRAG);
  this.rasterBeamPrograms=null;this.atmospherePrograms=null;this.snellShaders=null;this.clearcoatProgram=null;this.energySubstrateProgram=null;this.extendedLightingProgram=null;this.inspectionReceiver=null;this.inspectionAbove=null;this.inspectionReceiverEpoch=0;
  this.sky=deferPrograms?null:makeProgram(g,SKY_VERT,SKY_FRAG);
  this.skyVAO=g.createVertexArray();
  this.cache=new WeakMap();this.resources=new Set();this.vertexColorProgram=null;
  this._meshEpoch=0;this._meshRenderDepth=0;this._meshFrameUpload=null;
  this.shadowSize=0;this.shadowTexture=null;this.shadowFBO=null;this.submergedShadowSize=0;this.submergedShadowTexture=null;this.submergedShadowFBO=null;this.poolOpaqueTexture=null;this.planarTexture=null;this.opaqueDepthTexture=null;this.opaqueDepthFBO=null;this.opaqueDepthSize=null;this.surfaceDepthTexture=null;this.surfaceDepthFBO=null;this.surfaceDepthSize=null;this.transmissionDepthTexture=null;this.transmissionDepthFBO=null;this.transmissionDepthSize=null;this.transmissionTexture=null;
  this.bloom=null;this.captureFBO=null;this.captureSizes=new WeakMap();this.waterColor=null;
  this.stats={drawCalls:0,triangles:0,uploadedMeshes:0,cpuMs:0,shadowMap:0};
  this.diagnosticFrame=0;this.lastGlCheckTime=0;
  if(!this.skyVAO)throw this._glFailure('inicialización','no se pudo reservar el VAO del cielo');
  g.clearColor(0,0,0,1);g.clearDepth(1);g.depthFunc(g.LEQUAL);
  this._checkGl('inicialización de WebGL2');
 }
 /** Shared transactional per-context jobs. A superseded caller can stop
  * waiting without cancelling another caller's identical shader job. */
 _prepareProgramGroup(key,specs,install,options={}){
  if(this._disposed)return Promise.reject(Error('Renderer WebGL2 liberado'));
  let job=this._programJobs.get(key);
  if(!job){
   const {onStatus,yieldToMain,maxWaitMs,abandonSignal}=options;
   job=(async()=>{
    const group=await makeProgramsAsync(this.gl,specs,{signal:this._programAbort.signal,onStatus:e=>{try{onStatus?.({...e,group:key});}catch{}},yieldToMain,maxWaitMs,abandonSignal});
    try{
     if(this._disposed||this.gl.isContextLost?.())throw Error('WebGL2 renderer/contexto ya no disponible');
     // A driver can report an error during status/uniform queries while the
     // link itself appears successful. Check once after the whole completed
     // group, before installing it or uploading any scene geometry.
     this._checkGl('preparación de programas WebGL2');
     install(group);return group;
    }catch(error){for(const p of Object.values(group))try{this.gl.deleteProgram(p.p);}catch{}throw error;}
   })();
   this._programJobs.set(key,job);
   job.then(()=>{if(this._programJobs.get(key)===job)this._programJobs.delete(key);},()=>{if(this._programJobs.get(key)===job)this._programJobs.delete(key);});
  }
  return awaitProgramJob(job,options.signal);
 }
 _prepareBaseProgramsAsync(options){
  if(this.program&&this.depth&&this.sky)return Promise.resolve();
  return this._prepareProgramGroup('base',[
   {key:'program',label:'materiales',vs:VERTEX,fs:genericOpaqueRenderers.has(this)?genericOpaqueFragment(FRAGMENT):FRAGMENT},
   {key:'depth',label:'sombras',vs:SHADOW_VERT,fs:SHADOW_FRAG},
   {key:'sky',label:'cielo',vs:SKY_VERT,fs:SKY_FRAG}
  ],group=>{this.program=group.program;this.depth=group.depth;this.sky=group.sky;},options);
 }
 /** Viewer-only cold route query. A legacy synchronous constructor/export
  * deliberately retains direct rendering. No GL calls or allocations here. */
 needsRestrictedPreviewPreparation(frame){
  if(!this._asyncProgramMode)return false;
  return (!this.rasterBeamPrograms&&!!rasterBeamUniforms(frame))||(!this.atmospherePrograms&&atmosphereFrameEnabled(frame))||
    (!this.energySubstrateProgram&&energySubstrateFrameEnabled(frame))||
    (!this.clearcoatProgram&&clearcoatFrameEnabled(frame));
 }
 /** Prewarm only optional shader families actually requested by this frame.
  * No geometry upload/draw, resolution changes, FBO allocation or quality
  * downgrade. Call with the selected camera/parameters before render().
  * Explicit inspection receiver programs remain opt-in in their own runtime. */
 async prepareFrameAsync(frame,options={}){
  if(genericOpaqueRenderers.has(this))assertGenericOpaqueFrame(frame,options);
  assertVertexColorPreviewDataBeforeRect(frame,options);assertOrdinaryRasterRectScope(frame,options);
  if(this._disposed)throw Error('Renderer WebGL2 liberado');
  const {signal,onStatus,yieldToMain,maxWaitMs,abandonSignal}=options,prep={signal,onStatus,yieldToMain,maxWaitMs,abandonSignal};
  if(signal?.aborted||abandonSignal?.aborted)throw Object.assign(Error('Preparación WebGL cancelada'),{name:'AbortError'});
  const rasterBeam=rasterBeamUniforms(frame,options);
  if(rasterBeam&&genericOpaqueRenderers.has(this))throw Error("Raster light beams require ordinary P program");
  vertexColorPreviewRoute(frame,options); // complete validation before allocation/wait
  await this._prepareBaseProgramsAsync(prep);
  if(abandonSignal?.aborted)throw Object.assign(Error('Preparación WebGL cancelada'),{name:'AbortError'});
  if(genericOpaqueRenderers.has(this))assertGenericOpaqueFrame(frame,options);
  assertVertexColorPreviewDataBeforeRect(frame,options);assertOrdinaryRasterRectScope(frame,options);
  const vertexColor=vertexColorPreviewRoute(frame,options); // fresh after await; never use stale zero-ness
  if(vertexColor){
   if(vertexColorNeedsShader(vertexColor)&&!this.vertexColorProgram){const src=vertexColorRasterSources(rasterShaderSources(false),true);await this._prepareProgramGroup('vertex-color',[{key:'color',label:'color continuo por vértice experimental',vs:src.VERTEX,fs:src.FRAGMENT}],x=>{this.vertexColorProgram=x.color;},prep);}
   if(genericOpaqueRenderers.has(this))assertGenericOpaqueFrame(frame,options);
   assertVertexColorPreviewDataBeforeRect(frame,options);assertOrdinaryRasterRectScope(frame,options);vertexColorPreviewRoute(frame,options);return this;
  }
  const env=frame.environment??{},objects=frame.objects??[];
  const finiteView=finiteDryPreview(frame,{inspection:options.inspectionReceiver===true,reflection:!!options._reflectionPass,transmission:!!options._transmissionPass});
  const ext=finiteView?.lights??extendedLightingRoute(frame,{inspection:options.inspectionReceiver===true,reflection:!!options._reflectionPass,transmission:!!options._transmissionPass});
  const jobs=[],group=(key,specs,install)=>jobs.push(this._prepareProgramGroup(key,specs,install,prep));
  let schedulingFailure;try{
  if(rasterBeam&&!this.rasterBeamPrograms){const src=rasterLightBeamProgramSources();group('raster-light-beams',[{key:'color',label:'haces de luz materiales',vs:src.VERTEX,fs:src.FRAGMENT},{key:'sky',label:'haces de luz cielo',vs:src.SKY_VERT,fs:src.SKY_FRAG}],x=>{this.rasterBeamPrograms=x;});}
  if(ext&&!this.extendedLightingProgram){group('extended',[{key:'color',label:'luces ampliadas',vs:VERTEX,fs:this._extendedLightingFragment()}],x=>{this.extendedLightingProgram=x.color;});}
  if(atmosphereFrameEnabled(frame)&&!this.atmospherePrograms){const src=rasterAtmosphereShaderSources(true);group('atmosphere',[{key:'color',label:'atmósfera materiales',vs:src.VERTEX,fs:src.FRAGMENT},{key:'sky',label:'atmósfera cielo',vs:src.SKY_VERT,fs:src.SKY_FRAG}],x=>{this.atmospherePrograms=x;});}
  if(energySubstrateFrameEnabled(frame)&&!this.energySubstrateProgram){const src=energySubstrateRasterSources(rasterShaderSources(false),true);group('substrate',[{key:'color',label:'sustrato',vs:src.VERTEX,fs:src.FRAGMENT}],x=>{this.energySubstrateProgram=x.color;});}
  if(clearcoatFrameEnabled(frame)&&!this.clearcoatProgram){const src=clearcoatRasterSources(rasterShaderSources(false),true);group('clearcoat',[{key:'color',label:'barniz',vs:src.VERTEX,fs:src.FRAGMENT}],x=>{this.clearcoatProgram=x.color;});}
  const directWater=!!(options._reflectionPass||options._transmissionPass||objects.some(o=>o&&o.visible!==false&&isClearWater(o.material?.kind)));
  if(directWater){
   if(!this._waterPresentProgram&&!this.waterColor?.present)group('water-present',[{key:'present',label:'composición agua',vs:SKY_VERT,fs:WATER_COLOR_PRESENT_FRAG}],x=>{this._waterPresentProgram=x.present;});
   const aspect=finite(options.aspect,this.canvas.width/Math.max(1,this.canvas.height));
   const transmission=options._transmissionPass?.projection==='planar-snell'?options._transmissionPass:waterRefractionCamera(frame,aspect);
   if(transmission?.projection==='planar-snell'&&!this.snellShaders){const src=rasterShaderSources(true);group('snell',[{key:'program',label:'refracción Snell',vs:src.VERTEX,fs:src.FRAGMENT},{key:'depth',label:'profundidad Snell',vs:src.SHADOW_VERT,fs:src.SHADOW_FRAG}],x=>{this.snellShaders=x;});}
  }else if(!this._bloomProgramBundle&&!this.bloom&&this.gl.getExtension?.('EXT_color_buffer_float')){
   const b=extendedLightingPreviewBloom(env,bloomUniforms(env),!!ext);
   const transparent=objects.some(o=>o?.mesh&&o.visible!==false&&(Math.max(0,Math.min(1,finite(o.material?.opacity,1)))<0.999||[48,49].includes(rasterMaterialKind(o.material?.kind))));
   if(b.intensity>0||transparent)group('bloom',[{key:'bright',label:'bloom brillante',vs:SKY_VERT,fs:BLOOM_BRIGHT_FRAG},{key:'blur',label:'bloom filtro',vs:SKY_VERT,fs:BLOOM_BLUR_FRAG},{key:'composite',label:'bloom compuesto',vs:SKY_VERT,fs:BLOOM_COMPOSITE_FRAG}],x=>{this._bloomProgramBundle=x;});
  }
  }catch(error){if(!abandonSignal)throw error;schedulingFailure=error;}
  // The startup owner must not dispose a context while sibling native
  // groups from the same frame are still compiling. Default callers retain
  // their previous Promise.all behavior.
  if(abandonSignal){
   const results=await Promise.allSettled(jobs),failures=results.filter(r=>r.status==='rejected');
   if(failures.length)throw (failures.find(r=>r.reason?.nativeCompilationUncertain)||failures[0]).reason;
   if(schedulingFailure)throw schedulingFailure;
  }else await Promise.all(jobs);
  if(genericOpaqueRenderers.has(this))assertGenericOpaqueFrame(frame,options);assertVertexColorPreviewDataBeforeRect(frame,options);assertOrdinaryRasterRectScope(frame,options);if(vertexColorPreviewRoute(frame,options))throw Error('Vertex color P: authored route changed during preparation');if(rasterBeamUniforms(frame,options)&&!this.rasterBeamPrograms)throw Error('Raster light beams: authored route changed during preparation');return this;
 }
 _ensureRasterBeamPrograms(){
  if(!this.rasterBeamPrograms){
   if(this._asyncProgramMode)throw Error("Raster light beams: prepareFrameAsync required before drawing");
   const src=rasterLightBeamProgramSources(),g=this.gl;let color=null,sky=null;
   try{color=makeInspectionProgram(g,src.VERTEX,src.FRAGMENT);sky=makeInspectionProgram(g,src.SKY_VERT,src.SKY_FRAG);this.rasterBeamPrograms={color,sky};}
   catch(error){if(color)g.deleteProgram(color.p);if(sky)g.deleteProgram(sky.p);throw error;}
  }return this.rasterBeamPrograms;
 }
 _ensureVertexColorProgram(){
  if(!this.vertexColorProgram){
   if(this._asyncProgramMode)throw Error('Vertex color P: prepareFrameAsync required before drawing');
   const src=vertexColorRasterSources(rasterShaderSources(false),true);
   try{this.vertexColorProgram=makeInspectionProgram(this.gl,src.VERTEX,src.FRAGMENT);}
   catch(error){throw Error('Vertex color P: '+(error?.message??error));}
  }
  return this.vertexColorProgram;
 }
 _ensureAtmospherePrograms(){
  if(!this.atmospherePrograms){
   const src=rasterAtmosphereShaderSources(true),g=this.gl;
   const color=makeInspectionProgram(g,src.VERTEX,src.FRAGMENT);
   try{this.atmospherePrograms={color,sky:makeInspectionProgram(g,src.SKY_VERT,src.SKY_FRAG)};}
   catch(error){g.deleteProgram(color.p);throw error;}
  }
  return this.atmospherePrograms;
 }
 _ensureEnergySubstrateProgram(){
  if(!this.energySubstrateProgram){
   const src=energySubstrateRasterSources(rasterShaderSources(false),true);
   try{this.energySubstrateProgram=makeInspectionProgram(this.gl,src.VERTEX,src.FRAGMENT);}
   catch(error){throw Error('Paired-Fresnel experimental P: '+(error?.message??error));}
  }
  return this.energySubstrateProgram;
 }
 _ensureClearcoatProgram(){
  if(!this.clearcoatProgram){
   const src=clearcoatRasterSources(rasterShaderSources(false),true);
   try{this.clearcoatProgram=makeInspectionProgram(this.gl,src.VERTEX,src.FRAGMENT);}
   catch(error){throw Error('Clearcoat experimental P: '+(error?.message??error));}
  }
  return this.clearcoatProgram;
 }
 _extendedLightingFragment(){
   let frag=FRAGMENT;
   frag=frag.replace(
    'uniform vec3 uPointPosition[8];\nuniform vec4 uPointColorIntensity[8];',
    'uniform vec3 uPointPosition[16];\nuniform vec4 uPointColorIntensity[16];\nuniform vec4 uPointSpotDir[16];\nuniform float uPointSpotInner[16];\nuniform vec4 uVolumetricParams,uVolumetricColor;\nuniform int uVolumetricSteps,uVolumetricFlags;'
   );
   frag=frag.replace(
    '  for(int i=0;i<8;i++){\n    if(i>=uPointCount||(uCameraMedium>0&&submerged))break;\n    vec3 delta=uPointPosition[i]-vWorld;\n    float dist2=dot(delta,delta);\n    if(dist2<1e-10)continue;\n    vec3 pl=delta*inversesqrt(dist2);',
    '  int nLocalLights=(uCameraMedium>0&&submerged)?0:min(uPointCount,16);\n  for(int i=0;i<nLocalLights;i++){\n    vec3 delta=uPointPosition[i]-vWorld;\n    float dist2=dot(delta,delta);\n    if(dist2<1e-10)continue;\n    vec3 pl=delta*inversesqrt(dist2);\n    float spot=1.;\n    if(uPointSpotDir[i].w>-1.5){\n      float cosTheta=dot(-pl,uPointSpotDir[i].xyz);\n      float st=clamp((cosTheta-uPointSpotDir[i].w)/max(uPointSpotInner[i]-uPointSpotDir[i].w,1e-4),0.,1.);\n      spot=st*st*(3.-2.*st);\n      if(spot<=0.)continue;\n    }'
   );
   frag=frag.replace(
    '    vec3 incident=linearColor*uPointColorIntensity[i].a/max(dist2,.0625);',
    '    vec3 incident=linearColor*(uPointColorIntensity[i].a*spot)/max(dist2,.0625);'
   );
   frag=frag.replace(
    '  vec3 finalCol=mix(col,air,fog);\n  if((viewUnderwater||uCameraMedium==2)&&submerged){',
    `  vec3 finalCol=mix(col,air,fog);
  if(uVolumetricParams.x>0.&&uVolumetricColor.a>0.&&!viewUnderwater&&!(uCameraMedium==2&&submerged)){
    float marchDist=min(dist,uVolumetricParams.z);
    float dens=uVolumetricParams.x,g=uVolumetricParams.y,g2=g*g,hFalloff=uVolumetricParams.w;
    float volT=1.;vec3 volL=vec3(0.);
    if((uVolumetricFlags&1)!=0&&uSunIntensity>0.){
      int vSteps=clamp(uVolumetricSteps,4,16);float ds=marchDist/float(vSteps);
      float sunCos=dot(dir,l);float sunDen=max(1e-4,1.+g2-2.*g*sunCos);float sunPhase=(1.-g2)/(4.*PI*sunDen*sqrt(sunDen));
      vec3 volSunEnergy=uLightingParity==1?uSunColor*(uSunIntensity*2.2):sun;
      float jitter=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      for(int si=0;si<vSteps;si++){
        if(volT<.02)break;
        vec3 q=uEye+dir*((float(si)+jitter)*ds);float rho=dens*exp(-max(0.,q.y)*hFalloff);float vis=1.;
        if(uShadowEnabled==1){
          vec4 lp=uLightVP*vec4(q,1.);vec3 sp=lp.xyz/max(lp.w,1e-5)*.5+.5;
          if(all(greaterThanEqual(sp.xy,vec2(0.)))&&all(lessThanEqual(sp.xy,vec2(1.)))&&sp.z>=0.&&sp.z<=1.){vis=sp.z-.002<=textureLod(uShadow,sp.xy,0.).r?1.:0.;}
        }
        float stepT=exp(-rho*ds);volL+=volT*uVolumetricColor.rgb*volSunEnergy*(sunPhase*vis*uVolumetricColor.a*(1.-stepT));volT*=stepT;
      }
    }else{float avgRho=dens*exp(-max(0.,(uEye.y+vWorld.y)*.5)*hFalloff);volT=exp(-avgRho*marchDist);}
    if((uVolumetricFlags&2)!=0&&uPointCount>0){
      float lg=g*.85,lg2=lg*lg;int nVolLights=min(uPointCount,16);
      for(int li=0;li<nVolLights;li++){
        vec3 toL=uPointPosition[li]-uEye;float tNear=clamp(dot(toL,dir),0.,marchDist);vec3 qNear=uEye+dir*tNear;
        vec3 ld=uPointPosition[li]-qNear;float h2=dot(ld,ld)+.35;float h=sqrt(h2);
        float integral=(atan((marchDist-tNear)/h)-atan(-tNear/h))/h;float spot=1.;
        vec3 lDir=ld*inversesqrt(max(dot(ld,ld),1e-6));
        if(uPointSpotDir[li].w>-1.5){
          float ct=dot(-lDir,uPointSpotDir[li].xyz);
          float st=clamp((ct-uPointSpotDir[li].w)/max(uPointSpotInner[li]-uPointSpotDir[li].w,1e-4),0.,1.);
          spot=st*st*(3.-2.*st);if(spot<=0.)continue;
        }
        float lCos=dot(dir,lDir);float lDen=max(1e-4,1.+lg2-2.*lg*lCos);float lPhase=(1.-lg2)/(4.*PI*lDen*sqrt(lDen));
        float rho=dens*exp(-max(0.,qNear.y)*hFalloff);float attenT=exp(-rho*tNear);
        vec3 lc=clamp(uPointColorIntensity[li].rgb,0.,1.);
        vec3 lLin=mix(lc/12.92,pow((lc+.055)/1.055,vec3(2.4)),step(vec3(.04045),lc));
        volL+=attenT*uVolumetricColor.rgb*min(lLin*(uPointColorIntensity[li].a*spot*lPhase*integral*rho*uVolumetricColor.a),vec3(4.));
      }
    }
    finalCol=finalCol*volT+volL;
  }
  if((viewUnderwater||uCameraMedium==2)&&submerged){`
   );
   return frag;
 }
 _ensureExtendedLightingProgram(){
  if(!this.extendedLightingProgram){
   try{this.extendedLightingProgram=makeInspectionProgram(this.gl,VERTEX,this._extendedLightingFragment());}
   catch(error){throw Error('Extended lighting/volumetric P: '+(error?.message??error));}
  }
  return this.extendedLightingProgram;
 }
 _ensureSnellShaders(){
  if(!this.snellShaders){
   const src=rasterShaderSources(true),program=makeProgram(this.gl,src.VERTEX,src.FRAGMENT);
   try{this.snellShaders={program,depth:makeProgram(this.gl,src.SHADOW_VERT,src.SHADOW_FRAG)};}
   catch(error){this.gl.deleteProgram(program.p);throw error;}
  }
  return this.snellShaders;
 }
 // Called only by an explicit viewer diagnostic choice. Both programs are
 // imported lazily and each compiles only at its first eligible own-medium draw.
 async prepareInspectionReceiver(){
  if(genericOpaqueRenderers.has(this))throw Error('Generic opaque raster profile cannot prepare inspection receiver');
  if(this.inspectionReceiver&&this.inspectionAbove)return true;
  const epoch=this.inspectionReceiverEpoch;
  const [{createInspectionReceiverRuntime},{createInspectionAboveRuntime}]=await Promise.all([import('./inspection-receiver-runtime.js'),import('./inspection-above-runtime.js')]);
  if(epoch!==this.inspectionReceiverEpoch||this.gl.isContextLost())return false;
  const options={makeProgram:makeInspectionProgram,checkGl:stage=>this._checkGl(stage)};
  if(!this.inspectionReceiver)this.inspectionReceiver=createInspectionReceiverRuntime(this.gl,options);
  if(!this.inspectionAbove)this.inspectionAbove=createInspectionAboveRuntime(this.gl,options);
  return true;
 }
 releaseInspectionReceiver({disposeProgram=false}={}){
  ++this.inspectionReceiverEpoch;
  this.inspectionReceiver?.release({disposeProgram});
  this.inspectionAbove?.release({disposeProgram});
  if(disposeProgram){this.inspectionReceiver=null;this.inspectionAbove=null;}
 }
 _restoreAfterInspectionFailure(){
  const g=this.gl;if(g.isContextLost())throw this._glFailure('receptor experimental','CONTEXT_LOST_WEBGL');
  // An optional draw may fail after setting a render target or mask. Restore
  // the normal entry state before redrawing exactly the same base frame.
  g.activeTexture(g.TEXTURE0);g.bindFramebuffer(g.FRAMEBUFFER,null);g.bindVertexArray(null);g.colorMask(true,true,true,true);g.depthMask(true);g.disable(g.BLEND);g.disable(g.CULL_FACE);g.disable(g.POLYGON_OFFSET_FILL);
  try{this._checkGl('recuperación del receptor experimental');}catch(error){if(g.isContextLost())throw error;}
 }
 _glFailure(stage,message){
  const s=this.stats||{};
  return Error('WebGL2 '+stage+': '+message+' · '+(s.uploadedMeshes||0)+' mallas subidas, '+(s.drawCalls||0)+' llamadas de dibujo, '+(s.triangles||0)+' triángulos; '+(this.resources?.size||0)+' mallas en memoria.');
 }
 /** Explicit errors distinguish a valid raster frame from failed GPU work.
  * Query at construction, first scene/frame, then periodically. No gl.finish,
  * pixel readback, or per-draw getError on the animation path. */
 _checkGl(stage){
  const g=this.gl;
  if(g.isContextLost())throw this._glFailure(stage,'CONTEXT_LOST_WEBGL (contexto gráfico perdido)');
  if(typeof g.getError!=='function')return;
  const noError=g.NO_ERROR??0,codes=[];
  for(let i=0;i<8;i++){const code=g.getError();if(code===noError)break;codes.push(code);}
  if(codes.length)throw this._glFailure(stage,[...new Set(codes)].map(code=>GL_ERROR_NAMES[code]||('GL_ERROR 0x'+Number(code).toString(16))).join(', '));
 }
 _shadow(size){
  const g=this.gl;
  size=Math.min(size,g.getParameter(g.MAX_TEXTURE_SIZE));
  if(size===this.shadowSize && this.shadowTexture)return;
  if(this.shadowTexture)g.deleteTexture(this.shadowTexture);
  if(this.shadowFBO)g.deleteFramebuffer(this.shadowFBO);
  this.shadowTexture=g.createTexture();this.shadowFBO=g.createFramebuffer();
  if(!this.shadowTexture||!this.shadowFBO){
   if(this.shadowTexture)g.deleteTexture(this.shadowTexture);if(this.shadowFBO)g.deleteFramebuffer(this.shadowFBO);
   this.shadowTexture=this.shadowFBO=null;this.shadowSize=0;
   this._checkGl('reserva del mapa de sombras');throw this._glFailure('reserva del mapa de sombras','no se pudo reservar textura/framebuffer');
  }
  g.bindTexture(g.TEXTURE_2D,this.shadowTexture);
  g.texImage2D(g.TEXTURE_2D,0,g.DEPTH_COMPONENT24,size,size,0,g.DEPTH_COMPONENT,g.UNSIGNED_INT,null);
  g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.NEAREST);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.NEAREST);
  g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);
  g.bindFramebuffer(g.FRAMEBUFFER,this.shadowFBO);
  g.framebufferTexture2D(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.TEXTURE_2D,this.shadowTexture,0);
  g.drawBuffers([g.NONE]);g.readBuffer(g.NONE);
  const status=g.checkFramebufferStatus(g.FRAMEBUFFER);
  g.bindFramebuffer(g.FRAMEBUFFER,null);
  if(status!==g.FRAMEBUFFER_COMPLETE){g.deleteFramebuffer(this.shadowFBO);g.deleteTexture(this.shadowTexture);this.shadowFBO=this.shadowTexture=null;this.shadowSize=0;return;}
  this.shadowSize=size;g.bindTexture(g.TEXTURE_2D,null);
 }
 _submergedShadow(size){
  const g=this.gl,key=size;
  if(this.submergedShadowSize===key&&this.submergedShadowFBO)return;
  if(this.submergedShadowTexture)g.deleteTexture(this.submergedShadowTexture);
  if(this.submergedShadowFBO)g.deleteFramebuffer(this.submergedShadowFBO);
  this.submergedShadowTexture=g.createTexture();this.submergedShadowFBO=g.createFramebuffer();this.submergedShadowSize=0;
  if(!this.submergedShadowTexture||!this.submergedShadowFBO){
   if(this.submergedShadowTexture)g.deleteTexture(this.submergedShadowTexture);
   if(this.submergedShadowFBO)g.deleteFramebuffer(this.submergedShadowFBO);
   this.submergedShadowTexture=this.submergedShadowFBO=null;return;
  }
  g.activeTexture(g.TEXTURE5);g.bindTexture(g.TEXTURE_2D,this.submergedShadowTexture);
  g.texImage2D(g.TEXTURE_2D,0,g.DEPTH_COMPONENT24,size,size,0,g.DEPTH_COMPONENT,g.UNSIGNED_INT,null);
  for(const [k,v] of [[g.TEXTURE_MIN_FILTER,g.NEAREST],[g.TEXTURE_MAG_FILTER,g.NEAREST],[g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE],[g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE]])g.texParameteri(g.TEXTURE_2D,k,v);
  g.bindFramebuffer(g.FRAMEBUFFER,this.submergedShadowFBO);
  g.framebufferTexture2D(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.TEXTURE_2D,this.submergedShadowTexture,0);
  g.drawBuffers([g.NONE]);g.readBuffer(g.NONE);
  const valid=g.checkFramebufferStatus(g.FRAMEBUFFER)===g.FRAMEBUFFER_COMPLETE;
  g.bindFramebuffer(g.FRAMEBUFFER,null);g.bindTexture(g.TEXTURE_2D,null);g.activeTexture(g.TEXTURE0);
  if(!valid){g.deleteFramebuffer(this.submergedShadowFBO);g.deleteTexture(this.submergedShadowTexture);this.submergedShadowFBO=this.submergedShadowTexture=null;return;}
  this.submergedShadowSize=key;
 }
 /** Capture current color for screen-space transmission/reflection. Native
  * multisampled draws cannot be copied directly on every GPU; resolve color
  * only into a single-sample RGBA8 texture first. Ordinary non-MSAA path
  * remains the original copy. Preserve the active texture and FBO bindings. */
 _captureSceneColor(texture,stage){
  const g=this.gl,w=this.canvas.width,h=this.canvas.height;
  const copy=()=>g.copyTexImage2D(g.TEXTURE_2D,0,g.RGBA,0,0,w,h,0);
  const samples=g.getParameter(g.SAMPLES)??0;
  const defaultDraw=g.getParameter(g.DRAW_FRAMEBUFFER_BINDING)==null;
  const antialias=defaultDraw&&g.getContextAttributes?.()?.antialias===true;
  if(!samples&&!antialias){copy();this._checkGl(stage);return;}
  this._checkGl(stage+' (antes de resolver)');
  const read=g.getParameter(g.READ_FRAMEBUFFER_BINDING),draw=g.getParameter(g.DRAW_FRAMEBUFFER_BINDING),buffer=g.getParameter(g.READ_BUFFER);
  let resolved=false;
  try{
   if(!this.captureFBO)this.captureFBO=g.createFramebuffer();
   if(this.captureFBO){
    const key=w+'x'+h;
    if(this.captureSizes.get(texture)!==key){
     g.texImage2D(g.TEXTURE_2D,0,g.RGBA8,w,h,0,g.RGBA,g.UNSIGNED_BYTE,null);
     this.captureSizes.set(texture,key);
    }
    g.bindFramebuffer(g.DRAW_FRAMEBUFFER,this.captureFBO);
    g.framebufferTexture2D(g.DRAW_FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,texture,0);
    g.drawBuffers([g.COLOR_ATTACHMENT0]);
    if(g.checkFramebufferStatus(g.DRAW_FRAMEBUFFER)===g.FRAMEBUFFER_COMPLETE){
     g.bindFramebuffer(g.READ_FRAMEBUFFER,read);
     if(buffer===g.NONE)g.readBuffer(read?g.COLOR_ATTACHMENT0:g.BACK);
     g.blitFramebuffer(0,0,w,h,0,0,w,h,g.COLOR_BUFFER_BIT,g.NEAREST);
     this._checkGl(stage+' (resolver MSAA)');resolved=true;
    }
   }
  }catch(error){if(g.isContextLost())throw error;}
  finally{
   if(this.captureFBO){g.bindFramebuffer(g.DRAW_FRAMEBUFFER,this.captureFBO);g.framebufferTexture2D(g.DRAW_FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,null,0);}
   g.bindFramebuffer(g.READ_FRAMEBUFFER,read);g.readBuffer(buffer);g.bindFramebuffer(g.DRAW_FRAMEBUFFER,draw);
  }
  // Some browser implementations resolve their default drawing buffer only
  // on copyTexImage2D. If the explicit color-only blit was unavailable, try
  // that path once; do not silently publish an incomplete black texture.
  if(!resolved){this.captureSizes.delete(texture);this._checkGl(stage+' (antes de copiar)');copy();}
  this._checkGl(stage);
 }
 /** Direct rendering into single-sample color textures avoids browser
  * default-buffer capture altogether. Targets share depth because their
  * scene draws are sequential; main A/B preserve depth while compositing.
  * Allocate just the roles requested and release on resize/dispose. */
 _waterColorTarget(role){
  const g=this.gl,w=this.canvas.width,h=this.canvas.height;
  if(this.waterColor&&(this.waterColor.w!==w||this.waterColor.h!==h))this._disposeWaterColor();
  if(!this.waterColor){
   const rb=g.createRenderbuffer();if(!rb)throw this._glFailure('agua fuera de pantalla','no se pudo reservar profundidad');
   this.waterColor={w,h,rb,targets:new Map(),present:null};
   try{
    g.bindRenderbuffer(g.RENDERBUFFER,rb);g.renderbufferStorage(g.RENDERBUFFER,g.DEPTH_COMPONENT24,w,h);g.bindRenderbuffer(g.RENDERBUFFER,null);
    this.waterColor.present=this._waterPresentProgram??makeProgram(g,SKY_VERT,WATER_COLOR_PRESENT_FRAG);
    if(this._asyncProgramMode)this._waterPresentProgram=this.waterColor.present;
    this._checkGl('reserva de agua fuera de pantalla');
   }catch(error){this._disposeWaterColor();throw error;}
  }
  const state=this.waterColor,existing=state.targets.get(role);if(existing)return existing;
  const tex=g.createTexture(),fbo=g.createFramebuffer();
  if(!tex||!fbo){if(tex)g.deleteTexture(tex);if(fbo)g.deleteFramebuffer(fbo);throw this._glFailure('agua fuera de pantalla','no se pudo reservar color');}
  try{
   g.activeTexture(g.TEXTURE6);g.bindTexture(g.TEXTURE_2D,tex);
   g.texImage2D(g.TEXTURE_2D,0,g.RGBA8,w,h,0,g.RGBA,g.UNSIGNED_BYTE,null);
   for(const [k,v] of [[g.TEXTURE_MIN_FILTER,g.LINEAR],[g.TEXTURE_MAG_FILTER,g.LINEAR],[g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE],[g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE]])g.texParameteri(g.TEXTURE_2D,k,v);
   g.bindFramebuffer(g.FRAMEBUFFER,fbo);g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,tex,0);
   g.framebufferRenderbuffer(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.RENDERBUFFER,state.rb);g.drawBuffers([g.COLOR_ATTACHMENT0]);g.readBuffer(g.COLOR_ATTACHMENT0);
   if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw this._glFailure('agua fuera de pantalla','framebuffer incompleto');
   this._checkGl('reserva de color para agua');
   const target={tex,fbo};state.targets.set(role,target);return target;
  }catch(error){g.deleteFramebuffer(fbo);g.deleteTexture(tex);throw error;}
  finally{g.bindFramebuffer(g.FRAMEBUFFER,null);g.bindTexture(g.TEXTURE_2D,null);g.activeTexture(g.TEXTURE0);}
 }
 _disposeWaterColor(){
  const state=this.waterColor;if(!state)return;const g=this.gl;
  for(const t of state.targets.values()){g.deleteFramebuffer(t.fbo);g.deleteTexture(t.tex);}
  g.deleteRenderbuffer(state.rb);if(state.present&&state.present!==this._waterPresentProgram)g.deleteProgram(state.present.p);this.waterColor=null;
 }
 /** A textured draw, not copy/blit/readback, initializes the color of a
  * second target without touching shared depth, or presents to the canvas. */
 _waterColorDraw(source,destination=null){
  if(!source||destination===source)throw this._glFailure('agua fuera de pantalla','origen y destino de color deben ser distintos');
  const g=this.gl,p=this.waterColor.present;
  g.bindFramebuffer(g.FRAMEBUFFER,destination?.fbo??null);g.viewport(0,0,this.canvas.width,this.canvas.height);
  g.disable(g.BLEND);g.disable(g.DEPTH_TEST);g.disable(g.CULL_FACE);g.depthMask(false);g.colorMask(true,true,true,true);
  g.useProgram(p.p);g.activeTexture(g.TEXTURE6);g.bindTexture(g.TEXTURE_2D,source.tex);this._u(p,'uSource','i',6);
  g.bindVertexArray(this.skyVAO);g.drawArrays(g.TRIANGLES,0,3);this.stats.drawCalls++;
  g.bindTexture(g.TEXTURE_2D,null);g.activeTexture(g.TEXTURE0);g.depthMask(true);g.enable(g.DEPTH_TEST);
  this._checkGl(destination?'composición de agua':'presentación de agua');
 }
 _waterDepth(width,height){
  const g=this.gl,key=width+'x'+height;
  if(this.opaqueDepthSize===key&&this.opaqueDepthFBO)return;
  if(this.opaqueDepthTexture)g.deleteTexture(this.opaqueDepthTexture);
  if(this.opaqueDepthFBO)g.deleteFramebuffer(this.opaqueDepthFBO);
  this.opaqueDepthTexture=g.createTexture();this.opaqueDepthFBO=g.createFramebuffer();
  g.activeTexture(g.TEXTURE3);g.bindTexture(g.TEXTURE_2D,this.opaqueDepthTexture);
  g.texImage2D(g.TEXTURE_2D,0,g.DEPTH_COMPONENT24,width,height,0,g.DEPTH_COMPONENT,g.UNSIGNED_INT,null);
  for(const [k,v] of [[g.TEXTURE_MIN_FILTER,g.NEAREST],[g.TEXTURE_MAG_FILTER,g.NEAREST],[g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE],[g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE]])g.texParameteri(g.TEXTURE_2D,k,v);
  g.bindFramebuffer(g.FRAMEBUFFER,this.opaqueDepthFBO);
  g.framebufferTexture2D(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.TEXTURE_2D,this.opaqueDepthTexture,0);
  g.drawBuffers([g.NONE]);g.readBuffer(g.NONE);
  const valid=g.checkFramebufferStatus(g.FRAMEBUFFER)===g.FRAMEBUFFER_COMPLETE;
  g.bindFramebuffer(g.FRAMEBUFFER,null);g.bindTexture(g.TEXTURE_2D,null);g.activeTexture(g.TEXTURE0);
  if(!valid){g.deleteFramebuffer(this.opaqueDepthFBO);g.deleteTexture(this.opaqueDepthTexture);this.opaqueDepthFBO=this.opaqueDepthTexture=null;return;}
  this.opaqueDepthSize=key;
 }
 _transmissionDepth(width,height){
  const g=this.gl,key=width+'x'+height;
  if(this.transmissionDepthSize===key&&this.transmissionDepthFBO)return;
  if(this.transmissionDepthTexture)g.deleteTexture(this.transmissionDepthTexture);
  if(this.transmissionDepthFBO)g.deleteFramebuffer(this.transmissionDepthFBO);
  this.transmissionDepthTexture=g.createTexture();this.transmissionDepthFBO=g.createFramebuffer();
  g.activeTexture(g.TEXTURE3);g.bindTexture(g.TEXTURE_2D,this.transmissionDepthTexture);
  g.texImage2D(g.TEXTURE_2D,0,g.DEPTH_COMPONENT24,width,height,0,g.DEPTH_COMPONENT,g.UNSIGNED_INT,null);
  for(const [k,v] of [[g.TEXTURE_MIN_FILTER,g.NEAREST],[g.TEXTURE_MAG_FILTER,g.NEAREST],[g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE],[g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE]])g.texParameteri(g.TEXTURE_2D,k,v);
  g.bindFramebuffer(g.FRAMEBUFFER,this.transmissionDepthFBO);
  g.framebufferTexture2D(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.TEXTURE_2D,this.transmissionDepthTexture,0);
  g.drawBuffers([g.NONE]);g.readBuffer(g.NONE);
  const valid=g.checkFramebufferStatus(g.FRAMEBUFFER)===g.FRAMEBUFFER_COMPLETE;
  g.bindFramebuffer(g.FRAMEBUFFER,null);g.bindTexture(g.TEXTURE_2D,null);g.activeTexture(g.TEXTURE0);
  if(!valid){g.deleteFramebuffer(this.transmissionDepthFBO);g.deleteTexture(this.transmissionDepthTexture);this.transmissionDepthFBO=this.transmissionDepthTexture=null;return;}
  this.transmissionDepthSize=key;
 }
 _surfaceDepth(width,height){
  const g=this.gl,key=width+'x'+height;
  if(this.surfaceDepthSize===key&&this.surfaceDepthFBO)return;
  if(this.surfaceDepthTexture)g.deleteTexture(this.surfaceDepthTexture);
  if(this.surfaceDepthFBO)g.deleteFramebuffer(this.surfaceDepthFBO);
  this.surfaceDepthTexture=g.createTexture();this.surfaceDepthFBO=g.createFramebuffer();
  g.activeTexture(g.TEXTURE4);g.bindTexture(g.TEXTURE_2D,this.surfaceDepthTexture);
  g.texImage2D(g.TEXTURE_2D,0,g.DEPTH_COMPONENT24,width,height,0,g.DEPTH_COMPONENT,g.UNSIGNED_INT,null);
  for(const [k,v] of [[g.TEXTURE_MIN_FILTER,g.NEAREST],[g.TEXTURE_MAG_FILTER,g.NEAREST],[g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE],[g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE]])g.texParameteri(g.TEXTURE_2D,k,v);
  g.bindFramebuffer(g.FRAMEBUFFER,this.surfaceDepthFBO);
  g.framebufferTexture2D(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.TEXTURE_2D,this.surfaceDepthTexture,0);
  g.drawBuffers([g.NONE]);g.readBuffer(g.NONE);
  const valid=g.checkFramebufferStatus(g.FRAMEBUFFER)===g.FRAMEBUFFER_COMPLETE;
  g.bindFramebuffer(g.FRAMEBUFFER,null);g.bindTexture(g.TEXTURE_2D,null);g.activeTexture(g.TEXTURE0);
  if(!valid){g.deleteFramebuffer(this.surfaceDepthFBO);g.deleteTexture(this.surfaceDepthTexture);this.surfaceDepthFBO=this.surfaceDepthTexture=null;return;}
  this.surfaceDepthSize=key;
 }
 _mesh(mesh){
  const g=this.gl;
  let m=this.cache.get(mesh);if(m){m.lastMeshEpoch=this._meshEpoch;return m;}
  if(!mesh || !mesh.positions || !mesh.normals || !mesh.indices)throw Error('Invalid procedural mesh');
  const growth=mesh.surfacePhase??mesh.growth;
  if(growth!=null&&(!(growth instanceof Float32Array)||growth.length!==mesh.positions.length/3||!growth.every(Number.isFinite)))throw Error('Invalid surface phase attribute');
  // Publish only a complete upload. If allocation or an upload throws, the
  // partial handles must not survive as uncached GPU resources.
  m={vao:null,vb:null,nb:null,ib:null,gb:null,wire:null};
  try{
   m.vao=g.createVertexArray();m.vb=g.createBuffer();m.nb=g.createBuffer();m.ib=g.createBuffer();m.gb=growth?g.createBuffer():null;
   if(!m.vao||!m.vb||!m.nb||!m.ib||(growth&&!m.gb)){
    this._checkGl('reserva de malla');throw this._glFailure('reserva de malla','no se pudo crear VAO/buffers');
   }
   g.bindVertexArray(m.vao);
   g.bindBuffer(g.ARRAY_BUFFER,m.vb);g.bufferData(g.ARRAY_BUFFER,mesh.positions,g.STATIC_DRAW);g.enableVertexAttribArray(0);g.vertexAttribPointer(0,3,g.FLOAT,false,0,0);
   g.bindBuffer(g.ARRAY_BUFFER,m.nb);g.bufferData(g.ARRAY_BUFFER,mesh.normals,g.STATIC_DRAW);g.enableVertexAttribArray(1);g.vertexAttribPointer(1,3,g.FLOAT,false,0,0);
   if(m.gb){g.bindBuffer(g.ARRAY_BUFFER,m.gb);g.bufferData(g.ARRAY_BUFFER,growth,g.STATIC_DRAW);g.enableVertexAttribArray(2);g.vertexAttribPointer(2,1,g.FLOAT,false,0,0);}
   g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,m.ib);const indices=mesh.indices instanceof Uint32Array?mesh.indices:new Uint32Array(mesh.indices);
   g.bufferData(g.ELEMENT_ARRAY_BUFFER,indices,g.STATIC_DRAW);
   let min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
   for(let i=0;i<mesh.positions.length;i+=3){for(let d=0;d<3;d++){const v=mesh.positions[i+d];min[d]=Math.min(min[d],v);max[d]=Math.max(max[d],v);}}
   g.bindVertexArray(null);
   Object.assign(m,{mesh,count:indices.length,indices,min,max,lastMeshEpoch:this._meshEpoch,createdMeshEpoch:this._meshEpoch,vertexCount:mesh.positions.length/3,positionSource:mesh.positions,normalSource:mesh.normals,indexSource:mesh.indices,
    bytes:(mesh.positions.byteLength??0)+(mesh.normals.byteLength??0)+indices.byteLength+(growth?.byteLength??0),wireBytes:0,wireEpoch:null});
  }catch(error){g.bindVertexArray(null);this._deleteMesh(m);throw error;}
  this.cache.set(mesh,m);this.resources.add(m);this.stats.uploadedMeshes++;
  if(this._meshFrameUpload){this._meshFrameUpload.meshes++;this._meshFrameUpload.bytes+=m.bytes;}
  return m;
 }
 // Per-instance color VAO shares the original mesh position/normal/index
 // buffers. No source geometry copy, no new vertices or secondary EBO.
 _vertexColorView(m,signedRGB){
  if(!(signedRGB instanceof Int8Array)||signedRGB.length!==m.vertexCount*3||m.mesh.positions!==m.positionSource||m.mesh.normals!==m.normalSource||m.mesh.indices!==m.indexSource)throw Error('Vertex color P: source mesh topology/arrays must remain immutable');
  const views=m.vertexColorViews??(m.vertexColorViews=new Set());
  for(const view of views)if(view.codes.length===signedRGB.length&&view.codes.every((value,i)=>value===signedRGB[i])){view.lastEpoch=this._meshEpoch;return view;}
  const g=this.gl,view={owner:m,vao:null,buffer:null,codes:signedRGB,bytes:signedRGB.byteLength,lastEpoch:this._meshEpoch,createdEpoch:this._meshEpoch};
  try{
   view.vao=g.createVertexArray();view.buffer=g.createBuffer();if(!view.vao||!view.buffer)throw Error('Vertex color P: unable to allocate color VAO/buffer');
   g.bindVertexArray(view.vao);
   g.bindBuffer(g.ARRAY_BUFFER,m.vb);g.enableVertexAttribArray(0);g.vertexAttribPointer(0,3,g.FLOAT,false,0,0);
   g.bindBuffer(g.ARRAY_BUFFER,m.nb);g.enableVertexAttribArray(1);g.vertexAttribPointer(1,3,g.FLOAT,false,0,0);
   g.bindBuffer(g.ARRAY_BUFFER,view.buffer);g.bufferData(g.ARRAY_BUFFER,signedRGB,g.STATIC_DRAW);g.enableVertexAttribArray(3);g.vertexAttribPointer(3,3,g.BYTE,true,0,0);
   g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,m.ib);g.bindVertexArray(null);this._checkGl('subida de color por vértice');
  }catch(error){g.bindVertexArray(null);if(view.vao)g.deleteVertexArray(view.vao);if(view.buffer)g.deleteBuffer(view.buffer);throw error;}
  views.add(view);m.bytes+=view.bytes;if(this._meshFrameUpload)this._meshFrameUpload.bytes+=view.bytes;this.stats.vertexColorUploads=(this.stats.vertexColorUploads??0)+1;
  return view;
 }
 _dropVertexColorView(m,view){
  if(!m.vertexColorViews?.delete(view))return;
  const g=this.gl;g.deleteVertexArray(view.vao);g.deleteBuffer(view.buffer);m.bytes-=view.bytes;
 }
 _wire(m){
  if(m.wire)return m.wire;
  const g=this.gl,idx=m.indices,lines=new Uint32Array(idx.length*2);
  for(let i=0,j=0;i<idx.length;i+=3){lines[j++]=idx[i];lines[j++]=idx[i+1];lines[j++]=idx[i+1];lines[j++]=idx[i+2];lines[j++]=idx[i+2];lines[j++]=idx[i];}
  const wire=g.createBuffer();if(!wire){this._checkGl('reserva de malla alámbrica');throw this._glFailure('reserva de malla alámbrica','no se pudo crear el buffer');}
  try{g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,wire);g.bufferData(g.ELEMENT_ARRAY_BUFFER,lines,g.STATIC_DRAW);}
  catch(error){g.deleteBuffer(wire);throw error;}
  m.wire=wire;m.wireBytes=lines.byteLength;m.wireEpoch=this._meshEpoch;
  if(this._meshFrameUpload){this._meshFrameUpload.bytes+=m.wireBytes;}
  return wire;
 }
 _deleteMesh(m){
  const g=this.gl;for(const view of m.vertexColorViews??[])this._dropVertexColorView(m,view);if(m.vao)g.deleteVertexArray(m.vao);for(const b of [m.vb,m.nb,m.ib,m.gb,m.wire])if(b)g.deleteBuffer(b);
 }
 _dropMesh(m){
  this._deleteMesh(m);this.cache.delete(m.mesh);this.resources.delete(m);
 }
 _pruneMeshFrame(success){
  const epoch=this._meshEpoch;
  if(!success){
   // A failed outer render may have allocated buffers that were never
   // validated by the batched GL check. Remove only allocations from it.
   for(const m of this.resources){
    if(m.createdMeshEpoch===epoch)this._dropMesh(m);
    else {
     if(m.wire&&m.wireEpoch===epoch){this.gl.deleteBuffer(m.wire);m.wire=null;m.wireBytes=0;m.wireEpoch=null;}
     for(const view of m.vertexColorViews??[])if(view.createdEpoch===epoch)this._dropVertexColorView(m,view);
    }
   }
   return;
  }
  let currentEntries=0,currentBytes=0,staleEntries=0,staleBytes=0,evictedMeshes=0,evictedBytes=0;
  const evict=m=>{evictedMeshes++;evictedBytes+=m.bytes+m.wireBytes;this._dropMesh(m);};
  const stale=[];
  for(const m of this.resources){
   for(const view of m.vertexColorViews??[])if(epoch-view.lastEpoch>1)this._dropVertexColorView(m,view);
   const age=epoch-m.lastMeshEpoch,bytes=m.bytes+m.wireBytes;
   if(age===0){currentEntries++;currentBytes+=bytes;}
   else if(age>MESH_GRACE_EPOCHS)evict(m);
   else{stale.push(m);staleEntries++;staleBytes+=bytes;}
  }
  if(staleEntries>MESH_STALE_ENTRIES||staleBytes>MESH_STALE_BYTES){
   // Oldest first, stable insertion order for equal ages. Current-frame
   // meshes can never enter this list, even in a very heavy scene.
   stale.sort((a,b)=>a.lastMeshEpoch-b.lastMeshEpoch);
   for(const m of stale){
    if(staleEntries<=MESH_STALE_ENTRIES&&staleBytes<=MESH_STALE_BYTES)break;
    staleEntries--;staleBytes-=m.bytes+m.wireBytes;evict(m);
   }
  }
  return {entries:currentEntries+staleEntries,bytes:currentBytes+staleBytes,currentEntries,currentBytes,staleEntries,staleBytes,evictedMeshes,evictedBytes,
   uploadedMeshes:this._meshFrameUpload.meshes,uploadedBytes:this._meshFrameUpload.bytes};
 }
 _u(p,name,type,value){const loc=p.uniforms[name];if(loc===undefined||loc===null)return;const g=this.gl;if(type==='m')g.uniformMatrix4fv(loc,false,value);else if(type==='v')g.uniform3fv(loc,value);else if(type==='v2')g.uniform2fv(loc,value);else if(type==='v4')g.uniform4fv(loc,value);else if(type==='fv')g.uniform1fv(loc,value);else if(type==='i')g.uniform1i(loc,value);else g.uniform1f(loc,value);}
 _ensureBloom(w,h){
  const g=this.gl;
  if(this.bloom&&this.bloom.w===w&&this.bloom.h===h)return this.bloom;
  this._disposeBloom();
  const hasFloat=Boolean(g.getExtension('EXT_color_buffer_float'));
  if(!hasFloat)return null;
  const ifmt=g.RGBA16F,type=g.HALF_FLOAT;
  const makeTarget=(tw,th,withDepth=false)=>{
   const tex=g.createTexture(),fbo=g.createFramebuffer(),rb=withDepth?g.createRenderbuffer():null;
   g.bindTexture(g.TEXTURE_2D,tex);
   g.texImage2D(g.TEXTURE_2D,0,ifmt,tw,th,0,g.RGBA,type,null);
   g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR);
   g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);
   g.bindFramebuffer(g.FRAMEBUFFER,fbo);
   g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,tex,0);
   if(rb){g.bindRenderbuffer(g.RENDERBUFFER,rb);g.renderbufferStorage(g.RENDERBUFFER,g.DEPTH_COMPONENT24,tw,th);g.framebufferRenderbuffer(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.RENDERBUFFER,rb);}
   const ok=g.checkFramebufferStatus(g.FRAMEBUFFER)===g.FRAMEBUFFER_COMPLETE;
   g.bindFramebuffer(g.FRAMEBUFFER,null);g.bindTexture(g.TEXTURE_2D,null);if(rb)g.bindRenderbuffer(g.RENDERBUFFER,null);
   if(!ok){g.deleteFramebuffer(fbo);g.deleteTexture(tex);if(rb)g.deleteRenderbuffer(rb);return null;}
   return {tex,fbo,rb,w:tw,h:th};
  };
  const bw=Math.max(1,w>>1),bh=Math.max(1,h>>1);
  const scene=makeTarget(w,h,true),ping=makeTarget(bw,bh,false),pong=makeTarget(bw,bh,false);
  if(!scene||!ping||!pong){
   for(const t of [scene,ping,pong])if(t){g.deleteFramebuffer(t.fbo);g.deleteTexture(t.tex);if(t.rb)g.deleteRenderbuffer(t.rb);}
   return null;
  }
  const {bright,blur,composite}=this._bloomProgramBundle??{bright:makeProgram(g,SKY_VERT,BLOOM_BRIGHT_FRAG),blur:makeProgram(g,SKY_VERT,BLOOM_BLUR_FRAG),composite:makeProgram(g,SKY_VERT,BLOOM_COMPOSITE_FRAG)};
  if(this._asyncProgramMode&&!this._bloomProgramBundle)this._bloomProgramBundle={bright,blur,composite};
  this.bloom={w,h,bw,bh,scene,ping,pong,bright,blur,composite};
  return this.bloom;
 }
 _disposeBloom(){
  if(!this.bloom)return;
  const g=this.gl,b=this.bloom;
  for(const t of [b.scene,b.ping,b.pong])if(t){g.deleteFramebuffer(t.fbo);g.deleteTexture(t.tex);if(t.rb)g.deleteRenderbuffer(t.rb);}
  for(const p of [b.bright,b.blur,b.composite])if(p&&!Object.values(this._bloomProgramBundle??{}).includes(p))g.deleteProgram(p.p);
  this.bloom=null;
 }
 _meshDraw(m,wire=false,vertexColorView=null){
  if(vertexColorView&&(wire||vertexColorView.owner!==m||!m.vertexColorViews?.has(vertexColorView)))throw Error('Vertex color P: invalid color VAO/pass');
  const g=this.gl;g.bindVertexArray(vertexColorView?.vao??m.vao);
  g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,wire?this._wire(m):m.ib);
  g.drawElements(wire?g.LINES:g.TRIANGLES,wire?m.count*2:m.count,g.UNSIGNED_INT,0);
  this.stats.drawCalls++;if(!wire)this.stats.triangles+=m.count/3;
 }
 /**
  * Render a deterministic frame. Canvas backing dimensions are controlled by
  * the caller (viewer/export); quality changes shadow sampling only.
  * CPU timing measures command submission, not GPU completion.
  */
 render(frame,options={}){
  if(genericOpaqueRenderers.has(this))assertGenericOpaqueFrame(frame,options);
  assertVertexColorPreviewDataBeforeRect(frame,options);assertOrdinaryRasterRectScope(frame,options);
  // Some direct validation callers borrow this method without constructing
  // a Renderer. Preserve their validation-only entry point.
  if(!Number.isInteger(this._meshEpoch))return Renderer.prototype._renderScoped.call(this,frame,options);
  // One epoch for the full frame, including recursive water reflection and
  // transmission, aerial capture and the experimental receiver fallback.
  const outer=this._meshRenderDepth++===0;
  if(outer){this._meshEpoch++;this._meshFrameUpload={meshes:0,bytes:0};}
  let result,success=false;
  try{result=this._renderScoped(frame,options);success=true;return result;}
  finally{
   this._meshRenderDepth--;
   if(outer){
    try{const cache=this._pruneMeshFrame(success);if(success)result.meshCache=cache;}
    finally{this._meshFrameUpload=null;}
   }
  }
 }
 _renderScoped(frame,options={}){
  // Fail closed before entering inspection fallback or touching GL.
  const vertexColor=vertexColorPreviewRoute(frame,options);
  if(vertexColor)return this._renderFrame(frame,options,null,null,vertexColorNeedsShader(vertexColor)?vertexColor:null);
  const finitePreview=finiteDryPreview(frame,{inspection:options.inspectionReceiver===true,reflection:!!options._reflectionPass,transmission:!!options._transmissionPass});
  if(finitePreview)return this._renderFrame(finitePreview.frame,options,null,finitePreview);
  extendedLightingRoute(frame,{inspection:options.inspectionReceiver===true,reflection:!!options._reflectionPass,transmission:!!options._transmissionPass});
  if(options.inspectionReceiver===true&&atmosphereFrameEnabled(frame))throw Error('Physical atmosphere unavailable in water/inspection receiver');
  if(options.inspectionReceiver===true&&energySubstrateFrameEnabled(frame))throw Error('Experimental paired-Fresnel substrate unavailable in water/inspection receiver');
  if(options.inspectionReceiver===true&&clearcoatFrameEnabled(frame))throw Error('Experimental clearcoat unavailable in water/inspection receiver');
  if(options.inspectionReceiver!==true||options._reflectionPass||options._transmissionPass||frame.camera?.freeInspection!==true)return this._renderFrame(frame,options);
  // Submerged transport and aerial transport use distinct opt-in programs.
  // Never reuse one medium's receiver path across the interface. Ineligible
  // poses keep legacy rendering and the user's actual camera unchanged.
  const medium=clearWaterCamera(frame);
  const nearInterface=medium&&(medium.waterline||medium.surfaceY-frame.camera.eye[1]<=Math.max(.02,finite(frame.camera.near,.05)));
  try{
   let runtime=this.inspectionReceiver,domain=null,reason=null;
   if(nearInterface)reason='Cerca de la interfaz: óptica original (ensayo fuera de dominio)';
   else if(!medium){
    runtime=this.inspectionAbove;
    if(!runtime)reason='Fuera del agua: óptica original';
    else{domain=runtime.domain(frame);if(!domain.ok)reason=domain.reason;}
   }
   if(reason){const result=this._renderFrame(frame,options);result.inspectionReceiver={state:'inactive',reason};return result;}
   if(!runtime)throw Error('Receptor experimental no preparado');
   const prepared=runtime.prepare(frame,domain),begin=performance.now();
   const result=this._renderFrame(frame,options,prepared);
   this._checkGl('dibujo del receptor experimental');
   result.inspectionReceiver={...prepared.stats,mode:prepared.kind==='above'?'above':'underwater',drawSubmitMs:performance.now()-begin};return result;
  }catch(error){
   this.releaseInspectionReceiver({disposeProgram:true});this._restoreAfterInspectionFailure();
   const result=this._renderFrame(frame,options);
   result.inspectionReceiver={state:'fallback',reason:error?.message||String(error)};return result;
  }
 }
 _renderFrame(frame,{quality='auto',mesh=false,aspect,_reflectionPass=null,_transmissionPass=false}={},inspection=null,finitePreview=null,vertexColor=null){
  const start=performance.now(),g=this.gl;
  const rasterBeam=rasterBeamUniforms(frame,{mesh,_reflectionPass,_transmissionPass,inspectionReceiver:!!inspection,vertexColorExperiment:!!vertexColor});
  if(rasterBeam&&genericOpaqueRenderers.has(this))throw Error("Raster light beams require ordinary P program");
  if(rasterBeam)frame=rasterBeamPreviewFrame(frame,rasterBeam);
  finitePreview=finitePreview??finiteDryPreview(frame,{inspection:!!inspection,reflection:!!_reflectionPass,transmission:!!_transmissionPass});
  const lightsRoute=finitePreview?.lights??extendedLightingRoute(frame,{inspection:!!inspection,reflection:!!_reflectionPass,transmission:!!_transmissionPass});
  const extLighting=lightsRoute!==null;
  const extProgram=extLighting?this._ensureExtendedLightingProgram():null;
  const substrate=energySubstrateFrameEnabled(frame),clearcoat=clearcoatFrameEnabled(frame),atmosphere=atmosphereFrameEnabled(frame)?packAtmosphere(frame):null;
  if(atmosphere&&(inspection||_reflectionPass||_transmissionPass||substrate||clearcoat))throw Error('Physical atmosphere only for ordinary dry opaque preview');
  if(substrate&&(inspection||_reflectionPass||_transmissionPass))throw Error('Experimental paired-Fresnel substrate only for ordinary dry opaque preview');
  if(clearcoat&&(inspection||_reflectionPass||_transmissionPass))throw Error('Experimental clearcoat only for ordinary dry opaque preview');
  const above=inspection?.kind==='above',captureOnly=!!(above&&_transmissionPass);
  if(g.isContextLost())throw this._glFailure('inicio del fotograma','CONTEXT_LOST_WEBGL (contexto gráfico perdido)');
  aspect=finite(aspect,this.canvas.width/Math.max(1,this.canvas.height));
  const directWater=!!(_reflectionPass||_transmissionPass||(frame.objects||[]).some(o=>o&&o.visible!==false&&isClearWater(o.material?.kind)));
  const snellTransmission=_transmissionPass?.projection==='planar-snell'?_transmissionPass:null;
  // Every color-producing water pass renders to a texture, including the
  // mirrored and overscan views. No default canvas copies or MSAA resolve.
  let waterTarget=directWater?this._waterColorTarget(_reflectionPass?'reflection':_transmissionPass?'transmission':'main-a'):null;
  const waterOther=directWater&&!_reflectionPass&&!_transmissionPass?this._waterColorTarget('main-b'):null;
  const planar=_reflectionPass||_transmissionPass?null:planarReflectionForFrame(frame,aspect);
  let reflectedColor=null;
  if(planar){
   if(inspection&&!above)this.inspectionReceiver.captureMirrorDepth(inspection,this._waterColorTarget('reflection'),this.waterColor.rb,this.canvas.width,this.canvas.height,()=>this.render({...frame,camera:planar.camera},{quality,mesh:false,aspect,_reflectionPass:planar}));
   else this.render({...frame,camera:planar.camera},{quality,mesh:false,aspect,_reflectionPass:planar});
   reflectedColor=this.waterColor.targets.get('reflection').tex;
  }
  let transmission=_reflectionPass||_transmissionPass?null:waterRefractionCamera(frame,aspect),transmittedColor=null;
  if(transmission){
   // The aerial layer is captured inside the *existing* wider receiver
   // pass when present, preserving its projection and exact shaded materials.
   if(above){
    if(transmission.projection==='planar-snell')throw Error('Capa aérea experimental fuera del dominio Snell plano');
    this._renderFrame({...frame,camera:transmission.camera},{quality,mesh:false,aspect,_transmissionPass:transmission},inspection);
   }else this.render({...frame,camera:transmission.camera},{quality,mesh:false,aspect,_transmissionPass:transmission});
   if(!this.transmissionDepthFBO){if(above)throw Error('Capa aérea experimental sin profundidad de transmisión');transmission=null;}
   else transmittedColor=this.waterColor.targets.get('transmission').tex;
  }
  const snellActive=!!(snellTransmission||transmission?.projection==='planar-snell'),snellShaders=snellActive?this._ensureSnellShaders():null;
  const atmospherePrograms=atmosphere?this._ensureAtmospherePrograms():null;
  if(extLighting&&(atmosphere||substrate||clearcoat||inspection||snellActive))throw Error("Extended lighting exclusive P route");
  const rasterBeamPrograms=rasterBeam?this._ensureRasterBeamPrograms():null;
  const colorProgram=rasterBeamPrograms?.color??(vertexColor?this._ensureVertexColorProgram():atmospherePrograms?.color??(substrate?this._ensureEnergySubstrateProgram():clearcoat?this._ensureClearcoatProgram():(inspection?.program??snellShaders?.program??(extProgram??this.program)))),skyProgram=rasterBeamPrograms?.sky??atmospherePrograms?.sky??this.sky,depthProgram=snellShaders?.depth??this.depth;
  const firstFrame=this.diagnosticFrame===0,checkDue=firstFrame||start-this.lastGlCheckTime>=2000||this.diagnosticFrame%120===0;
  quality=String(quality).toLowerCase();
  const draft=['draft','borrador','low'].includes(quality),cine=['cine','cinema','high','export'].includes(quality);
  const shadowSize=draft?512:cine?2048:1024;
  this.stats={drawCalls:0,triangles:0,uploadedMeshes:0,cpuMs:0,shadowMap:shadowSize,...(clearcoat?{experimentalClearcoat:true}:{}),...(substrate?{experimentalSubstrateEnergy:true}:{}),...(atmosphere?{experimentalAtmosphere:true}:{}),...(vertexColor?{experimentalVertexColor:true,vertexColorShadedObjects:vertexColor.size,vertexColorUploads:0}:{})};
  if(rasterBeam)this.stats.rasterLightBeams={count:rasterBeam.count,model:"finite-cone-single-scattering-preview",sourceSideShadows:false};
  this._shadow(shadowSize);
  const objects=frame.objects||[],camera=frame.camera||{},env=frame.environment||{},sun=frame.sun||{};
  const cameraMedium=(_reflectionPass?.underwater||_reflectionPass?.waterline)?_reflectionPass.medium:clearWaterCamera(frame);
  const cameraMediumMode=cameraMedium?(_reflectionPass?.underwater?2:cameraMedium.waterline?3:1):0;
  const vacuum=vacuumUniforms(env,sun),bloom=extendedLightingPreviewBloom(env,bloomUniforms(env),extLighting),ao=rasterAoUniforms(env);const caustics=causticUniforms(env,frame.time);
  const eye=vec(camera.eye,[6,4,8]),target=vec(camera.target,zero);
  const light=norm(vec(sun.direction,[.7,1,.4]));
  const sunColor=srgb(sun.color,[1,.86,.67]),skyTop=srgb(env.skyTop,[.14,.28,.46]),horizon=srgb(env.skyHorizon,[.64,.70,.77]);
  const fogColor=srgb(env.fogColor,horizon),intensity=finite(sun.intensity,3),ambient=finite(env.ambient,.7),exposure=finite(env.exposure,1.05);
  const forward=norm(sub(target,eye)),upRef=_reflectionPass?_reflectionPass.upRef:(Math.abs(forward[1])>.98?[0,0,1]:[0,1,0]),right=norm(cross(forward,upRef)),up=norm(cross(right,forward));
  aspect=finite(aspect,this.canvas.width/Math.max(1,this.canvas.height));
  const fov=radians(finite(camera.fov,45)),vp=mat4Multiply(mat4Perspective(fov,aspect,finite(camera.near,.05),finite(camera.far,400)),mat4LookAt(eye,target,upRef));
  const opaqueDraws=[],transparentDraws=[];
  // Bound shadow focus around subject. Extremely distant background should be
  // marked castShadow:false; otherwise its bounds consume shadow resolution.
  let rad=8;const center=vec(frame.shadowTarget,target);
  for(const o of objects){
   if(!o || !o.mesh || o.visible===false)continue;
   const materialKind=rasterMaterialKind(o.material?.kind);
   if(((materialKind>=20&&materialKind<=23)||materialKind===41)&&!(o.mesh.surfacePhase??o.mesh.growth))throw Error('Phase material requires growth phase attribute');
   const gpu=this._mesh(o.mesh),pos=vec(o.position,zero),rot=vec(o.rotation,zero),scale=typeof o.scale==='number'?[o.scale,o.scale,o.scale]:vec(o.scale,identityScale);
   const view=vertexColor?.get(o),vertexColorView=view?this._vertexColorView(gpu,view.signedRGB):null;
   const model=mat4TRS(pos,rot,scale);
   const opacity=o.material?.opacity===undefined?1:Math.max(0,Math.min(1,finite(o.material.opacity,1)));
   const isTransparent=!isClearWater(o.material?.kind)&&(opacity<0.999||materialKind===48||materialKind===49);
   const half=Math.hypot(...gpu.min.map((x,i)=>Math.max(Math.abs(x),Math.abs(gpu.max[i]))*Math.abs(scale[i])));
   const entry={o,gpu,model,materialKind,opacity,vertexColorView,sortDepth:Math.hypot(...sub(pos,eye))-half,centerDepth:Math.hypot(...sub(pos,eye))};
   if(isTransparent)transparentDraws.push(entry);else opaqueDraws.push(entry);
   if(!isTransparent&&o.castShadow!==false){rad=Math.max(rad,Math.hypot(...sub(pos,center))+half);}
  }
  const draws=[...opaqueDraws,...transparentDraws];
  if(transparentDraws.length>1)transparentDraws.sort((a,b)=>Math.abs(a.centerDepth-b.centerDepth)<1e-4&&a.materialKind>=48&&b.materialKind>=48?a.materialKind-b.materialKind:b.sortDepth-a.sortDepth);
  this.stats.visibleObjects=draws.length;this.stats.sceneObjects=objects.length;this.stats.planarReflectionPass=!!planar;this.stats.refractionOverscanPass=!!transmission;this.stats.refractionProjection=transmission?.projection??'screen-space';
  if(firstFrame||(checkDue&&this.stats.uploadedMeshes>0))this._checkGl('subida de mallas y preparación de sombras');
  rad=finite(frame.shadowRadius,Math.min(150,rad*1.04));
  const lightEye=add(center,mul(light,rad*2.5)),lightUp=Math.abs(light[1])>.98?[0,0,1]:[0,1,0];
  const lightVP=mat4Multiply(mat4Ortho(-rad,rad,-rad,rad,.1,rad*5),mat4LookAt(lightEye,center,lightUp));
  // Depth pass (opaque shadow casters only).
  if(this.shadowFBO){
   g.bindFramebuffer(g.FRAMEBUFFER,this.shadowFBO);g.viewport(0,0,this.shadowSize,this.shadowSize);
   g.enable(g.DEPTH_TEST);g.depthMask(true);g.disable(g.CULL_FACE);g.colorMask(false,false,false,false);g.clear(g.DEPTH_BUFFER_BIT);
   g.useProgram(depthProgram.p);this._u(depthProgram,'uDepthClip','i',0);g.enable(g.POLYGON_OFFSET_FILL);g.polygonOffset(1,1);
   for(const {o,gpu,model} of opaqueDraws){if(o.castShadow!==false&&!isClearWater(o.material?.kind)){this._u(depthProgram,'uMVP','m',mat4Multiply(lightVP,model));this._meshDraw(gpu);}}
   g.disable(g.POLYGON_OFFSET_FILL);g.colorMask(true,true,true,true);
  }
  // Same camera/geometry depth as opaque color, independent of default
  // framebuffer MSAA (depth blits from MSAA are not portable in WebGL2).
  const pools=_reflectionPass?[]:draws.filter(d=>d.o.material?.kind==='water-clear-pool');
  const drops=_reflectionPass?[]:draws.filter(d=>d.o.material?.kind==='water-clear-droplet');
  let waterDepthAvailable=false;
  if((pools.length&&!transmission)||drops.length||_transmissionPass||ao.strength>0){
   if(_transmissionPass)this._transmissionDepth(this.canvas.width,this.canvas.height);
   else this._waterDepth(this.canvas.width,this.canvas.height);
   const targetDepth=_transmissionPass?this.transmissionDepthFBO:this.opaqueDepthFBO;
   if(targetDepth){
    g.bindFramebuffer(g.FRAMEBUFFER,targetDepth);g.viewport(0,0,this.canvas.width,this.canvas.height);
    g.enable(g.DEPTH_TEST);g.depthMask(true);g.disable(g.CULL_FACE);g.colorMask(false,false,false,false);g.clear(g.DEPTH_BUFFER_BIT);g.useProgram(depthProgram.p);
    this._u(depthProgram,'uDepthClip','i',snellTransmission?3:_reflectionPass?(_reflectionPass.clipSide??1):0);this._u(depthProgram,'uDepthClipY','f',snellTransmission?.level??_reflectionPass?.level??0);
    if(snellTransmission){this._u(depthProgram,'uWarpVP','m',vp);this._u(depthProgram,'uWarpEye','v',eye);}
    for(const {o,gpu,model} of opaqueDraws){if(!isClearWater(o.material?.kind)){this._u(depthProgram,'uMVP','m',mat4Multiply(vp,model));if(_reflectionPass||snellTransmission)this._u(depthProgram,'uDepthModel','m',model);this._meshDraw(gpu);}}
    this._u(depthProgram,'uDepthClip','i',0);
    g.colorMask(true,true,true,true);waterDepthAvailable=true;
   }
  }
  const bloomState=(bloom.intensity>0||transparentDraws.length>0)&&!directWater&&!draws.some(d=>isClearWater(d.o.material?.kind))?this._ensureBloom(this.canvas.width,this.canvas.height):null;
  const hdrPass=bloomState?1:0;this.stats.hdrEnabled=!!bloomState;this.stats.bloomEnabled=!!bloomState&&bloom.intensity>0;this.stats.bloomRequested=bloom.intensity>0;
  if(env?.bloom?.kernel==='gaussian'&&Math.fround(bloom.intensity)>0)this.stats.bloomKernel=bloomState?'legacy-preview-approximation':'unavailable-preview';else delete this.stats.bloomKernel;
  // Explicit single-medium pool only: record real displaced water surface
  // coverage for incident transport. Multiple pool media retain fallback.
  const medium=pools.length===1?waterOpticalCoefficients(pools[0].o.material):null;
  let waterShadows=(medium||cameraMedium)&&this.shadowFBO?waterShadowPlan(frame,rad,center):null;
  if(waterShadows?.mode===2){
   this._submergedShadow(this.shadowSize);
   if(!this.submergedShadowFBO)waterShadows=null;
   else{
    g.bindFramebuffer(g.FRAMEBUFFER,this.submergedShadowFBO);g.viewport(0,0,this.shadowSize,this.shadowSize);
    g.enable(g.DEPTH_TEST);g.depthMask(true);g.disable(g.CULL_FACE);g.colorMask(false,false,false,false);g.clear(g.DEPTH_BUFFER_BIT);
    g.useProgram(depthProgram.p);this._u(depthProgram,'uDepthClip','i',2);this._u(depthProgram,'uDepthClipY','f',waterShadows.level);g.enable(g.POLYGON_OFFSET_FILL);g.polygonOffset(1,1);
    for(const {o,gpu,model} of opaqueDraws){if(o.castShadow!==false&&!isClearWater(o.material?.kind)){this._u(depthProgram,'uMVP','m',mat4Multiply(waterShadows.vp,model));this._u(depthProgram,'uDepthModel','m',model);this._meshDraw(gpu);}}
    this._u(depthProgram,'uDepthClip','i',0);g.disable(g.POLYGON_OFFSET_FILL);g.colorMask(true,true,true,true);
   }
  }
  let receiverOptics=false;
  if(medium){
   this._surfaceDepth(this.canvas.width,this.canvas.height);
   if(this.surfaceDepthFBO){
    const {gpu,model}=pools[0];
    g.bindFramebuffer(g.FRAMEBUFFER,this.surfaceDepthFBO);g.viewport(0,0,this.canvas.width,this.canvas.height);
    g.enable(g.DEPTH_TEST);g.depthMask(true);g.disable(g.CULL_FACE);g.colorMask(false,false,false,false);g.clear(g.DEPTH_BUFFER_BIT);g.useProgram(depthProgram.p);
    this._u(depthProgram,'uMVP','m',mat4Multiply(vp,model));this._meshDraw(gpu);
    g.colorMask(true,true,true,true);receiverOptics=true;
   }
  }
  // Procedural sky pass, then opaque meshes, then sorted opt-in transparent meshes.
  g.bindFramebuffer(g.FRAMEBUFFER,waterTarget?waterTarget.fbo:bloomState?bloomState.scene.fbo:null);g.viewport(0,0,this.canvas.width,this.canvas.height);
  g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);g.disable(g.DEPTH_TEST);g.depthMask(false);g.disable(g.CULL_FACE);g.disable(g.BLEND);g.useProgram(skyProgram.p);
  for(const [name,value] of Object.entries({uForward:forward,uRight:right,uUp:up,uSun:light,uSunColor:sunColor,uSkyTop:skyTop,uHorizon:horizon}))this._u(skyProgram,name,'v',value);
  for(const [name,value] of Object.entries({uAspect:aspect,uTanHalf:Math.tan(fov/2),uExposure:exposure,uIntensity:intensity}))this._u(skyProgram,name,'f',value);
  this._u(skyProgram,'uVacuum','v4',vacuum.rgba);this._u(skyProgram,'uVacuumSunCos','f',vacuum.cosRadius);this._u(skyProgram,'uHdrOutput','i',hdrPass);
  const clouds=cloudUniforms(env,frame.time);this._u(skyProgram,'uCloudA','v4',clouds.a);this._u(skyProgram,'uCloudB','v4',clouds.b);const tone=toneMapUniforms(env);this._u(skyProgram,'uToneShadows','f',tone.shadows);this._u(skyProgram,'uToneHighlights','f',tone.highlights);this._u(skyProgram,'uSkyMedium','i',cameraMediumMode);this._u(skyProgram,'uSkyWaterNormal','v',cameraMedium?.normal??[0,1,0]);this._u(skyProgram,'uSkyParity','i',env.rasterSkyMode==='physical-approx'?1:0);this._u(skyProgram,'uAmbient','f',ambient);
  if(atmosphere)for(const [name,kind,value] of rasterAtmosphereUniforms(atmosphere,eye))this._u(skyProgram,name,kind,value);
  for(const [name,kind,value] of rasterBeamUniformBindings(rasterBeam))this._u(skyProgram,name,kind,value);
  g.bindVertexArray(this.skyVAO);g.drawArrays(g.TRIANGLES,0,3);this.stats.drawCalls++;
  g.depthMask(true);g.enable(g.DEPTH_TEST);g.useProgram(colorProgram.p);
  const p=colorProgram;
  if(atmosphere)for(const [name,kind,value] of rasterAtmosphereUniforms(atmosphere,eye))this._u(p,name,kind,value);
  for(const [name,kind,value] of rasterBeamUniformBindings(rasterBeam))this._u(p,name,kind,value);
  const inspectionUniform=(...args)=>this._u(...args);
  if(above)this.inspectionAbove.bind(inspection,inspectionUniform,{captureOnly});
  else if(inspection)this.inspectionReceiver.bind(inspection,inspectionUniform);
  this._u(p,'uVacuum','v4',vacuum.rgba);this._u(p,'uHdrOutput','i',hdrPass);this._u(p,'uCausticParams','v4',caustics.params);this._u(p,'uCausticRegion','v4',caustics.region);this._u(p,'uVP','m',vp);this._u(p,'uLightVP','m',lightVP);this._u(p,'uCloudA','v4',clouds.a);this._u(p,'uCloudB','v4',clouds.b);this._u(p,'uToneShadows','f',tone.shadows);this._u(p,'uToneHighlights','f',tone.highlights);
  for(const [name,value] of Object.entries({uEye:eye,uLight:light,uSunColor:sunColor,uFogColor:fogColor,uHorizon:horizon,uSkyTop:skyTop,uResolution:[this.canvas.width,this.canvas.height,0]}))this._u(p,name,'v',value);
  for(const [name,value] of Object.entries({uShadowTexel:1/Math.max(1,this.shadowSize),uSunIntensity:intensity,uAmbient:ambient,uFogDensity:vacuum.rgba[3]?0:finite(env.fogDensity,.014),uExposure:exposure}))this._u(p,name,'f',value);
  this._u(p,'uLightingParity','i',env.rasterLightingMode==='physical-approx'?1:0);
  this._u(p,'uSunDiskTangent','f',vacuum.rgba[3]?Math.tan(vacuum.angularRadius):Number.isFinite(sun.angularRadius)?Math.tan(Math.max(0,Math.min(.6,sun.angularRadius))):0);this._u(p,'uShadowDepthToUv','f',(rad*5-.1)/Math.max(1e-5,rad*2));
  this._u(p,'uFogParity','i',env.rasterFogMode==='physical-approx'?1:0);this._u(p,'uPointParity','i',env.rasterPointMode==='physical-approx'?1:0);
  const activeLights=lightsRoute??rasterPointLights(frame.lights);
  this._u(p,'uPointCount','i',activeLights.length);
  if(activeLights.length){
   this._u(p,'uPointPosition[0]','v',new Float32Array(activeLights.flatMap(l=>l.position)));
   this._u(p,'uPointColorIntensity[0]','v4',new Float32Array(activeLights.flatMap(l=>[...l.color,l.intensity])));
   if(extLighting){
    this._u(p,'uPointSpotDir[0]','v4',new Float32Array(activeLights.flatMap(l=>l.direction?[...l.direction,l.cosOuter]:[0,-1,0,-2])));
    this._u(p,'uPointSpotInner[0]','fv',new Float32Array(activeLights.map(l=>l.direction?l.cosInner:-2)));
   }
  }
  if(extLighting&&finitePreview){
   // The old public artistic shaft shader is not finite transport. Explicitly
   // clear every shaft uniform on the finite preview, including reused program.
   this._u(p,'uVolumetricParams','v4',[0,0,0,0]);this._u(p,'uVolumetricColor','v4',[0,0,0,0]);
   this._u(p,'uVolumetricSteps','i',0);this._u(p,'uVolumetricFlags','i',0);
  }else if(extLighting){
   const vol=volumetricFogUniforms(env);
   const volFlags=(vol.sunShafts?1:0)|(vol.localShafts?2:0);
   const volLin=vol.color.map(c=>c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4));
   this._u(p,'uVolumetricParams','v4',[vol.enabled&&!vacuum.rgba[3]?vol.density:0,vol.anisotropy,vol.maxDistance,vol.heightFalloff]);
   this._u(p,'uVolumetricColor','v4',[...volLin,vol.enabled&&!vacuum.rgba[3]?vol.scattering:0]);
   this._u(p,'uVolumetricSteps','i',vol.steps);
   this._u(p,'uVolumetricFlags','i',volFlags);
  }
  this.stats.localLights=activeLights.length;
  if(extLighting){this.stats.extendedLighting=true;this.stats.extendedLightingLocalShadows=false;this.stats.experimentalShaftApproximation=finitePreview?false:volumetricFogUniforms(env).enabled;}
  if(finitePreview)this.stats.finiteVolumePreview='unavailable';
  g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,this.shadowTexture);
  this._u(p,'uShadow','i',0);this._u(p,'uOpaqueScene','i',0);this._u(p,'uPlanarScene','i',0);this._u(p,'uOpaqueDepth','i',0);this._u(p,'uDepthAvailable','i',0);this._u(p,'uPlanarEnabled','i',0);this._u(p,'uReflectPass','i',_reflectionPass?(_reflectionPass.clipSide??1):0);this._u(p,'uReflectClipY','f',_reflectionPass?.level??0);if(snellActive){this._u(p,'uSnellReceiver','i',snellTransmission?1:0);this._u(p,'uTransmissionLevel','f',snellTransmission?.level??0);this._u(p,'uSnellProjection','i',0);}this._u(p,'uShadowEnabled','i',this.shadowFBO?1:0);this._u(p,'uPCF','i',draft?0:cine?2:1);this._u(p,'uWire','i',0);
  const aoEnabled=ao.strength>0&&waterDepthAvailable;
  this._u(p,'uAOStrength','f',aoEnabled?ao.strength:0);this.stats.ambientOcclusion=aoEnabled;
  if(aoEnabled){
   g.activeTexture(g.TEXTURE3);g.bindTexture(g.TEXTURE_2D,_transmissionPass?this.transmissionDepthTexture:this.opaqueDepthTexture);
   this._u(p,'uOpaqueDepth','i',3);this._u(p,'uAORight','v',right);this._u(p,'uAOUp','v',up);this._u(p,'uAORadius','f',ao.radius);g.activeTexture(g.TEXTURE0);
  }
  this._u(p,'uInspectionOptics','i',(camera.freeInspection===true||env.rasterInspectionOptics===true)&&cameraMediumMode===1?1:0);this._u(p,'uCameraMedium','i',cameraMediumMode);this._u(p,'uCameraWaterLevel','f',cameraMedium?.level??0);this._u(p,'uCameraAbsorption','v',cameraMedium?.absorption??[0,0,0]);this._u(p,'uCameraWaterNormal','v',cameraMedium?.normal??[0,1,0]);this._u(p,'uWaterBedApprox','v4',waterBedApproximation(env));
  if(cameraMedium)this._u(p,'uReceiverAbsorption','v',cameraMedium.absorption);
  if(snellTransmission&&medium)this._u(p,'uReceiverAbsorption','v',medium);
  this._u(p,'uReceiverOptics','i',receiverOptics?1:0);this._u(p,'uSurfaceDepth','i',0);
  const waterShadowMode=(receiverOptics||snellTransmission||cameraMediumMode===2||_reflectionPass?.waterline)&&waterShadows?waterShadows.mode:0;
  this._u(p,'uWaterShadowMode','i',waterShadowMode);this._u(p,'uSubmergedShadow','i',0);this.stats.waterShadowMode=waterShadowMode;
  if(waterShadowMode){
   this._u(p,'uWaterShadowLevel','f',waterShadows.level);
   if(waterShadowMode===2){g.activeTexture(g.TEXTURE5);g.bindTexture(g.TEXTURE_2D,this.submergedShadowTexture);this._u(p,'uSubmergedShadow','i',5);this._u(p,'uSubmergedShadowVP','m',waterShadows.vp);g.activeTexture(g.TEXTURE0);}
  }
  if(receiverOptics){
   g.activeTexture(g.TEXTURE4);g.bindTexture(g.TEXTURE_2D,this.surfaceDepthTexture);
   this._u(p,'uSurfaceDepth','i',4);this._u(p,'uReceiverAbsorption','v',medium);g.activeTexture(g.TEXTURE0);
  }
  if(mesh){g.enable(g.POLYGON_OFFSET_FILL);g.polygonOffset(1,1);}
  // Whole active shader decodes all vertices; ordinary stock VAOs have
  // disabled location3 and explicit generic zero (identity differential).
  if(vertexColor)g.vertexAttrib3f(3,0,0,0);
  const drawEntry=({o,gpu,model,materialKind,opacity,vertexColorView})=>{
   const mat=o.material||{};
   if(isClearWater(mat.kind))return;
   this._u(p,'uModel','m',model);this._u(p,'uColor','v',srgb(mat.color));this._u(p,'uMaterialKind','i',materialKind);
   if(clearcoat)this._u(p,'uClearcoat','v2',validateClearcoat(mat));
   if(substrate)this._u(p,'uEnergySubstrate','f',validateEnergySubstrate(mat)?1:0);
   for(const [name,value] of Object.entries({uRough:finite(mat.roughness,.6),uMetal:finite(mat.metallic,0),uEmissive:finite(mat.emissive,0),uGrain:finite(mat.grain,.0),uTransparency:1-opacity}))this._u(p,name,'f',value);
   this._meshDraw(gpu,false,vertexColorView);
   // Re-establish generic identity after enabled color-array draw before
   // ordinary/wire VAOs (which always leave location3 disabled).
   if(vertexColorView)g.vertexAttrib3f(3,0,0,0);
  };
  for(const entry of opaqueDraws)drawEntry(entry);
  if(above&&(captureOnly||!transmission)){
   // Identical same-eye P-shading (including caustics/shadows/surface depth)
   // for the deep layer. Exclude only the foreground in the clipping shader;
   // preserve the unmodified normal receiver, no extra sky/shadow/depth pass.
   // First draw already established all per-frame and material uniforms.
   if(!receiverOptics||!waterDepthAvailable||!waterTarget)throw Error('Capa aérea experimental sin receptor de agua clara');
   const drawBefore=this.stats.drawCalls,triBefore=this.stats.triangles;
   this.inspectionAbove.capture(inspection,{w:this.canvas.width,h:this.canvas.height,returnFramebuffer:waterTarget.fbo,draw:()=>{for(const entry of opaqueDraws)drawEntry(entry);},set:inspectionUniform});
   inspection.stats.layerDrawCalls=this.stats.drawCalls-drawBefore;inspection.stats.layerTriangles=this.stats.triangles-triBefore;
   inspection.stats.layerProjection=captureOnly?'overscan':'main';
  }
  if(transparentDraws.length){
   g.enable(g.BLEND);g.blendFunc(g.SRC_ALPHA,g.ONE_MINUS_SRC_ALPHA);g.depthMask(false);
   for(const entry of transparentDraws)drawEntry(entry);
   g.depthMask(true);g.disable(g.BLEND);
  }
  if(aoEnabled){g.activeTexture(g.TEXTURE3);g.bindTexture(g.TEXTURE_2D,null);g.activeTexture(g.TEXTURE0);this._u(p,'uAOStrength','f',0);this._u(p,'uOpaqueDepth','i',0);}
  if(!_transmissionPass&&(pools.length||drops.length)){
   // Preserve the actual opaque color and shared depth. The secondary
   // color texture is initialized by a fullscreen draw; no copy or blit.
   const opaqueColor=waterTarget;
   this._waterColorDraw(opaqueColor,waterOther);waterTarget=waterOther;g.useProgram(p.p);
   g.activeTexture(g.TEXTURE1);g.bindTexture(g.TEXTURE_2D,transmission?transmittedColor:opaqueColor.tex);
   this._u(p,'uOpaqueScene','i',1);this._u(p,'uCameraForward','v',forward);
   this._u(p,'uRefractionVP','m',transmission?transmission.vp:vp);this._u(p,'uRefractionScale','f',transmission?transmission.scale:1);
   if(snellActive){this._u(p,'uSnellProjection','i',transmission?.projection==='planar-snell'?1:0);this._u(p,'uTransmissionLevel','f',transmission?.level??0);}
   if(waterDepthAvailable||transmission){g.activeTexture(g.TEXTURE3);g.bindTexture(g.TEXTURE_2D,transmission?this.transmissionDepthTexture:this.opaqueDepthTexture);this._u(p,'uOpaqueDepth','i',3);this._u(p,'uDepthAvailable','i',1);g.activeTexture(g.TEXTURE1);}
   if(above)this.inspectionAbove.bindLayer(inspection,inspectionUniform);
   this._u(p,'uMaterialKind','i',43);this._u(p,'uTransparency','f',0);
   if(planar){g.activeTexture(g.TEXTURE2);g.bindTexture(g.TEXTURE_2D,reflectedColor);this._u(p,'uPlanarScene','i',2);this._u(p,'uPlanarVP','m',planar.vp);this._u(p,'uPlanarLevel','f',planar.level);g.activeTexture(g.TEXTURE1);}
   for(const {o,gpu,model} of pools){
    const mat=o.material;this._u(p,'uPlanarEnabled','i',planar&&mat.planarReflection===true?1:0);this._u(p,'uModel','m',model);this._u(p,'uColor','v',srgb(mat.color));
    this._u(p,'uWaterDepth','f',Math.max(.001,Math.min(8,finite(mat.depth,.65))));
    this._u(p,'uWaterAbsorption','v',opticalAbsorption(mat));
    for(const [name,value] of Object.entries({uRough:finite(mat.roughness,.13),uMetal:0,uEmissive:0,uGrain:finite(mat.grain,.25)}))this._u(p,name,'f',value);
    this._meshDraw(gpu);
   }
   if(drops.length){
    // Include composited pool in droplets' source color. Draw only front
    // faces of closed meshes; each fragment models both interfaces once.
    this._u(p,'uRefractionVP','m',vp);this._u(p,'uRefractionScale','f',1);
    if(waterDepthAvailable){g.activeTexture(g.TEXTURE3);g.bindTexture(g.TEXTURE_2D,this.opaqueDepthTexture);this._u(p,'uDepthAvailable','i',1);}else this._u(p,'uDepthAvailable','i',0);
    // For combined pool+droplets, swap back so droplets sample the full
    // composited pool without feedback; drop-only already samples opaque.
    let dropSource=opaqueColor;
    if(pools.length){dropSource=waterTarget;this._waterColorDraw(dropSource,opaqueColor);waterTarget=opaqueColor;g.useProgram(p.p);}
    g.activeTexture(g.TEXTURE1);g.bindTexture(g.TEXTURE_2D,dropSource.tex);
    this._u(p,'uMaterialKind','i',46);if(snellActive)this._u(p,'uSnellProjection','i',0);this._u(p,'uPlanarEnabled','i',0);g.enable(g.CULL_FACE);g.cullFace(g.BACK);
    for(const {o,gpu,model} of drops){
     const mat=o.material;this._u(p,'uModel','m',model);this._u(p,'uColor','v',srgb(mat.color));this._u(p,'uWaterDepth','f',Math.max(.001,Math.min(.5,finite(mat.depth,.025))));
     this._u(p,'uWaterAbsorption','v',opticalAbsorption(mat));
     for(const [name,value] of Object.entries({uRough:finite(mat.roughness,.035),uMetal:0,uEmissive:0,uGrain:0}))this._u(p,name,'f',value);
     this._meshDraw(gpu);
    }
    g.disable(g.CULL_FACE);
   }
   g.activeTexture(g.TEXTURE3);g.bindTexture(g.TEXTURE_2D,null);g.activeTexture(g.TEXTURE1);
   g.bindTexture(g.TEXTURE_2D,null);g.activeTexture(g.TEXTURE2);g.bindTexture(g.TEXTURE_2D,null);g.activeTexture(g.TEXTURE0);this._u(p,'uOpaqueScene','i',0);this._u(p,'uPlanarScene','i',0);this._u(p,'uPlanarEnabled','i',0);this._u(p,'uOpaqueDepth','i',0);this._u(p,'uDepthAvailable','i',0);
  }
  if(waterShadowMode===2){g.activeTexture(g.TEXTURE5);g.bindTexture(g.TEXTURE_2D,null);g.activeTexture(g.TEXTURE0);}this._u(p,'uWaterShadowMode','i',0);this._u(p,'uSubmergedShadow','i',0);
  if(receiverOptics){g.activeTexture(g.TEXTURE4);g.bindTexture(g.TEXTURE_2D,null);g.activeTexture(g.TEXTURE0);this._u(p,'uReceiverOptics','i',0);this._u(p,'uSurfaceDepth','i',0);}
  if(mesh){
   g.disable(g.POLYGON_OFFSET_FILL);this._u(p,'uWire','i',1);g.depthMask(false);
   for(const {gpu,model} of draws){this._u(p,'uModel','m',model);this._meshDraw(gpu,true);}
   g.depthMask(true);this._u(p,'uWire','i',0);
  }
  if(above)this.inspectionAbove.unbind(inspection,inspectionUniform,{captureOnly});
  else if(inspection)this.inspectionReceiver.unbind(inspection,inspectionUniform);
  if(waterTarget&&!_reflectionPass&&!_transmissionPass)this._waterColorDraw(waterTarget);
  if(bloomState){
   g.disable(g.DEPTH_TEST);g.depthMask(false);g.disable(g.BLEND);g.bindVertexArray(this.skyVAO);
   if(bloom.intensity>0){
   // 1. Bright-pass extract into half-res ping FBO
   g.bindFramebuffer(g.FRAMEBUFFER,bloomState.ping.fbo);g.viewport(0,0,bloomState.bw,bloomState.bh);
   g.useProgram(bloomState.bright.p);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,bloomState.scene.tex);
   this._u(bloomState.bright,'uScene','i',0);this._u(bloomState.bright,'uThreshold','f',bloom.threshold);
   g.drawArrays(g.TRIANGLES,0,3);this.stats.drawCalls++;
   // 2. Separable 2-pass optical Gaussian blur (H -> pong, V -> ping)
   g.useProgram(bloomState.blur.p);this._u(bloomState.blur,'uSource','i',0);
   for(let pass=0;pass<2;pass++){
    const scaleStep=bloom.radius*(pass===0?1:2);
    g.bindFramebuffer(g.FRAMEBUFFER,bloomState.pong.fbo);g.bindTexture(g.TEXTURE_2D,bloomState.ping.tex);
    this._u(bloomState.blur,'uStep','v2',[scaleStep/bloomState.bw,0]);g.drawArrays(g.TRIANGLES,0,3);this.stats.drawCalls++;
    g.bindFramebuffer(g.FRAMEBUFFER,bloomState.ping.fbo);g.bindTexture(g.TEXTURE_2D,bloomState.pong.tex);
    this._u(bloomState.blur,'uStep','v2',[0,scaleStep/bloomState.bh]);g.drawArrays(g.TRIANGLES,0,3);this.stats.drawCalls++;
   }
   }
   // 3. Linear HDR composite + ACES/dynamicTone + vignette + gamma to screen
   g.bindFramebuffer(g.FRAMEBUFFER,null);g.viewport(0,0,this.canvas.width,this.canvas.height);
   g.useProgram(bloomState.composite.p);
   g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,bloomState.scene.tex);this._u(bloomState.composite,'uScene','i',0);
   g.activeTexture(g.TEXTURE1);g.bindTexture(g.TEXTURE_2D,bloom.intensity>0?bloomState.ping.tex:bloomState.scene.tex);this._u(bloomState.composite,'uBloom','i',1);
   this._u(bloomState.composite,'uBloomIntensity','f',bloom.intensity);
   this._u(bloomState.composite,'uToneShadows','f',tone.shadows);this._u(bloomState.composite,'uToneHighlights','f',tone.highlights);
   g.drawArrays(g.TRIANGLES,0,3);this.stats.drawCalls++;
   g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,null);g.depthMask(true);g.enable(g.DEPTH_TEST);
  }
  g.bindVertexArray(null);
  if(checkDue){
   this._checkGl('dibujo del fotograma');this.lastGlCheckTime=performance.now();
  }
  this.diagnosticFrame++;
  this.stats.cpuMs=performance.now()-start;return this.stats;
 }
 /** Clear GPU geometry resources when replacing a complete film. */
 clearMeshes(){
  for(const m of this.resources)this._deleteMesh(m);
  this.resources.clear();this.cache=new WeakMap();this.diagnosticFrame=0;this.lastGlCheckTime=0;this.releaseInspectionReceiver();
 }
 dispose(){
  if(this._disposed)return;this._disposed=true;this._programAbort?.abort();
  const g=this.gl;this._disposeBloom();this._disposeWaterColor();
  if(this.rasterBeamPrograms){g.deleteProgram(this.rasterBeamPrograms.color.p);g.deleteProgram(this.rasterBeamPrograms.sky.p);this.rasterBeamPrograms=null;}
  for(const p of [this._waterPresentProgram,...Object.values(this._bloomProgramBundle??{})])if(p)g.deleteProgram(p.p);this._waterPresentProgram=null;this._bloomProgramBundle=null;this.clearMeshes();this.releaseInspectionReceiver({disposeProgram:true});for(const p of [this.program,this.sky,this.depth])if(p)g.deleteProgram(p.p);if(this.atmospherePrograms){g.deleteProgram(this.atmospherePrograms.color.p);g.deleteProgram(this.atmospherePrograms.sky.p);this.atmospherePrograms=null;}if(this.vertexColorProgram){g.deleteProgram(this.vertexColorProgram.p);this.vertexColorProgram=null;}if(this.clearcoatProgram){g.deleteProgram(this.clearcoatProgram.p);this.clearcoatProgram=null;}if(this.energySubstrateProgram){g.deleteProgram(this.energySubstrateProgram.p);this.energySubstrateProgram=null;}if(this.extendedLightingProgram){g.deleteProgram(this.extendedLightingProgram.p);this.extendedLightingProgram=null;}if(this.snellShaders){g.deleteProgram(this.snellShaders.program.p);g.deleteProgram(this.snellShaders.depth.p);this.snellShaders=null;}
  g.deleteVertexArray(this.skyVAO);if(this.captureFBO)g.deleteFramebuffer(this.captureFBO);if(this.shadowTexture)g.deleteTexture(this.shadowTexture);if(this.poolOpaqueTexture)g.deleteTexture(this.poolOpaqueTexture);if(this.planarTexture)g.deleteTexture(this.planarTexture);if(this.opaqueDepthTexture)g.deleteTexture(this.opaqueDepthTexture);if(this.opaqueDepthFBO)g.deleteFramebuffer(this.opaqueDepthFBO);if(this.surfaceDepthTexture)g.deleteTexture(this.surfaceDepthTexture);if(this.surfaceDepthFBO)g.deleteFramebuffer(this.surfaceDepthFBO);if(this.transmissionDepthTexture)g.deleteTexture(this.transmissionDepthTexture);if(this.transmissionDepthFBO)g.deleteFramebuffer(this.transmissionDepthFBO);if(this.transmissionTexture)g.deleteTexture(this.transmissionTexture);if(this.shadowFBO)g.deleteFramebuffer(this.shadowFBO);if(this.submergedShadowFBO)g.deleteFramebuffer(this.submergedShadowFBO);if(this.submergedShadowTexture)g.deleteTexture(this.submergedShadowTexture);
 }
}
