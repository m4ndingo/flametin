/** Native WGSL compute path tracer. All scene buffers originate in procedural mesh data. */
export const traceWGSL = /* wgsl */`
struct PointLight { positionPower:vec4f, color:vec4f }
struct Params {
  eye: vec4f, forward: vec4f, right: vec4f, up: vec4f,
  sun: vec4f, sunColor: vec4f, skyTop: vec4f, skyHorizon: vec4f,
  fog: vec4f, settings: vec4u, misc: vec4f,
  lightHeader:vec4u, pointLights:array<PointLight,8>,
}
struct Tri { v: vec4f, e1: vec4f, e2: vec4f, n0: vec4f, n1: vec4f, n2: vec4f }
struct Node { lo: vec3f, first: u32, hi: vec3f, count: u32 }
struct Material { base: vec4f, props: vec4f }
struct Hit { t: f32, u: f32, v: f32, index: u32 }
@group(0) @binding(0) var<uniform> p: Params;
@group(0) @binding(1) var<storage,read> tris: array<Tri>;
@group(0) @binding(2) var<storage,read> nodes: array<Node>;
@group(0) @binding(3) var<storage,read> mats: array<Material>;
@group(0) @binding(4) var<storage,read_write> accum: array<vec4f>;
@group(0) @binding(5) var<storage,read_write> guides: array<vec4f>;
@group(0) @binding(6) var<storage,read_write> aux: array<vec4f>;
const PI: f32 = 3.14159265359;
const MISS: u32 = 0xffffffffu;
fn freeClearCamera()->bool{let marker=p.pointLights[4].color.w;return marker<=-6.0&&marker>=-11.0;}
fn firstRayMinT(shadow:bool,ignore:u32)->f32{
 return select(.00001,.0000001,freeClearCamera()&&!shadow&&ignore==MISS);
}
fn waterCausticsEnabled()->bool{
 let mode=floor(abs(p.pointLights[4].color.w));
 return p.pointLights[4].color.w<0.0&&(mode==1.0||mode==3.0||mode==5.0||mode==7.0||mode==9.0||mode==11.0);
}

fn rand(s: ptr<function,u32>) -> f32 {
  *s = *s * 747796405u + 2891336453u;
  let word = ((*s >> ((*s >> 28u) + 4u)) ^ *s) * 277803737u;
  return f32((word >> 22u) ^ word) * 2.3283064365386963e-10;
}
// Cranley-Patterson shifted R2 sequence: stable per-pixel, well distributed
// over every prefix. Distinct rotations are used for each bounce and pair.
fn hash32(x0:u32)->u32 {
 var x=x0; x=(x^(x>>16u))*0x7feb352du; x=(x^(x>>15u))*0x846ca68bu;return x^(x>>16u);
}
fn unitHash(x:u32)->f32{return f32(hash32(x)>>8u)*(1.0/16777216.0);}
fn lowPair(pixel:u32,index:u32,dim:u32)->vec2f{
 let key=(pixel+1u)*0x9e3779b9u+dim*0x85ebca6bu;
 let shift=vec2f(unitHash(key),unitHash(key^0xa511e9b3u));
 return fract(shift+f32(index)*vec2f(0.754877666,0.569840296));
}
fn boxEntry(o: vec3f, inv: vec3f, n: Node, tmax: f32) -> f32 {
  let a = (n.lo-o)*inv;
  let b = (n.hi-o)*inv;
  let l = min(a,b);
  let h = max(a,b);
  let lo = max(max(l.x,l.y),max(l.z,0.0));
  let hi = min(min(h.x,h.y),min(h.z,tmax));
  return select(1e30,lo,hi>=lo);
}
fn intersect(o: vec3f, d: vec3f, maxDist: f32, shadow: bool, ignore:u32) -> Hit {
 let minT=firstRayMinT(shadow,ignore);
  var hit = Hit(maxDist,0.0,0.0,MISS);
  if (p.settings.w == 0u) { return hit; }
  let safe = select(d,select(vec3f(-1e-10),vec3f(1e-10),d>=vec3f(0)),abs(d)<vec3f(1e-10));
  let inv = 1.0/safe;
  var stack: array<u32,64>;
  var size = 1u;
  stack[0] = 0u;
  loop {
    if (size == 0u) { break; }
    size -= 1u;
    let i = stack[size];
    let node = nodes[i];
    if (boxEntry(o,inv,node,hit.t)>=1e29) { continue; }
    if (node.count>0u) {
      for (var j=0u;j<node.count;j+=1u) {
        let ti = node.first+j;
        if(ti==ignore){continue;}
        let tr = tris[ti];
        let q = cross(d,tr.e2.xyz);
        let det = dot(tr.e1.xyz,q);
        if (abs(det)<1e-9) { continue; }
        let di = 1.0/det;
        let tvec = o-tr.v.xyz;
        let u = dot(tvec,q)*di;
        if (u<0.0 || u>1.0) { continue; }
        let r = cross(tvec,tr.e1.xyz);
        let v = dot(d,r)*di;
        if (v<0.0 || u+v>1.0) { continue; }
        let t = dot(tr.e2.xyz,r)*di;
        if (t>minT&&t<hit.t) {
          if(shadow){let packed=mats[u32(tr.v.w)].props.w;let k=u32(packed);if(k==40u||k==41u||k==42u||fract(packed)>0.0005){continue;}}
          hit=Hit(t,u,v,ti);
          if (shadow) { return hit; }
        }
      }
    } else {
      let a=node.first;
      let b=a+1u;
      let t0=boxEntry(o,inv,nodes[a],hit.t);
      let t1=boxEntry(o,inv,nodes[b],hit.t);
      if (size<62u) {
        if (t0<t1) {
          if(t1<1e29){stack[size]=b;size+=1u;}
          if(t0<1e29){stack[size]=a;size+=1u;}
        } else {
          if(t0<1e29){stack[size]=a;size+=1u;}
          if(t1<1e29){stack[size]=b;size+=1u;}
        }
      }
    }
  }
  return hit;
}
fn basis(n: vec3f) -> mat3x3f {
  let a=normalize(cross(select(vec3f(0,1,0),vec3f(1,0,0),abs(n.y)>0.95),n));
  return mat3x3f(a,cross(n,a),n);
}
fn cosineDir(n:vec3f,u:vec2f)->vec3f{
 let phi=2.0*PI*u.y;
 return normalize(basis(n)*vec3f(sqrt(u.x)*cos(phi),sqrt(u.x)*sin(phi),sqrt(1.0-u.x)));
}
// Heitz GGX visible-normal sampling: importance samples only microfacets
// visible to the incident ray; eliminates the old NDF grazing-angle rejection.
fn ggxVisibleHalf(n:vec3f,v:vec3f,a:f32,u:vec2f)->vec3f{
 let b=basis(n);let ve=transpose(b)*v;
 let vh=normalize(vec3f(a*ve.x,a*ve.y,max(0.00001,ve.z)));
 let lensq=dot(vh.xy,vh.xy);
 let t1=select(vec3f(1,0,0),vec3f(-vh.y,vh.x,0)*inverseSqrt(max(1e-8,lensq)),lensq>1e-8);
 let t2=cross(vh,t1);
 let r=sqrt(u.x);let phi=2.0*PI*u.y;
 let x=r*cos(phi);var y=r*sin(phi);
 let blend=0.5*(1.0+vh.z);
 y=mix(sqrt(max(0.0,1.0-x*x)),y,blend);
 let nh=x*t1+y*t2+sqrt(max(0.0,1.0-x*x-y*y))*vh;
 let ne=normalize(vec3f(a*nh.x,a*nh.y,max(0.00001,nh.z)));
 return normalize(b*ne);
}
fn rayOffset(q:vec3f,gn:vec3f)->vec3f{
 // World-scale error bound, smaller than the old fixed 0.0012 displacement.
 let m=max(abs(q.x),max(abs(q.y),abs(q.z)));
 return q+gn*max(0.000035,m*0.0000012);
}
fn limitIndirect(c:vec3f,bounce:u32)->vec3f{
 // A deliberately biased, hue-preserving firefly bound only for indirect
 // contributions, not primary lights/emission. HDR remains unclamped here.
 let peak=max(c.x,max(c.y,c.z));
 return c*select(min(1.0,2.5/max(peak,0.00001)),1.0,bounce==0u);
}
fn noise(q: vec3f) -> f32 {
  let i=floor(q);let f=fract(q);let u=f*f*(3.0-2.0*f);
  let k=dot(i,vec3f(1,57,113));
  let a=fract(sin(vec4f(k,k+1.0,k+57.0,k+58.0))*43758.5453);
  let b=fract(sin(vec4f(k+113.0,k+114.0,k+170.0,k+171.0))*43758.5453);
  return mix(mix(mix(a.x,a.y,u.x),mix(a.z,a.w,u.x),u.y),mix(mix(b.x,b.y,u.x),mix(b.z,b.w,u.x),u.y),u.z);
}
fn baseAt(m: Material,q: vec3f) -> vec3f {
  let grain=m.props.z;
  if(grain<0.01){return m.base.xyz;}
  let mediumDetail=noise(q*0.55)*0.55+noise(q*3.1)*0.30+noise(q*16.0)*0.15;
  let strata=0.5+0.5*sin(q.y*13.0+noise(q*1.6)*7.0+noise(q*0.3)*10.0);
  let value=mix(mediumDetail,mix(mediumDetail,strata,0.48),select(0.0,1.0,m.base.w<0.2 && m.props.x>0.65));
  return max(vec3f(0.003),m.base.xyz*(1.0+grain*(value-0.5)*0.7));
}
// Reusable world-space organic materials. The procedural height derivatives
// modify shading normals, never imported imagery nor fake geometry.
struct Surface { base:vec3f, normal:vec3f, roughness:f32 }
fn noiseGradient(q:vec3f)->vec4f{
 let i=floor(q);let f=fract(q);let u=f*f*(3.0-2.0*f);
 let du=6.0*f*(1.0-f);let k=dot(i,vec3f(1,57,113));
 let a=fract(sin(vec4f(k,k+1.0,k+57.0,k+58.0))*43758.5453);
 let b=fract(sin(vec4f(k+113.0,k+114.0,k+170.0,k+171.0))*43758.5453);
 let x0=mix(a.x,a.y,u.x);let x1=mix(a.z,a.w,u.x);
 let x2=mix(b.x,b.y,u.x);let x3=mix(b.z,b.w,u.x);
 let z0=mix(x0,x1,u.y);let z1=mix(x2,x3,u.y);
 let dx=mix(mix(a.y-a.x,a.w-a.z,u.y),mix(b.y-b.x,b.w-b.z,u.y),u.z)*du.x;
 let dy=mix(x1-x0,x3-x2,u.z)*du.y;
 return vec4f(mix(z0,z1,u.z),dx,dy,(z1-z0)*du.z);
}
fn band(frequency:f32,footprint:f32)->f32{
 return 1.0-smoothstep(0.35,1.5,frequency*footprint);
}
fn bumpNormal(n:vec3f,gn:vec3f,v:vec3f,gradient:vec3f)->vec3f{
 let tang=gradient-n*dot(gradient,n);let slope=length(tang);
 let perturbed=normalize(n-tang*min(1.0,0.65/max(slope,0.00001)));
 let correction=1.0-smoothstep(0.05,0.40,min(dot(perturbed,gn),dot(perturbed,v)));
 return normalize(mix(perturbed,n,correction));
}
// Continuous shell pigment: evaluate at the hit point, not at triangle centers.
// A single unwrapped growth phase travels with the mesh through every transform.
fn shellSurface(m:Material,q:vec3f,n:vec3f,gn:vec3f,v:vec3f,tr:Tri,u:f32,vv:f32)->Surface{
 let t=tr.n0.w*(1.0-u-vv)+tr.n1.w*u+tr.n2.w*vv;
 let areaVector=cross(tr.e1.xyz,tr.e2.xyz);
 let growthGrad=((tr.n1.w-tr.n0.w)*cross(tr.e2.xyz,areaVector)+(tr.n2.w-tr.n0.w)*cross(areaVector,tr.e1.xyz))/max(dot(areaVector,areaVector),1e-14);
 let footprint=2.0*p.up.w*max(0.1,distance(q,p.eye.xyz))/f32(p.settings.y);
 let frequency=length(growthGrad);let grain=clamp(m.props.z,0.0,1.0);
 let broad=noiseGradient(q*4.3);let medium=noiseGradient(q*16.1);let fine=noiseGradient(q*51.7);
 let mb=band(16.1,footprint);let fb=band(51.7,footprint);
 let phase=t+0.65*(broad.x-0.5)+0.30*(medium.x-0.5)*mb+0.12*(fine.x-0.5)*fb;
 let phaseAA=frequency*footprint;let edge=max(0.065,min(0.72,phaseAA*0.52));
 let threshold=0.36+0.30*(broad.x-0.5);
 var pigment=smoothstep(threshold-edge,threshold+edge,sin(phase));
 pigment=mix(0.38,pigment,1.0-smoothstep(0.8,2.4,phaseAA));
 if(u32(m.props.w)==21u){pigment=0.0;}
 let cream=m.base.xyz*(0.82+0.25*broad.x);
 let amber=cream*vec3f(0.36,0.135,0.060)*(0.72+0.49*medium.x);
 let ringPhase=t*5.2+0.52*medium.x;
 let ridgeBand=band(frequency*5.2,footprint);
 let ring=sin(ringPhase)*ridgeBand;
 var base=mix(cream,amber,pigment);
 base*=1.0+grain*(0.11*ring+0.16*(medium.x-0.5)*mb+0.12*(fine.x-0.5)*fb);
 let nacre=0.5+0.5*sin(t*0.72+2.2*broad.x);
 base*=mix(vec3f(0.94,1.01,1.05),vec3f(1.05,1.0,0.92),nacre*(1.0-pigment)+0.5*pigment);
 let rough=clamp(m.props.x+grain*(0.17*pigment+0.15*(medium.x-0.5)*mb+0.055*ring),0.25,0.65);
 let relief=grain*(0.00055*5.2*cos(ringPhase)*ridgeBand*growthGrad+0.0011*16.1*mb*medium.yzw+0.00038*51.7*fb*fine.yzw);
 return Surface(max(base,vec3f(0.002)),bumpNormal(n,gn,v,relief),rough);
}
// Reusable worn layered pigment. The surface phase sets the orientation and
// spacing; no feature depends on a particular object's world position or shape.
// Grain controls wear/relief amplitude; the warm secondary pigment is a preset.
fn wornPhaseSurface(m:Material,q:vec3f,n:vec3f,gn:vec3f,v:vec3f,tr:Tri,u:f32,vv:f32)->Surface{
 let t=tr.n0.w*(1.0-u-vv)+tr.n1.w*u+tr.n2.w*vv;
 let areaVector=cross(tr.e1.xyz,tr.e2.xyz);
 let phaseGrad=((tr.n1.w-tr.n0.w)*cross(tr.e2.xyz,areaVector)+(tr.n2.w-tr.n0.w)*cross(areaVector,tr.e1.xyz))/max(dot(areaVector,areaVector),1e-14);
 let footprint=2.0*p.up.w*max(0.1,distance(q,p.eye.xyz))/f32(p.settings.y);
 let frequency=length(phaseGrad);let grain=clamp(m.props.z,0.0,1.0);
 let broad=noiseGradient(q*4.3);let medium=noiseGradient(q*16.1);let fine=noiseGradient(q*51.7);
 let mb=band(16.1,footprint);let fb=band(51.7,footprint);
 let dm=(medium.x-0.5)*mb;let df=(fine.x-0.5)*fb;
 let phase=t+grain*(1.0*(broad.x-0.5)+0.65*dm+0.20*df);
 let aa=frequency*footprint;let edge=max(0.065,min(0.72,aa*0.52));
 let threshold=0.36+grain*(0.52*(broad.x-0.5)+0.15*dm);
 var pigment=smoothstep(threshold-edge,threshold+edge,sin(phase));
 pigment=mix(0.38,pigment,1.0-smoothstep(0.8,2.4,aa));
 // Asymmetric deposited lamellae: mix broad area erosion with fine
 // directional interruptions; avoid independent random pixel speckles.
 let a=t*2.85+1.6*medium.x+1.2*broad.x;let b=t*5.7+1.1*medium.x;
 let ra=clamp((sin(a)-0.15)/0.78,0.0,1.0);let rb=clamp((sin(b)-0.20)/0.73,0.0,1.0);
 let ab=band(frequency*2.85,footprint);let bb=band(frequency*5.7,footprint);
 let ridgeA=ra*ra*(3.0-2.0*ra)*ab;let ridgeB=rb*rb*(3.0-2.0*rb)*bb;
 let wear=smoothstep(0.37,0.69,broad.x+0.37*dm);
 let spots=smoothstep(0.06,0.25,dm+0.30*df)*(0.35+0.65*wear);
 let exposed=grain*clamp(0.22*wear+0.48*wear*ridgeA+0.20*wear*ridgeB+0.24*spots,0.0,0.78);
 pigment*=1.0-exposed;
 if(u32(m.props.w)==23u){pigment=0.0;}
 let cream=m.base.xyz*(0.86+0.22*broad.x)*vec3f(0.99,1.015,1.055);
 let amber=cream*vec3f(0.36,0.135,0.060)*(0.73+0.48*medium.x+0.18*df);
 var base=mix(cream,amber,pigment);
 base*=1.0+grain*(0.10*(ridgeA-0.25*ab)+0.06*(ridgeB-0.24*bb)+0.13*dm+0.10*df);
 let nacre=0.5+0.5*sin(t*0.72+2.2*broad.x);
 base*=mix(vec3f(0.95,1.0,1.04),vec3f(1.045,1.0,0.94),nacre*(1.0-pigment)+0.5*pigment);
 let rough=clamp(m.props.x+grain*(0.13*pigment+0.22*exposed+0.12*dm+0.06*ridgeA-0.025),0.23,0.68);
 // Exact derivative of the ridge smoothstep; grazing correction remains in bumpNormal.
 let da=6.0*ra*(1.0-ra)*cos(a)/0.78*ab;let db=6.0*rb*(1.0-rb)*cos(b)/0.73*bb;
 let relief=grain*(0.00072*da*(2.85*phaseGrad+1.6*16.1*medium.yzw+1.2*4.3*broad.yzw)+0.00030*db*(5.7*phaseGrad+1.1*16.1*medium.yzw)+0.00085*16.1*mb*medium.yzw+0.00030*51.7*fb*fine.yzw);
 return Surface(max(base,vec3f(0.002)),bumpNormal(n,gn,v,relief),rough);
}
// Weathered mineral surface: runoff coheres across adjoining real blocks
// in world gravity Y; no fake joint lines, scene-specific coordinates or UVs.
// A thin damp/mineral response is an opaque shading proxy, not fluid flow.
fn weatheredMasonrySurface(m:Material,q:vec3f,n:vec3f,gn:vec3f,v:vec3f)->Surface{
 let grain=clamp(m.props.z,0.0,1.0);if(grain<=0.0){return Surface(m.base.xyz,n,m.props.x);}
 let footprint=2.0*p.up.w*max(0.1,distance(q,p.eye.xyz))/f32(p.settings.y);
 let coarse=noiseGradient(q*2.6);let cb=band(2.6,footprint);
 let sedimentFreq=vec3f(1.3,6.1,1.3);let sb=band(6.1,footprint);
 var strata=vec4f(0.5,0,0,0);if(sb>0.0){strata=noiseGradient(q*sedimentFreq+vec3f(0.28,0.45,0.28)*coarse.x);}
 let ab=band(18.0,footprint);let pb=band(55.0,footprint);
 var aggregate=vec4f(0.5,0,0,0);var pores=vec4f(0.5,0,0,0);
 if(ab>0.0){aggregate=noiseGradient(q*18.0+vec3f(coarse.x*0.42));}
 if(pb>0.0){pores=noiseGradient(q*55.0);}
 let mineralTint=mix(vec3f(1.10,1.045,0.92),vec3f(0.91,1.015,1.065),smoothstep(0.24,0.76,coarse.x));
 let dryFactor=(0.91+0.32*coarse.x)*(1.0+0.28*(strata.x-0.5)*sb+0.25*(aggregate.x-0.5)*ab-0.10*(1.0-smoothstep(0.14,0.40,pores.x))*pb);
 var base=m.base.xyz*mix(vec3f(1),mix(vec3f(1),mineralTint,cb)*mix(1.0,dryFactor,cb),grain);
 let vertical=1.0-smoothstep(0.30,0.78,abs(gn.y));
 // Slow vertical changes model runoff paths; stainPatch gating avoids uniformly
 // repeating bands. The same field spans stone and mortar boundaries.
 let catchment=noise(q*vec3f(0.82,0.43,0.82));
 let channel=noise(q*vec3f(3.6,0.31,3.6)+vec3f(0.53,0.19,-0.36)*catchment);
 let rain=u32(m.props.w)==25u;
 let stainPatch=smoothstep(select(0.36,0.26,rain),select(0.72,0.65,rain),catchment);
 let track=smoothstep(select(0.53,0.46,rain),select(0.80,0.66,rain),channel);
 let damp=grain*vertical*stainPatch*select(0.19+0.81*track,0.12+0.88*track,rain)*band(3.6,footprint);
 let deposit=grain*vertical*stainPatch*(1.0-smoothstep(0.022,0.11,abs(channel-0.53)))*0.20*band(3.6,footprint);
 base*=mix(vec3f(1),vec3f(1.28,1.24,1.16),deposit);
 base*=mix(vec3f(1),select(vec3f(0.40,0.52,0.39),vec3f(0.27,0.30,0.28),rain),damp);
 let rough=clamp(m.props.x+grain*(0.08*(strata.x-0.5)*sb+0.12*(aggregate.x-0.5)*ab)+0.05*deposit-0.27*damp,0.34,1.0);
 // Metrical relief amplitude with analytic gradients and anti-aliasing; no
 // bright noise dots or silhouettes displaced by a bump map.
 let relief=grain*(0.017*2.6*coarse.yzw*cb+0.010*sedimentFreq*strata.yzw*sb+0.0028*18.0*aggregate.yzw*ab+0.00072*55.0*pores.yzw*pb);
 return Surface(max(base,vec3f(0.002)),bumpNormal(n,gn,v,relief),rough);
}
// Eroded sedimentary stone: geometry-independent continuous mineral fields.
// Bedding is approximately world-horizontal; no scene-specific coordinates,
// no texture asset, no parallax/displaced silhouette or cast crack shadows.
fn sedimentaryRockSurface(m:Material,q:vec3f,n:vec3f,gn:vec3f,v:vec3f)->Surface{
 let grain=clamp(m.props.z,0.0,1.0);if(grain<=0.0){return Surface(m.base.xyz,n,m.props.x);}
 let fineProfile=u32(m.props.w)==27u;
 let footprint=2.0*p.up.w*max(0.1,distance(q,p.eye.xyz))/f32(p.settings.y)/sqrt(max(0.14,abs(dot(gn,v))));
 let cf=vec3f(1.05,1.6,1.15);let coarse=noiseGradient(q*cf);let cg=coarse.yzw*cf;
 let cb=band(1.6,footprint);let sf=vec3f(1.1,6.3,1.35);let sw=vec3f(0.09,0.82,0.14);
 let sb=band(6.3,footprint);var strata=vec4f(0.5,0,0,0);
 if(sb>0.0){strata=noiseGradient(q*sf+sw*(coarse.x-0.5));}
 let sg=strata.yzw*sf+dot(strata.yzw,sw)*cg;
 let layerU=clamp((strata.x-0.27)/0.52,0.0,1.0);let slab=layerU*layerU*(3.0-2.0*layerU);
 let layerGrad=sg*(6.0*layerU*(1.0-layerU)/0.52);
 // Fractures follow irregular iso-contours of a warped mineral field rather
 // than drawn joint lines. Broad cohesion controls which creases develop.
 let ff=vec3f(3.4,6.7,3.8);let fw=vec3f(0.37,0.22,-0.18);let fb=band(6.7,footprint);
 var crack=0.0;var crackGrad=vec3f(0);
 if(fb>0.0){
  let fracture=noiseGradient(q*ff+fw*(coarse.x-0.5));let fg=fracture.yzw*ff+dot(fracture.yzw,fw)*cg;
  let away=abs(fracture.x-0.50);let e=clamp((away-0.021)/0.068,0.0,1.0);
  let groove=1.0-e*e*(3.0-2.0*e);
  let grooveGrad=fg*(-6.0*e*(1.0-e)/0.068)*select(-1.0,1.0,fracture.x>=0.50);
  let gu=clamp((coarse.x+0.22*(strata.x-0.5)-0.30)/0.44,0.0,1.0);
  let gate=gu*gu*(3.0-2.0*gu);let gateGrad=(cg+0.22*sg)*(6.0*gu*(1.0-gu)/0.44);
  // Thin contour lines disappear smoothly as their projected width is lost.
  let resolved=fb*(1.0-smoothstep(0.04,0.19,footprint*length(fg)));
  crack=groove*gate*resolved;crackGrad=(grooveGrad*gate+groove*gateGrad)*resolved;
 }
 let gb=band(19.0,footprint);let pb=band(52.0,footprint);
 var grit=vec4f(0.5,0,0,0);var fine=vec4f(0.5,0,0,0);
 if(gb>0.0){grit=noiseGradient(q*19.0+vec3f(coarse.x*0.36));}
 if(pb>0.0){fine=noiseGradient(q*52.0);}
 let gg=grit.yzw*19.0+dot(grit.yzw,vec3f(0.36))*cg;
 let pu=clamp((grit.x-0.12)/0.28,0.0,1.0);let pit=1.0-pu*pu*(3.0-2.0*pu);
 let pitGrad=gg*(-6.0*pu*(1.0-pu)/0.28);
 let mineral=mix(vec3f(1.10,1.055,0.94),vec3f(0.91,0.975,1.06),smoothstep(0.20,0.81,coarse.x));
 let factor=1.0+select(0.30,0.14,fineProfile)*(coarse.x-0.5)*cb+select(0.24,0.10,fineProfile)*(slab-0.5)*sb+select(0.27,0.42,fineProfile)*(grit.x-0.5)*gb-0.15*pit*gb+select(0.13,0.24,fineProfile)*(fine.x-0.5)*pb;
 // A fissure has darker mineral/cavity pigment, not a fictional cast shadow.
 let base=m.base.xyz*mix(vec3f(1),mix(vec3f(1),mineral,cb)*factor*(1.0-select(0.46,0.16,fineProfile)*crack),grain);
 let rough=clamp(m.props.x+grain*(0.15*crack+0.075*pit*gb-0.09*slab*sb+0.055*(coarse.x-0.5)*cb),0.50,0.99);
 let grad=grain*(select(0.034,0.012,fineProfile)*cg*cb+select(0.028,0.009,fineProfile)*layerGrad*sb+select(0.0034,0.0085,fineProfile)*gg*gb-select(0.0032,0.0060,fineProfile)*pitGrad*gb+select(0.0013,0.0032,fineProfile)*52.0*fine.yzw*pb-select(0.0085,0.0035,fineProfile)*crackGrad);
 return Surface(max(base,vec3f(0.002)),bumpNormal(n,gn,v,grad),rough);
}
// Angular microscopic mineral relief from a continuous tetrahedral lattice.
// A piecewise-planar height gradient gives mineral cleavage facets, not an
// increase in triangle count. Domain warps and two rotated scales prevent
// planar macroscopic corrugation. Each scale fades at the pixel footprint.
fn mineralFacet(q:vec3f)->vec4f{
 let f=fract(q);let i=floor(q);let stride=vec3f(1,57,113);
 var a=vec3f(1,0,0);var b=vec3f(0,1,0);var c=vec3f(0,0,1);
 if(dot(f,a)<dot(f,b)){let tmp=a;a=b;b=tmp;}
 if(dot(f,b)<dot(f,c)){let tmp=b;b=c;c=tmp;}
 if(dot(f,a)<dot(f,b)){let tmp=a;a=b;b=tmp;}
 let k=dot(i,stride);let h=fract(sin(vec4f(k,k+dot(a,stride),k+dot(a+b,stride),k+171.0))*43758.5453);
 let slope=(h.y-h.x)*a+(h.z-h.y)*b+(h.w-h.z)*c;
 return vec4f(h.x+dot(slope,f),slope);
}
fn mineralRotate(q:vec3f)->vec3f{return vec3f(dot(q,vec3f(.8,.6,0)),dot(q,vec3f(-.36,.48,.8)),dot(q,vec3f(.48,-.64,.6)));}
fn mineralUnrotate(q:vec3f)->vec3f{return q.x*vec3f(.8,.6,0)+q.y*vec3f(-.36,.48,.8)+q.z*vec3f(.48,-.64,.6);}
fn mineralMicroSurface(m:Material,q:vec3f,n:vec3f,gn:vec3f,v:vec3f)->Surface{
 let grain=clamp(m.props.z,0.0,1.0);if(grain<=0.0){return Surface(m.base.xyz,n,m.props.x);}
 let footprint=2.0*p.up.w*max(0.1,distance(q,p.eye.xyz))/f32(p.settings.y)/sqrt(max(0.14,abs(dot(gn,v))));
 let cf=vec3f(2.1,2.7,2.3);let coarse=noiseGradient(q*cf);let cg=coarse.yzw*cf;
 let cb=band(2.7,footprint);let mb=band(19.0,footprint);let fb=band(57.0,footprint);
 let mw=vec3f(.49,-.28,.37);let fw=vec3f(-.45,.31,.52);
 var mid=vec4f(.5,0,0,0);var fine=vec4f(.5,0,0,0);
 if(mb>0.0){mid=mineralFacet(mineralRotate(q)*19.0+mw*(coarse.x-.5)+vec3f(13.13,7.41,21.28));}
 if(fb>0.0){fine=mineralFacet(mineralRotate(q.zxy)*57.0+fw*(coarse.x-.5)+vec3f(32.71,5.63,9.17));}
 let mg=mineralUnrotate(mid.yzw)*19.0+dot(mid.yzw,mw)*cg;
 let fg=mineralUnrotate(fine.yzw).yzx*57.0+dot(fine.yzw,fw)*cg;
 let pu=clamp((mid.x-.15)/.29,0.0,1.0);let pit=1.0-pu*pu*(3.0-2.0*pu);
 let pitGrad=mg*(-6.0*pu*(1.0-pu)/.29);
 let tint=mix(vec3f(.82,.93,1.045),vec3f(1.13,1.02,.86),smoothstep(.15,.83,coarse.x));
 let pigment=1.0+.21*(coarse.x-.5)*cb+.62*(mid.x-.5)*mb+.40*(fine.x-.5)*fb-.23*pit*mb;
 let base=m.base.xyz*mix(vec3f(1),mix(vec3f(1),tint,cb)*pigment,grain);
 let rough=clamp(m.props.x+grain*(.13*pit*mb-.09*(mid.x-.5)*mb+.09*(fine.x-.5)*fb),.50,.99);
 let grad=grain*(.008*cg*cb+.019*mg*mb+.0085*fg*fb-.003*pitGrad*mb);
 return Surface(max(base,vec3f(.002)),bumpNormal(n,gn,v,grad),rough);
}
fn mineralVariedSurface(m:Material,q:vec3f,n:vec3f,gn:vec3f,v:vec3f)->Surface{
 let grain=clamp(m.props.z,0.0,1.0);if(grain<=0.0){return Surface(m.base.xyz,n,m.props.x);}
 let footprint=2.0*p.up.w*max(0.1,distance(q,p.eye.xyz))/f32(p.settings.y)/sqrt(max(0.14,abs(dot(gn,v))));
 let cf=vec3f(2.1,2.7,2.3);let coarse=noiseGradient(q*cf);let cg=coarse.yzw*cf;
 let cb=band(2.7,footprint);let mb=band(19.0,footprint);let nb=band(23.0,footprint);let fb=band(57.0,footprint);
 let mw=vec3f(.49,-.28,.37);let nw=vec3f(-.37,.54,.42);let fw=vec3f(-.45,.31,.52);
 var mid0=vec4f(.5,0,0,0);var mid1=vec4f(.5,0,0,0);var fine=vec4f(.5,0,0,0);
 if(mb>0.0){mid0=mineralFacet(mineralRotate(q)*19.0+mw*(coarse.x-.5)+vec3f(13.13,7.41,21.28));}
 if(nb>0.0){mid1=mineralFacet(mineralRotate(q.yzx)*23.0+nw*(coarse.x-.5)+vec3f(6.7,33.3,18.9));}
 if(fb>0.0){fine=mineralFacet(mineralRotate(q.zxy)*57.0+fw*(coarse.x-.5)+vec3f(32.71,5.63,9.17));}
 let g0=mineralUnrotate(mid0.yzw)*19.0+dot(mid0.yzw,mw)*cg;
 let g1=mineralUnrotate(mid1.yzw).zxy*23.0+dot(mid1.yzw,nw)*cg;
 // A continuous mineral-domain blend de-correlates planar cleavage axes.
 let wu=clamp((coarse.x-.20)/.60,0.0,1.0);let blend=.22+.56*wu*wu*(3.0-2.0*wu);
 let blendGrad=cg*(.56*6.0*wu*(1.0-wu)/.60);
 let m0=.5+(mid0.x-.5)*mb;let m1=.5+(mid1.x-.5)*nb;
 let midValue=mix(m0,m1,blend);
 let mg=mix(g0*mb,g1*nb,blend)+(m1-m0)*blendGrad;
 let fg=mineralUnrotate(fine.yzw).yzx*57.0+dot(fine.yzw,fw)*cg;
 let pu=clamp((midValue-.15)/.29,0.0,1.0);let pit=1.0-pu*pu*(3.0-2.0*pu);
 let pitGrad=mg*(-6.0*pu*(1.0-pu)/.29);
 let tint=mix(vec3f(.78,.93,1.08),vec3f(1.15,1.025,.84),smoothstep(.15,.83,coarse.x+.22*(midValue-.5)));
 let pigment=1.0+.21*(coarse.x-.5)*cb+.79*(midValue-.5)+.40*(fine.x-.5)*fb-.23*pit;
 let base=m.base.xyz*mix(vec3f(1),mix(vec3f(1),tint,cb)*pigment,grain);
 let rough=clamp(m.props.x+grain*(.13*pit-.09*(midValue-.5)+.09*(fine.x-.5)*fb),.50,.99);
 let grad=grain*(.008*cg*cb+.021*mg+.0085*fg*fb-.003*pitGrad);
 return Surface(max(base,vec3f(.002)),bumpNormal(n,gn,v,grad),rough);
}
// Opt-in metre-scaled hand-cut mineral stone. Previous kind 28/29 use
// scene-scale relief; this measured-frequency field targets centimetre
// stone pieces and millimetre grain. No geometry, texture, or light edit.
fn cutStoneHash(i:vec3i,salt:u32)->f32{
 let c=bitcast<vec3u>(i);
 var h=(c.x*73856093u)^(c.y*19349663u)^(c.z*83492791u)^salt;
 h=(h^(h>>16u))*0x7feb352du;h=(h^(h>>15u))*0x846ca68bu;h=h^(h>>16u);
 return f32(h&0xffffffu)*(1.0/16777215.0);
}
fn cutStoneNoise(q:vec3f,salt:u32)->vec4f{
 let i=vec3i(floor(q));let f=fract(q);let u=f*f*(3.0-2.0*f);let du=6.0*f*(1.0-f);
 let a=vec4f(cutStoneHash(i,salt),cutStoneHash(i+vec3i(1,0,0),salt),cutStoneHash(i+vec3i(0,1,0),salt),cutStoneHash(i+vec3i(1,1,0),salt));
 let b=vec4f(cutStoneHash(i+vec3i(0,0,1),salt),cutStoneHash(i+vec3i(1,0,1),salt),cutStoneHash(i+vec3i(0,1,1),salt),cutStoneHash(i+vec3i(1,1,1),salt));
 let x0=mix(a.x,a.y,u.x);let x1=mix(a.z,a.w,u.x);let x2=mix(b.x,b.y,u.x);let x3=mix(b.z,b.w,u.x);
 let z0=mix(x0,x1,u.y);let z1=mix(x2,x3,u.y);
 let dx=mix(mix(a.y-a.x,a.w-a.z,u.y),mix(b.y-b.x,b.w-b.z,u.y),u.z)*du.x;
 let dy=mix(x1-x0,x3-x2,u.z)*du.y;
 return vec4f(mix(z0,z1,u.z),dx,dy,(z1-z0)*du.z);
}
fn cutStoneFacet(q:vec3f,salt:u32)->vec4f{
 let i=vec3i(floor(q));let f=fract(q);
 var a=vec3f(1,0,0);var b=vec3f(0,1,0);var c=vec3f(0,0,1);
 if(dot(f,a)<dot(f,b)){let tmp=a;a=b;b=tmp;}
 if(dot(f,b)<dot(f,c)){let tmp=b;b=c;c=tmp;}
 if(dot(f,a)<dot(f,b)){let tmp=a;a=b;b=tmp;}
 let h=vec4f(cutStoneHash(i,salt),cutStoneHash(i+vec3i(a),salt),cutStoneHash(i+vec3i(a+b),salt),cutStoneHash(i+vec3i(1),salt));
 let slope=(h.y-h.x)*a+(h.z-h.y)*b+(h.w-h.z)*c;
 return vec4f(h.x+dot(slope,f),slope);
}
// Small stone detail disappears conservatively before the sampled footprint
// exceeds one cell. This limits high-frequency shimmer without a full
// microgeometry simulation or claiming true self-occluding cavities.
fn cutStoneBand(frequency:f32,footprint:f32)->f32{
 return 1.0-smoothstep(.30,1.05,frequency*footprint);
}
fn weatheredCutStoneSurface(m:Material,q:vec3f,n:vec3f,gn:vec3f,v:vec3f)->Surface{
 let grain=clamp(m.props.z,0.0,1.0);
 if(grain<=0.0){return Surface(m.base.xyz,n,m.props.x);}
 let footprint=2.0*p.up.w*max(.1,distance(q,p.eye.xyz))/f32(p.settings.y)/sqrt(max(.14,abs(dot(gn,v))));
 let cf=vec3f(43.0,51.0,47.0);
 let coarse=cutStoneNoise(q*cf+vec3f(3.21,11.67,7.89),0x6a09e667u);let cg=coarse.yzw*cf;
 let cb=cutStoneBand(51.0,footprint);let mb=cutStoneBand(190.0,footprint);
 let gb=cutStoneBand(365.0,footprint);let pb=cutStoneBand(680.0,footprint);
 let fb=cutStoneBand(1280.0,footprint);
 let mw=vec3f(.37,-.29,.34);let gw=vec3f(-.51,.27,.39);let pw=vec3f(.22,.31,-.27);let fw=vec3f(-.27,.41,.16);
 var mid=vec4f(.5,0,0,0);var grit=vec4f(.5,0,0,0);var pore=vec4f(.5,0,0,0);var fine=vec4f(.5,0,0,0);
 if(mb>0.0){mid=cutStoneFacet(mineralRotate(q)*190.0+mw*(coarse.x-.5)+vec3f(13.13,7.41,21.28),0xbb67ae85u);}
 if(gb>0.0){grit=cutStoneNoise(mineralRotate(q.zxy)*365.0+gw*(coarse.x-.5)+vec3f(6.7,33.3,18.9),0x3c6ef372u);}
 let mg=mineralUnrotate(mid.yzw)*190.0+dot(mid.yzw,mw)*cg;
 let gg=mineralUnrotate(grit.yzw).yzx*365.0+dot(grit.yzw,gw)*cg;
 if(pb>0.0){pore=cutStoneNoise(mineralRotate(q.yzx)*680.0+pw*(grit.x-.5)+vec3f(1.7,24.3,9.1),0xa54ff53au);}
 if(fb>0.0){fine=cutStoneFacet(mineralRotate(q.zxy)*1280.0+fw*(mid.x-.5)+vec3f(32.71,5.63,9.17),0x510e527fu);}
 let pg=mineralUnrotate(pore.yzw).zxy*680.0+dot(pore.yzw,pw)*gg;
 let fg=mineralUnrotate(fine.yzw).yzx*1280.0+dot(fine.yzw,fw)*mg;
 let pu=clamp((pore.x-.16)/.27,0.0,1.0);let pit=1.0-pu*pu*(3.0-2.0*pu);
 let pitGrad=pg*(-6.0*pu*(1.0-pu)/.27);
 let pale=smoothstep(.64,.89,grit.x);
 let tint=mix(vec3f(.91,.97,1.04),vec3f(1.09,1.025,.90),smoothstep(.2,.8,coarse.x+.22*(mid.x-.5)));
 // Sparse cavities and paler inclusions affect material reflectance, not
 // cast shadows. Neutral inclusion mix preserves the local colour family.
 let factor=clamp(1.0+.20*(coarse.x-.5)*cb+.55*(mid.x-.5)*mb+.48*(grit.x-.5)*gb-.43*(pit-.10)*pb+.31*(pale-.10)*gb+.25*(fine.x-.5)*fb,.55,1.62);
 let lum=dot(m.base.xyz,vec3f(.2126,.7152,.0722));
 let mineral=mix(m.base.xyz,vec3f(lum)*vec3f(1.05,1.01,.92),.40*pale*gb*grain);
 let base=mineral*mix(vec3f(1),mix(vec3f(1),tint,cb)*factor,grain);
 let rough=clamp(m.props.x+grain*(.10*(pit-.10)*pb+.06*(.5-mid.x)*mb-.045*(pale-.10)*gb+.035*(fine.x-.5)*fb),.50,.99);
 // Metre amplitudes. Bounded by existing .65-slope normal guard.
 let grad=grain*(.00036*cg*cb+.00028*mg*mb+.00013*gg*gb-.00012*pitGrad*pb+.000055*fg*fb);
 return Surface(max(base,vec3f(.002)),bumpNormal(n,gn,v,grad),rough);
}

// Ceramic dielectric glaze: body pigment, fired-glaze thickness and roughness.
// A 3D cellular edge field gives hairline crazing without imported textures.
// Its rectangular line coverage is integrated over a pixel footprint, so it
// does not become an artificially thick, aliased black line at a distance.
fn glazeCellHash(i:vec3i)->vec3f{
 let v=bitcast<vec3u>(i);var h=(v.x*73856093u)^(v.y*19349663u)^(v.z*83492791u);
 h=(h^(h>>16u))*0x7feb352du;h=(h^(h>>15u))*0x846ca68bu;h=h^(h>>16u);
 return vec3f(f32(h&1023u),f32((h>>10u)&1023u),f32((h>>20u)&1023u))*(1.0/1023.0);
}
fn glazeCellEdge(q:vec3f)->f32{
 let cell=vec3i(floor(q));let f=fract(q);var one=1e9;var two=1e9;var a=vec3f(0);var b=vec3f(0);
 for(var z=-1;z<=1;z++){for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){
  let off=vec3i(x,y,z);let d=vec3f(off)+vec3f(.22)+.56*glazeCellHash(cell+off)-f;let dd=dot(d,d);
  if(dd<one){two=one;b=a;one=dd;a=d;}else if(dd<two){two=dd;b=d;}
 }}}
 return max(0.0,(two-one)/(2.0*max(length(b-a),.0001)));
}
fn glazeLineCoverage(d:f32,halfWidth:f32,pixelHalf:f32)->f32{
 return max(0.0,min(halfWidth,d+pixelHalf)-max(-halfWidth,d-pixelHalf))/(2.0*pixelHalf);
}
fn glazedCeramicSurface(m:Material,q:vec3f,n:vec3f,gn:vec3f,v:vec3f)->Surface{
 let grain=clamp(m.props.z,0.0,1.0);if(grain<=0.0){return Surface(m.base.xyz,n,m.props.x);}
 let footprint=2.0*p.up.w*max(.1,distance(q,p.eye.xyz))/f32(p.settings.y)/sqrt(max(.14,abs(dot(gn,v))));
 let cb=band(6.4,footprint);let mb=band(29.0,footprint);let fb=band(105.0,footprint);let kb=band(96.0,footprint);
 let coarse=noiseGradient(q*6.4);var mid=vec4f(.5,0,0,0);var fine=vec4f(.5,0,0,0);
 if(mb>0.0){mid=noiseGradient(q*29.0+vec3f(9.3,1.7,4.2));}
 if(fb>0.0){fine=noiseGradient(q*105.0+vec3f(13.1,7.8,2.4));}
 let thickness=smoothstep(.18,.82,.5+(coarse.x-.5)*cb+.28*(mid.x-.5)*mb);
 let pigment=1.0+.22*(coarse.x-.5)*cb+.19*(mid.x-.5)*mb+.10*(fine.x-.5)*fb;
 var crackle=0.0;
 if(kb>0.0){
  let d=glazeCellEdge(mineralRotate(q)*96.0+vec3f(.32,-.21,.38)*(mid.x-.5)+vec3f(5.3,12.7,2.1));
  crackle=glazeLineCoverage(d,.010,max(.001,footprint*96.0*.55))*kb;
 }
 let grey=dot(m.base.xyz,vec3f(.2126,.7152,.0722));
 let glaze=mix(vec3f(grey),m.base.xyz,1.0+.12*(thickness-.5))*pigment*mix(1.09,.86,thickness);
 // Sparse shallow matte mineral inclusions; actual unglazed rims/foot are
 // authored as separate geometry/material. No fictitious exposed silhouette.
 let clayMask=(1.0-smoothstep(.18,.32,coarse.x+.18*(mid.x-.5)))*smoothstep(.72,.93,fine.x)*fb*.65;
 let clay=max(vec3f(.006),mix(m.base.xyz,vec3f(grey)*vec3f(1.38,1.08,.82),.78));
 let color=mix(m.base.xyz,mix(glaze,clay,clayMask)*(1.0-.33*crackle),grain);
 let glazeRough=clamp(m.props.x+grain*(.10*(.5-thickness)+.035*(fine.x-.5)*fb+.14*crackle),.07,.95);
 let rough=mix(glazeRough,max(.72,glazeRough),grain*clayMask);
 // Shallow orange-peel glaze finish. Crazing modifies pigment/roughness,
 // not fake deep grooves or silhouette.
 let grad=grain*(.0012*6.4*coarse.yzw*cb+.00048*29.0*mid.yzw*mb+.00016*105.0*fine.yzw*fb);
 return Surface(max(color,vec3f(.0005)),bumpNormal(n,gn,v,grad),rough);
}
// Linen yarns alternate over-under at crossings. A constant optional generic
// surface phase is interpreted as projected warp orientation (radians), not
// full UVs. This is a static tabletop fabric shading approximation; near-
// vertical folds fade the X/Z weave instead of stretching it into stripes.
fn wovenLinenSurface(m:Material,q:vec3f,n:vec3f,gn:vec3f,v:vec3f,tr:Tri,u:f32,vv:f32)->Surface{
 let grain=clamp(m.props.z,0.0,1.0);if(grain<=0.0){return Surface(m.base.xyz,n,m.props.x);}
 let angle=tr.n0.w*(1.0-u-vv)+tr.n1.w*u+tr.n2.w*vv;
 let warp=vec3f(cos(angle),0,-sin(angle));let weft=vec3f(sin(angle),0,cos(angle));
 let x=dot(q,warp);let z=dot(q,weft);let yAxis=vec3f(0,1,0);
 let footprint=2.0*p.up.w*max(.1,distance(q,p.eye.xyz))/f32(p.settings.y)/sqrt(max(.14,abs(dot(gn,v))));
 let facing=smoothstep(.18,.58,abs(gn.y));
 let cb=band(6.7,footprint);let ab=band(74.0,footprint)*facing;let bb=band(64.0,footprint)*facing;
 let coarse=noiseGradient(vec3f(x*6.7,q.y*2.7,z*6.7));var a=vec4f(.5,0,0,0);var b=vec4f(.5,0,0,0);
 if(ab>0.0){a=noiseGradient(vec3f(x*74.0,q.y*2.1,z*8.0)+vec3f(3.1,11.4,8.2));}
 if(bb>0.0){b=noiseGradient(vec3f(x*8.0,q.y*2.1,z*64.0)+vec3f(13.1,4.7,2.4));}
 let cg=coarse.y*6.7*warp+coarse.z*2.7*yAxis+coarse.w*6.7*weft;
 let ag=a.y*74.0*warp+a.z*2.1*yAxis+a.w*8.0*weft;
 let bg=b.y*8.0*warp+b.z*2.1*yAxis+b.w*64.0*weft;
 // A coarse linen warp/weft pitch in metres; remove periodic signal BEFORE
 // Nyquist, leaving nonperiodic slubs and matte pigment at normal framing.
 let fu=720.0;let fv=655.0;let wb=(1.0-smoothstep(.20,.49,max(fu,fv)*footprint))*facing;
 var height=.52;var interlace=0.0;var yarnGrad=vec2f(0);
 if(wb>0.0){
  let U=2.0*PI*fu*x;let V=2.0*PI*fv*z;
  let pu=.5+.5*cos(U);let pv=.5+.5*cos(V);
  let dpu=-PI*fu*sin(U);let dpv=-PI*fv*sin(V);
  let checker=cos(.5*U)*cos(.5*V);
  let cg2=vec2f(-PI*fu*sin(.5*U)*cos(.5*V),-PI*fv*cos(.5*U)*sin(.5*V));
  let h0=pv*(.64+.30*checker);let h1=pu*(.64-.30*checker);
  let g0=vec2f(0,dpv)*(.64+.30*checker)+.30*pv*cg2;
  let g1=vec2f(dpu,0)*(.64-.30*checker)-.30*pu*cg2;
  let delta=h0-h1;let den=sqrt(delta*delta+.0016);
  height=.5*(h0+h1+den);interlace=delta;yarnGrad=mix(g1,g0,.5+.5*delta/den);
 }
 var factor=1.0+grain*(.13*(coarse.x-.5)*cb+.19*(a.x-.5)*ab+.16*(b.x-.5)*bb+.22*(height-.52)*wb+.06*interlace*wb);
 var rough=clamp(m.props.x+grain*(.028*(a.x-.5)*ab+.025*(b.x-.5)*bb-.05*(height-.5)*wb),.40,.99);
 var grad=grain*(.00032*cg*cb+.00025*ag*ab+.00022*bg*bb+.000055*(yarnGrad.x*warp+yarnGrad.y*weft)*wb);
 // Tactile linen: non-periodic variations in groups of real yarns, NOT a
 // bigger periodic weave. Multiple yarns form long slubs and fuzzy bundles.
 // Original metric weave and subpixel cutoff remain exactly the same.
 if(u32(m.props.w)==36u){
  let ub=band(138.0,footprint)*facing;let vb=band(121.0,footprint)*facing;
  let uf=band(242.0,footprint)*facing;let vf=band(213.0,footprint)*facing;
  var slubU=vec4f(.5,0,0,0);var slubV=vec4f(.5,0,0,0);var fuzzU=vec4f(.5,0,0,0);var fuzzV=vec4f(.5,0,0,0);
  if(ub>0.0){slubU=noiseGradient(vec3f(x*18.0,q.y*3.0,z*138.0)+vec3f(2.7,6.1,13.3));}
  if(vb>0.0){slubV=noiseGradient(vec3f(x*121.0,q.y*3.0,z*15.0)+vec3f(13.9,8.4,1.3));}
  if(uf>0.0){fuzzU=noiseGradient(vec3f(x*48.0,q.y*5.0,z*242.0)+vec3f(8.7,4.6,3.8));}
  if(vf>0.0){fuzzV=noiseGradient(vec3f(x*213.0,q.y*5.0,z*42.0)+vec3f(6.2,12.7,9.3));}
  let pigment=.28*(coarse.x-.5)*cb+.34*(a.x-.5)*ab+.32*(b.x-.5)*bb+.78*(slubU.x-.5)*ub+.70*(slubV.x-.5)*vb+.35*(fuzzU.x-.5)*uf+.35*(fuzzV.x-.5)*vf;
  factor*=clamp(exp(grain*pigment),.70,1.33);
  let su=slubU.y*18.0*warp+slubU.z*3.0*yAxis+slubU.w*138.0*weft;
  let sv=slubV.y*121.0*warp+slubV.z*3.0*yAxis+slubV.w*15.0*weft;
  let fu2=fuzzU.y*48.0*warp+fuzzU.z*5.0*yAxis+fuzzU.w*242.0*weft;
  let fv2=fuzzV.y*213.0*warp+fuzzV.z*5.0*yAxis+fuzzV.w*42.0*weft;
  // Micrometric irregular surface only; no deep grooves or fake AO.
  grad+=grain*(.00056*su*ub+.00051*sv*vb+.00016*fu2*uf+.00016*fv2*vf);
  rough=clamp(rough+grain*(.04+.04*(slubU.x-.5)*ub+.035*(slubV.x-.5)*vb),.40,.99);
 }
 return Surface(max(m.base.xyz*factor,vec3f(.0005)),bumpNormal(n,gn,v,grad),rough);
}
// Fine, planed long-grain wood. X is the board's longitudinal axis in
// world metres. Gentle grain drift, no trunk rings and no invented board seams.
// A matte oil/varnish coating leaves only micrometric relief.
fn planedWoodSurface(m:Material,q:vec3f,n:vec3f,gn:vec3f,v:vec3f)->Surface{
 let grain=clamp(m.props.z,0.0,1.0);if(grain<=0.0){return Surface(m.base.xyz,n,m.props.x);}
 let footprint=2.0*p.up.w*max(0.1,distance(q,p.eye.xyz))/f32(p.settings.y);
 let driftFreq=vec3f(0.85,2.1,6.7);let drift=noiseGradient(q*driftFreq);
 let z=q.z+0.009*(drift.x-0.5);let zg=vec3f(0,0,1)+0.009*drift.yzw*driftFreq;
 let wb=band(9.2,footprint);let sb=band(34.0,footprint);let pb=band(96.0,footprint);
 let wide=noiseGradient(vec3f(q.x*0.76,q.y*4.6,z*9.2));
 var stripe=vec4f(0.5,0,0,0);var pore=vec4f(0.5,0,0,0);
 if(sb>0.0){stripe=noiseGradient(vec3f(q.x*1.65,q.y*9.0,z*34.0)+vec3f(4.1,7.2,13.8));}
 if(pb>0.0){pore=noiseGradient(vec3f(q.x*5.2,q.y*14.0,z*96.0)+vec3f(17.2,5.1,8.4));}
 let late=smoothstep(0.52,0.81,stripe.x);let vessel=1.0-smoothstep(0.11,0.32,pore.x);
 // Longitudinal pigment is deliberately modest, a few narrow dark latewood
 // streaks, not inflated ring patches or undulating deep grooves.
 var factor=1.0+grain*(0.16*(wide.x-.5)*wb+0.19*(stripe.x-.5)*sb-0.28*late*sb+0.11*(pore.x-.5)*pb-0.12*vessel*pb);
 var tint=mix(vec3f(1),vec3f(.89,.80,.71),grain*late*sb*.45);
 // Optional richer walnut pigment only. Long thin nonperiodic bands and
 // narrow vessel/latewood streaks. Same exact microscopic relief/roughness.
 if(u32(m.props.w)==34u){
  let hb=band(178.0,footprint);var hair=0.5;
  if(hb>0.0){hair=noise(vec3f(q.x*7.1,q.y*17.0,z*178.0)+vec3f(2.8,15.2,6.6));}
  let vein=1.0-smoothstep(0.055,0.19,abs(stripe.x-0.52));
  let filament=smoothstep(0.58,0.86,hair);
  let pigment=0.95*(wide.x-.5)*wb+0.82*(stripe.x-.5)*sb-0.34*(vein-.28)*sb+0.64*(pore.x-.5)*pb-0.22*(vessel-.17)*pb+0.45*(hair-.5)*hb-0.22*(filament-.18)*hb;
  factor=clamp(exp(grain*pigment),0.38,1.78);
  let warm=grain*clamp(0.26*vein*sb+0.16*vessel*pb+0.10*filament*hb,0.0,1.0);
  tint=mix(vec3f(1),vec3f(.94,.88,.79),warm);
 }
 let base=m.base.xyz*factor*tint;
 let rough=clamp(m.props.x+grain*(0.035*late*sb+0.020*vessel*pb-0.045*(wide.x-.5)*wb),0.40,0.94);
 let wg=vec3f(wide.y*.76,wide.z*4.6,0)+wide.w*9.2*zg;
 let sg=vec3f(stripe.y*1.65,stripe.z*9.0,0)+stripe.w*34.0*zg;
 let pg=vec3f(pore.y*5.2,pore.z*14.0,0)+pore.w*96.0*zg;
 let grad=grain*(0.00015*wg*wb+0.000065*sg*sb+0.000035*pg*pb);
 return Surface(max(base,vec3f(0.0005)),bumpNormal(n,gn,v,grad),rough);
}
// Fired iron/mineral inclusions distributed as sub-millimetre/low-
// millimetre spheres inside a stable metric 3D field. Intersect the actual
// tangent plane and integrate a circular spot against a circular pixel
// footprint (no inflated opaque dots at reduced resolution).
fn glazeDiskCoverage(d:f32,r:f32,pixel:f32)->f32{
 if(r<=0.0||d>=r+pixel){return 0.0;}
 if(d<=abs(r-pixel)){return min(1.0,(r*r)/(pixel*pixel));}
 let d2=d*d;let r2=r*r;let p2=pixel*pixel;
 let a=acos(clamp((d2+r2-p2)/(2.0*d*r),-1.0,1.0));
 let b=acos(clamp((d2+p2-r2)/(2.0*d*pixel),-1.0,1.0));
 let radical=max(0.0,(-d+r+pixel)*(d+r-pixel)*(d-r+pixel)*(d+r+pixel));
 return clamp((r2*a+p2*b-.5*sqrt(radical))/(PI*p2),0.0,1.0);
}
fn glazeOxideSpot(q:vec3f,gn:vec3f,pixel:f32)->f32{
 let cell=vec3i(floor(q));let f=fract(q);let reach=.225+pixel;var spot=0.0;
 for(var z=-1;z<=1;z++){for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){
  let off=vec3i(x,y,z);let boxDist=max(abs(f-(vec3f(off)+vec3f(.5)))-vec3f(.22),vec3f(0));
  if(dot(boxDist,boxDist)>reach*reach){continue;}
  let rnd=glazeCellHash(cell+off+vec3i(11,83,127));if(rnd.x>=.56){continue;}
  let radius=.095+.130*pow(rnd.y,1.8);let d=vec3f(off)+vec3f(.28)+.44*glazeCellHash(cell+off)-f;
  let w=dot(d,gn);let rs=radius*radius-w*w;if(rs<=0.0){continue;}
  let lateral=sqrt(max(0.0,dot(d,d)-w*w));let coverage=glazeDiskCoverage(lateral,sqrt(rs),pixel);
  spot=max(spot,coverage*(.65+.35*rnd.z));
 }}}
 return spot;
}
fn speckledGlazeSurface(m:Material,q:vec3f,n:vec3f,gn:vec3f,v:vec3f)->Surface{
 let glazed=glazedCeramicSurface(m,q,n,gn,v);let grain=clamp(m.props.z,0.0,1.0);if(grain<=0.0){return glazed;}
 let footprint=2.0*p.up.w*max(.1,distance(q,p.eye.xyz))/f32(p.settings.y)/sqrt(max(.14,abs(dot(gn,v))));
 let sb=band(170.0,footprint);if(sb<=0.0){return glazed;}
 let spot=glazeOxideSpot(mineralRotate(q)*170.0+vec3f(23.4,8.1,17.6),mineralRotate(gn),max(.001,footprint*170.0*.55))*sb;
 let strength=spot*grain*(1.3-.3*grain);
 let result=glazed.base*mix(vec3f(1),vec3f(.16,.12,.08),strength);
 return Surface(max(result,vec3f(.0005)),glazed.normal,clamp(glazed.roughness+.13*strength,.07,.99));
}
// Natural iron inclusions are irregular oriented ellipsoids rather than
// perfect discs. Transform the tangent plane into sphere coordinates with a
// volume-preserving affine metric; approximate the pixel by an equal-area
// disk in that plane. Small lobes fade before they become subpixel aliasing.
fn tactileOxideSpot(q:vec3f,gn:vec3f,pixel:f32)->f32{
 let cell=vec3i(floor(q));let f=fract(q);let reach=.42+pixel;var spot=0.0;
 for(var z=-1;z<=1;z++){for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){
  let off=vec3i(x,y,z);let boxDist=max(abs(f-(vec3f(off)+vec3f(.5)))-vec3f(.22),vec3f(0));
  if(dot(boxDist,boxDist)>reach*reach){continue;}
  let rnd=glazeCellHash(cell+off+vec3i(11,83,127));if(rnd.x>=.56){continue;}
  let radius=.095+.130*pow(rnd.y,1.8);let d=vec3f(off)+vec3f(.28)+.44*glazeCellHash(cell+off)-f;
  let orient=glazeCellHash(cell+off+vec3i(157,27,73))*2.0-1.0;
  let axis=normalize(orient+vec3f(.0001,.0002,.0003));
  let shape=glazeCellHash(cell+off+vec3i(181,59,103));let elong=.72+.93*shape.x;
  let perp=sqrt(elong);let axial=1.0/elong; // det(T) = 1
  let dt=perp*d+(axial-perp)*axis*dot(axis,d);
  let nt=gn/perp+(1.0/axial-1.0/perp)*axis*dot(axis,gn);
  let nScale=max(.001,length(nt));let w=dot(d,gn)/nScale;
  let resolve=1.0-smoothstep(.18,.65,pixel/max(.001,radius));
  let lobe=sin(dot(d,vec3f(23,-17,13))+2.0*PI*shape.y)*sin(dot(d,vec3f(-12,21,19))+2.0*PI*shape.z);
  let rim=radius*(1.0+.11*lobe*resolve);let rs=rim*rim-w*w;if(rs<=0.0){continue;}
  let lateral=sqrt(max(0.0,dot(dt,dt)-w*w));
  let coverage=glazeDiskCoverage(lateral,sqrt(rs),max(.001,pixel*sqrt(nScale)));
  spot=max(spot,coverage*(.65+.35*rnd.z));
 }}}
 return spot;
}
fn tactileGlazeSurface(m:Material,q:vec3f,n:vec3f,gn:vec3f,v:vec3f)->Surface{
 let glazed=glazedCeramicSurface(m,q,n,gn,v);let grain=clamp(m.props.z,0.0,1.0);if(grain<=0.0){return glazed;}
 let footprint=2.0*p.up.w*max(.1,distance(q,p.eye.xyz))/f32(p.settings.y)/sqrt(max(.14,abs(dot(gn,v))));
 let pb=band(22.0,footprint);let mb=band(79.0,footprint);let fb=band(151.0,footprint);
 let kiln=mix(.5,noise(q*22.0+vec3f(3.1,14.2,7.8)),pb);
 var mineral=.5;var fine=.5;
 if(mb>0.0){mineral=noise(q*79.0+vec3f(.28,-.43,.57)*(kiln-.5)+vec3f(17.2,6.3,9.1));}
 if(fb>0.0){fine=noise(mineralRotate(q)*151.0+vec3f(22.1,3.8,14.7));}
 let ash=mix(vec3f(.87,.94,1.04),vec3f(1.11,1.025,.87),smoothstep(.20,.80,kiln));
 let pigment=1.0+.22*(kiln-.5)+.42*(mineral-.5)*mb+.21*(fine-.5)*fb;
 let mottled=glazed.base*mix(vec3f(1),mix(vec3f(1),ash,pb)*pigment,grain);
 let sb=band(170.0,footprint);var spot=0.0;
 if(sb>0.0){spot=tactileOxideSpot(mineralRotate(q)*170.0+vec3f(23.4,8.1,17.6),mineralRotate(gn),max(.001,footprint*170.0*.55))*sb;}
 let strength=spot*grain*(1.3-.3*grain);
 let result=mottled*mix(vec3f(1),vec3f(.16,.12,.08),strength);
 let rough=clamp(glazed.roughness+grain*(.045*(.5-mineral)*mb+.022*(fine-.5)*fb)+.13*strength,.07,.99);
 // The underlying glaze's shading normal, craze and BRDF are unchanged.
 return Surface(max(result,vec3f(.0005)),glazed.normal,rough);
}
// A local continuous phase defines brush direction through the surface
// gradient. No world reference center, texture, displacement or new BRDF.
// Existing conductor F0/metallic transport is retained. The shallow
// directional micro-normal and roughness fields are antialiased by footprint.
fn machinedMetalSurface(m:Material,q:vec3f,n:vec3f,gn:vec3f,v:vec3f,tr:Tri,u:f32,vv:f32)->Surface{
 let grain=clamp(m.props.z,0.0,1.0);if(grain<=0.0){return Surface(m.base.xyz,n,m.props.x);}
 let t=tr.n0.w*(1.0-u-vv)+tr.n1.w*u+tr.n2.w*vv;
 let areaVector=cross(tr.e1.xyz,tr.e2.xyz);
 let g=((tr.n1.w-tr.n0.w)*cross(tr.e2.xyz,areaVector)+(tr.n2.w-tr.n0.w)*cross(areaVector,tr.e1.xyz))/max(dot(areaVector,areaVector),1e-14);
 let gl=length(g);if(gl<=1e-8){return Surface(m.base.xyz,n,m.props.x);}
 let footprint=2.0*p.up.w*max(.1,distance(q,p.eye.xyz))/f32(p.settings.y)/sqrt(max(.14,abs(dot(gn,v))));
 let cycle=gl*.159154943;let b0=band(cycle,footprint);let b1=band(cycle*2.46,footprint);let bl=band(cycle*.137,footprint);
 let a=t+.42*sin(.17*t+1.3)+.19*sin(.071*t-3.1);let b=2.39*t+.65*sin(.097*t+2.7);
 let sa=sin(a);let sb=sin(b);
 let da=1.0+.0714*cos(.17*t+1.3)+.01349*cos(.071*t-3.1);
 let db=2.39+.06305*cos(.097*t+2.7);
 let slope=grain*(.065*cos(a)*da*b0+.023*cos(b)*db*b1);
 let grad=g*(slope/gl);
 let base=m.base.xyz*(1.0+grain*(.060*sa*b0+.025*sb*b1));
 let rough=clamp(m.props.x+grain*(.035*sa*b0+.022*sb*b1+.018*sin(.137*t)*bl),.11,.98);
 return Surface(max(base,vec3f(.0005)),bumpNormal(n,gn,v,grad),rough);
}

fn organicSurface(m:Material,q:vec3f,n:vec3f,gn:vec3f,v:vec3f,phase:f32)->Surface{
 let kind=u32(m.props.w);let grain=clamp(m.props.z,0.0,1.0);
 if(kind<9u){return Surface(baseAt(m,q),n,m.props.x);}
 let footprint=2.0*p.up.w*max(0.1,distance(q,p.eye.xyz))/f32(p.settings.y);
 var c=m.base.xyz;var grad=vec3f(0);var rough=m.props.x;
 if(kind==9u||kind==15u){
  // Elongated fissures, broader plates and finer fibrous pores. Bark
  // assumes local growth approximately vertical; generic wood follows
  // the same world vertical axis and can be extended to object UVs later.
  let coarseFreq=vec3f(4.5,0.40,4.5);
  let cb=band(4.5,footprint);
  var coarseField=vec4f(0);
  if(cb>0.0){coarseField=noiseGradient(q*coarseFreq);}
  else{coarseField.x=noise(q*coarseFreq);}
  let coarse=coarseField.x;
  let freq=vec3f(12.0,1.35,12.0);
  let bw=band(12.0,footprint);
  var stripes=vec4f(.5,0,0,0);
  if(bw>0.0){stripes=noiseGradient(q*freq+vec3f(coarse*1.6,coarse*.3,coarse*1.6));}
  let away=abs(stripes.x-0.52);
  let groove=1.0-smoothstep(0.028,0.145,away);
  let fineFreq=vec3f(34.0,6.0,34.0);
  let fw=band(34.0,footprint);
  var fine=vec4f(.5,0,0,0);
  if(fw>0.0){fine=noiseGradient(q*fineFreq);}
  let relief=(1.0-groove)*0.82+stripes.x*.18;
  let dark=mix(0.22,1.72,relief)*mix(0.60,1.45,coarse);
  c*=mix(1.0,mix(1.0,dark,bw)*(1.0+fw*(fine.x-.5)*.58),grain);
  let edge=clamp((away-.028)/.117,0.0,1.0);
  let slope=select(-1.0,1.0,stripes.x>=.52)*6.0*edge*(1.0-edge);
  grad=(coarseField.yzw*coarseFreq*.022*cb
    +stripes.yzw*freq*(.010+slope*.025)*bw+fine.yzw*fineFreq*.005*fw)*grain;
  // Weathered outer plates are paler and less saturated than deep fissures.
  let plate=smoothstep(.48,.82,coarse)*smoothstep(.42,.85,relief)*bw*grain;
  let grey=dot(c,vec3f(.2126,.7152,.0722));
  c=mix(c,vec3f(grey)*vec3f(1.18,1.09,.92)*1.48,plate*.45);
  let damp=smoothstep(.60,.84,noise(q*1.25))*grain;
  c=mix(c,c*vec3f(.72,1.17,.65),damp*.38);
  rough=clamp(rough+(.46-coarse)*.13,.42,1.0);
 }else if(kind==10u||kind==11u||kind==14u){
  let patchNoise=noise(q*2.7);
  let bw=band(18.0,footprint);let fw=band(55.0,footprint);
  var grains=vec4f(.5,0,0,0);var micro=vec4f(.5,0,0,0);
  if(bw>0.0){grains=noiseGradient(q*18.0);}
  else if(kind==14u){grains.x=noise(q*18.0);}
  if(fw>0.0){micro=noiseGradient(q*55.0);}
  let mottled=mix(.46,1.65,patchNoise);
  let pebble=smoothstep(.58,.84,grains.x)*bw;
  c*=mix(1.0,mottled*(1.0+bw*(grains.x-.5)*.78+fw*(micro.x-.5)*.46),grain);
  grad=(grains.yzw*.26*bw+micro.yzw*.12*fw)*grain;
  if(kind==10u){c=mix(c,c*vec3f(.66,1.38,.55),pebble*.62);rough=max(.76,rough);grad*=1.55;}
  if(kind==11u){c=mix(c,c*vec3f(1.48,1.18,.74),pebble*.64);rough=clamp(rough-(1.0-patchNoise)*.20,.42,1.0);}
  if(kind==14u){c*=mix(.53,1.05,patchNoise);rough=clamp(rough*.66+.18*grains.x,.18,.72);}
 }else if(kind==12u){
  // Leaf pigment, wax and faint venation-like high-frequency variation
  // without claiming UV-aligned botanical veins.
  let colorNoise=noise(q*5.5);
  let fw=band(35.0,footprint);var fine=vec4f(.5,0,0,0);
  if(fw>0.0){fine=noiseGradient(q*35.0);}
  c*=mix(.60,1.40,colorNoise)*(1.0+(fine.x-.5)*grain*.65*fw);
  let grey=dot(c,vec3f(.2126,.7152,.0722));
  c=mix(c,vec3f(grey)*vec3f(.83,1.08,.64),.13);
  grad=fine.yzw*.055*grain*fw;
  rough=clamp(rough*.88+.14*colorNoise,.52,.9);
 }else if(kind==16u){
  // Rough quarried masonry: independent mineral aggregates, larger chipped
  // plates, and smaller pits. World-space isotropic fields work on any wall.
  let coarse=noiseGradient(q*4.4);
  let aggregate=noiseGradient(q*12.7+vec3f(coarse.x*.7));
  let cb=band(4.4,footprint);let ab=band(12.7,footprint);let pb=band(38.0,footprint);
  var pores=vec4f(.5,0,0,0);
  if(pb>0.0){pores=noiseGradient(q*38.0);}
  let pit=1.0-smoothstep(.15,.42,pores.x);
  let fissure=1.0-smoothstep(.026,.13,abs(aggregate.x-.48));
  let mineral=mix(.50,1.52,coarse.x);
  let pitted=1.0-.58*pit*pb-.38*fissure*ab;
  c*=mix(1.0,mix(1.0,mineral,cb)*pitted*(1.0+(aggregate.x-.5)*.70*ab),grain);
  let mineralGrey=dot(c,vec3f(.2126,.7152,.0722));
  c=mix(c,vec3f(mineralGrey)*vec3f(1.20,1.09,.92)*1.24,smoothstep(.58,.85,coarse.x)*cb*grain*.38);
  let away=abs(aggregate.x-.48);
  let edge=clamp((away-.026)/.104,0.0,1.0);
  let sideSign=select(-1.0,1.0,aggregate.x>=.48);
  // Height-gradient approximation, with silhouette-safe normal correction.
  grad=(coarse.yzw*.52*cb+aggregate.yzw*(.22+sideSign*edge*(1.0-edge)*1.6)*ab+pores.yzw*.34*pb)*grain;
  let damp=smoothstep(.55,.83,noise(q*1.6))*grain;
  c*=mix(1.0,.62,damp);
  rough=clamp(rough*(1.0-.34*damp)+(.5-aggregate.x)*.13,.25,1.0);
 }else if(kind==17u){
  // Weathered coating: uneven eroded patches reveal warmer undercoat;
  // the patch-border height gradient provides shallow chipped relief.
  let warp=noiseGradient(q*3.1);
  let coating=noiseGradient(q*1.45+vec3f(warp.x*1.25));
  let patchBand=band(3.1,footprint);let fineBand=band(20.0,footprint);
  var fine=vec4f(.5,0,0,0);
  if(fineBand>0.0){fine=noiseGradient(q*20.0);}
  let exposed=1.0-smoothstep(.38,.47,coating.x);
  let rim=1.0-smoothstep(.012,.065,abs(coating.x-.44));
  let under=c*vec3f(1.32,.68,.49)*.84;
  c=mix(c,under,exposed*patchBand*grain*.80);
  c*=mix(1.0,(1.0-rim*.45*patchBand)*(.75+.5*warp.x)*(1.0+(fine.x-.5)*.48*fineBand),grain);
  let edge=clamp((coating.x-.38)/.09,0.0,1.0);
  grad=(coating.yzw*(edge*(1.0-edge)*3.1+.14)*patchBand+warp.yzw*.12*patchBand+fine.yzw*.19*fineBand)*grain;
  rough=clamp(rough+exposed*.13*grain-(1.0-warp.x)*.11,.38,1.0);
 }else if(kind==18u){
  // Glacial ice as an effective opaque scattering surface. The wavelength-
  // dependent attenuation uses a procedural optical-depth proxy, NOT a ray
  // refracted through solid ice or a measured volume thickness. Bubbles,
  // compressed bands and fractures whiten selected surfaces.
  let warpFreq=vec3f(.72,1.15,.72);
  let warp=noiseGradient(q*warpFreq);
  let pocket=noise(q*1.25+vec3f(warp.x*1.7));
  let phase=q.y*7.2+q.z*.49+warp.x*5.2;
  let layerBand=band(7.2,footprint);
  let layer=.5+.5*sin(phase);
  let fractFreq=vec3f(9.0,4.0,9.0);
  let fractureBand=band(9.0,footprint);
  var fracture=vec4f(.5,0,0,0);
  if(fractureBand>0.0){fracture=noiseGradient(q*fractFreq+vec3f(warp.x*2.7));}
  let crackDistance=abs(fracture.x-.51);
  let crack=(1.0-smoothstep(.018,.082,crackDistance))*fractureBand;
  let fineBand=band(32.0,footprint);
  var fine=vec4f(.5,0,0,0);
  if(fineBand>0.0){fine=noiseGradient(q*32.0);}
  let bubbles=smoothstep(.69,.88,fine.x)*fineBand;
  let density=mix(.20,1.55,smoothstep(.16,.85,pocket))*(.82+.42*layer*layerBand);
  // Red is attenuated more strongly than green/blue; shallow frost scatters
  // broad-spectrum light and makes some compressed ice paler.
  let spectral=exp(-vec3f(1.48,.46,.13)*density);
  let clearIce=c*spectral*(.80+.45*warp.x);
  let layerWhite=smoothstep(.72,.96,layer)*layerBand*smoothstep(.40,.81,pocket);
  let frost=clamp(.06+.55*crack+.32*layerWhite+.38*bubbles,0.0,.92);
  let whiteIce=mix(c,vec3f(.61,.78,.87),.64);
  c=mix(c,mix(clearIce,whiteIce,frost),grain);
  let crackEdge=clamp((crackDistance-.018)/.064,0.0,1.0);
  let side=select(-1.0,1.0,fracture.x>=.51);
  let layerGradient=(vec3f(0,7.2,.49)+warp.yzw*warpFreq*5.2)*cos(phase)*.010*layerBand;
  grad=(layerGradient+fracture.yzw*fractFreq*(.004+side*crackEdge*(1.0-crackEdge)*.058)*fractureBand
    +fine.yzw*.15*fineBand)*grain;
  // Polished blue plates vs microfractured/frosted rough regions.
  rough=clamp(rough*(1.0-.27*grain)+grain*(.47*frost+.07*pocket),.08,.82);
 }else if(kind==19u){
  // Granular opaque snow, pale compressed ridges with softly porous normals.
  let drift=noise(q*2.5);
  let gb=band(20.0,footprint);let fb=band(48.0,footprint);
  var granule=vec4f(.5,0,0,0);var fine=vec4f(.5,0,0,0);
  if(gb>0.0){granule=noiseGradient(q*20.0);}
  if(fb>0.0){fine=noiseGradient(q*48.0);}
  c*=mix(1.0,.84+.24*drift+.28*(granule.x-.5)*gb+.15*(fine.x-.5)*fb,grain);
  c=mix(c,c*vec3f(.92,.97,1.05),grain*.35);
  grad=(granule.yzw*.16*gb+fine.yzw*.08*fb)*grain;
  rough=clamp(rough+.12*grain*(1.0-drift),.65,1.0);
 }else if(kind==13u||kind==43u){
  // Small crossed capillary waves vary reflected direction rather than
  // tinting an opaque metallic surface. Geometry can carry larger waves.
  let f1=vec2f(16.0,7.0);let f2=vec2f(-8.0,24.0);
  let b1=band(16.0,footprint);let b2=band(24.0,footprint);
  var g1=vec2f(0);var g2=vec2f(0);
  if(b1>0.0){let w1=dot(q.xz,f1)+2.0*noise(q*.8)+select(0.0,phase,kind==43u);g1=f1*cos(w1)*0.0040*b1;}
  if(b2>0.0){let w2=dot(q.xz,f2)+1.4*noise(q*1.3)-select(0.0,phase,kind==43u)*.83;g2=f2*cos(w2)*0.0026*b2;}
  grad=vec3f(g1.x+g2.x,0,g1.y+g2.y)*select(max(.15,grain),grain,kind==43u);
  // A single orientation for the capillary heightfield: backside reverses
  // both base normal and perturbation, rather than only the base normal.
  if(kind==43u&&gn.y<0.0){grad=-grad;}
  rough=clamp(rough,.035,.16);
 }
 return Surface(max(vec3f(.0005),c),bumpNormal(n,gn,v,grad),rough);
}
// Continuous spherical planetary field, orbital clouds and Rayleigh/Mie
// atmosphere shell. Identical deterministic math to the WebGL2 raster path.
fn planetCoord(n:vec3f,phase:f32)->vec3f{
 if(phase>0.5){
  let lz=clamp(phase-2.0,-1.0,1.0);let lx=clamp(n.x,-1.0,1.0);
  let ly=sqrt(max(0.0,1.0-lx*lx-lz*lz));
  return normalize(vec3f(lx,ly,lz));
 }
 return normalize(n);
}
fn pFbm3(q0:vec3f)->f32{
 var q=q0;var a=0.5;var sum=0.0;var tot=0.0;
 for(var i=0u;i<3u;i+=1u){sum+=a*noise(q);tot+=a;a*=0.5;q=q*2.03+vec3f(1.7,3.1,2.3);}
 return sum/tot;
}
fn pFbm4(q0:vec3f)->f32{
 var q=q0;var a=0.5;var sum=0.0;var tot=0.0;
 for(var i=0u;i<4u;i+=1u){sum+=a*noise(q);tot+=a;a*=0.5;q=q*2.04+vec3f(2.3,1.1,3.7);}
 return sum/tot;
}
struct PlanetEval { base:vec3f, normal:vec3f, roughness:f32, extraEmissive:vec3f }
fn planetarySurface(m:Material,n:vec3f,gn:vec3f,v:vec3f,l:vec3f,phase:f32)->PlanetEval{
 let sp=planetCoord(n,phase);let grain=clamp(m.props.z,0.0,1.0);
 let w=vec3f(pFbm3(sp*3.2+vec3f(1.7,9.2,3.4)),pFbm3(sp*3.2+vec3f(8.3,2.8,5.1)),pFbm3(sp*3.2+vec3f(4.1,6.5,1.9)))-vec3f(0.5);
 let macroH=pFbm4(sp*3.6+w*0.76);
 let coast=pFbm3(sp*12.5+w*0.42);
 let ridge=pow(1.0-abs(pFbm3(sp*8.5+vec3f(5.2,1.3,7.8))*2.0-1.0),2.5);
 let basin=-0.060*exp(-((sp.x-0.02)*(sp.x-0.02)*10.0+(sp.z+0.02)*(sp.z+0.02)*10.0));
 let east=0.082*exp(-((sp.x-0.22)*(sp.x-0.22)*10.0+(sp.z+0.06)*(sp.z+0.06)*8.0));
 let west=0.070*exp(-((sp.x+0.24)*(sp.x+0.24)*11.0+(sp.z-0.10)*(sp.z-0.10)*8.0));
 let elev=macroH*0.70+coast*0.30-0.532+ridge*0.105+basin+east+west;
 let moist=pFbm3(sp*4.4+vec3f(11.3,4.7,2.1));
 let lat=abs(sp.z);
 let depth=clamp(-elev*8.5,0.0,1.0);
 let tint=mix(vec3f(1.0),max(vec3f(0.2),m.base.xyz*2.4),0.28);
 let oceanShallow=vec3f(0.024,0.125,0.205);let oceanMid=vec3f(0.009,0.044,0.118);let oceanDeep=vec3f(0.003,0.014,0.048);
 let oceanCol=mix(oceanShallow,mix(oceanMid,oceanDeep,smoothstep(0.20,0.90,depth)),smoothstep(0.0,0.32,depth))*tint;
 let forest=vec3f(0.020,0.052,0.028);let plain=vec3f(0.058,0.076,0.042);let desert=vec3f(0.165,0.124,0.076);
 let rock=vec3f(0.092,0.085,0.078);let snow=vec3f(0.54,0.60,0.68);
 var landCol=mix(desert,mix(plain,forest,smoothstep(0.46,0.64,moist)),smoothstep(0.32,0.50,moist));
 landCol=mix(landCol,rock,smoothstep(0.055,0.135,elev));
 landCol=mix(landCol,snow,max(smoothstep(0.135,0.20,elev),smoothstep(0.76,0.90,lat+elev*0.35)));
 let landMask=smoothstep(-0.004,0.006,elev);
 var albedo=mix(oceanCol,landCol,landMask);
 let rough=mix(0.19+0.08*(1.0-depth),0.86+0.08*smoothstep(0.04,0.15,elev),landMask);
 let ndv=clamp(dot(n,v),0.0,1.0);let day=smoothstep(-0.18,0.28,dot(n,l));
 let haze=pow(1.0-ndv,3.0)*(0.12+0.88*day)*mix(0.35,1.0,grain);
 let rayleigh=mix(vec3f(0.12,0.32,0.66),vec3f(0.36,0.68,0.96),pow(1.0-ndv,1.6));
 albedo=mix(albedo,rayleigh*0.46,haze*0.58);
 let night=(1.0-smoothstep(-0.22,0.02,dot(n,l)))*landMask*(1.0-smoothstep(0.05,0.13,elev));
 let cityCluster=smoothstep(0.56,0.72,pFbm3(sp*12.0+vec3f(4.2,1.9,6.7)))*smoothstep(0.62,0.80,noise(sp*54.0));
 let extra=rayleigh*pow(1.0-ndv,3.8)*day*0.26*mix(0.35,1.0,grain)+vec3f(1.0,0.72,0.34)*night*cityCluster*0.85;
 return PlanetEval(max(vec3f(0.0005),albedo),n,rough,extra);
}
fn orbitalCloudEval(n:vec3f,v:vec3f,l:vec3f,phase:f32,grain:f32,base:vec3f)->vec4f{
 let sp=planetCoord(n,phase);
 let sw=pFbm3(sp*vec3f(3.2,3.2,5.8)+vec3f(3.1,7.4,1.8))-0.5;
 let q=sp+vec3f(sw*0.30,sw*0.14,-sw*0.24);
 let band=pFbm4(q*vec3f(4.2,4.2,9.2)+vec3f(6.2,1.9,4.7));
 let detail=pFbm3(sp*19.5+vec3f(2.4,8.1,5.3));
 let fine=noise(sp*42.0+vec3f(7.1,2.3,9.4));
 let dx=sp.x+0.16;let dz=sp.z+0.10;let vd=sqrt(dx*dx+dz*dz);
 let ang=atan2(dz,dx)+4.5*exp(-vd*7.5);
 let eyeMask=smoothstep(0.018,0.065,vd);
 let cyclone=(0.5+0.5*sin(ang*3.0+vd*38.0))*exp(-vd*7.0)*eyeMask*0.20;
 let density=band*0.58+detail*0.28+fine*0.14+cyclone;
 let ndv=abs(dot(n,v));
 let cov=smoothstep(0.545,0.78,density)*smoothstep(0.03,0.22,ndv);
 let alpha=clamp(cov*(0.48+0.52*mix(0.35,1.0,grain)),0.0,0.94);
 let twilight=exp(-pow((dot(n,l)+0.02)*6.0,2.0));
 let col=mix(base*(0.82+0.18*smoothstep(0.58,0.82,density)),base*vec3f(1.05,0.68,0.42),twilight*0.42);
 return vec4f(col,alpha);
}
fn atmosphereShellEval(n:vec3f,v:vec3f,l:vec3f,base:vec3f,emissive:f32,matOpacity:f32)->vec4f{
 let mu=abs(dot(n,v));let sunCos=dot(n,l);
 let edgeFade=smoothstep(0.0,0.17,mu);
 let limbPeak=exp(-pow(max(0.0,mu-0.18)/0.12,1.5))*edgeFade;
 let veil=pow(1.0-mu,3.8)*smoothstep(0.15,0.38,mu)*0.14;
 let dayMask=smoothstep(-0.24,0.28,sunCos);
 let twilight=exp(-pow((sunCos+0.03)*5.2,2.0));
 var col=mix(base,vec3f(0.46,0.82,1.0),smoothstep(0.06,0.24,mu));
 col=mix(col,vec3f(0.96,0.48,0.24),twilight*0.44);
 let alpha=clamp((limbPeak+veil)*(0.06+0.86*dayMask)*matOpacity,0.0,0.92);
 let rad=col*(0.35+1.35*limbPeak)*(0.08+0.92*dayMask)*max(0.35,emissive);
 return vec4f(rad,alpha);
}
// Thin directional cirrus deck, evaluated on rays, not a screen-space image.
fn cirrusHash(x:vec2f)->f32{
 var p3=fract(vec3f(x.x,x.y,x.x)*0.1031);p3+=vec3f(dot(p3,p3.yzx+vec3f(33.33)));return fract((p3.x+p3.y)*p3.z);
}
fn cirrusNoise(q:vec2f)->f32{
 let i=floor(q);let f=fract(q);let u=f*f*(3.0-2.0*f);
 return mix(mix(cirrusHash(i),cirrusHash(i+vec2f(1,0)),u.x),mix(cirrusHash(i+vec2f(0,1)),cirrusHash(i+vec2f(1,1)),u.x),u.y);
}
fn cirrusOpacity(d:vec3f)->f32{
 let coverage=p.skyTop.w;let scale=p.skyHorizon.w;let elevation=p.eye.w;
 if(coverage<=0.0||d.y<=0.0){return 0.0;}
 let denom=max(0.20,d.y+0.12);let xyz=d.xz*(elevation*scale/denom);
 let az=bitcast<f32>(p.lightHeader.w);let axis=vec2f(cos(az),sin(az));let side=vec2f(-axis.y,axis.x);
 var q=vec2f(dot(xyz,axis),dot(xyz,side))*vec2f(0.45,2.65)+vec2f(bitcast<f32>(p.lightHeader.y),bitcast<f32>(p.lightHeader.z));
 let warp=vec2f(cirrusNoise(q*0.63+vec2f(4.7,1.3)),cirrusNoise(q*0.63+vec2f(-3.1,7.2)))-vec2f(0.5);
 q+=warp*vec2f(0.80,1.45);
 let fp=2.0*p.up.w/f32(p.settings.y)*elevation*scale*2.65/(denom*denom);
 let n=0.52*cirrusNoise(q)+0.26*mix(0.5,cirrusNoise(q*2.03+vec2f(3.1,-1.7)),band(2.03,fp))+0.15*mix(0.5,cirrusNoise(q*4.07+vec2f(-5.3,1.4)),band(4.07,fp))+0.07*mix(0.5,cirrusNoise(q*8.15+vec2f(6.7,9.1)),band(8.15,fp));
 let streak=mix(0.5,cirrusNoise(q*vec2f(0.48,2.15)+warp*1.1),band(2.15,fp));
 let threshold=mix(0.81,0.30,coverage);
 let mask=smoothstep(threshold-0.085,threshold+0.105,n);
 return clamp(mask*(0.62+0.38*smoothstep(0.32,0.65,streak))*0.84*smoothstep(0.005,0.09,d.y)*smoothstep(0.0,0.15,coverage),0.0,1.0);
}
fn stormField(q0:vec2f,fp:f32)->f32{let warp=vec2f(cirrusNoise(q0*.67+vec2f(4.7,1.3)),cirrusNoise(q0*.67+vec2f(-3.1,7.2)))-vec2f(.5);let q=q0+warp*1.1;return .48*cirrusNoise(q)+.29*mix(.5,cirrusNoise(q*2.03+vec2f(2.7,-1.7)),band(2.03,fp))+.16*mix(.5,cirrusNoise(q*4.07+vec2f(-5.3,1.4)),band(4.07,fp))+.07*mix(.5,cirrusNoise(q*8.15+vec2f(3.2,9.1)),band(8.15,fp));}
fn stormSky(d:vec3f,sunDir:vec3f,sunColor:vec3f,top:vec3f,horizon:vec3f,cloudA:vec4f,cloudB:vec4f,angular:f32)->vec3f{let y=max(d.y,0.);let a=max(dot(d,sunDir),0.);var sky=mix(horizon*.30,mix(horizon,top,pow(y,.45)),smoothstep(-.2,0.,d.y));let opening=pow(a,14.)*exp(-3.5*y)*clamp(cloudB.w,0.,1.);let warm=mix(horizon,vec3f(.39,.30,.21),.8);sky=mix(sky,warm,opening*.85);if(d.y<=0.||cloudA.x<=0.){return sky;}let denom=max(.14,y+.09);let elev=abs(cloudA.z);let scale=elev*cloudA.y*1.7;let axis=vec2f(cos(cloudB.z),sin(cloudB.z));let side=vec2f(-axis.y,axis.x);let q=vec2f(dot(d.xz,axis),dot(d.xz,side))*scale/denom*vec2f(.82,1.24)+cloudB.xy;let fp=angular*scale*1.24/(denom*denom);var litDir=vec2f(dot(sunDir.xz,axis),dot(sunDir.xz,side));litDir*=inverseSqrt(max(dot(litDir,litDir),.05));let q2=q*.57+vec2f(6.7,-3.3);let f2=stormField(q2,fp*.57);let f1=stormField(q,fp);let threshold=mix(.76,.30,cloudA.x)+.20*opening;let mask2=smoothstep(threshold-.12,threshold+.10,f2)*smoothstep(0.,.16,cloudA.x);let mask1=smoothstep(threshold-.065,threshold+.11,f1)*smoothstep(0.,.16,cloudA.x);let shade2=clamp(.5+(cirrusNoise(q2+litDir*.42)-cirrusNoise(q2))*.95,0.,1.);let shade1=clamp(.5+(cirrusNoise(q+litDir*.45)-cirrusNoise(q))*1.45,0.,1.);let p2=clamp((f2-threshold+.08)/.32,0.,1.);let p1=clamp((f1-threshold+.08)/.32,0.,1.);let dark=mix(vec3f(.024,.033,.044),top*.25,.45);let light=mix(vec3f(.125,.151,.184),horizon*.30,.32);var c2=mix(dark,light,clamp(.68-.55*p2+.40*shade2,0.,1.));var c1=mix(dark,light,clamp(.60-.65*p1+.58*shade1,0.,1.));c2=mix(c2,warm,opening*(1.-p2)*.40);c1=mix(c1,warm,opening*(1.-p1)*.52);let fade=smoothstep(.008,.10,y);let clouded=mix(mix(sky,c2,mask2*.76*fade),c1,mask1*.96*fade);let haze=cloudA.w*exp(-7.*y);return mix(clouded,horizon*.72,haze*.42);}
fn sky(d: vec3f,primary:bool) -> vec3f {
  // Explicit vacuum: no atmospheric halo, terrestrial bounce or duplicate
  // sun via secondary sky rays (the direct BRDF already samples the disk).
  if(p.pointLights[4].color.w>0.0){
    let radiance=vec3f(p.pointLights[5].color.w,p.pointLights[6].color.w,p.pointLights[7].color.w);
    if(!primary){return radiance*p.misc.x;}
    let tangent=p.pointLights[3].color.w;
    let disk=tangent>0.0 && dot(d,p.sun.xyz)>=inverseSqrt(1.0+tangent*tangent);
    return radiance+select(vec3f(0.0),p.sunColor.xyz*p.sun.w,disk);
  }
  let t=pow(clamp(d.y,0.0,1.0),0.45);
  let upper=mix(p.skyHorizon.xyz,p.skyTop.xyz,t);
  let lower=p.skyHorizon.xyz*0.30;
  let a=max(0.0,dot(d,p.sun.xyz));let halo=pow(a,18.0)*0.25;
  if(p.eye.w<0.0){let stormA=vec4f(p.skyTop.w,p.skyHorizon.w,p.eye.w,p.right.w);let stormB=vec4f(bitcast<f32>(p.lightHeader.y),bitcast<f32>(p.lightHeader.z),bitcast<f32>(p.lightHeader.w),p.sunColor.w);return stormSky(d,p.sun.xyz,p.sunColor.xyz,p.skyTop.xyz,p.skyHorizon.xyz,stormA,stormB,2.*p.up.w/f32(p.settings.y))*select(max(.08,p.misc.x),1.,primary);}
  if(p.eye.w<=0.0){return (mix(lower,upper,smoothstep(-0.2,0.0,d.y))+p.sunColor.xyz*halo)*max(0.08,p.misc.x);}
  let intensity=clamp(p.sun.w*0.45,0.0,8.0);let strength=select(max(0.08,p.misc.x),1.0,primary);
  let opacity=cirrusOpacity(d);let haze=p.right.w*exp(-6.0*max(0.0,d.y))*smoothstep(-0.1,0.0,d.y);
  let hazeTint=mix(vec3f(0.63,0.72,0.82),vec3f(0.93,0.83,0.65),pow(a,14.0)*0.58);
  let cloudTint=mix(vec3f(0.64,0.73,0.86),vec3f(0.96,0.94,0.89),0.43+0.57*pow(a,16.0));
  var radiance=mix(mix(lower,upper,smoothstep(-0.2,0.0,d.y)),hazeTint,haze);
  radiance=mix(radiance,cloudTint,opacity)*strength;
  var glow=(0.16*pow(a,20.0)+0.48*pow(a,150.0)+0.90*pow(a,1000.0))*p.sunColor.w;
  if(primary){glow+=smoothstep(0.999982,0.999993,a)*5.5*p.sunColor.w*(1.0-opacity*0.75);}
  return radiance+p.sunColor.xyz*glow*intensity*strength;
}
// Dot products of normalized f32 vectors can round above 1 by one ULP.
// Schlick's cosine domain is [0,1]; negative-base pow is undefined in WGSL.
fn fresnel(vh:f32,f0:vec3f)->vec3f{if(vh>1.0&&vh<=1.00001){return f0;}return f0+(1.0-f0)*pow(1.0-vh,5.0);}
fn ggxD(nh:f32,a:f32)->f32{
 let a2=a*a;let d=nh*nh*(a2-1.0)+1.0;return a2/(PI*d*d);
}
fn smith(nv:f32,a:f32)->f32{
 let a2=a*a;return 2.0*nv/max(1e-5,nv+sqrt(a2+(1.0-a2)*nv*nv));
}
fn brdf(n:vec3f,v:vec3f,l:vec3f,base:vec3f,metal:f32,a:f32)->vec3f{
 let nl=max(0.0,dot(n,l));let nv=max(0.0,dot(n,v));
 if(nl<=0.0||nv<=0.0){return vec3f(0);}
 let h=normalize(v+l);let nh=max(0.0,dot(n,h));let vh=max(0.0,dot(v,h));
 let f=fresnel(vh,mix(vec3f(0.04),base,metal));
 let spec=f*ggxD(nh,a)*smith(nv,a)*smith(nl,a)/max(0.0001,4.0*nv*nl);
 return base*(1.0-metal)*(1.0-f)/PI+spec;
}
// Local brush direction is the gradient of an interpolated scalar phase.
// This affects the *distribution* of microfacet slopes, not a periodic color stripe.
// Surface frame uses the geometric surface gradient projected to shading normal.
// ax is across the grooves (larger slope width), ay along them.
struct BrushFrame { tx:vec3f, ty:vec3f, widths:vec2f, enabled:bool }
fn brushFrame(tr:Tri,n:vec3f,a:f32,grain:f32,kind:u32)->BrushFrame{
 let off=BrushFrame(vec3f(0),vec3f(0),vec2f(a),false);
 if(kind!=38u||grain<=0.0){return off;}
 let av=cross(tr.e1.xyz,tr.e2.xyz);
 let g=((tr.n1.w-tr.n0.w)*cross(tr.e2.xyz,av)+(tr.n2.w-tr.n0.w)*cross(av,tr.e1.xyz))/max(dot(av,av),1e-14);
 let projected=g-n*dot(g,n);let projectedLength=length(projected);
 if(projectedLength<1e-7){return off;}
 let tx=projected/projectedLength;let ty=cross(n,tx);
 // Width product preserved before safety clamps; zero grain dispatches to
 // the legacy isotropic BSDF, including its RNG dimensions and arithmetic.
 let aspect=sqrt(1.0-min(.86,grain*2.7));
 let widths=clamp(vec2f(a/aspect,a*aspect),vec2f(.0121),vec2f(1.0));
 return BrushFrame(tx,ty,widths,true);
}
fn brushD(n:vec3f,h:vec3f,b:BrushFrame)->f32{
 let local=vec3f(dot(h,b.tx)/b.widths.x,dot(h,b.ty)/b.widths.y,dot(h,n));
 let denom=dot(local,local);
 return 1.0/max(PI*b.widths.x*b.widths.y*denom*denom,1e-14);
}
fn brushSmith(n:vec3f,v:vec3f,b:BrushFrame)->f32{
 let nv=max(0.0,dot(n,v));
 let tangent=vec2f(b.widths.x*dot(v,b.tx),b.widths.y*dot(v,b.ty));
 return 2.0*nv/max(1e-5,nv+sqrt(nv*nv+dot(tangent,tangent)));
}
// Evaluate the same anisotropic GGX distribution and Smith terms used by
// the anisotropic visible-normal sampler below, with Schlick conductor F0.
fn brushedMaterialBrdf(n:vec3f,v:vec3f,l:vec3f,base:vec3f,metal:f32,a:f32,kind:u32,b:BrushFrame)->vec3f{
 if(!b.enabled){return materialBrdf(n,v,l,base,metal,a,kind);}
 let nl=max(0.0,dot(n,l));let nv=max(0.0,dot(n,v));
 if(nl<=0.0||nv<=0.0){return vec3f(0);}
 let h=normalize(v+l);let f=fresnel(max(0.0,dot(v,h)),mix(vec3f(.04),base,metal));
 let spec=f*brushD(n,h,b)*brushSmith(n,v,b)*brushSmith(n,l,b)/max(.0001,4.0*nv*nl);
 return base*(1.0-metal)*(1.0-f)/PI+spec;
}
fn brushVisibleHalf(n:vec3f,v:vec3f,b:BrushFrame,u:vec2f)->vec3f{
 let ve=vec3f(dot(v,b.tx),dot(v,b.ty),dot(v,n));
 let vh=normalize(vec3f(b.widths*ve.xy,max(.00001,ve.z)));
 let lensq=dot(vh.xy,vh.xy);
 let t1=select(vec3f(1,0,0),vec3f(-vh.y,vh.x,0)*inverseSqrt(max(1e-8,lensq)),lensq>1e-8);
 let t2=cross(vh,t1);let r=sqrt(u.x);let phi=2.0*PI*u.y;
 let x=r*cos(phi);var y=r*sin(phi);
 y=mix(sqrt(max(0.0,1.0-x*x)),y,.5*(1.0+vh.z));
 let nh=x*t1+y*t2+sqrt(max(0.0,1.0-x*x-y*y))*vh;
 let ne=normalize(vec3f(b.widths*nh.xy,max(.00001,nh.z)));
 return normalize(b.tx*ne.x+b.ty*ne.y+n*ne.z);
}
fn materialBrdf(n:vec3f,v:vec3f,l:vec3f,base:vec3f,metal:f32,a:f32,kind:u32)->vec3f{
 if(kind!=18u){return brdf(n,v,l,base,metal,a);}
 // Ice IOR approximately 1.31 => normal-incidence Fresnel ~0.018.
 // Diffuse component stands in for internal scattering; there is no
 // transmission BSDF or caustic/volume simulation for glacial ice.
 let nl=max(0.0,dot(n,l));let nv=max(0.0,dot(n,v));
 if(nl<=0.0||nv<=0.0){return vec3f(0);}
 let h=normalize(v+l);let nh=max(0.0,dot(n,h));let vh=max(0.0,dot(v,h));
 let f=fresnel(vh,vec3f(.018));
 let spec=f*ggxD(nh,a)*smith(nv,a)*smith(nl,a)/max(.0001,4.0*nv*nl);
 return base*(1.0-f)/PI+spec;
}
fn leafTransmit(base:vec3f)->vec3f {
 // Thin chlorophyll layer transmits proportionally more yellow/green than blue.
 return min(base*vec3f(1.22,1.08,.58),vec3f(.9));
}
fn causticRandom(i:vec2f)->vec2f{return fract(sin(vec2f(dot(i,vec2f(127.1,311.7)),dot(i,vec2f(269.5,183.3))))*43758.5453);}
fn causticLine(q:vec2f,phase:f32)->f32{
 let cell=floor(q);var d1=1e9;var d2=1e9;
 for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){let g=cell+vec2f(f32(x),f32(y));let r=causticRandom(g);let pt=g+.5+.38*sin(6.283*r+vec2f(phase*.73,phase*.61));let d=dot(pt-q,pt-q);if(d<d1){d2=d1;d1=d;}else if(d<d2){d2=d;}}}
 return 1.-smoothstep(.027,.14,sqrt(d2)-sqrt(d1));
}
fn causticFocus(xz:vec2f,depth:f32,intensity:f32,phase:f32,scale:f32)->f32{
 let a=xz*scale;let q=a+vec2f(.39*sin(a.y*1.37+phase*.97)+.23*sin(a.x*.79-phase*.71)+.11*sin((a.x+a.y)*3.1+phase),.42*sin(a.x*1.03-phase*.84)+.20*sin(a.y*.75+phase*.63)+.12*sin((a.x-a.y)*2.7-phase));
 let l1=causticLine(q,phase);let l2=causticLine(vec2f(.61*q.x+.43*q.y+.46,.61*q.y-.43*q.x-.62),phase*.83+1.36);
 let m=.32+.68*smoothstep(-.62,.76,sin(.73*a.x+1.14*a.y+phase*.9)+.55*cos(a.x*1.35-a.y*.63-phase*.5));
 let ridges=l1*m+.31*l2*(1.-.45*m);
 return max(.25,1.+intensity*(ridges*2.35-.31)*exp(-max(0.,depth)*.33));
}
fn underwaterSun(q:vec3f,gn:vec3f,insideDir:vec3f,airDir:vec3f,source:u32,absorption:vec3f)->vec3f {
 // Connect a submerged receiver to the sun through the nearest water surface.
 // This is a one-interface, no-caustics approximation, not an opaque shadow.
 let exit=intersect(rayOffset(q,gn),insideDir,1e5,false,source);
 if(exit.index==MISS){return vec3f(0);}
 let t=tris[exit.index];
 let kind=u32(mats[u32(t.v.w)].props.w);if(kind!=13u&&kind!=43u){return vec3f(0);}
 let point=t.v.xyz+t.e1.xyz*exit.u+t.e2.xyz*exit.v;
 var normal=normalize(cross(t.e1.xyz,t.e2.xyz));
 if(dot(normal,airDir)<0.0){normal=-normal;}
 if(intersect(rayOffset(point,normal),airDir,1e5,true,exit.index).index!=MISS){return vec3f(0);}
 let transmit=1.0-(.0204+.9796*pow(1.0-clamp(dot(normal,airDir),0.0,1.0),5.0));
 var focus=1.0;
 if(waterCausticsEnabled()){focus=causticFocus(q.xz,exit.t,p.pointLights[5].color.w,p.pointLights[6].color.w,p.pointLights[7].color.w);}
 return exp(-absorption*exit.t)*transmit*focus;
}
// Finite point lights with inverse-square attenuation and a minimum 25cm
// distance. The visible lamp mesh remains authored separately. Primary hits
// evaluate every light; secondary hits sample one with power/distance PDF.
fn pointWeight(light:PointLight,q:vec3f)->f32{
 let d=light.positionPower.xyz-q;
 let brightness=dot(light.color.xyz,vec3f(.2126,.7152,.0722));
 return max(0.0,light.positionPower.w*brightness/max(dot(d,d),.0625));
}
// Point-light visibility is a finite segment, distinct from the q-based
// lighting direction/attenuation. Re-aim from the existing offset receiver
// to the actual light, excluding only a small floating-point endpoint margin.
// A visible opaque lamp mesh must not enclose the mathematical point emitter.
fn pointVisible(q:vec3f,side:vec3f,lightPos:vec3f,source:u32)->bool{
 let origin=rayOffset(q,side);let z=lightPos-origin;let len=length(z);
 let eps=max(0.000002,len*0.000002);
 if(len<=eps){return false;}
 return intersect(origin,z/len,len-eps,true,source).index==MISS;
}
fn pointDirect(light:PointLight,q:vec3f,n:vec3f,gn:vec3f,v:vec3f,base:vec3f,metal:f32,a:f32,kind:u32,source:u32,brush:BrushFrame)->vec3f{
 let delta=light.positionPower.xyz-q;
 let d2=dot(delta,delta);
 if(d2<1e-10||light.positionPower.w<=0.0){return vec3f(0);}
 let dist=sqrt(d2);let l=delta/dist;
 let ni=dot(n,l);let gi=dot(gn,l);
 let strength=light.color.xyz*(light.positionPower.w/max(d2,.0625));
 // Thin leaf transmission remains energy-partitioned.
 if(kind==12u&&ni<0.0&&gi<0.0){
  if(!pointVisible(q,-gn,light.positionPower.xyz,source)){return vec3f(0);}
  return leafTransmit(base)*.24*(-ni)/PI*strength;
 }
 if(ni<=0.0||gi<=0.0){return vec3f(0);}
 if(!pointVisible(q,gn,light.positionPower.xyz,source)){return vec3f(0);}
 if(kind==13u||kind==42u||kind==43u){return brdf(n,v,l,vec3f(.0204),1.0,a)*ni*strength;}
 let leafReflect=select(1.0,.76,kind==12u);
 return brushedMaterialBrdf(n,v,l,base,metal,a,kind,brush)*ni*strength*leafReflect;
}
fn pointLights(q:vec3f,n:vec3f,gn:vec3f,v:vec3f,base:vec3f,metal:f32,a:f32,kind:u32,source:u32,bounce:u32,s:ptr<function,u32>,brush:BrushFrame)->vec3f{
 let count=min(p.lightHeader.x,8u);
 var result=vec3f(0);
 if(bounce==0u||count<=2u){
  for(var i=0u;i<count;i+=1u){result+=pointDirect(p.pointLights[i],q,n,gn,v,base,metal,a,kind,source,brush);}
  return result;
 }
 var total=0.0;
 var weights:array<f32,8>;
 for(var i=0u;i<count;i+=1u){let w=pointWeight(p.pointLights[i],q);weights[i]=w;total+=w;}
 if(total<=1e-8){return vec3f(0);}
 let pick=rand(s)*total;
 var cumulative=0.0;
 var chosen=0u;
 for(var i=0u;i<count;i+=1u){
  if(weights[i]>0.0){chosen=i;}
  cumulative+=weights[i];
  if(weights[i]>0.0&&pick<cumulative){break;}
 }
 return pointDirect(p.pointLights[chosen],q,n,gn,v,base,metal,a,kind,source,brush)*(total/max(weights[chosen],1e-8));
}
fn trace(o0:vec3f,d0:vec3f,s:ptr<function,u32>,pixel:u32,first:bool)->vec3f{
 var o=o0; var d=d0; var radiance=vec3f(0);var throughput=vec3f(1);var source=MISS;
 let marker=p.pointLights[4].color.w;let mode=floor(abs(marker));
 let freeClear=freeClearCamera();
 let underwaterCamera=marker<=-2.0&&(!freeClear||mode<8.0||mode>=10.0);
 var clearWaterPath=underwaterCamera;
 var inWater=underwaterCamera;var absorption=vec3f(0);var scatter=vec3f(0);var inDrop=false;var dropAbsorption=vec3f(0);
 if(marker<=-4.0&&mode<8.0){
  // Only an actual on-interface free eye uses angular medium selection.
  // Never jump millimetres along a ray past a real displaced interface.
  let packed=u32(round(fract(abs(marker))*1048576.0));
  let nx=f32(packed&1023u)/1023.0*2.0-1.0;let nz=f32(packed>>10u)/1023.0*2.0-1.0;
  let normal=normalize(vec3f(nx,sqrt(max(0.0,1.0-nx*nx-nz*nz)),nz));
  inWater=dot(normal,d0)<0.0;
  if(freeClear){
   let eps=2.0*max(.000002,max(abs(o.x),max(abs(o.y),abs(o.z)))*.00000096);
   o+=normal*select(eps,-eps,inWater);
  }else{o+=d*.001+normal*select(.0001,-.0001,inWater);}
 }
 // Exactly one explicit pool is validated by the host. Read the actual
 // packed linear inverse-metre R43 coefficients; never infer from color.
 if(underwaterCamera){
  for(var mi=0u;mi<arrayLength(&mats);mi+=1u){
   let medium=mats[mi];if(u32(medium.props.w)==43u){absorption=medium.base.xyz;break;}
  }
 }

 // Closed thin spray can cross several dielectric boundaries on one camera
 // connection. Give those interfaces their own bounded budget; old scenes
 // (no kind42) retain exactly four interactions and the same RNG dimensions.
 var dropInterfaces=0u;
 var passCount=0u;var captureFirst=first;var captureGuide=first;var atmoAccum=vec3f(0);
 for(var step=0u;step<20u;step+=1u){
  let bounce=step-passCount;
  if(bounce>=4u+min(dropInterfaces,8u)){break;}
  let hit=intersect(o,d,1e5,false,source);
  if(hit.index==MISS){
   if(bounce==0u&&captureGuide){guides[pixel]=vec4f(0,0,0,-1);}
   if(bounce==0u&&captureFirst){aux[pixel]=vec4f(0);}
   // A missed ray while still inside clear water cannot see air sky.
   // Preserve the previous generic legacy-water behavior for old materials.
   if(!inWater||(!clearWaterPath&&!underwaterCamera)){radiance+=limitIndirect(throughput*sky(d,bounce==0u)+atmoAccum,bounce);}break;
  }
  if(inWater){
   let trn=exp(-absorption*hit.t);
   radiance+=limitIndirect(throughput*scatter*(1.0-trn),bounce);
   throughput*=trn;
  }
  if(inDrop){throughput*=exp(-dropAbsorption*hit.t);}
  let tr=tris[hit.index];let m=mats[u32(tr.v.w)];let kind=u32(m.props.w);
  let alphaFrac=fract(m.props.w);
  let matOpacity=select(1.0,clamp(1.0-alphaFrac/0.99,0.0,1.0),alphaFrac>0.0005);
  let q=tr.v.xyz+tr.e1.xyz*hit.u+tr.e2.xyz*hit.v;
  var gn=normalize(cross(tr.e1.xyz,tr.e2.xyz));let front=dot(gn,d)<0.0;if(!front){gn=-gn;}
  var n=normalize(tr.n0.xyz*(1.0-hit.u-hit.v)+tr.n1.xyz*hit.u+tr.n2.xyz*hit.v);
  if(dot(n,gn)<0.0){n=-n;}
  // Smoothly correct a shading normal almost tangent to its true face or
  // pointing away from the view. Avoid discontinuous normal flips.
  let mixGeom=1.0-smoothstep(0.05,0.32,min(dot(n,gn),dot(n,-d)));
  n=normalize(mix(n,gn,mixGeom));
  if(bounce==0u&&captureGuide){guides[pixel]=vec4f(n,hit.t);captureGuide=false;aux[pixel]=vec4f(0);}
  let phase=tr.n0.w*(1.0-hit.u-hit.v)+tr.n1.w*hit.u+tr.n2.w*hit.v;
  if((kind==40u||kind==41u)&&!front&&passCount<7u){o=rayOffset(q,-gn);source=hit.index;passCount+=1u;continue;}
  // Opt-in atmosphere shell: analytic noise-free Rayleigh/Mie transmission along the ray.
  if(kind==41u){
   let atmo=atmosphereShellEval(n,-d,p.sun.xyz,m.base.xyz,m.props.y,matOpacity);
   atmoAccum+=throughput*atmo.xyz*atmo.w;
   throughput*=(1.0-atmo.w);
   if(passCount<7u&&max(throughput.x,max(throughput.y,throughput.z))>0.005){
    o=rayOffset(q,-gn);source=hit.index;passCount+=1u;continue;
   }
   radiance+=limitIndirect(atmoAccum,bounce);break;
  }
  // Opt-in orbital clouds or generic semi-transparent surface: unbiased stochastic passthrough.
  var cloudCol=vec3f(0.0);
  if(kind==40u){
   let cl=orbitalCloudEval(n,-d,p.sun.xyz,phase,m.props.z,m.base.xyz);
   let ca=cl.w*matOpacity;cloudCol=cl.xyz;
   if(passCount<7u&&(ca<0.005||(ca<0.995&&rand(s)>=ca))){
    o=rayOffset(q,-gn);source=hit.index;passCount+=1u;continue;
   }
  }else if(matOpacity<0.995&&passCount<7u&&rand(s)>=matOpacity){
   o=rayOffset(q,-gn);source=hit.index;passCount+=1u;continue;
  }
  if(bounce==0u&&(!underwaterCamera||!inWater)){
   let fog=1.0-exp(-max(0.0,p.fog.w)*hit.t*0.30);
   radiance+=throughput*p.fog.xyz*fog;throughput*=1.0-fog;
  }
  var surface:Surface;
  var planetExtra=vec3f(0.0);
  if(kind==20u||kind==21u){surface=shellSurface(m,q,n,gn,-d,tr,hit.u,hit.v);}
  else if(kind==22u||kind==23u){surface=wornPhaseSurface(m,q,n,gn,-d,tr,hit.u,hit.v);}
  else if(kind==24u||kind==25u){surface=weatheredMasonrySurface(m,q,n,gn,-d);}
  else if(kind==26u||kind==27u){surface=sedimentaryRockSurface(m,q,n,gn,-d);}
  else if(kind==28u){surface=mineralMicroSurface(m,q,n,gn,-d);}
  else if(kind==29u){surface=mineralVariedSurface(m,q,n,gn,-d);}
  else if(kind==44u){surface=weatheredCutStoneSurface(m,q,n,gn,-d);}
  else if(kind==30u){surface=glazedCeramicSurface(m,q,n,gn,-d);}
  else if(kind==33u){surface=speckledGlazeSurface(m,q,n,gn,-d);}
  else if(kind==35u){surface=tactileGlazeSurface(m,q,n,gn,-d);}
  else if(kind==31u||kind==36u){surface=wovenLinenSurface(m,q,n,gn,-d,tr,hit.u,hit.v);}
  else if(kind==32u||kind==34u){surface=planedWoodSurface(m,q,n,gn,-d);}
  else if(kind==37u){surface=machinedMetalSurface(m,q,n,gn,-d,tr,hit.u,hit.v);}
  else if(kind==38u){surface=Surface(baseAt(m,q),n,m.props.x);}
  else if(kind==39u){let pe=planetarySurface(m,n,gn,-d,p.sun.xyz,phase);surface=Surface(pe.base,pe.normal,pe.roughness);planetExtra=pe.extraEmissive;}
  else if(kind==40u){surface=Surface(cloudCol,n,0.92);}
  else if(kind==42u){surface=Surface(vec3f(1.0),n,m.props.x);}
  else{surface=organicSurface(m,q,n,gn,-d,phase);}
  let base=surface.base;n=surface.normal;
  if(bounce==0u&&captureFirst){aux[pixel]=vec4f(select(base,vec3f(.0204),kind==42u||kind==43u),0);captureFirst=false;}
  let metal=select(clamp(m.base.w,0.0,1.0),0.0,kind==18u||kind==39u||kind==40u);let a=pow(clamp(surface.roughness,0.11,1.0),2.0);
  let brush=brushFrame(tr,n,a,m.props.z,kind);
  radiance+=limitIndirect(throughput*(base*max(0.0,m.props.y)+planetExtra)+atmoAccum,bounce);
  atmoAccum=vec3f(0);
  let v=-d;
  // No-light scenes do not consume additional RNG dimensions or change
  // their previous direct lighting. Submerged point emitters are not modelled.
  if(p.lightHeader.x>0u&&!inWater&&!inDrop){
   radiance+=limitIndirect(throughput*pointLights(q,n,gn,v,base,metal,a,kind,hit.index,bounce,s,brush),bounce);
  }
  let sunU=lowPair(pixel,p.settings.z,1u+bounce*2u);
  let diskPad=p.pointLights[3].color.w;let diskRadius=select(0.013,max(0.0,diskPad),diskPad!=0.0);let r=sqrt(sunU.x)*diskRadius;let phi=2.0*PI*sunU.y;
  let l=normalize(basis(p.sun.xyz)*vec3f(cos(phi)*r,sin(phi)*r,1));
  if(kind==13u||kind==42u||kind==43u){
   if(kind==43u){clearWaterPath=true;}
   if(kind==42u){dropInterfaces+=1u;}
   let nl=max(0.0,dot(n,l));
   if(nl>0.0&&dot(gn,l)>0.0&&p.sun.w>0.0&&intersect(rayOffset(q,gn),l,1e5,true,hit.index).index==MISS){
    radiance+=limitIndirect(throughput*brdf(n,v,l,vec3f(.0204),1.0,a)*nl*p.sunColor.xyz*p.sun.w,bounce);
   }
   let eta=select(1.333,1.0/1.333,front);
   // Thin sheet face normals are authoritative near tangent incidence:
   // interpolated normals can introduce false TIR across an almost-parallel
   // entry/exit shell. Ordinary water retains its original normals.
   var opticalN=n;
   if(kind==42u&&dot(n,gn)<.95){opticalN=gn;}
   var reflected=reflect(d,opticalN);
   var transmitted=refract(d,opticalN,eta);
   if(kind==43u){
    // Zero from Snell is genuine TIR; fallback iff a nonzero transmitted
    // vector or the reflected vector crosses the wrong geometric side.
    if((length(transmitted)>.1&&dot(transmitted,gn)>=0.0)||dot(reflected,gn)<=0.0){opticalN=gn;transmitted=refract(d,gn,eta);reflected=reflect(d,gn);}
   }else if(dot(transmitted,gn)>=0.0){transmitted=refract(d,gn,eta);if(kind!=13u){opticalN=gn;reflected=reflect(d,gn);}}
   let totalReflection=length(transmitted)<.1;
   let ci=clamp(dot(v,opticalN),0.0,1.0);
   let ct=sqrt(max(0.0,1.0-eta*eta*(1.0-ci*ci)));
   let rs=(eta*ci-ct)/max(1e-8,eta*ci+ct);let rp=(ci-eta*ct)/max(1e-8,ci+eta*ct);
   let exactF=clamp(.5*(rs*rs+rp*rp),0.0,1.0);
   let legacyF=0.0204+0.9796*pow(1.0-ci,5.0);
   let f=select(select(exactF,legacyF,kind==13u),1.0,totalReflection);
   // Allocate more samples to visible reflections at low Fresnel weights,
   // compensate exactly by the selection PDF; no extra reflection energy.
   let floor=select(.30,.16,kind==42u);let reflectProbability=select(clamp(max(floor,f),floor,.98),1.0,totalReflection);
   if(totalReflection||rand(s)<reflectProbability){
    throughput*=f/max(.001,reflectProbability);
    d=select(reflect(d,gn),reflected,dot(reflected,gn)>0.0);
    o=rayOffset(q,gn);
   }else{
    throughput*=(1.0-f)/max(.001,1.0-reflectProbability);
    d=normalize(transmitted);o=rayOffset(q,-gn);
    if(kind==42u){
     inDrop=front;if(inDrop){dropAbsorption=m.base.xyz;}
    }else{
     inWater=front;
     if(inWater){
      if(kind==43u){absorption=m.base.xyz;scatter=vec3f(0);}
      else{absorption=mix(vec3f(.22),(1.0-sqrt(base))*1.1,.90);scatter=sqrt(base)*.10;}
     }
    }
   }
   source=hit.index;continue;
  }
  let nl=max(0.0,dot(n,l));
  if(kind==12u&&dot(gn,l)<0.0&&dot(n,l)<0.0&&p.sun.w>0.0){
   if(intersect(rayOffset(q,-gn),l,1e5,true,hit.index).index==MISS){
    radiance+=limitIndirect(throughput*leafTransmit(base)*0.24*(-dot(n,l))/PI*p.sunColor.xyz*p.sun.w,bounce);
   }
  }
  if(inWater&&l.y>0.0&&p.sun.w>0.0){
   let insideDir=-refract(-l,vec3f(0,1,0),1.0/1.333);
   let insideNL=max(0.0,dot(n,insideDir));
   if(insideNL>0.0&&dot(gn,insideDir)>0.0){
    let visibility=underwaterSun(q,gn,insideDir,l,hit.index,absorption);
    radiance+=limitIndirect(throughput*brushedMaterialBrdf(n,v,insideDir,base,metal,a,kind,brush)*insideNL*p.sunColor.xyz*p.sun.w*visibility,bounce);
   }
  }else if(nl>0.0 && dot(gn,l)>0.0 && p.sun.w>0.0){
   if(intersect(rayOffset(q,gn),l,1e5,true,hit.index).index==MISS){
    let leafReflect=select(1.0,.76,kind==12u);
    radiance+=limitIndirect(throughput*brushedMaterialBrdf(n,v,l,base,metal,a,kind,brush)*nl*p.sunColor.xyz*p.sun.w*leafReflect,bounce);
   }
  }
  if(kind==12u&&rand(s)<.24){
   // Energy-partitioned thin diffuse transmission, not volumetric SSS.
   d=cosineDir(-n,vec2f(rand(s),rand(s)));
   if(dot(gn,d)>=0.0){d=cosineDir(-gn,vec2f(rand(s),rand(s)));}
   throughput*=leafTransmit(base);o=rayOffset(q,-gn);source=hit.index;continue;
  }
  let specChance=clamp(0.18+0.68*metal,0.12,0.9);
  // Independent path dimensions avoid coupling every bounce to one R2
  // pair; VNDF reduces variance without correlated path integrals.
  let bsdfU=vec2f(rand(s),rand(s));
  var next=cosineDir(n,bsdfU);
  if(rand(s)<specChance){
   if(brush.enabled){next=reflect(d,brushVisibleHalf(n,v,brush,bsdfU));}
   else{next=reflect(d,ggxVisibleHalf(n,v,a,bsdfU));}
  }
  let ldot=max(0.0,dot(n,next));
  if(ldot<=0.0||dot(gn,next)<=0.0){break;}
  let h=normalize(v+next);
  let nh=max(0.0,dot(n,h));
  let nv=max(0.0001,dot(n,v));
  var pdf=(1.0-specChance)*ldot/PI+specChance*ggxD(nh,a)*smith(nv,a)/(4.0*nv);
  if(brush.enabled){pdf=(1.0-specChance)*ldot/PI+specChance*brushD(n,h,brush)*brushSmith(n,v,brush)/(4.0*nv);}
  throughput*=brushedMaterialBrdf(n,v,next,base,metal,a,kind,brush)*ldot/max(pdf,0.0001);
  if(bounce>=2u){let survive=clamp(max(throughput.x,max(throughput.y,throughput.z)),0.15,0.93);if(rand(s)>survive){break;}throughput/=survive;}
  let peak=max(throughput.x,max(throughput.y,throughput.z));
  throughput*=min(1.0,3.0/max(peak,0.00001));
  o=rayOffset(q,gn);d=next;source=hit.index;
 }
 return clamp(radiance,vec3f(0),vec3f(18));
}
@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id:vec3u){
 if(id.x>=p.settings.x||id.y>=p.settings.y){return;}
 let pixel=id.y*p.settings.x+id.x;
 let count=p.settings.z;
 var s=(pixel+1u)*9781u+(count+1u)*6271u+0xa2c79b3du;
 var jitter=lowPair(pixel,count,0u);
 if(count==0u){jitter=vec2f(0.5);}
 let uv=(vec2f(id.xy)+jitter)/vec2f(p.settings.xy)*2.0-1.0;
 let dir=normalize(p.forward.xyz+p.right.xyz*uv.x*p.forward.w-p.up.xyz*uv.y*p.up.w);
 let c=trace(p.eye.xyz,dir,&s,pixel,count==0u);
 if(count==0u){accum[pixel]=vec4f(c,1);}else{accum[pixel]+=vec4f(c,1);}
 let luminance=dot(c,vec3f(0.2126,0.7152,0.0722));
 aux[pixel].w+=luminance*luminance;
}
`;

