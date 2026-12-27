/** C64 actual tested directional finite solar+local source transform.
 * No general shader argument; only the exact directional compatibility base.
 * Ordinary route never exposes the proof-only scatter marker (tail lane 126=0). */
import {solarFogTraceWGSL} from './finite-medium-solar-wgsl.js';
import {extendedLightingTraceWGSL} from './finite-medium-punctual-wgsl.js';
import {traceDirectionalCompatibilityWGSL as baseTrace} from './webgpu-shaders.js';
const check=(x,m)=>{if(!x)throw RangeError('Finite volume WGSL: '+m);};
const once=(s,a,b)=>{check(s.split(a).length===2,'shader anchor missing/ambiguous: '+a.slice(0,80));return s.replace(a,b);};
const localScatterWGSL=/* wgsl */`
fn fogLocalSource(light:ExtLocalLight,q:vec3f,d:vec3f)->vec3f{
 let delta=light.positionPower.xyz-q;let d2=dot(delta,delta);
 if(d2<1e-10||light.positionPower.w<=0.0){return vec3f(0);}
 let dist=sqrt(d2);let l=delta/dist;let spot=extSpotFactor(light,l);
 let eps=max(0.000002,dist*0.000002);
 if(spot<=0.0||dist<=eps){return vec3f(0);}
 // q is an actual point in free medium; no surface normal offset or 4cm omission.
 if(intersect(q,l,dist-eps,true,MISS).index!=MISS){return vec3f(0);}
 let tauLocal=fogTau(q,l,dist); // clip extinction to medium AND actual emitter
 let phase=fogHG(dot(d,l),p.volumeAlbedo.w);
 return light.colorInner.xyz*(light.positionPower.w*spot*phase*exp(-tauLocal)/max(d2,.0625));
}
fn fogLocalAt(q:vec3f,d:vec3f,u:f32)->vec3f{
 let count=min(extLight.header.x,16u);var weights:array<f32,16>;
 var total=0.0;var positive=0u;
 for(var i=0u;i<count;i+=1u){let w=extLocalWeight(extLight.lights[i],q);weights[i]=w;total+=w;if(w>0.0){positive+=1u;}}
 if(total<=0.0){return vec3f(0);}
 if(positive<=2u){
  var all=vec3f(0);
  for(var i=0u;i<count;i+=1u){if(weights[i]>0.0){all+=fogLocalSource(extLight.lights[i],q,d);}}
  return all;
 }
 // Mix 1/16 uniform support among *positive represented* weights only.
 let floorWeight=total/(15.0*f32(positive));var adjustedTotal=0.0;
 for(var i=0u;i<count;i+=1u){if(weights[i]>0.0){weights[i]+=floorWeight;adjustedTotal+=weights[i];}}
 let pick=min(.99999994,max(0.0,u))*adjustedTotal;
 var cumulative=0.0;var chosen=0u;var weight=0.0;
 for(var i=0u;i<count;i+=1u){let w=weights[i];if(w>0.0){chosen=i;weight=w;}cumulative+=w;if(w>0.0&&pick<cumulative){break;}}
 if(weight<=0.0){return vec3f(0);}
 let pdf=weight/adjustedTotal;
 return fogLocalSource(extLight.lights[chosen],q,d)/pdf;
}
fn fogLocalScatterOptical(o:vec3f,d:vec3f,ab:vec2f,pixel:u32,count:u32,totalTau:f32)->vec3f{
 if(ab.y<=ab.x||extLight.header.x==0u){return vec3f(0);}
 let mass=fogOneMinusExp(totalTau);if(mass<=0.0){return vec3f(0);}
 let steps=u32(p.volumeInfo.y);var sum=vec3f(0);
 for(var j=0u;j<32u;j+=1u){
  if(j>=steps){break;}
  // Exact C63 optical-depth stratified camera sample, independent light dimension.
  let rotation=unitHash((pixel+1u)*0x9e3779b9u+(62u+j)*0x85ebca6bu);
  let jitter=fract(rotation+f32(reverseBits(count)>>8u)*(1.0/16777216.0));
  let u=(f32(j)+jitter)/f32(steps);
  let t=fogOpticalInverse(o,d,ab,fogNegLog1m(u*mass));
  sum+=fogLocalAt(o+t*d,d,lowPair(pixel,count,96u+j).x);
 }
 return p.volumeAlbedo.xyz*(mass/f32(steps))*sum;
}
`;
const skyAnchor='fn sky(d: vec3f,primary:bool) -> vec3f {';
const traceAnchor='fn trace(o0:vec3f,d0:vec3f,s:ptr<function,u32>,pixel:u32,first:bool)->vec3f{';
const ordinaryLocal='if(p.lightHeader.x>0u&&!inWater&&!inDrop){\n   radiance+=limitIndirect(throughput*pointLights(q,n,gn,v,base,metal,a,kind,hit.index,bounce,s,brush),bounce);\n  }';
const extLocal='if(extLight.header.x>0u&&!inWater&&!inDrop){\n   radiance+=limitIndirect(throughput*extPointLights(q,n,gn,v,base,metal,a,kind,hit.index,bounce,s,brush),bounce);\n  }';
/** No generic shader argument. OFF exact current extended directional; active
 * composition with disjoint explicit anchors and unchanged solar functions. */
export function finiteVolumeTraceWGSL(){
 const ext=extendedLightingTraceWGSL(baseTrace,true),solar={trace:solarFogTraceWGSL(baseTrace)};
 // Derive exact ext helper/binding from current approved light transform.
 const start='@group(0) @binding(8) var<uniform> extLight:ExtLighting;\n';
 check(ext.split(start).length===2&&ext.split(skyAnchor).length===2,'exact directional ext slot');
 const helper=ext.slice(ext.indexOf(start),ext.indexOf(skyAnchor));
 check(helper.startsWith(start)&&helper.includes('fn extLocalDirect('),'exact current extended helper');
 let s=once(solar.trace,skyAnchor,helper+skyAnchor);
 s=once(s,ordinaryLocal,extLocal);
 // Source-leg extinction also applies to direct illumination of opaque surfaces.
 s=once(s,'let strength=light.colorInner.xyz*(light.positionPower.w*profile/max(d2,.0625));','let strength=light.colorInner.xyz*(light.positionPower.w*profile*exp(-fogTau(q,l,sqrt(d2)))/max(d2,.0625));');
 s=once(s,traceAnchor,localScatterWGSL+'\n'+traceAnchor);
 s=once(s,'primaryScatter=fogSingleScatterOptical(o,d,fogAB,pixel,p.settings.z,totalTau);','primaryScatter=fogSingleScatterOptical(o,d,fogAB,pixel,p.settings.z,totalTau)+fogLocalScatterOptical(o,d,fogAB,pixel,p.settings.z,totalTau);');
 return s;
}
