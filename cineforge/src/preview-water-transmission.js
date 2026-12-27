/** Explicit camera-ray diagnostic, not air-water optics. Preserve actual
 * packed geometry, displacement, per-segment Beer absorption and all real
 * scene lighting after the first non-dielectric receiver. Only primary camera
 * water/drop interfaces are treated as index matched: eta=1 and Fresnel=0.
 * Thus true shape/occlusion can be inspected without the distinct mirror image
 * or grazing TIR. Never use as a final cinematic frame or physical fallback. */
export function straightWaterInspectionWGSL(base){
 if(typeof base!=='string'||!base.includes('var clearWaterPath=underwaterCamera;')||base.includes('var directInspection=true;'))throw Error('Unsupported explicit diagnostic trace source');
 const edit=(a,b)=>{if(base.split(a).length!==2)throw Error('Diagnostic source anchor not unique: '+a.slice(0,40));base=base.replace(a,b);};
 // A real short spray chord can be thinner than the ordinary secondary-ray
 // 10 µm threshold. Only subsequent straight camera intersections use 0.1 µm;
 // first geometry probes, lighting and every ordinary reflection are unchanged.
 edit('fn firstRayMinT(shadow:bool,ignore:u32)->f32{','var<private> diagnosticDirectPath:bool=false;\nfn firstRayMinT(shadow:bool,ignore:u32)->f32{\n if(diagnosticDirectPath&&!shadow&&ignore!=MISS){return .0000001;}');
 edit(' var passCount=0u;var captureFirst=first;var captureGuide=first;var atmoAccum=vec3f(0);', ' var passCount=0u;var captureFirst=first;var captureGuide=first;var atmoAccum=vec3f(0);\n var directInspection=true;diagnosticDirectPath=true;');
 edit('  let phase=tr.n0.w*(1.0-hit.u-hit.v)+tr.n1.w*hit.u+tr.n2.w*hit.v;',`  let phase=tr.n0.w*(1.0-hit.u-hit.v)+tr.n1.w*hit.u+tr.n2.w*hit.v;
  // Index-matched camera-only transmission. The actual first geometric
  // depth guide above remains unchanged; no fake sphere or image-space layer.
  // The straight path still accumulates true distance-based absorption;
  // each boundary updates its actual medium state before the next segment.
  if(directInspection&&(kind==43u||kind==42u)){
   if(kind==43u){clearWaterPath=true;inWater=front;if(inWater){absorption=m.base.xyz;scatter=vec3f(0);}}
   else{dropInterfaces+=1u;inDrop=front;if(inDrop){dropAbsorption=m.base.xyz;}}
   // Advance along the original line, not along the shading normal. The
   // same triangle is ignored; the diagnostic-only next-hit minT above applies.
   o+=d*hit.t;source=hit.index;passCount+=1u;continue;
  }
  directInspection=false;diagnosticDirectPath=false;`);
 return base;
}

/** This renderer is a named viewer-only diagnostic. It cannot be selected by
 * a project, authored cinema frame, vacuum, legacy ambiguous water, or the
 * independent guided physical port. */
export function assertStraightWaterInspectionFrame(frame){
 const c=frame?.camera,pools=frame?.objects?.filter(o=>o?.visible!==false&&o?.material?.kind==='water-clear-pool')??[];
 const coeff=pools[0]?.material?.absorption;
 if(c?.freeInspection!==true||c.guidedEntrancePort||c.guidedEntrancePortCertificate||frame.environment?.vacuum||pools.length!==1||!Array.isArray(coeff)||coeff.length!==3||!coeff.every(v=>Number.isFinite(v)&&v>=0)||!Number.isFinite(pools[0].material.waterLevel))throw Error('Transmisión diagnóstica requiere una cámara libre y una única poza con absorción explícita');
 return true;
}
