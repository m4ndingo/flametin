/**
 * Deterministic robust spatial reconstruction for progressive path tracing.
 * Inputs: RGB radiance sums and exact sample count, camera-centre primary
 * normal/depth and albedo, and the sum of squared sample luminance.
 * A robust local MAD is combined with variance-of-the-mean computed from
 * actual path sample moments. No temporal history is used or claimed.
 */
export const presentWGSL = /* wgsl */`
struct PointLight { positionPower:vec4f, color:vec4f }
struct Params {
 eye: vec4f, forward: vec4f, right: vec4f, up: vec4f,
 sun: vec4f,sunColor: vec4f,skyTop:vec4f,skyHorizon:vec4f,
 fog:vec4f,settings:vec4u,misc:vec4f,
 lightHeader:vec4u,pointLights:array<PointLight,8>,
}
@group(0) @binding(0) var<uniform> p: Params;
@group(0) @binding(1) var<storage,read> accum:array<vec4f>;
@group(0) @binding(2) var<storage,read> guides:array<vec4f>;
@group(0) @binding(3) var<storage,read> aux:array<vec4f>;
@group(0) @binding(4) var<uniform> bloom:vec4f;
@vertex fn vertex(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {
 let x=f32((i<<1u)&2u);let y=f32(i&2u);
 return vec4f(x*2.0-1.0,y*2.0-1.0,0,1);
}
fn pixelIndex(xy:vec2i,dims:vec2i)->u32{
 let q=clamp(xy,vec2i(0),dims-vec2i(1));return u32(q.y*dims.x+q.x);
}
// C1 shoulder with heavy rational-power tail: not a hard clamp.
fn toneShoulder(x:f32)->f32{
 let k=0.85;
 if(x<=k){return clamp(x*(2.51*x+0.03)/(x*(2.43*x+0.59)+0.14),0.0,1.0);}
 let nk=k*(2.51*k+0.03);let dk=k*(2.43*k+0.59)+0.14;let yk=nk/dk;
 let slope=((5.02*k+0.03)*dk-nk*(4.86*k+0.59))/(dk*dk);
 return 1.0-(1.0-yk)*pow(1.0+(x-k)*slope/(0.40*(1.0-yk)),-0.40);
}
fn dynamicTone(x:vec3f,shadows:f32,highlights:f32)->vec3f{
 var mapped=clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),vec3f(0),vec3f(1));
 if(highlights>0.0){
  let peak=max(x.x,max(x.y,x.z));var shaped=vec3f(toneShoulder(x.x),toneShoulder(x.y),toneShoulder(x.z));
  if(peak>0.85){let hue=x*(toneShoulder(peak)/peak);shaped=mix(shaped,hue,0.65*smoothstep(0.85,2.4,peak));}
  mapped=mix(mapped,shaped,highlights);
 }
 if(shadows>0.0){
  let y=dot(mapped,vec3f(0.2126,0.7152,0.0722));
  if(y>0.0&&y<0.22){let z=1.0-y/0.22;let peak=max(mapped.x,max(mapped.y,mapped.z));let gain=min(1.0+2.4*shadows*z*z,1.0/max(peak,1e-8));mapped*=gain;}
 }
 return clamp(mapped,vec3f(0),vec3f(1));
}
fn colorAt(i:u32)->vec3f{
 let c=accum[i].xyz/max(1.0,accum[i].w);
 // Nonfinite/invalid radiance must not bleed into its neighbourhood.
 // Ordered comparisons are false for NaN.
 return select(vec3f(0),clamp(c,vec3f(0),vec3f(64)),all(c>=vec3f(0))&&all(c<=vec3f(1e6)));
}
fn lum(c:vec3f)->f32{return dot(c,vec3f(.2126,.7152,.0722));}
// Log relative luminance handles HDR highlights without over-smoothing
// darker paint. Floor avoids exaggerated noise sensitivity near black.
fn logLum(c:vec3f)->f32{return log(.025+lum(c));}
fn scaleLum(c:vec3f,targetLog:f32)->vec3f{
 let y=lum(c);let targetY=max(0.0,exp(targetLog)-.025);
 return c*min(1.0,targetY/max(.000001,y));
}
fn noiseAt(i:u32,c:vec3f)->f32{
 let n=max(1.0,accum[i].w);
 if(n<2.0){return .55;}
 let y=lum(c);let m2=aux[i].w/n;
 let error=sqrt(max(0.0,m2-y*y)/(n-1.0));
 return clamp(error/(.025+y),0.0,2.0);
}
fn albedoWeight(a:u32,b:u32)->f32{
 let x=aux[a].xyz;let y=aux[b].xyz;
 let d=length(x-y)/max(.10,length(x)+length(y));
 var coefficient=22.0;
 let detail=clamp(p.pointLights[2].color.w,0.0,1.0);
 if(detail>0.0){coefficient=mix(22.0,56.0,detail);}
 return exp(-coefficient*d*d);
}
fn geometryWeight(a:vec4f,b:vec4f,distance:f32)->f32{
 if((a.w<0.0)!=(b.w<0.0)){return 0.0;}
 if(a.w<0.0){return 1.0;}
 let nd=clamp(dot(a.xyz,b.xyz),0.0,1.0);
 // Normal guidance keeps ring/pillar edges; distance-dependent depth gate
 // allows smooth sloped surfaces yet rejects actual occlusions.
 let depthTolerance=max(.018,min(a.w,b.w)*(.009+.003*distance));
 let z=abs(a.w-b.w)/depthTolerance;
 return pow(nd,24.0)*exp(-z*z*.55);
}
fn median(arr:ptr<function,array<f32,8>>,count:u32)->f32{
 // Insertion sort at most eight values, no extra buffers or passes.
 for(var i=1u;i<count;i+=1u){
  let key=(*arr)[i];
  var j=i;
  loop{
    if(j==0u){break;}
    if((*arr)[j-1u]<=key){break;}
    (*arr)[j]=(*arr)[j-1u];
    j-=1u;
  }
  (*arr)[j]=key;
 }
 return ((*arr)[count/2u]+(*arr)[(count-1u)/2u])*.5;
}
fn spatialKernel(d2:f32,radius:f32)->f32{return exp(-d2/max(.6,radius*radius*.92));}
@fragment fn fragment(@builtin(position) pos:vec4f)->@location(0) vec4f {
 let xy=vec2i(pos.xy);let dims=vec2i(p.settings.xy);let idx=pixelIndex(xy,dims);
 let g=guides[idx];let original=colorAt(idx);let originalLog=logLum(original);
 // Use actual accumulation count rather than the most recently written
 // dispatch index, so the filter remains correct after arbitrary batches.
 let spp=max(1.0,accum[idx].w);
 var neighbourLogs:array<f32,8>;
 var count=0u;
 var supportBright=0u;
 var closeSupport=0u;
 var localNoise=0.0;
 let centerNoise=noiseAt(idx,original);
 for(var y=-1;y<=1;y+=1){for(var x=-1;x<=1;x+=1){
  if(x==0&&y==0){continue;}
  let q=xy+vec2i(x,y);
  if(any(q<vec2i(0))||any(q>=dims)){continue;}
  let j=pixelIndex(q,dims);let ng=guides[j];
  if(geometryWeight(g,ng,length(vec2f(f32(x),f32(y))))*albedoWeight(idx,j)<.22){continue;}
  let c=colorAt(j);let ylog=logLum(c);
  localNoise+=noiseAt(j,c);
  neighbourLogs[count]=ylog;count+=1u;
  if(ylog>originalLog-.42){supportBright+=1u;}
  if(abs(ylog-originalLog)<.22){closeSupport+=1u;}
 }}
 var med=originalLog;
 var spread=.0;
 if(count>=3u){
  med=median(&neighbourLogs,count);
  for(var k=0u;k<count;k+=1u){neighbourLogs[k]=abs(neighbourLogs[k]-med);}
  // Median absolute deviation, scaled to comparable normal std dev.
  spread=median(&neighbourLogs,count)*1.4826;
 }
 let early=1.0/sqrt(spp);
 localNoise=localNoise/max(1.0,f32(count));
 let sampleNoise=max(.72*centerNoise,.88*localNoise);
 let noiseProxy=smoothstep(.012,.14,sampleNoise);
 let sparse=select(0.0,1.0,spp<=16.0&&count>=4u);
 let isolated= count>=5u && supportBright==0u &&
   originalLog-med>max(.73-.16*early,3.8*spread+.15)&&lum(original)>.06&&(spp<3.0||centerNoise>.18);
 // A coherent brightness cluster can be an actual shading edge even when
 // geometry and albedo agree. Only let the robust median replace a noisy
 // centre that lacks that support.
 let coherentEdge=count>=5u&&closeSupport>=3u&&abs(originalLog-med)>.32;
 var anchorMix=select(0.0,clamp(.24+.67*noiseProxy+.12*sparse,0.0,.95),count>=4u&&!coherentEdge);
 // High-confidence samples keep fine pigment/illumination detail. Do not
 // sharpen high-variance fireflies or early convergence. Zero is exact legacy.
 let detail=clamp(p.pointLights[2].color.w,0.0,1.0);
 var confidence=0.0;
 if(detail>0.0){confidence=detail*smoothstep(4.0,24.0,spp)*(1.0-smoothstep(.035,.14,centerNoise));anchorMix*=1.0-.65*confidence;}
 var center=original;
 var anchor=mix(originalLog,med,anchorMix);
 if(isolated){
   let targetY=med+max(.17,1.9*spread);
   center=mix(original,scaleLum(original,targetY),.985);
   anchor=med;
 }
 // Locally high path variance receives substantial smoothing; the geometry,
 // albedo and coherent cluster gates remain the primary structure barriers.
 var sigma=clamp(.12+.25*early+.82*noiseProxy+.20*spread,.12,1.22);
 if(coherentEdge){sigma=min(sigma,.39);}
 let wide=select(0.0,1.0,count>=4u&&(spp<=20.0||sampleNoise>.10));
 var radius=1.25+1.72*noiseProxy+1.3*early+.65*wide;
 if(detail>0.0){radius=mix(radius,max(.95,radius*.58),confidence);}
 var centerWeight=select(1.0,max(.08,1.0-.91*noiseProxy-.20*sparse),count>=4u);
 if(detail>0.0){centerWeight=mix(centerWeight,1.0,confidence*.8);}
 let centerSafe=select(center,scaleLum(center,anchor+max(.32,sigma*2.0)),logLum(center)>anchor+max(.32,sigma*2.0));
 var total=centerSafe*centerWeight;
 var wsum=centerWeight;
 for(var y=-5;y<=5;y+=1){for(var x=-5;x<=5;x+=1){
  if(x==0&&y==0){continue;}
  let ax=abs(x);let ay=abs(y);
  let core=ax<=2&&ay<=2;
  // Sparse 24 outer taps at two larger distances in addition to the 5×5
  // core; larger footprint without a full 11×11 filter.
  let outer=(ax==4&&ay==0)||(ax==0&&ay==4)||(ax==3&&ay==3)||
    (ax==4&&ay==2)||(ax==2&&ay==4)||(ax==5&&ay==1)||(ax==1&&ay==5);
  if(!core&&!(outer&&wide>0.0)){continue;}
  let q=xy+vec2i(x,y);
  if(any(q<vec2i(0))||any(q>=dims)){continue;}
  let j=pixelIndex(q,dims);let ng=guides[j];
  let d2=f32(x*x+y*y);
  let gweight=geometryWeight(g,ng,sqrt(d2))*albedoWeight(idx,j);
  if(gweight<.0005){continue;}
  let c=colorAt(j);let delta=logLum(c)-anchor;let rd=delta/sigma;
  let range=exp(-rd*rd*.5);
  let w=spatialKernel(d2,radius)*gweight*range;
  if(w<.0001){continue;}
  // Cap the rare large aligned neighbour against the robust anchor.
  // Range weighting already rejects broad luminance edges; this final
  // cap prevents a single extreme value from dominating the linear mean.
  let cap=anchor+max(.70,sigma*2.35);
  let safe=select(c,scaleLum(c,cap),delta>cap-anchor);
  total+=safe*w;wsum+=w;
 }}
 let filtered=total/max(wsum,.00001);
 // Residual detail survives progressively. Do not equate high spp with
 // convergence where measured *spatial* dispersion is still large.
 var strength=clamp(.20+.74*noiseProxy+.18*early+.42*sparse,.10,.985);
 if(detail>0.0){strength*=1.0-.78*confidence;}
 let edgeStrength=select(.52,1.0,count>=4u);
 var c=mix(centerSafe,filtered,strength*edgeStrength)*p.misc.y;
 // Optional linear-HDR isotropic optical bloom PSF before display tone mapping;
 // uses a dense 3x3 inner core plus a rotated golden-angle Vogel disk with soft
 // firefly compression to eliminate axis-aligned grid/cross streaks. Zero is exact legacy.
 let bloomIntensity=bloom.x;
 if(bloomIntensity>0.0){
  let bloomThreshold=max(0.1,bloom.y);
  let bloomRadius=clamp(bloom.z,0.25,3.0);
  let knee=bloomThreshold*0.35;
  var bloomSum=vec3f(0.0);var bloomW=0.0;
  // Dense 3x3 core captures thin emissive filaments/bulbs cleanly without skipping.
  for(var cy=-1;cy<=1;cy+=1){for(var cx=-1;cx<=1;cx+=1){
   let cq=xy+vec2i(cx,cy);
   if(any(cq<vec2i(0))||any(cq>=dims)){continue;}
   let bc=colorAt(pixelIndex(cq,dims))*p.misc.y;
   let peak=max(bc.x,max(bc.y,bc.z));
   let soft=clamp(peak-bloomThreshold+knee,0.0,2.0*knee);
   let fraction=max(peak-bloomThreshold,soft*soft/max(4.0*knee,1e-5))/max(peak,1e-5);
   var excess=max(bc*fraction,vec3f(0.0));
   let eLum=lum(excess);
   excess*=1.0/(1.0+eLum*0.18);
   let cw=exp(-f32(cx*cx+cy*cy)*0.45)*0.65;
   bloomSum+=excess*cw;bloomW+=cw;
  }}
  // Isotropic 32-tap Vogel disk with smooth 2x2 Bayer phase (no white-noise speckle)
  // removes grid/cross-streak artifacts while preserving clean halos on specular glints.
  let maxR=13.0*bloomRadius;
  let bayer=f32((xy.x&1)+2*(xy.y&1))*0.25;
  let rot=bayer*1.5707963;
  for(var ti=0u;ti<32u;ti+=1u){
   let u=(f32(ti)+0.5)/32.0;
   let r=sqrt(u)*maxR;
   let ang=f32(ti)*2.39996323+rot;
   let off=vec2i(round(vec2f(cos(ang),sin(ang))*r));
   let bq=xy+off;
   if(any(bq<vec2i(0))||any(bq>=dims)){continue;}
   let bc=colorAt(pixelIndex(bq,dims))*p.misc.y;
   let peak=max(bc.x,max(bc.y,bc.z));
   let soft=clamp(peak-bloomThreshold+knee,0.0,2.0*knee);
   let fraction=max(peak-bloomThreshold,soft*soft/max(4.0*knee,1e-5))/max(peak,1e-5);
   var excess=max(bc*fraction,vec3f(0.0));
   let eLum=lum(excess);
   excess*=1.0/(1.0+eLum*0.18);
   let rn=r/max(maxR,1e-4);
   let bw=0.65*exp(-rn*rn*7.5)+0.35*exp(-rn*rn*2.0);
   bloomSum+=excess*bw;bloomW+=bw;
  }
  c+=bloomSum/max(bloomW,1e-5)*bloomIntensity;
 }
 let uv=(pos.xy/vec2f(p.settings.xy)-.5)*2.0;
 c*=1.0-.11*dot(uv,uv);
 let shadows=p.pointLights[0].color.w;let highlights=p.pointLights[1].color.w;
 if(shadows>0.0||highlights>0.0){c=dynamicTone(c,shadows,highlights);}
 else{c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),vec3f(0),vec3f(1));}
 return vec4f(pow(c,vec3f(1.0/2.2)),1);
}
`;
