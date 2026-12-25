import type {Mesh,Vec3} from './types.js';
export interface MachiningPhaseOptions {
 /** Parallel exact interpolant; radial approximation needs adequate tessellation. */
 mode?:'parallel'|'radial';
 /** Normalized internally; parallel direction or radial axle. */
 axis?:Vec3;
 /** Nominal spacing in local scene units. Positive finite. */
 pitch?:number;
 center?:Vec3;
 /** Unwrapped phase offset (radians). */
 offset?:number;
}
export function withMachiningPhase(mesh:Mesh,options?:MachiningPhaseOptions):Mesh;
