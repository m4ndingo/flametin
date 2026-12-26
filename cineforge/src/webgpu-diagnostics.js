/** Diagnostic kernel, separate from production shaders; same bindings and geometry.
 * One sample, first-hit shading properties, actual path work counters, additive
 * radiance partition. No reflection-path estimate disguised as a full AOV. */
import {traceWGSL,traceCompatibilityWGSL,traceDirectionalCompatibilityWGSL} from './webgpu-shaders.js';
export const DIAGNOSTIC_AUX_LAYERS=6;
function one(s,needle,value){
 const count=typeof needle==='string'?s.split(needle).length-1:[...s.matchAll(new RegExp(needle.source,needle.flags.includes('g')?needle.flags:needle.flags+'g'))].length;
 if(count!==1)throw Error('Diagnostic source anchor expected once, got '+count+': '+String(needle));
 return s.replace(needle,value);
}
const privateState=`
var<private> diagRayCount:u32;
var<private> diagTriangleTests:u32;
var<private> diagNodeTests:u32;
var<private> diagNormal:vec4f;
var<private> diagMaterial:vec2f;
var<private> diagDirect:vec3f;
var<private> diagIndirect:vec3f;
var<private> diagOther:vec3f;
var<private> diagSpecular:vec3f;
var<private> diagLastSpec:vec3f;
var<private> diagPointSpec:vec3f;
`;
const reset=`
 if(count!=0u){return;}
 diagRayCount=0u;diagTriangleTests=0u;diagNodeTests=0u;
 diagNormal=vec4f(0);diagMaterial=vec2f(0);
 diagDirect=vec3f(0);diagIndirect=vec3f(0);diagOther=vec3f(0);
 diagSpecular=vec3f(0);diagLastSpec=vec3f(0);diagPointSpec=vec3f(0);
`;
const finish=`
 let diagPixels=p.settings.x*p.settings.y;
 aux[pixel+diagPixels]=diagNormal;
 aux[pixel+diagPixels*2u]=vec4f(diagMaterial,f32(diagRayCount),f32(diagTriangleTests));
 aux[pixel+diagPixels*3u]=vec4f(diagDirect,f32(diagNodeTests));
 aux[pixel+diagPixels*4u]=vec4f(diagIndirect,0.0);
 aux[pixel+diagPixels*5u]=vec4f(diagOther,dot(diagSpecular,vec3f(0.2126,0.7152,0.0722)));
`;
export function instrumentDiagnosticTrace(production){
 let s=one(production,'const MISS: u32 = 0xffffffffu;',m=>m+privateState);
 // Count every actual intersection query, including light visibility.
 s=one(s,/fn intersect\([^)]*\)\s*->\s*Hit\s*\{/ ,m=>m+'\n diagRayCount+=1u;');
 // Count actual tested primitive, excluding the existing ignored-source guard.
 s=one(s,/let tr\s*=\s*(?:tris\[ti\]|loadTri\(ti\));/,m=>'diagTriangleTests+=1u;\n   '+m);
 // AABB tests, not unique nodes or an estimated time. Desktop may test a
 // child's box before descending; threaded paths have different work counts.
 if(s.includes('fn boxEntry('))s=one(s,/fn boxEntry\([^)]*\)\s*->\s*f32\s*\{/,m=>m+'\n diagNodeTests+=1u;');
 else s=one(s,/fn intersectsBox\([^)]*\)\s*->\s*bool\s*\{/,m=>m+'\n diagNodeTests+=1u;');
 // Primary direct specular AOV captures the exact GGX spec component of
 // each visible primary light; NOT all indirect reflections.
 s=one(s,/fn brdf\([^)]*\)\s*->\s*vec3f\s*\{/,m=>m+'\n diagLastSpec=vec3f(0);');
 s=one(s,/fn materialBrdf\([^)]*\)\s*->\s*vec3f\s*\{/,m=>m+'\n diagLastSpec=vec3f(0);');
 s=one(s,/fn brushedMaterialBrdf\([^)]*\)\s*->\s*vec3f\s*\{/,m=>m+'\n diagLastSpec=vec3f(0);');
 if((s.match(/let spec=[^;]+;/g)||[]).length!==3)throw Error('Diagnostic BRDF spec anchors changed');
 s=s.replace(/let spec=[^;]+;/g,m=>m+'\n diagLastSpec=spec;');
 s=one(s,'if(kind==13u||kind==42u||kind==43u){return brdf(n,v,l,vec3f(.0204),1.0,a)*ni*strength;}', 'if(kind==13u||kind==42u||kind==43u){let value=brdf(n,v,l,vec3f(.0204),1.0,a)*ni*strength;diagPointSpec+=value;return value;}');
 s=one(s,'return brushedMaterialBrdf(n,v,l,base,metal,a,kind,brush)*ni*strength*leafReflect;', 'let value=brushedMaterialBrdf(n,v,l,base,metal,a,kind,brush)*ni*strength*leafReflect;\n diagPointSpec+=diagLastSpec*ni*strength*leafReflect;return value;');
 // Instrument only the nine radiance terms of trace, retaining exact
 // evaluation order and original contribution addition to Lit.
 const a=s.indexOf('fn trace('),b=s.indexOf('@compute',a);
 if(a<0||b<a)throw Error('Diagnostic trace body missing');
 let body=s.slice(a,b),terms=0;
 body=body.replace(/radiance\+=([^;]+);/g,(_match,expr)=>{
  terms++;
  const other=expr.includes('sky(')||expr.includes('scatter*')||expr.includes('p.fog.xyz*fog')||expr.includes('m.props.y')||expr.includes('atmoAccum');
  const point=expr.includes('pointLights('),water=expr.includes('brdf(n,v,l,vec3f(.0204)');
  const sun=expr.includes('brushedMaterialBrdf(n,v,l,base,metal,a,kind,brush)*nl*')&&expr.includes('leafReflect');
  const direct=point||water||sun||expr.includes('leafTransmit(base)')||expr.includes('brushedMaterialBrdf(n,v,insideDir');
  if(other===direct)throw Error('Unclassified diagnostic radiance contribution: '+expr);
  const primary=other?'diagOther':'diagDirect';
  let capture='';
  if(point)capture='diagSpecular+=throughput*diagPointSpec;';
  else if(water)capture='diagSpecular+=diagPart;';
  else if(sun)capture='diagSpecular+=throughput*diagLastSpec*nl*p.sunColor.xyz*p.sun.w*leafReflect;';
  return `{${point?'diagPointSpec=vec3f(0);':''}let diagPart=${expr};radiance+=diagPart;if(bounce==0u){${primary}+=diagPart;${capture}}else{diagIndirect+=diagPart;}}`;
 });
 if(terms!==10)throw Error('Expected ten diagnostic path contributions, got '+terms);
 body=one(body,'let metal=select(clamp(m.base.w,0.0,1.0),0.0,kind==18u||kind==39u||kind==40u);let a=pow(clamp(surface.roughness,0.11,1.0),2.0);',m=>m+'\n if(bounce==0u&&first){diagNormal=vec4f(n,clamp(surface.roughness,0.11,1.0));diagMaterial=vec2f(metal,f32(kind));}');
 // Lit is final radiance clamped to 18 in production. Scale diagnostic
 // components by identical per-channel clamp, preserving their sum to
 // floating-point tolerance and preventing impossible additive HDR totals.
 body=one(body,'return clamp(radiance,vec3f(0),vec3f(18));',`let diagLit=clamp(radiance,vec3f(0),vec3f(18));
 let diagRatio=diagLit/max(radiance,vec3f(1e-20));
 diagDirect*=diagRatio;diagIndirect*=diagRatio;diagOther*=diagRatio;diagSpecular*=diagRatio;
 return diagLit;`);
 s=s.slice(0,a)+body+s.slice(b);
 // Count zero means centre primary ray and exact one-sample guides. Miss
 // retains zero normal/material; existing guide depth -1 distinguishes sky.
 s=one(s,'let count=p.settings.z;',m=>m+reset);
 s=one(s,'aux[pixel].w+=luminance*luminance;',m=>m+finish);
 return s;
}
export const diagnosticTraceWGSL=instrumentDiagnosticTrace(traceWGSL);
export const diagnosticCompatibilityWGSL=instrumentDiagnosticTrace(traceCompatibilityWGSL);
export const diagnosticDirectionalWGSL=instrumentDiagnosticTrace(traceDirectionalCompatibilityWGSL);
