/** Explicit above-water optical experiment. Adds a bounded opaque far receiver
 * to otherwise unchanged submerged inspection GLSL. Base and previous optional
 * sources never mutated; only this extra program is compiled when requested. */
import {rasterInspectionReceiverShaderSources} from './inspection-receiver-shader.js';
const edits=[
 [String.raw`uniform highp sampler2D uTraceAtlas;`,String.raw`uniform highp sampler2D uDeepScene,uDeepDepth;uniform int uDeepAvailable,uDeepDebug,uAboveInspection,uDeepCaptureClip;uniform float uDeepCut;
uniform highp sampler2D uTraceAtlas;`],
 [String.raw`bool inspectionTraceExit(vec3 origin,vec3 dir,float primaryFootprint,float angularFootprint,out vec3 color){`,String.raw`// Existing shaded opaque transmission pass, depth reconstructed at the texel center.
// Called only for an exact local miss; do not sample the old distorted foreground.
bool inspectionFarTransmission(vec3 ro,vec3 rd,float start,mat4 invVP,out vec3 receiver,out float tHit){
 if(uDeepAvailable!=1||rd.y>=-.025||ro.y+rd.y*start>uDeepCut-.003)return false;
 ivec2 dims=textureSize(uDeepDepth,0);
 const float maxT=2.;
 // First close approach along actual ray, only to the same depth/color texel.
 for(int i=1;i<=80;i++){
  float t=mix(start,maxT,float(i)/80.);vec3 q=ro+rd*t;
  vec4 p=uRefractionVP*vec4(q,1.);if(p.w<=0.)break;
  vec2 uv=p.xy/p.w*.5+.5;if(!waterUV(uv))break;
  ivec2 ix=ivec2(uv*vec2(dims));float z=texelFetch(uDeepDepth,ix,0).r;
  if(z>=.99999)continue;
  vec2 tc=(vec2(ix)+.5)/vec2(dims);
  vec4 h=invVP*vec4(tc*2.-1.,z*2.-1.,1.);
  vec3 rec=h.xyz/h.w,off=rec-ro;float along=dot(off,rd),crossError=length(off-rd*along);
  if(along<start-.006||along>maxT+.006||rec.y>ro.y-.01)continue;
  // Actual pixel footprint at this receiver's depth, plus bounded numerical tolerance.
  vec4 hx=invVP*vec4(tc*2.-1.+vec2(2./float(dims.x),2./float(dims.y)),z*2.-1.,1.);
  float tolerance=.0015+.65*length(hx.xyz/hx.w-rec);
  if(crossError>tolerance||abs(along-t)>.03)continue;
  receiver=linearize(texelFetch(uDeepScene,ix,0).rgb);tHit=along;return true;
 }
 return false;
}
bool inspectionTraceExit(vec3 origin,vec3 dir,float primaryFootprint,float angularFootprint,out vec3 color){`],
 [String.raw`void main(){
  if((uReflectPass==1&&vWorld.y<uReflectClipY)||(uReflectPass==2&&vWorld.y>uReflectClipY))discard;`,String.raw`void main(){
  if(uDeepCaptureClip==1&&vWorld.y>uDeepCut)discard;
  if((uReflectPass==1&&vWorld.y<uReflectClipY)||(uReflectPass==2&&vWorld.y>uReflectClipY))discard;`],
 [String.raw`if(uInspectionOptics==1&&uMaterialKind==43&&viewUnderwater){`,String.raw`if((uInspectionOptics==1&&viewUnderwater||uAboveInspection==1&&uTraceWidth>0&&!viewUnderwater)&&uMaterialKind==43){`]
];
// Above-air local receiver experiment. Preserve default fragment source, leave
// waterline mode and pre-existing underwater experimental branch unchanged.
edits.push([
 String.raw`    float F=clamp(.5*(rs*rs+rp*rp),0.,1.);
    vec3 tr=refract(-v,n,eta),rd=reflect(-v,n);
    float depth=clamp(uWaterDepth,.001,8.);`,
 String.raw`    float F=clamp(.5*(rs*rs+rp*rp),0.,1.);
    vec3 tr=refract(-v,n,eta),rd=reflect(-v,n);
    bool localAbove=uAboveInspection==1&&uTraceWidth>0&&!drop&&!viewUnderwater&&all(lessThanEqual(abs(vWorld-uTraceFocus),vec3(uTraceRadius)));
    if(localAbove)F=inspectionInterface(-v,geomN,n,eta,tr,rd);
    float depth=clamp(uWaterDepth,.001,8.);`
]);
edits.push([
 String.raw`    vec3 glintRGB=linearize(grade(directed));
    if(drop)F=2.*F/(1.+F);`,
 String.raw`    float deepDistance=-1.;
    if(localAbove){
      // Actual near geometry behind/surrounding the interface; no object ID,
      // clipping proxy, radius or color sign used for recipient selection.
      // Keep screen-space transport for unresolved or distant receivers.
      for(int branch=0;branch<2;branch++){
        bool wet=branch==0;
        vec3 dir=wet?tr:rd;float maxT=wet?uTraceUnderReach:uTraceReach;
        if(wet&&length(dir)<.1||!wet&&F<.0005)continue;
        vec3 origin=vWorld+geomN*(wet?-1.:1.)*inspectionEpsilon(vWorld);
        NearHit h;bool hit=traceInspectionReceiver(origin,dir,maxT,h);
        if(hit&&h.props.w<42.5){
          vec4 rp=uRefractionVP*vec4(h.q,1.);vec2 huv=rp.xy/max(1e-6,rp.w)*.5+.5;
          bool same=uDepthAvailable==1&&rp.w>0.&&waterUV(huv)&&texture(uOpaqueDepth,huv).r<.99999&&distance(opaqueWorld(huv,invVP),h.q)<.005+.004*distance(h.q,vWorld);
          vec3 receiver= same?linearize(texture(uOpaqueScene,huv).rgb):traceReceiverShade(h.q,h.normal,dir,h.mat,h.props,wet);
          if(wet){float path=h.t;float sunLen=max(0.,-dir.y)*path/max(.15,-refract(-l,vec3(0.,1.,0.),eta).y);transRGB=receiver*exp(-absorption*path)*mix(vec3(1.),exp(-absorption*sunLen),.80);}
          else if(uPlanarEnabled==1)skyRGB=receiver;
        }else if(wet&&!hit&&h.t<-.5&&h.t>-1.5){
          vec3 receiver;float path;
          if(inspectionFarTransmission(origin,normalize(dir),maxT,invVP,receiver,path)){
            deepDistance=path;
            float sunLen=max(0.,-dir.y)*path/max(.15,-refract(-l,vec3(0.,1.,0.),eta).y);
            transRGB=receiver*exp(-absorption*path)*mix(vec3(1.),exp(-absorption*sunLen),.80);
          }
        }
      }
    }
    if(uDeepDebug==1){float packedDistance=floor(clamp(deepDistance,0.,2.)*32767.);fragColor=deepDistance>0.?vec4(1.,floor(packedDistance/256.)/255.,mod(packedDistance,256.)/255.,1.):vec4(0.,0.,0.,1.);return;}
    vec3 glintRGB=linearize(grade(directed));
    if(drop)F=2.*F/(1.+F);`
]);
let cache;
export function rasterInspectionAboveShaderSources(){
 if(cache)return cache;
 const base=rasterInspectionReceiverShaderSources();let frag=base.FRAGMENT;
 for(const [a,b] of edits){const at=frag.indexOf(a);if(at<0||frag.indexOf(a,at+1)>=0)throw Error('Above receiver shader anchor not unique');frag=frag.slice(0,at)+b+frag.slice(at+a.length);}
 return cache={...base,FRAGMENT:frag};
}