// Compatibility shader avoids dynamic private-array traversal and mixed
// vec3/u32 array stride loads, two driver-sensitive constructs on mobile.
// Identical geometry and BSDFs; traversal order is left-first instead of
// near-first. Escape links are validated/generated on the CPU.
const threadedTraversal = /* wgsl */`
fn loadNode(i:u32)->Node {
 let a=rawNodes[i*2u];let b=rawNodes[i*2u+1u];
 return Node(bitcast<vec3f>(a.xyz),a.w,bitcast<vec3f>(b.xyz),b.w);
}
fn loadTri(i:u32)->Tri {
 let t=i*6u;
 return Tri(rawTris[t],rawTris[t+1u],rawTris[t+2u],rawTris[t+3u],rawTris[t+4u],rawTris[t+5u]);
}
fn loadMaterial(i:u32)->Material {
 return Material(rawMats[i*2u],rawMats[i*2u+1u]);
}
fn slab(origin:f32,dir:f32,lower:f32,upper:f32,range:vec2f)->vec2f{
 if(abs(dir)<1e-10){
  if(origin<lower||origin>upper){return vec2f(1e30,-1e30);}
  return range;
 }
 let a=(lower-origin)/dir;let b=(upper-origin)/dir;
 return vec2f(max(range.x,min(a,b)),min(range.y,max(a,b)));
}
fn intersectsBox(o:vec3f,d:vec3f,node:Node,maxDist:f32)->bool{
 var r=slab(o.x,d.x,node.lo.x,node.hi.x,vec2f(0,maxDist));
 if(r.x>r.y){return false;}
 r=slab(o.y,d.y,node.lo.y,node.hi.y,r);
 if(r.x>r.y){return false;}
 r=slab(o.z,d.z,node.lo.z,node.hi.z,r);
 return r.x<=r.y;
}
fn intersect(o:vec3f,d:vec3f,maxDist:f32,shadow:bool,ignore:u32)->Hit{
 let minT=firstRayMinT(shadow,ignore);
 var hit=Hit(maxDist,0.0,0.0,MISS);
 var index=0u;
 // The validated escape graph visits any node at most once.
 for(var visit=0u;visit<p.settings.w;visit+=1u){
  if(index==MISS||index>=p.settings.w){break;}
  let node=loadNode(index);
  if(!intersectsBox(o,d,node,hit.t)){
   index=escapeLinks[index];continue;
  }
  if(node.count==0u){index=node.first;continue;}
  for(var j=0u;j<node.count;j+=1u){
   let ti=node.first+j;
   if(ti==ignore){continue;}
   let tr=loadTri(ti);
   let q=cross(d,tr.e2.xyz);let det=dot(tr.e1.xyz,q);
   if(abs(det)<1e-9){continue;}
   let di=1.0/det;let tvec=o-tr.v.xyz;
   let u=dot(tvec,q)*di;if(u<0.0||u>1.0){continue;}
   let r=cross(tvec,tr.e1.xyz);let v=dot(d,r)*di;
   if(v<0.0||u+v>1.0){continue;}
   let t=dot(tr.e2.xyz,r)*di;
   if(t>minT&&t<hit.t){if(shadow){let packed=loadMaterial(u32(tr.v.w)).props.w;let k=u32(packed);if(k==40u||k==41u||k==42u||fract(packed)>0.0005){continue;}}hit=Hit(t,u,v,ti);if(shadow){return hit;}}
  }
  index=escapeLinks[index];
 }
 return hit;
}
`;
const traversalStart=traceWGSL.indexOf('fn boxEntry(');
const traversalEnd=traceWGSL.indexOf('fn basis(',traversalStart);
export const traceCompatibilityWGSL=(traceWGSL.slice(0,traversalStart)+threadedTraversal+traceWGSL.slice(traversalEnd))
 .replace('var<storage,read> tris: array<Tri>;','var<storage,read> rawTris: array<vec4f>;')
 .replace('var<storage,read> nodes: array<Node>;','var<storage,read> rawNodes: array<vec4u>;')
 .replace('var<storage,read> mats: array<Material>;','var<storage,read> rawMats: array<vec4f>;')
 .replace('@group(0) @binding(6) var<storage,read_write> aux: array<vec4f>;','@group(0) @binding(6) var<storage,read_write> aux: array<vec4f>;\n@group(0) @binding(7) var<storage,read> escapeLinks: array<u32>;')
 .replace(/\btris\[([^\]]+)\]/g,'loadTri($1)')
 .replace(/\bmats\[([^\]]+)\]/g,'loadMaterial($1)')
 .replace('arrayLength(&mats)','(arrayLength(&rawMats)/2u)')
 .replace('var weights:array<f32,8>;','')
 .replace('weights[i]=w;total+=w;','total+=w;')
 .replace('if(weights[i]>0.0){chosen=i;}','let weight=pointWeight(p.pointLights[i],q);if(weight>0.0){chosen=i;}')
 .replace('cumulative+=weights[i];','cumulative+=weight;')
 .replace('if(weights[i]>0.0&&pick<cumulative)','if(weight>0.0&&pick<cumulative)')
 .replace('max(weights[chosen],1e-8)','max(pointWeight(p.pointLights[chosen],q),1e-8)')
 .replace('fn main(@builtin(global_invocation_id) id:vec3u){','fn main(@builtin(global_invocation_id) tileId:vec3u){\n let id=vec3u(tileId.xy+vec2u(p.misc.zw),tileId.z);')
 .replace('let c=trace(p.eye.xyz,dir,&s,pixel,count==0u);',`let c=trace(p.eye.xyz,dir,&s,pixel,count==0u);
 // First-sample guide probes occupy a compact tail of the same guide
 // buffer. Each selected pixel writes exactly one unique 16-byte slot.
 if(count==0u){
  let grid=min(p.settings.xy,vec2u(16u,9u));
  let cell=((id.xy*2u+vec2u(1u))*grid)/(2u*p.settings.xy);
  let samplePixel=((cell*2u+vec2u(1u))*p.settings.xy)/(2u*grid);
  if(all(id.xy==samplePixel)){
   let compactIndex=p.settings.x*p.settings.y+cell.y*grid.x+cell.x;
   guides[compactIndex]=guides[pixel];
  }
 }`);

