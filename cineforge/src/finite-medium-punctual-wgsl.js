/** Secondary uniform and punctual direct lighting. No fog, no finite-area MIS.
 * Preserve stock shader exactly when inactive and guard each transformation. */
import {traceWGSL,traceCompatibilityWGSL,traceDirectionalCompatibilityWGSL,traceNearCompatibilityWGSL} from './webgpu-shaders.js';
const bases=[traceWGSL,traceCompatibilityWGSL,traceDirectionalCompatibilityWGSL,traceNearCompatibilityWGSL];
const helper=/* wgsl */`
struct ExtLocalLight {positionPower:vec4f,colorInner:vec4f,spotDirOuter:vec4f,}
struct ExtLighting {header:vec4u,reserved0:vec4f,reserved1:vec4f,lights:array<ExtLocalLight,16>,}
fn extSpotFactor(light:ExtLocalLight,surfaceToLight:vec3f)->f32{
 if(light.spotDirOuter.w < -1.5){return 1.0;}
 return smoothstep(light.spotDirOuter.w,light.colorInner.w,dot(-surfaceToLight,light.spotDirOuter.xyz));
}
fn extLocalWeight(light:ExtLocalLight,q:vec3f)->f32{
 let delta=light.positionPower.xyz-q;let d2=dot(delta,delta);
 if(d2<1e-10||light.positionPower.w<=0.0){return 0.0;}
 let l=delta*inverseSqrt(d2);let spot=extSpotFactor(light,l);
 return max(0.0,light.positionPower.w*dot(light.colorInner.xyz,vec3f(.2126,.7152,.0722))*spot/max(d2,.0625));
}
fn extLocalDirect(light:ExtLocalLight,q:vec3f,n:vec3f,gn:vec3f,v:vec3f,base:vec3f,metal:f32,a:f32,kind:u32,source:u32,brush:BrushFrame)->vec3f{
 let delta=light.positionPower.xyz-q;let d2=dot(delta,delta);
 if(d2<1e-10||light.positionPower.w<=0.0){return vec3f(0);}
 let l=delta*inverseSqrt(d2);let ni=dot(n,l);
 let profile=extSpotFactor(light,l);
 if(profile<=0.0||ni<=0.0||dot(gn,l)<=0.0){return vec3f(0);}
 // Finite segment from the actual offset point; no legacy 18mm omission.
 let origin=rayOffset(q,gn);let z=light.positionPower.xyz-origin;let len=length(z);
 let eps=max(0.000002,len*0.000002);
 if(len<=eps||intersect(origin,z/len,len-eps,true,source).index!=MISS){return vec3f(0);}
 let strength=light.colorInner.xyz*(light.positionPower.w*profile/max(d2,.0625));
 return brushedMaterialBrdf(n,v,l,base,metal,a,kind,brush)*ni*strength;
}
fn extPointLights(q:vec3f,n:vec3f,gn:vec3f,v:vec3f,base:vec3f,metal:f32,a:f32,kind:u32,source:u32,bounce:u32,s:ptr<function,u32>,brush:BrushFrame)->vec3f{
 let count=min(extLight.header.x,16u);var result=vec3f(0);
 if(bounce==0u||count<=2u){
  for(var i=0u;i<count;i+=1u){result+=extLocalDirect(extLight.lights[i],q,n,gn,v,base,metal,a,kind,source,brush);}
  return result;
 }
 var total=0.0;
 for(var i=0u;i<count;i+=1u){total+=extLocalWeight(extLight.lights[i],q);}
 if(total<=1e-8){return vec3f(0);}
 let pick=rand(s)*total;var cumulative=0.0;var chosen=0u;var weight=0.0;
 for(var i=0u;i<count;i+=1u){
  let w=extLocalWeight(extLight.lights[i],q);
  if(w>0.0){chosen=i;weight=w;}
  cumulative+=w;if(w>0.0&&pick<cumulative){break;}
 }
 if(weight<=0.0){return vec3f(0);}
 return extLocalDirect(extLight.lights[chosen],q,n,gn,v,base,metal,a,kind,source,brush)*(total/weight);
}
`;
const once=(s,a,b)=>{if(s.split(a).length!==2)throw Error('Extended lighting shader anchor missing/ambiguous: '+a.slice(0,80));return s.replace(a,b);};
export function extendedLightingTraceWGSL(input,active=true){
 if(!active)return input;
 if(!bases.includes(input))throw Error('Extended lighting requires ordinary legacy shader, not a combined experimental route');
 const slot=input.includes('@binding(7)')?8:7;
 let s=once(input,'fn sky(d: vec3f,primary:bool) -> vec3f {','@group(0) @binding('+slot+') var<uniform> extLight:ExtLighting;\n'+helper+'\nfn sky(d: vec3f,primary:bool) -> vec3f {');
 s=once(s,'if(p.lightHeader.x>0u&&!inWater&&!inDrop){\n   radiance+=limitIndirect(throughput*pointLights(q,n,gn,v,base,metal,a,kind,hit.index,bounce,s,brush),bounce);\n  }','if(extLight.header.x>0u&&!inWater&&!inDrop){\n   radiance+=limitIndirect(throughput*extPointLights(q,n,gn,v,base,metal,a,kind,hit.index,bounce,s,brush),bounce);\n  }');
 return s;
}
