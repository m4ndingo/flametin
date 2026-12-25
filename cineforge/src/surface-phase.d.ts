import type {Mesh,Vec3} from './types.js';
/** Attach a material-agnostic continuous scalar per vertex without modifying positions, indices or normals. */
export function withSurfacePhase<T extends Mesh>(mesh:T,valuesOrFunction:ArrayLike<number>|((position:Vec3,index:number,mesh:T)=>number)):T & {surfacePhase:Float32Array};