// Balanced mobile traversal: one compact parent/mask word per node, no
// private dynamic stack. Direction-dependent first child is fixed per ray,
// so revisiting a parent cannot change order after the nearest hit improves.
const parentTraversal = /* wgsl */`
fn intersect(o:vec3f,d:vec3f,maxDist:f32,shadow:bool,ignore:u32)->Hit{
 let minT=firstRayMinT(shadow,ignore);
 var hit=Hit(maxDist,0.0,0.0,MISS);
 const PARENT_END:u32=0x1fffffu;
 let oct=select(0u,1u,d.x<0.0)|select(0u,2u,d.y<0.0)|select(0u,4u,d.z<0.0);
 var index=0u;var previous=PARENT_END;
 // Binary tree: every node enters once; each internal can be revisited
 // twice on ascent. No triangle is omitted because of approximate order.
 for(var visit=0u;visit<p.settings.w*2u;visit+=1u){
  if(index==PARENT_END||index>=p.settings.w){break;}
  let node=loadNode(index);
  let link=escapeLinks[index];let parent=link&PARENT_END;
  let entering=previous==parent;
  if(entering&&!intersectsBox(o,d,node,hit.t)){
   previous=index;index=parent;continue;
  }
  if(node.count==0u){
   let nearOffset=(link>>(21u+oct))&1u;
   let nearChild=node.first+nearOffset;
   if(entering){previous=index;index=nearChild;continue;}
   if(previous==nearChild){previous=index;index=node.first+(1u-nearOffset);continue;}
   previous=index;index=parent;continue;
  }
  // Leaf is entered once; returning from it climbs directly to its parent.
  if(entering){
   for(var j=0u;j<node.count;j+=1u){
    let ti=node.first+j;if(ti==ignore){continue;}
    let tr=loadTri(ti);
    let q=cross(d,tr.e2.xyz);let det=dot(tr.e1.xyz,q);
    if(abs(det)<1e-9){continue;}
    let di=1.0/det;let tvec=o-tr.v.xyz;
    let u=dot(tvec,q)*di;if(u<0.0||u>1.0){continue;}
    let r=cross(tvec,tr.e1.xyz);let v=dot(d,r)*di;
    if(v<0.0||u+v>1.0){continue;}
    let t=dot(tr.e2.xyz,r)*di;
    if(t>minT&&t<hit.t){if(shadow){let packed=loadMaterial(u32(tr.v.w)).props.w;let k=u32(packed);if(k==40u||k==41u||k==42u||fract(packed)>0.0005){continue;}}hit=Hit(t,u,v,ti);if(shadow){return hit;}}
   }
  }
  previous=index;index=parent;
 }
 return hit;
}
`;
const parentStart=traceCompatibilityWGSL.indexOf('fn intersect(');
const parentEnd=traceCompatibilityWGSL.indexOf('fn basis(',parentStart);
export const traceNearCompatibilityWGSL=traceCompatibilityWGSL.slice(0,parentStart)+parentTraversal+traceCompatibilityWGSL.slice(parentEnd);

