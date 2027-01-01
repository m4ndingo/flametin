/** Isolated physically traced inspection preview experiment. Same existing
 * geometry, BVH, procedural surface/material and lighting functions as R;
 * only the first clear dielectric events are deterministically split.
 * No image/atlas/planar capture sampling and no authored scene changes.
 * This module does not replace the ordinary final renderer source. */
// Exact compatibility implementation of the same three-entry LIFO pending
// path stack. Keep the desktop default and the original shader path unchanged
// unless the caller explicitly requests named slots on a raw-storage route.
function useNamedPendingSlots(shader){
 const edit=(a,b)=>{const i=shader.indexOf(a);if(i<0||shader.indexOf(a,i+1)>=0)throw Error('named pending source anchor not unique');shader=shader.slice(0,i)+b+shader.slice(i+a.length);};
 edit('var pending:array<PhysicalPreviewPath,3>;var pendingCount=0u;','var pending0:PhysicalPreviewPath;var pending1:PhysicalPreviewPath;var pending2:PhysicalPreviewPath;var pendingCount=0u;');
 edit('pendingCount-=1u;let path=pending[pendingCount];',`pendingCount-=1u;var path:PhysicalPreviewPath;
   switch pendingCount {
    case 0u:{path=pending0;}
    case 1u:{path=pending1;}
    default:{path=pending2;}
   }`);
 const writes=[...shader.matchAll(/pending\[pendingCount\]=(PhysicalPreviewPath\([^;]+\));/g)];
 if(writes.length!==1)throw Error('named pending write anchor not unique');
 const saved=writes[0][1];
 edit(writes[0][0],`let savedPath=${saved};
    switch pendingCount {
     case 0u:{pending0=savedPath;}
     case 1u:{pending1=savedPath;}
     default:{pending2=savedPath;}
    }`);
 if(shader.includes('pending[')||shader.includes('array<PhysicalPreviewPath'))throw Error('dynamic pending path remains');
 return shader;
}
export function physicalInspectionPreviewWGSL(base,{splitLimit=2,namedSlots=false}={}){
 if(typeof base!=='string'||!Number.isInteger(splitLimit)||splitLimit<1||splitLimit>2)throw Error('preview split limit must be one or two');
 if(typeof namedSlots!=='boolean')throw Error('namedSlots must be boolean');
 if(namedSlots&&(splitLimit!==2||!base.includes('var<storage,read> rawTris: array<vec4f>;')||!base.includes('var<storage,read> escapeLinks: array<u32>;')))throw Error('namedSlots is validated for P2 compatibility traversal only');
 let shader=base;
 const corrected=shader.includes("var clearWaterPath=underwaterCamera;");
 const edit=(a,b)=>{const i=shader.indexOf(a);if(i<0||shader.indexOf(a,i+1)>=0)throw Error('physical preview source anchor not unique');shader=shader.slice(0,i)+b+shader.slice(i+a.length);};
 edit('fn trace(o0:vec3f,d0:vec3f,s:ptr<function,u32>,pixel:u32,first:bool)->vec3f{',`struct PhysicalPreviewPath {
 o:vec3f,d:vec3f,throughput:vec3f,source:u32,inWater:bool,absorption:vec3f,scatter:vec3f,inDrop:bool,dropAbsorption:vec3f,
 dropInterfaces:u32,passCount:u32,step:u32,splitDepth:u32,rng:u32,${corrected?"clearWaterPath:bool,":""}
};
fn trace(o0:vec3f,d0:vec3f,s:ptr<function,u32>,pixel:u32,first:bool)->vec3f{`);
 edit(' var passCount=0u;var captureFirst=first;var captureGuide=first;var atmoAccum=vec3f(0);\n for(var step=0u;step<20u;step+=1u){',` var passCount=0u;var captureFirst=first;var captureGuide=first;var atmoAccum=vec3f(0);
 // At most four complete paths across two actual dielectric interfaces.
 // All branches start from exact geometry and carry independent medium state.
 var pending:array<PhysicalPreviewPath,3>;var pendingCount=0u;var startStep=0u;var splitDepth=0u;
 for(var branch=0u;branch<${1<<splitLimit}u;branch+=1u){
  if(branch>0u){
   if(pendingCount==0u){break;}
   pendingCount-=1u;let path=pending[pendingCount];
   o=path.o;d=path.d;throughput=path.throughput;source=path.source;
   inWater=path.inWater;absorption=path.absorption;scatter=path.scatter;inDrop=path.inDrop;dropAbsorption=path.dropAbsorption;
   dropInterfaces=path.dropInterfaces;passCount=path.passCount;startStep=path.step;splitDepth=path.splitDepth;
   *s=path.rng;atmoAccum=vec3f(0);${corrected?"clearWaterPath=path.clearWaterPath;":""}
  }
  for(var step=startStep;step<20u;step+=1u){`);
 if(!corrected)edit('if(!underwaterCamera||!inWater){radiance+=limitIndirect(throughput*sky(d,bounce==0u)+atmoAccum,bounce);}', 'if(!inWater){radiance+=limitIndirect(throughput*sky(d,bounce==0u)+atmoAccum,bounce);}');
 if(!corrected)edit('   if(dot(transmitted,gn)>=0.0){transmitted=refract(d,gn,eta);if(kind!=13u){opticalN=gn;reflected=reflect(d,gn);}}',`   if(kind==43u){
    // True TIR has zero transmitted direction and is physically valid.
    // Fall back to the real geometric normal only for a wrong-side nonzero ray.
    if((length(transmitted)>.1&&dot(transmitted,gn)>=0.0)||dot(reflected,gn)<=0.0){
     opticalN=gn;transmitted=refract(d,gn,eta);reflected=reflect(d,gn);
    }
   }else if(dot(transmitted,gn)>=0.0){transmitted=refract(d,gn,eta);if(kind!=13u){opticalN=gn;reflected=reflect(d,gn);}}`);
 edit('   // Allocate more samples to visible reflections at low Fresnel weights,',`   // First two genuine clear dielectric interfaces use both energy-weighted
   // physical paths rather than a random choice in a one-sample preview.
   // Preserve the actual ray tracer for every receiver; no screen-space fallback.
   if(kind==43u&&!totalReflection&&f>0.0&&f<1.0&&splitDepth<${splitLimit}u&&bounce<${splitLimit}u&&pendingCount<3u){
    let alternate=normalize(select(reflect(d,gn),reflected,dot(reflected,gn)>0.0));
    let altSeed=(*s)^((splitDepth+1u)*0x9e3779b9u);
    pending[pendingCount]=PhysicalPreviewPath(rayOffset(q,gn),alternate,throughput*f,hit.index,inWater,absorption,scatter,inDrop,dropAbsorption,dropInterfaces,passCount,step+1u,splitDepth+1u,altSeed${corrected?",clearWaterPath":""});
    pendingCount+=1u;splitDepth+=1u;
    throughput*=1.0-f;d=normalize(transmitted);o=rayOffset(q,-gn);inWater=front;
    if(inWater){absorption=m.base.xyz;scatter=vec3f(0);}
    source=hit.index;continue;
   }
   // Allocate more samples to visible reflections at low Fresnel weights,`);
 edit('  o=rayOffset(q,gn);d=next;source=hit.index;\n }\n return clamp(radiance,vec3f(0),vec3f(18));','  o=rayOffset(q,gn);d=next;source=hit.index;\n  }\n }\n return clamp(radiance,vec3f(0),vec3f(18));');
 return namedSlots?useNamedPendingSlots(shader):shader;
}
