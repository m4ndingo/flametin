import type {Material,Mesh,SceneObject,Vec3} from './types.js';
/** Attach a material-agnostic continuous scalar per vertex without modifying positions, indices or normals. */
export function withSurfacePhase<T extends Mesh>(mesh:T,valuesOrFunction:ArrayLike<number>|((position:Vec3,index:number,mesh:T)=>number)):T & {surfacePhase:Float32Array};

/** Physical R material kinds that require a continuous per-vertex phase. */
export const PHASE_REQUIRED_MATERIAL_KINDS: readonly ['shell-nacre','shell-nacre-interior','phase-pigment-worn','phase-laminate-worn','machined-metal','brushed-metal'];
export interface SurfacePhaseOptions {
 /** Planar unit projection or radius about local Y. Radial vertex interpolation approximates the curved radius; no angular seam. */
 mode?: 'planar'|'radial';
 /** Positive finite radians per local unit for generated phase; never rescales authored attributes. */
 scale?: number;
}
/** An explicitly canonical phase attribute, even if T originally had only growth or surfacePhase: undefined. */
export type MeshWithSurfacePhase<T extends Mesh=Mesh> = Omit<T,'surfacePhase'> & {surfacePhase:Float32Array};
/** Valid canonical phase returns the original mesh; valid growth-only returns a shallow wrapper sharing the phase buffer. Invalid authored phase/mesh/options throws. Geometry arrays remain unchanged. */
export function ensureSurfacePhase<T extends Mesh>(mesh:T,options?:SurfacePhaseOptions):MeshWithSurfacePhase<T>;
/** Sufficient structural input for a phase-only check. Primitive string/finite numeric GPU kinds and the legacy materialName alias follow physical packing. */
type PhaseMaterialLike=Partial<Omit<Material,'kind'>> & {readonly kind?:string|number|null;readonly materialName?:string|number|null};
type PhaseObjectLike=Partial<Omit<SceneObject,'mesh'|'material'>> & {readonly mesh?:Mesh|null;readonly material?:PhaseMaterialLike|null};
export interface MaterialPhaseFrameLike {
 readonly objects: readonly (PhaseObjectLike|null|undefined)[];
}
/** Validate required and supplied phase arrays on visible meshes; return the same frame, never generate attributes or certify remaining geometry/material fields. */
export function validateMaterialPhaseRequirements<T extends MaterialPhaseFrameLike>(frame:T):T;
/** @internal Shared physical-packing implementation, not re-exported by the engine package. */
export function surfacePhaseForGpuMesh(mesh:Mesh,packedKind:number,vertexCount:number):Float32Array|undefined;
