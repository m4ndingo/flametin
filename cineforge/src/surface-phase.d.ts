import type {Frame,Mesh,Vec3} from './types.js';
export const PHASE_REQUIRED_MATERIAL_KINDS: readonly string[];
/** Attach a material-agnostic continuous scalar per vertex without modifying positions, indices or normals. */
export function withSurfacePhase<T extends Mesh>(mesh:T,valuesOrFunction:ArrayLike<number>|((position:Vec3,index:number,mesh:T)=>number)):T & {surfacePhase:Float32Array};
/** Return mesh unchanged if valid surfacePhase/growth exists; otherwise attach deterministic continuous phase. */
export function ensureSurfacePhase<T extends Mesh>(mesh:T,options?:{mode?:'planar'|'radial';scale?:number}):T & {surfacePhase:Float32Array};
/** Validate phase-dependent materials on a frame before WebGPU packing. */
export function validateMaterialPhaseRequirements<T extends Pick<Frame,'objects'>>(frame:T):T;
