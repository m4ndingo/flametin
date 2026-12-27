/** Experimental opt-in receiver shader source. The base compositor remains byte-identical.
 * Transform each exact anchor once to prevent silent drift when base shader changes.
 * Not automatically integrated into browser; native test bridge selects explicitly. */
import {rasterShaderSources} from './renderer.js';
const edits = [
 [String.raw`uniform vec3 uAORight,uAOUp;uniform float uAORadius,uAOStrength;
uniform int uReceiverOptics;uniform vec3 uReceiverAbsorption;
// 1 actual clear-pool camera, 2 mirrored virtual eye viewing underwater half.
uniform int uInspectionOptics;uniform int uCameraMedium;uniform float uCameraWaterLevel;uniform vec3 uCameraAbsorption,uCameraWaterNormal;uniform vec4 uWaterBedApprox;
uniform int uWaterShadowMode;uniform float uWaterShadowLevel;uniform sampler2D uSubmergedShadow;uniform mat4 uSubmergedShadowVP;
uniform vec3 uWaterAbsorption;uniform vec3 uCameraForward;uniform int uDepthAvailable;
`,String.raw`uniform vec3 uAORight,uAOUp;uniform float uAORadius,uAOStrength;
uniform int uReceiverOptics;uniform vec3 uReceiverAbsorption;
// 1 actual clear-pool camera, 2 mirrored virtual eye viewing underwater half.
uniform highp sampler2D uMirrorDepth;uniform int uMirrorDepthAvailable,uMirrorDebug;uniform float uTraceSurfaceMin;
uniform highp sampler2D uTraceAtlas;uniform highp int uTraceWidth,uTraceTriOffset,uTraceMatOffset;uniform vec3 uTraceFocus;uniform float uTraceRadius,uTraceReach,uTraceUnderReach;
uniform int uInspectionOptics;uniform int uCameraMedium;uniform float uCameraWaterLevel;uniform vec3 uCameraAbsorption,uCameraWaterNormal;uniform vec4 uWaterBedApprox;
uniform int uWaterShadowMode;uniform float uWaterShadowLevel;uniform sampler2D uSubmergedShadow;uniform mat4 uSubmergedShadowVP;
uniform vec3 uWaterAbsorption;uniform vec3 uCameraForward;uniform int uDepthAvailable;
`],
 [String.raw` float rs=(eta*ci-ct)/max(1e-8,eta*ci+ct),rp=(ci-eta*ct)/max(1e-8,ci+eta*ct);
 return clamp(.5*(rs*rs+rp*rp),0.,1.);
}
void main(){
  if((uReflectPass==1&&vWorld.y<uReflectClipY)||(uReflectPass==2&&vWorld.y>uReflectClipY))discard;
  if(uWire==1){fragColor=vec4(.22,.91,.94,1.);return;}
`,String.raw` float rs=(eta*ci-ct)/max(1e-8,eta*ci+ct),rp=(ci-eta*ct)/max(1e-8,ci+eta*ct);
 return clamp(.5*(rs*rs+rp*rp),0.,1.);
}
// Exact near-receiver triangle query on opt-in inspection misses.
vec4 traceTexel(highp int i){return texelFetch(uTraceAtlas,ivec2(i%uTraceWidth,i/uTraceWidth),0);}
float traceBoxEntry(vec3 ro,vec3 rd,vec3 lo,vec3 hi,float maxT){
 float a=0.,b=maxT;
 for(int k=0;k<3;k++){
  if(abs(rd[k])<1e-8){if(ro[k]<lo[k]||ro[k]>hi[k])return -1.;}
  else{float x=(lo[k]-ro[k])/rd[k],y=(hi[k]-ro[k])/rd[k];a=max(a,min(x,y));b=min(b,max(x,y));if(a>b)return -1.;}
 }
 return a;
}
struct NearHit{vec3 q;vec3 normal;vec3 face;vec4 mat;vec4 props;float phase;float t;};
bool traceInspectionReceiver(vec3 o,vec3 dir,float maxT,out NearHit hit){
 hit.t=-2.;if(uTraceWidth<=0||maxT<=.00005)return false;float best=maxT;highp int found=-1;vec2 bary=vec2(0.);
 // Order children front-to-back by entry distance; leaves update best hit.
 // Traversal limit overflow is a miss with the caller's conservative fallback.
 highp int stack[48];int cursor=1;stack[0]=0;
 for(int i=0;i<384;i++){
  if(cursor<=0)break;highp int node=stack[--cursor];vec4 a=traceTexel(node*2),b=traceTexel(node*2+1);
  if(traceBoxEntry(o,dir,a.xyz,b.xyz,best)<0.)continue;highp int first=int(a.w+.5);int n=int(b.w+.5);
  if(n==0){if(cursor>45)return false;
   vec4 ca=traceTexel(first*2),cb=traceTexel(first*2+1),da=traceTexel(first*2+2),db=traceTexel(first*2+3);
   float t0=traceBoxEntry(o,dir,ca.xyz,cb.xyz,best),t1=traceBoxEntry(o,dir,da.xyz,db.xyz,best);
   if(t0>=0.&&t1>=0.){if(t0<=t1){stack[cursor++]=first+1;stack[cursor++]=first;}else{stack[cursor++]=first;stack[cursor++]=first+1;}}
   else if(t0>=0.)stack[cursor++]=first;else if(t1>=0.)stack[cursor++]=first+1;
  }else for(int j=0;j<8;j++){if(j>=n)break;highp int tr=uTraceTriOffset+(first+j)*6;vec3 va=traceTexel(tr).xyz,e1=traceTexel(tr+1).xyz,e2=traceTexel(tr+2).xyz;
   vec3 p=cross(dir,e2);float det=dot(e1,p);if(abs(det)<1e-9)continue;vec3 d=o-va;float u=dot(d,p)/det;if(u<0.||u>1.)continue;vec3 r=cross(d,e1);float v=dot(dir,r)/det;if(v<0.||u+v>1.)continue;float t=dot(e2,r)/det;if(t>.000015&&t<best){best=t;found=tr;bary=vec2(u,v);}
  }
 }
 if(cursor>0)return false;if(found<0){hit.t=-1.;return false;}
 hit.q=o+dir*best;hit.t=best;
 vec4 na=traceTexel(found+3),nb=traceTexel(found+4),nc=traceTexel(found+5);
 vec4 ip=na*(1.-bary.x-bary.y)+nb*bary.x+nc*bary.y;
 hit.face=normalize(cross(traceTexel(found+1).xyz,traceTexel(found+2).xyz));if(dot(hit.face,dir)>0.)hit.face=-hit.face;
 hit.normal=normalize(ip.xyz);if(dot(hit.normal,hit.face)<0.)hit.normal=-hit.normal;hit.phase=ip.w;
 highp int mi=uTraceMatOffset+int(traceTexel(found).w+.5)*2;hit.mat=traceTexel(mi);hit.props=traceTexel(mi+1);return true;
}
// Optical shading normal at a secondary exact triangle hit: the same
// face/smooth policy and signed capillary height-gradient as primary P.
vec3 inspectionWaterNormal(NearHit hit,vec3 d,float footprint){
 vec3 v=-d,face=hit.face,smoothN=hit.normal;
 vec3 n=normalize(mix(smoothN,face,1.-smoothstep(.05,.32,min(dot(smoothN,face),dot(smoothN,v)))));
 vec2 f1=vec2(16.,7.),f2=vec2(-8.,24.);float b1=rockBand(16.,footprint),b2=rockBand(24.,footprint);vec2 g1=vec2(0.),g2=vec2(0.);
 if(b1>0.)g1=f1*cos(dot(hit.q.xz,f1)+2.*phaseNoise(hit.q*.8)+hit.phase)*.004*b1;
 if(b2>0.)g2=f2*cos(dot(hit.q.xz,f2)+1.4*phaseNoise(hit.q*1.3)-hit.phase*.83)*.0026*b2;
 return rockBump(n,face,v,vec3(g1.x+g2.x,0.,g1.y+g2.y)*clamp(hit.props.z,0.,1.)*(face.y<0.?-1.:1.));
}
// One physically coherent interface: only fallback on a nonzero wrong-side
// ray. TIR's zero transmission is valid, never a reason to admit air light.
float inspectionInterface(vec3 d,vec3 gn,vec3 n,float eta,out vec3 tr,out vec3 rd){
 tr=refract(d,n,eta);rd=reflect(d,n);
 if((length(tr)>.1&&dot(tr,gn)>=0.)||dot(rd,gn)<=0.){n=gn;tr=refract(d,n,eta);rd=reflect(d,n);}
 if(length(tr)<.1)return 1.;
 float ci=clamp(dot(n,-d),0.,1.),ct=sqrt(max(0.,1.-eta*eta*(1.-ci*ci)));
 float rs=(eta*ci-ct)/max(1e-8,eta*ci+ct),rp=(ci-eta*ct)/max(1e-8,ci+eta*ct);return clamp(.5*(rs*rs+rp*rp),0.,1.);
}
vec3 traceReceiverShade(vec3 q,vec3 n,vec3 viewDir,vec4 mat,vec4 props,bool inWater){
 vec3 base=mat.xyz;float m=mat.w,rough=clamp(props.x,.09,1.);
 vec3 l=normalize(uLight),v=-viewDir;if(inWater)l=-refract(-l,vec3(0.,1.,0.),1./1.333);vec3 h=normalize(l+v+vec3(0.,.00001,0.));
 float ndl=max(dot(n,l),0.),ndv=max(dot(n,v),.001),ndh=max(dot(n,h),.001),hdv=max(dot(h,v),0.);
 vec3 f0=mix(vec3(.04),base,m),fres=f0+(1.-f0)*pow(1.-hdv,5.);
 float a=rough*rough,a2=a*a,d0=ndh*ndh*(a2-1.)+1.,D=a2/(PI*max(d0*d0,.0001)),k=pow(rough+1.,2.)*.125;
 float G=(ndv/(ndv*(1.-k)+k))*(ndl/(ndl*(1.-k)+k));
 if(uLightingParity==1)G=(2.*ndv/max(.00001,ndv+sqrt(a2+(1.-a2)*ndv*ndv)))*(2.*ndl/max(.00001,ndl+sqrt(a2+(1.-a2)*ndl*ndl)));
 vec3 sun=linearize(uSunColor)*uSunIntensity;
 float lit=1.;vec4 sh=uLightVP*vec4(q,1.);vec3 uv=sh.xyz/max(1e-6,sh.w)*.5+.5;
 if(uShadowEnabled==1&&all(greaterThan(uv,vec3(0.)))&&all(lessThan(uv,vec3(1.))))lit=uv.z-.0005<=texture(uShadow,uv.xy).r?1.:0.;
 float hemi=clamp(n.y*.5+.5,0.,1.);vec3 sky=mix(linearize(uHorizon)*.55+.10,linearize(uSkyTop)*.70+.22,hemi);
 vec3 fillDir=normalize(vec3(-l.x,.45,-l.z)),bounce=vec3(.21,.17,.13)*max(-n.y,0.),sideFill=vec3(.23,.30,.40)*(.1+.65*max(dot(n,fillDir),0.));
 vec3 amb=base*(1.-m*.72)*(sky+bounce+sideFill)*uAmbient*1.9;
 if(uLightingParity==1){vec3 envAvg=mix(uHorizon*.30,mix(uHorizon,uSkyTop,.65),hemi);amb=base*(1.-m)*.96*envAvg*clamp(uAmbient,.15,1.)*1.45;}
 vec3 env=skyRadiance(reflect(-v,n),rough,sun),envF=f0+(max(vec3(1.-rough),f0)-f0)*pow(1.-ndv,5.);
 vec3 reflection=env*envF*(.22+.95*m)*(1.-rough*.62)*max(.28,uAmbient);
 vec3 directed=((1.-fres)*(1.-m)*base/PI+D*G*fres/max(4.*ndv*ndl,.001))*(uLightingParity==1?uSunColor*(uSunIntensity*2.2):sun)*ndl*lit;
 return linearize(grade(directed+amb+reflection+base*max(0.,props.y)));
}
// Bounded deterministic local medium transport. Initial exit-to-air is exact
// when eligible. At a real displaced interface, schedule reflected and
// refracted children with Fresnel weights. One secondary dielectric split;
// no recursion or duplicate shader traversal bodies. Path failures fall back
// to the established far receiver, not an invented opaque object.
// A depth-validated receiver from the *same* clipped reflection color pass.
// A projected miss is not evidence that the actual reflected world ray misses.
// Limit to a missing nominal sample, an exact local miss, and visible opaque
// receivers; retain the old result for unresolved/occluded screen-space rays.
bool inspectionFarMirror(vec3 ro,vec3 rd,float start,out vec3 result,out float receiverT){
 if(uPlanarEnabled!=1||uMirrorDepthAvailable!=1)return false;
 vec4 old=uPlanarVP*vec4(vWorld+rd*.6,1.);vec2 uv0=old.xy/max(old.w,1e-6)*.5+.5;
 if(old.w<=0.||!waterUV(uv0)||texture(uMirrorDepth,uv0).r<.99999)return false;
 mat4 invVP=inverse(uPlanarVP);ivec2 dims=textureSize(uMirrorDepth,0);
 const float maxT=3.;
 // Screen-space validation must use the exact sampled texel centre; a depth
 // from a neighboring surface/foreground hit must not paint the ray.
 for(int i=1;i<=64;i++){
  float t=mix(start,maxT,float(i)/64.);vec3 q=ro+rd*t;
  vec4 p=uPlanarVP*vec4(q,1.);if(p.w<=0.)break;
  vec2 uv=p.xy/p.w*.5+.5;if(!waterUV(uv))break;
  ivec2 ix=ivec2(uv*vec2(dims));float z=texelFetch(uMirrorDepth,ix,0).r;
  if(z>=.99999)continue;
  vec2 tc=(vec2(ix)+.5)/vec2(dims);vec4 h=invVP*vec4(tc*2.-1.,z*2.-1.,1.);
  vec3 rec=h.xyz/h.w,off=rec-ro;float along=dot(off,rd),crossError=length(off-rd*along);
  if(along<start-.006||along>maxT+.006||rec.y>uPlanarLevel+.002)continue;
  // Subpixel tolerance from a conservative world-length projected pixel
  // footprint. Require close ray approach AND matching local march step.
  float tolerance=.002+max(0.,p.w)*.006;
  if(crossError>tolerance||abs(along-t)>.065)continue;
  // Depth is actual opaque geometry; already graded/attenuated in mirror pass.
  result=linearize(texelFetch(uPlanarScene,ix,0).rgb);receiverT=along;return true;
 }
 return false;
}
float inspectionEpsilon(vec3 q){return max(.000035,max(abs(q.x),max(abs(q.y),abs(q.z)))*.0000012);}
vec3 inspectionMiss(vec3 dir,bool inWater,vec3 absorption,float remaining,float footprint){
 if(!inWater)return linearize(grade(waterSky(dir,footprint)));
 // An unresolved finite underwater segment falls back to the same actual
 // mirrored receiver capture, evaluated along that segment when visible.
 vec4 rr=uPlanarVP*vec4(vWorld+dir*remaining,1.);vec2 uv=rr.xy/max(rr.w,1e-6)*.5+.5;
 if(uPlanarEnabled==1&&rr.w>0.&&waterUV(uv))return linearize(texture(uPlanarScene,uv).rgb);
 vec4 rp=uPlanarVP*vec4(vWorld.x,uPlanarLevel,vWorld.z,1.);vec2 uv0=rp.xy/max(1e-6,rp.w)*.5+.5;
 if(uPlanarEnabled==1&&rp.w>0.&&waterUV(uv0))return linearize(texture(uPlanarScene,uv0).rgb);
 return linearize(grade(waterSky(dir,footprint)))*exp(-absorption*remaining);
}
bool inspectionTraceExit(vec3 origin,vec3 dir,float primaryFootprint,float angularFootprint,out vec3 color){
 if(uTraceWidth<=0||any(greaterThan(abs(origin-uTraceFocus),vec3(uTraceRadius))))return false;
 vec3 origins[3],dirs[3],weights[3];float limits[3],traveled[3];bool waters[3];int layers[3];
 origins[0]=origin;dirs[0]=dir;weights[0]=vec3(1.);limits[0]=uTraceReach;waters[0]=false;layers[0]=0;traveled[0]=0.;int pending=1;color=vec3(0.);
 // A first hit plus at most two children. Every water crossing that is
 // actually submitted respects true face, local medium and Fresnel.
 for(int visit=0;visit<3;visit++){
  if(pending<=0)break;int at=--pending;
  vec3 o=origins[at],d=dirs[at],w=weights[at];float maxT=limits[at],prev=traveled[at];bool inWater=waters[at];int layer=layers[at];
  NearHit h;bool found=traceInspectionReceiver(o,d,maxT,h);
  if(!found){if(visit==0)return false;color+=w*inspectionMiss(d,inWater,uCameraAbsorption,maxT,angularFootprint);continue;}
  float footprint=max(primaryFootprint,primaryFootprint+angularFootprint*(prev+h.t));
  if(inWater)w*=exp(-uCameraAbsorption*h.t);
  if(h.props.w<42.5){
   // Only reuse same-eye captured lighting when it represents the actual
   // outgoing receiver and stays dry. The ray direction drives the shared
   // bounded BRDF elsewhere; underwater distance already accounted above.
   vec4 rp=uRefractionVP*vec4(h.q,1.);vec2 uv=rp.xy/max(1e-6,rp.w)*.5+.5;
   bool sameDry=!inWater&&h.q.y>uCameraWaterLevel+.015&&rp.w>0.&&waterUV(uv)&&texture(uOpaqueDepth,uv).r<.99999&&distance(opaqueWorld(uv,inverse(uRefractionVP)),h.q)<.005+.004*distance(h.q,vWorld);
   vec3 col=sameDry?linearize(texture(uOpaqueScene,uv).rgb):traceReceiverShade(h.q,h.normal,d,h.mat,h.props,inWater);
   color+=w*col;continue;
  }
  if(layer>0){color+=w*inspectionMiss(d,inWater,uCameraAbsorption,max(0.,maxT-h.t),angularFootprint);continue;}
  vec3 n=inspectionWaterNormal(h,d,footprint),tr,rd;float eta=inWater?1.333:1./1.333;
  float F=inspectionInterface(d,h.face,n,eta,tr,rd),eps=inspectionEpsilon(h.q),remaining=max(0.,maxT-h.t-eps);
  if(F>0.){
   origins[pending]=h.q+h.face*eps;dirs[pending]=normalize(rd);weights[pending]=w*F;waters[pending]=inWater;limits[pending]=inWater?min(remaining,uTraceUnderReach):remaining;layers[pending]=layer+1;traveled[pending]=prev+h.t;pending++;
  }
  if(F<1.){
   origins[pending]=h.q-h.face*eps;dirs[pending]=normalize(tr);weights[pending]=w*(1.-F);waters[pending]=!inWater;limits[pending]=!inWater?min(remaining,uTraceUnderReach):remaining;layers[pending]=layer+1;traveled[pending]=prev+h.t;pending++;
  }
 }
 return true;
}

void main(){
  if((uReflectPass==1&&vWorld.y<uReflectClipY)||(uReflectPass==2&&vWorld.y>uReflectClipY))discard;
  if(uWire==1){fragColor=vec4(.22,.91,.94,1.);return;}
`],
 [String.raw`  vec3 n=geomN,l=normalize(uLight),v=normalize(uEye-vWorld);
  vec3 airL=l;
  bool viewUnderwater=uCameraMedium==1||(uCameraMedium==3&&dot(-v,uCameraWaterNormal)<0.);
  float submergedDepth=0.;
  // Water-only camera depth: compare the actual surface in front of this
  // opaque receiver. A dry side of a rock or floating object is unchanged.
`,String.raw`  vec3 n=geomN,l=normalize(uLight),v=normalize(uEye-vWorld);
  vec3 airL=l;
  bool viewUnderwater=uCameraMedium==1||(uCameraMedium==3&&dot(-v,uCameraWaterNormal)<0.);
  if(uInspectionOptics==1&&uMaterialKind==43&&viewUnderwater){
    vec3 face=cross(dFdx(vWorld),dFdy(vWorld));float len=length(face);
    if(len>1e-10){face/=len;if(dot(face,geomN)<0.)face=-face;
     n=normalize(mix(geomN,face,1.-smoothstep(.05,.32,min(dot(geomN,face),dot(geomN,v)))));
     geomN=face;
    }
  }
  float submergedDepth=0.;
  // Water-only camera depth: compare the actual surface in front of this
  // opaque receiver. A dry side of a rock or floating object is unchanged.
`],
 [String.raw`  }
 }
}else
  if(uMaterialKind==46){base=vec3(.0204);rough=clamp(uRough,.025,.16);m=1.;}else if((uMaterialKind==40||uMaterialKind==43)){vec3 c=clamp(uColor,0.,1.);base=mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));vec3 q=vWorld;float footprint=max(length(dFdx(q)),length(dFdy(q)));float grain=uMaterialKind==43?clamp(uGrain,0.,1.):max(.15,clamp(uGrain,0.,1.));vec2 f1=vec2(16.,7.),f2=vec2(-8.,24.);float b1=rockBand(16.,footprint),b2=rockBand(24.,footprint);vec2 g1=vec2(0.),g2=vec2(0.);if(b1>0.)g1=f1*cos(dot(q.xz,f1)+2.*phaseNoise(q*.8)+(uMaterialKind==43?vGrowth:0.))*.004*b1;if(b2>0.)g2=f2*cos(dot(q.xz,f2)+1.4*phaseNoise(q*1.3)-(uMaterialKind==43?vGrowth*.83:0.))*.0026*b2;n=rockBump(n,geomN,v,vec3(g1.x+g2.x,0.,g1.y+g2.y)*grain);rough=clamp(uRough,uMaterialKind==43?.035:.11,.16);m=1.;}else if(uMaterialKind==35||uMaterialKind==37){
    float grain=clamp(uGrain,0.,1.);
    if(grain>0.){
      vec3 q=vWorld;float footprint=max(length(dFdx(q)),length(dFdy(q)));
`,String.raw`  }
 }
}else
  if(uMaterialKind==46){base=vec3(.0204);rough=clamp(uRough,.025,.16);m=1.;}else if((uMaterialKind==40||uMaterialKind==43)){vec3 c=clamp(uColor,0.,1.);base=mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));vec3 q=vWorld;float footprint=max(length(dFdx(q)),length(dFdy(q)));float grain=uMaterialKind==43?clamp(uGrain,0.,1.):max(.15,clamp(uGrain,0.,1.));vec2 f1=vec2(16.,7.),f2=vec2(-8.,24.);float b1=rockBand(16.,footprint),b2=rockBand(24.,footprint);vec2 g1=vec2(0.),g2=vec2(0.);if(b1>0.)g1=f1*cos(dot(q.xz,f1)+2.*phaseNoise(q*.8)+(uMaterialKind==43?vGrowth:0.))*.004*b1;if(b2>0.)g2=f2*cos(dot(q.xz,f2)+1.4*phaseNoise(q*1.3)-(uMaterialKind==43?vGrowth*.83:0.))*.0026*b2;n=rockBump(n,geomN,v,vec3(g1.x+g2.x,0.,g1.y+g2.y)*grain*(uInspectionOptics==1&&uMaterialKind==43&&viewUnderwater&&geomN.y<0.?-1.:1.));rough=clamp(uRough,uMaterialKind==43?.035:.11,.16);m=1.;}else if(uMaterialKind==35||uMaterialKind==37){
    float grain=clamp(uGrain,0.,1.);
    if(grain>0.){
      vec3 q=vWorld;float footprint=max(length(dFdx(q)),length(dFdy(q)));
`],
 [String.raw`    // scene receivers, not an above-camera inverted sphere or painted mask.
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
`,String.raw`    // scene receivers, not an above-camera inverted sphere or painted mask.
    float eta=1.333,ci=clamp(dot(n,v),0.,1.);
    vec3 tr=refract(-v,n,eta),rd=reflect(-v,n);
    float F;
    if(uInspectionOptics==1)F=inspectionInterface(-v,geomN,n,eta,tr,rd);
    else{if(dot(rd,geomN)<=0.)rd=reflect(-v,geomN);if(dot(tr,geomN)>=0.)tr=refract(-v,geomN,eta);
     float ct=sqrt(max(0.,1.-eta*eta*(1.-ci*ci)));float rs=(eta*ci-ct)/max(1e-8,eta*ci+ct),rp=(ci-eta*ct)/max(1e-8,ci+eta*ct);
     F=length(tr)<.1?1.:clamp(.5*(rs*rs+rp*rp),0.,1.);}
    bool tir=length(tr)<.1;
    vec3 transmitted=vec3(0.),reflected=vec3(0.);
    if(!tir){
      tr=normalize(tr);
`],
 [String.raw`      // Actual ray direction in analytic air sky if there is no resolvable
      // air geometry. Avoid reusing a foreground underwater surface color.
      transmitted=linearize(grade(waterSky(tr,footprint)));
      if(uDepthAvailable==1&&tr.y>0.){
       mat4 invVP=inverse(uRefractionVP);
       float previous=0.;
       for(int i=1;i<=36;i++){
        float f=float(i)/36.,t=.04+18.*f*f;
        vec3 q=vWorld+tr*t;vec4 pp=uRefractionVP*vec4(q,1.);
        if(pp.w<=0.)break;
`,String.raw`      // Actual ray direction in analytic air sky if there is no resolvable
      // air geometry. Avoid reusing a foreground underwater surface color.
      transmitted=linearize(grade(waterSky(tr,footprint)));
      if(uDepthAvailable==1){
       mat4 invVP=inverse(uRefractionVP);
       float previous=0.;bool found=false;
       if(uInspectionOptics==1&&uTraceWidth>0){
        float primaryFootprint=max(length(dFdx(vWorld)),length(dFdy(vWorld)));
        vec3 result;
        if(inspectionTraceExit(vWorld-geomN*inspectionEpsilon(vWorld),tr,primaryFootprint,footprint,result)){found=true;transmitted=result;}
       }
       for(int i=1;i<=36&&!found&&tr.y>0.;i++){
        float f=float(i)/36.,t=.04+18.*f*f;
        vec3 q=vWorld+tr*t;vec4 pp=uRefractionVP*vec4(q,1.);
        if(pp.w<=0.)break;
`],
 [String.raw`          }
          vec4 hp=uRefractionVP*vec4(vWorld+tr*hi,1.);
          vec2 uvh=hp.xy/max(1e-6,hp.w)*.5+.5;vec3 hq=opaqueWorld(uvh,invVP);
          if(waterUV(uvh)&&texture(uOpaqueDepth,uvh).r<.99999&&hq.y>=vWorld.y-.015&&distance(hq,vWorld+tr*hi)<.03+hi*.02){transmitted=linearize(texture(uOpaqueScene,uvh).rgb);break;}
         }
        }previous=t;
       }
`,String.raw`          }
          vec4 hp=uRefractionVP*vec4(vWorld+tr*hi,1.);
          vec2 uvh=hp.xy/max(1e-6,hp.w)*.5+.5;vec3 hq=opaqueWorld(uvh,invVP);
          if(waterUV(uvh)&&texture(uOpaqueDepth,uvh).r<.99999&&hq.y>=vWorld.y-.015&&distance(hq,vWorld+tr*hi)<.03+hi*.02){transmitted=linearize(texture(uOpaqueScene,uvh).rgb);found=true;break;}
         }
        }previous=t;
       }
`],
 [String.raw`    vec3 result=(transmitted*(1.-F)+reflected*F)*exp(-uCameraAbsorption*dist);`,String.raw`    // TIR uses exact nearest local opaque receiver and incident medium,
    // not the fixed-length nominal-plane projection. A bounded miss or an
    // additional water interface retains the original planar receiver path.
    if(uInspectionOptics==1&&tir&&uTraceWidth>0&&all(lessThanEqual(abs(vWorld-uTraceFocus),vec3(uTraceRadius)))){
     NearHit h;vec3 ro=vWorld+geomN*inspectionEpsilon(vWorld);
     float reach=min(uTraceReach,max(.0,uTraceUnderReach-inspectionEpsilon(vWorld))/max(.0001,-normalize(rd).y));
     vec3 dr=normalize(rd);bool hitLocal=traceInspectionReceiver(ro,dr,reach,h);
     if(hitLocal&&h.props.w<42.5){
      reflected=traceReceiverShade(h.q,h.normal,rd,h.mat,h.props,true)*exp(-uCameraAbsorption*h.t);
     }else if(!hitLocal&&h.t==-1.&&dr.y<0.&&(ro+dr*reach).y<uTraceSurfaceMin-.0001){
      vec3 farColor;float receiverT;if(inspectionFarMirror(ro,dr,reach,farColor,receiverT)){
       if(uMirrorDebug==1){float packedT=floor(receiverT*(65535./3.)+.5);fragColor=vec4(floor(packedT/256.)/255.,mod(packedT,256.)/255.,1.,1.);return;}
       reflected=farColor;
      }
     }
    }
    vec3 result=(transmitted*(1.-F)+reflected*F)*exp(-uCameraAbsorption*dist);`]
];
let cached;
export function rasterInspectionReceiverShaderSources(){
 if(cached)return cached;
 const base=rasterShaderSources(false);let frag=base.FRAGMENT;
 for(const [oldSource,newSource] of edits){const i=frag.indexOf(oldSource);if(i<0||frag.indexOf(oldSource,i+1)>=0)throw Error('Inspection shader anchor not unique');frag=frag.slice(0,i)+newSource+frag.slice(i+oldSource.length);}
 return cached={...base,FRAGMENT:frag};
}
