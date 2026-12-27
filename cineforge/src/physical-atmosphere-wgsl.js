import {traceWGSL,traceCompatibilityWGSL,traceDirectionalCompatibilityWGSL,traceNearCompatibilityWGSL} from './webgpu-shaders.js';

// One extra uniform; native R shader uses exactly this kernel, also shared by
// the independent numeric oracle. Old sources/params are not modified.
export const atmosphereFunctionsWGSL=`
struct Atmo { centerGround:vec4f, radiiHeights:vec4f, rayleigh:vec4f, mieScatter:vec4f, mieExtinct:vec4f, units:vec4f }
struct AtmoResult { T:vec3f, L:vec3f }
const ATMO_INF:f32=1e30;
const ATMO_PI:f32=3.141592653589793;
fn atmoSphere(o:vec3f,d:vec3f,r:f32)->vec2f{
 let rel=o-atmo.centerGround.xyz;let b=dot(rel,d);let perp=length(rel-d*b);
 let disc=(r-perp)*(r+perp);
 if(disc<0.0){return vec2f(ATMO_INF,-ATMO_INF);}
 let s=sqrt(max(0.0,disc));var lo=-b-s;var hi=-b+s;
 // Avoid cancellation of the small root near the spherical surface.
 let rr=length(rel);let c=(rr-r)*(rr+r);
 if(abs(lo)>abs(hi)&&abs(lo)>1e-5){hi=c/lo;}
 else if(abs(hi)>1e-5){lo=c/hi;}
 return vec2f(min(lo,hi),max(lo,hi));
}
fn atmoGround(o:vec3f,d:vec3f)->f32{
 let rel=o-atmo.centerGround.xyz;let h=length(rel)-atmo.centerGround.w;
 if(h< -max(6.0/atmo.units.x,atmo.centerGround.w*1e-6)||(h<=0.0&&dot(rel,d)<0.0)){return 0.0;}
 let rt=atmoSphere(o,d,atmo.centerGround.w);
 if(rt.y<=0.0||rt.x<=0.0||rt.x>=ATMO_INF){return ATMO_INF;}
 return rt.x;
}
fn atmoRange(o:vec3f,d:vec3f,limit:f32)->vec2f{
 let q=atmoSphere(o,d,atmo.radiiHeights.x);
 return vec2f(max(0.0,q.x),min(limit,min(q.y,atmoGround(o,d))));
}
// Split at closest approach, then concentrate quadrature cells near it.
// N is a total budget, not N per interval. This matters at the limb.
fn atmoGrid(o:vec3f,d:vec3f,ab:vec2f,N:u32)->vec3f{
 let c=clamp(-dot(o-atmo.centerGround.xyz,d),ab.x,ab.y);
 var nl=0u;var nr=0u;
 if(c-ab.x>1e-6){nl=select(N,(N+1u)/2u,ab.y-c>1e-6);}
 if(ab.y-c>1e-6){nr=N-nl;}
 return vec3f(c,f32(nl),f32(nr));
}
fn atmoCell(ab:vec2f,g:vec3f,i:u32)->vec2f{
 var x:f32;var y:f32;
 if(i<u32(g.y)){
  let u=1.0-f32(i)/g.y;let v=1.0-f32(i+1u)/g.y;
  x=g.x-(g.x-ab.x)*u*u;y=g.x-(g.x-ab.x)*v*v;
 }else{
  let u=f32(i-u32(g.y))/g.z;let v=f32(i+1u-u32(g.y))/g.z;
  x=g.x+(ab.y-g.x)*u*u;y=g.x+(ab.y-g.x)*v*v;
 }
 return vec2f((x+y)*.5,max(0.0,y-x));
}
fn atmoDensity(q:vec3f)->vec2f{
 let h=max(0.0,length(q-atmo.centerGround.xyz)-atmo.centerGround.w);
 return exp(-vec2f(h)/atmo.radiiHeights.yz);
}
fn atmoSunT(q:vec3f,l:vec3f)->vec3f{
 if(atmoGround(q,l)<ATMO_INF){return vec3f(0);}
 let ab=atmoRange(q,l,ATMO_INF);
 if(ab.y<=ab.x){return vec3f(1);}
 let grid=atmoGrid(q,l,ab,u32(atmo.mieScatter.w));var tau=vec2f(0);
 for(var i=0u;i<u32(grid.y+grid.z);i+=1u){
  let cell=atmoCell(ab,grid,i);tau+=atmoDensity(q+l*cell.x)*cell.y;
 }
 return exp(-atmo.rayleigh.xyz*tau.x-atmo.mieExtinct.xyz*tau.y);
}
fn atmoCellIntegral(ext:vec3f,ds:f32)->vec3f{
 let x=ext*ds;
 let t=(vec3f(1)-exp(-x))/max(vec3f(1e-7),x);
 return ds*select(t,vec3f(1)-.5*x+x*x/6.0,x<vec3f(.001));
}
fn atmoSegment(o:vec3f,d:vec3f,limit:f32,sunDir:vec3f,sunEnergy:vec3f)->AtmoResult{
 let ab=atmoRange(o,d,limit);var T=vec3f(1);var L=vec3f(0);
 if(ab.y<=ab.x){return AtmoResult(T,L);}
 let grid=atmoGrid(o,d,ab,u32(atmo.rayleigh.w));
 let mu=clamp(dot(d,sunDir),-1.0,1.0);let g=atmo.radiiHeights.w;
 let pr=3.0*(1.0+mu*mu)/(16.0*ATMO_PI);
 let pm=(1.0-g*g)/(4.0*ATMO_PI*pow(1.0+g*g-2.0*g*mu,1.5));
 for(var i=0u;i<u32(grid.y+grid.z);i+=1u){
  let cell=atmoCell(ab,grid,i);let q=o+d*cell.x;let rho=atmoDensity(q);
  let ext=atmo.rayleigh.xyz*rho.x+atmo.mieExtinct.xyz*rho.y;
  let scatter=atmo.rayleigh.xyz*rho.x*pr+atmo.mieScatter.xyz*rho.y*pm;
  let ts=atmoSunT(q,sunDir);let ds=cell.y;
  L+=T*scatter*sunEnergy*ts*atmoCellIntegral(ext,ds);T*=exp(-ext*ds);
 }
 return AtmoResult(T,L);
}
`;
const bases=[traceWGSL,traceCompatibilityWGSL,traceDirectionalCompatibilityWGSL,traceNearCompatibilityWGSL];
export function atmosphereTraceWGSL(input,active=true){
 if(!active)return input;
 if(!bases.includes(input))throw Error('Atmosphere requires exact ordinary legacy trace; no combined experimental shader');
 let source=input;const once=(from,to)=>{if(!source.includes(from)||source.indexOf(from)!==source.lastIndexOf(from))throw Error('Atmosphere shader anchor missing/ambiguous: '+from);source=source.replace(from,to);};
 const slot=source.includes('@binding(7)')?8:7;
 once('fn sky(d: vec3f,primary:bool) -> vec3f {',`@group(0) @binding(${slot}) var<uniform> atmo:Atmo;\n`+atmosphereFunctionsWGSL+'\nfn sky(d: vec3f,primary:bool) -> vec3f {');
 // Every real path segment, including misses, uses the actual origin. Solid
 // planet is an analytic opaque black boundary if before actual triangle.
 once('  let hit=intersect(o,d,1e5,false,source);\n  if(hit.index==MISS){',
 `  let hit=intersect(o,d,1e5,false,source);
  let ground=atmoGround(o,d);let distance=select(hit.t,ATMO_INF,hit.index==MISS);
  let medium=atmoSegment(o,d,distance,p.sun.xyz,p.sunColor.xyz*p.sun.w);
  radiance+=throughput*medium.L;throughput*=medium.T;
  if(hit.index==MISS||ground<distance){`);
 once('if(!inWater||(!clearWaterPath&&!underwaterCamera)){radiance+=limitIndirect(throughput*sky(d,bounce==0u)+atmoAccum,bounce);}break;','break;');
 // Physical route excludes cloud/legacy haze and point light/water. Only
 // solar surface direct remains; same transmittance and ground visibility.
 once('brushedMaterialBrdf(n,v,l,base,metal,a,kind,brush)*nl*p.sunColor.xyz*p.sun.w*leafReflect,bounce)',
      'brushedMaterialBrdf(n,v,l,base,metal,a,kind,brush)*nl*p.sunColor.xyz*p.sun.w*leafReflect*atmoSunT(q,l),bounce)');
 return source;
}
