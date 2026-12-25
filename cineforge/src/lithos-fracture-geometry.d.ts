import type {Mesh,Vec3} from './types.js';
export function stoneMeshBounds(mesh:Mesh):{min:Vec3,max:Vec3};
export function createFractureStone(options?:{size?:Vec3,seed?:number,detail?:number,wear?:number,fitBounds?:{min:Vec3,max:Vec3}|null}):Mesh;
