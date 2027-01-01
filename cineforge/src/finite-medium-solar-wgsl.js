/** Exact C53/C63 finite solar transport shader helpers, extracted without
 * renderer import. Preserve original diagnostic WGSL byte identity. */
const requireOk=(v,msg)=>{if(!v)throw RangeError('C63 finite solar fog: '+msg);};
export const FOG_MATH_WGSL=/* wgsl */`
fn fogSlab(x:f32,v:f32,lo:f32,hi:f32,ab:vec2f)->vec2f {
 if(abs(v)<1e-8){if(x<lo||x>hi){return vec2f(0);}return ab;}
 let u=(lo-x)/v;let w=(hi-x)/v;
 return vec2f(max(ab.x,min(u,w)),min(ab.y,max(u,w)));
}
fn fogInterval(o:vec3f,d:vec3f,endT:f32)->vec2f {
 var ab=vec2f(0.0,endT);
 ab=fogSlab(o.x,d.x,p.volumeLo.x,p.volumeHi.x,ab);
 if(ab.y<=ab.x){return vec2f(0);}
 ab=fogSlab(o.y,d.y,p.volumeLo.y,p.volumeHi.y,ab);
 if(ab.y<=ab.x){return vec2f(0);}
 ab=fogSlab(o.z,d.z,p.volumeLo.z,p.volumeHi.z,ab);
 if(ab.y<=ab.x){return vec2f(0);}
 return ab;
}
fn fogPhi(x:f32)->f32{
 if(x<0.01){return 1.0-x*.5+x*x/6.0-x*x*x/24.0;}
 return (1.0-exp(-x))/x;
}
fn fogTauSegment(o:vec3f,d:vec3f,a:f32,b:f32)->f32{
 let len=max(0.0,b-a);if(len<=0.0){return 0.0;}
 let density=p.volumeLo.w;
 let h=p.volumeHi.w;
 let yl=min(o.y+d.y*a,o.y+d.y*b)-p.volumeInfo.x;
 let yh=max(o.y+d.y*a,o.y+d.y*b)-p.volumeInfo.x;
 if(yh<=0.0||h==0.0){return density*len;}
 let dy=yh-yl;
 if(dy<1e-7){return density*len*exp(-h*max(0.0,(yl+yh)*.5));}
 let below=len*clamp(-yl/dy,0.0,1.0);
 let above=len-below;let h0=max(0.0,yl);let x=h*(yh-h0);
 return density*(below+above*exp(-h*h0)*fogPhi(x));
}
fn fogTau(o:vec3f,d:vec3f,endT:f32)->f32 {
 let ab=fogInterval(o,d,endT);
 return fogTauSegment(o,d,ab.x,ab.y);
}
fn fogHG(mu:f32,g:f32)->f32 {
 let c=clamp(mu,-1.0,1.0);
 return (1.0-g*g)/(4.0*PI*pow(max(1e-8,1.0+g*g-2.0*g*c),1.5));
}
fn fogDensityAt(q:vec3f)->f32 {
 return p.volumeLo.w*exp(-p.volumeHi.w*max(0.0,q.y-p.volumeInfo.x));
}
`;
const FOG_LIGHT_WGSL=/* wgsl */`
fn fogSunSample(pixel:u32,count:u32)->vec3f {
 let su=lowPair(pixel,count,61u);
 let diskPad=p.pointLights[3].color.w;
 let diskRadius=select(0.013,max(0.0,diskPad),diskPad!=0.0);
 let r=sqrt(su.x)*diskRadius;let phi=2.0*PI*su.y;
 return normalize(basis(p.sun.xyz)*vec3f(cos(phi)*r,sin(phi)*r,1.0));
}
fn fogDirectSunVisible(x:vec3f,l:vec3f)->bool{
 // Volume bounds clip extinction, not the geometry visibility ray.
 return intersect(x,l,1e5,true,MISS).index==MISS;
}
fn fogSingleScatter(o:vec3f,d:vec3f,ab:vec2f,pixel:u32,count:u32)->vec3f{
 if(ab.y<=ab.x||p.sun.w<=0.0){return vec3f(0);}
 let steps=u32(p.volumeInfo.y);
 let dl=(ab.y-ab.x)/f32(steps);
 let l=fogSunSample(pixel,count);
 let phase=fogHG(dot(d,l),p.volumeAlbedo.w);
 var sum=vec3f(0);
 // Independent deterministic rotations per stratum, no BSDF RNG changed.
 for(var j=0u;j<32u;j+=1u){
  if(j>=steps){break;}
  let jitter=lowPair(pixel,count,62u+j).x;
  let t=ab.x+(f32(j)+jitter)*dl;
  let x=o+t*d;
  let sigma=fogDensityAt(x);
  if(sigma<=0.0||!fogDirectSunVisible(x,l)){continue;}
  let tauCam=fogTauSegment(o,d,ab.x,t);
  let tauSun=fogTau(x,l,1e5);
  sum+=p.volumeAlbedo.xyz*(sigma*exp(-tauCam-tauSun)*phase*dl)*p.sunColor.xyz*p.sun.w;
 }
 return sum;
}
`;
const FOG_OPTICAL_WGSL=/* wgsl */`
fn fogOneMinusExp(t:f32)->f32{
 if(t<0.01){return t*(1.0-t*.5+t*t/6.0-t*t*t/24.0);}
 return 1.0-exp(-t);
}
fn fogNegLog1m(x:f32)->f32{
 // Uniform variates are <1 mathematically, clamp float rounding near 1.
 let v=min(.99999994,max(0.0,x));
 if(v<0.01){return v*(1.0+v*.5+v*v/3.0+v*v*v/4.0);}
 return -log(1.0-v);
}
fn fogOpticalInverse(o:vec3f,d:vec3f,ab:vec2f,targetTau:f32)->f32{
 var a=ab.x;var b=ab.y;var tau=targetTau;
 let y=o.y+d.y*a-p.volumeInfo.x;
 if(abs(d.y)>1e-8){
  let cut=-y/d.y;
  if(cut>0.0&&cut<b-a){
   let boundary=a+cut;
   let first=fogTauSegment(o,d,a,boundary);
   if(tau<first){b=boundary;}else{a=boundary;tau-=first;}
  }
 }
 let midY=o.y+d.y*(a+b)*.5-p.volumeInfo.x;
 let k=select(0.0,p.volumeHi.w*d.y,midY>0.0);
 let sigma=fogDensityAt(o+a*d);
 if(sigma<=0.0){return b;}
 let r=tau/sigma;let x=k*r;
 var travel=r;
 if(abs(x)<.001){travel=r*(1.0+x*.5+x*x/3.0+x*x*x/4.0);}
 else {travel=-log(max(1e-12,1.0-x))/k;}
 return clamp(a+travel,a,b);
}
fn fogSingleScatterOptical(o:vec3f,d:vec3f,ab:vec2f,pixel:u32,count:u32,totalTau:f32)->vec3f{
 if(ab.y<=ab.x||p.sun.w<=0.0){return vec3f(0);}
 let mass=fogOneMinusExp(totalTau);if(mass<=0.0){return vec3f(0);}
 let steps=u32(p.volumeInfo.y);
 let l=fogSunSample(pixel,count);
 let factor=p.volumeAlbedo.xyz*(mass*fogHG(dot(d,l),p.volumeAlbedo.w)/f32(steps))*p.sunColor.xyz*p.sun.w;
 var sum=0.0;
 for(var j=0u;j<32u;j+=1u){
  if(j>=steps){break;}
  let jitter=lowPair(pixel,count,62u+j).x;
  let u=(f32(j)+jitter)/f32(steps);
  let t=fogOpticalInverse(o,d,ab,fogNegLog1m(u*mass));
  let x=o+t*d;
  if(!fogDirectSunVisible(x,l)){continue;}
  sum+=exp(-fogTau(x,l,1e5));
 }
 return factor*sum;
}
`;
function replaceExact(s,a,b){
 requireOk(s.split(a).length===2,'shader anchor changed: '+a.slice(0,100));
 return s.replace(a,b);
}
/** Only call after successful fogConfig. Raw stock shader kept for OFF. */
export function solarFogTraceWGSL(shader){
 const enabled=true,optical=true,vdc=true;
 if(!enabled)return shader;
 let s=replaceExact(shader,'lightHeader:vec4u, pointLights:array<PointLight,8>,','lightHeader:vec4u, pointLights:array<PointLight,8>,\n  volumeLo:vec4f, volumeHi:vec4f, volumeAlbedo:vec4f, volumeInfo:vec4f,');
 s=replaceExact(s,'fn trace(o0:vec3f,d0:vec3f,s:ptr<function,u32>,pixel:u32,first:bool)->vec3f{',FOG_MATH_WGSL+FOG_LIGHT_WGSL+(optical?(vdc?FOG_OPTICAL_WGSL.replace('let jitter=lowPair(pixel,count,62u+j).x;', 'let rotation=unitHash((pixel+1u)*0x9e3779b9u+(62u+j)*0x85ebca6bu);\n  let jitter=fract(rotation+f32(reverseBits(count)>>8u)*(1.0/16777216.0));'):FOG_OPTICAL_WGSL):'')+'\nfn trace(o0:vec3f,d0:vec3f,s:ptr<function,u32>,pixel:u32,first:bool)->vec3f{');
 s=replaceExact(s,'var o=o0; var d=d0; var radiance=vec3f(0);var throughput=vec3f(1);var source=MISS;','var o=o0; var d=d0; var radiance=vec3f(0);var throughput=vec3f(1);var source=MISS;var primaryScatter=vec3f(0);');
 s=replaceExact(s,'  let hit=intersect(o,d,1e5,false,source);\n  if(hit.index==MISS){',`  let hit=intersect(o,d,1e5,false,source);
${optical?`  let fogAB=fogInterval(o,d,hit.t);
  if(fogAB.y>fogAB.x){
   let totalTau=fogTauSegment(o,d,fogAB.x,fogAB.y);
   if(bounce==0u){primaryScatter=fogSingleScatterOptical(o,d,fogAB,pixel,p.settings.z,totalTau);radiance+=throughput*primaryScatter;}
   throughput*=exp(-totalTau);
  }`:`  let fogAB=fogInterval(o,d,hit.t);
  if(fogAB.y>fogAB.x){
   if(bounce==0u){primaryScatter=fogSingleScatter(o,d,fogAB,pixel,p.settings.z);radiance+=throughput*primaryScatter;}
   throughput*=exp(-fogTauSegment(o,d,fogAB.x,fogAB.y));
  }`}
  if(hit.index==MISS){`);
 s=replaceExact(s,`  if(bounce==0u&&(!underwaterCamera||!inWater)){
   let fog=1.0-exp(-max(0.0,p.fog.w)*hit.t*0.30);
   radiance+=throughput*p.fog.xyz*fog;throughput*=1.0-fog;
  }`,'  // New medium replaces legacy first-hit fog; never double count extinction.');
 s=replaceExact(s,'*p.sunColor.xyz*p.sun.w*leafReflect,bounce);','*p.sunColor.xyz*p.sun.w*exp(-fogTau(q,l,1e5))*leafReflect,bounce);');
 s=replaceExact(s,' return clamp(radiance,vec3f(0),vec3f(18));',' if(p.volumeInfo.z>0.5){return primaryScatter;}\n return clamp(radiance,vec3f(0),vec3f(18));');
 return s;
}

