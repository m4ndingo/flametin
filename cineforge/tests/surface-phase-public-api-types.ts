// Static type contract fixture: run with an installed TypeScript compiler,
// e.g. tsc --noEmit --strict --module nodenext --target ES2022 tests/surface-phase-public-api-types.ts
import {box,withSurfacePhase,ensureSurfacePhase,PHASE_REQUIRED_MATERIAL_KINDS,validateMaterialPhaseRequirements} from '../src/engine.js';
import type {Frame,Mesh,MeshWithSurfacePhase,MaterialPhaseFrameLike,SurfacePhaseOptions} from '../src/engine.js';
import {ensureSurfacePhase as directEnsure} from '../src/surface-phase.js';
const m:Mesh=box();
const alias=new Float32Array(m.positions.length/3);
const growthOnly={...m,surfacePhase:undefined,growth:alias,tag:'growth-only' as const};
const ensured=ensureSurfacePhase(growthOnly,{mode:'radial',scale:2});
const actual:Float32Array=ensured.surfacePhase;
const preservedTag:'growth-only'=ensured.tag;
const canonical:MeshWithSurfacePhase<typeof growthOnly>=ensured;
const direct:Float32Array=directEnsure(m).surfacePhase;
const authored:Float32Array=withSurfacePhase(m,()=>3).surfacePhase;
const opts:SurfacePhaseOptions={mode:'planar',scale:1};
const scene:MaterialPhaseFrameLike={objects:[{mesh:m,material:{kind:20.9,color:[.1,.2,.3]},position:[0,0,0]},null,undefined,{mesh:m,material:{materialName:'shell-nacre'},visible:false}]};
const check=validateMaterialPhaseRequirements(scene);
const full=validateMaterialPhaseRequirements({objects:[{mesh:ensured,material:{kind:'phase-pigment-worn' as const,color:[.1,.2,.3] as const}}],token:'unchanged' as const});
const preservedToken:'unchanged'=full.token;
function typedFrame(f:Frame):Frame{return validateMaterialPhaseRequirements(f);}
// @ts-expect-error - only planar and seam-free radial modes are supported
ensureSurfacePhase(m,{mode:'angular'});
// @ts-expect-error - scale is numeric
ensureSurfacePhase(m,{scale:'2'});
// @ts-expect-error - public material kinds are immutable
PHASE_REQUIRED_MATERIAL_KINDS.push('leaf');
// @ts-expect-error - phase preflight requires an objects array
validateMaterialPhaseRequirements({name:'invalid'});
void [actual,preservedTag,canonical,direct,authored,opts,check,preservedToken,typedFrame];