// Four XZ-direction ropes retain near-first ordering without parent
// revisits. One u32 read per node: 21-bit escape plus first-child bit.
const directionalTraversal = /* wgsl */`
fn intersect(o:vec3f,d:vec3f,maxDist:f32,shadow:bool,ignore:u32)->Hit{
 let minT=firstRayMinT(shadow,ignore);
 var hit=Hit(maxDist,0.0,0.0,MISS);
 const END:u32=0x1fffffu;
 let direction=select(0u,1u,d.x<0.0)|select(0u,2u,d.z<0.0);
 var index=0u;
 for(var visit=0u;visit<p.settings.w;visit+=1u){
  if(index==END||index>=p.settings.w){break;}
  let node=loadNode(index);
  let link=escapeLinks[index*4u+direction];
  let escape=link&END;
  if(!intersectsBox(o,d,node,hit.t)){index=escape;continue;}
  if(node.count==0u){index=node.first+(link>>31u);continue;}
  for(var j=0u;j<node.count;j+=1u){
   let ti=node.first+j;if(ti==ignore){continue;}
   let tr=loadTri(ti);
   let q=cross(d,tr.e2.xyz);let det=dot(tr.e1.xyz,q);
   if(abs(det)<1e-9){continue;}
   let di=1.0/det;let tvec=o-tr.v.xyz;
   let u=dot(tvec,q)*di;if(u<0.0||u>1.0){continue;}
   let r=cross(tvec,tr.e1.xyz);let v=dot(d,r)*di;
   if(v<0.0||u+v>1.0){continue;}
   let t=dot(tr.e2.xyz,r)*di;
   if(t>minT&&t<hit.t){if(shadow){let packed=loadMaterial(u32(tr.v.w)).props.w;let k=u32(packed);if(k==40u||k==41u||k==42u||fract(packed)>0.0005){continue;}}hit=Hit(t,u,v,ti);if(shadow){return hit;}}
  }
  index=escape;
 }
 return hit;
}
`;
export const traceDirectionalCompatibilityWGSL=traceCompatibilityWGSL.slice(0,parentStart)+directionalTraversal+traceCompatibilityWGSL.slice(parentEnd);

export {presentWGSL} from './webgpu-post.js';
