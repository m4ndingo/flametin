import type {Vec3,SceneObject} from './types.js';
export type MossSurfaceHit={position:Vec3;normal:Vec3};
export function makeMossSurfaceSampler(objects:SceneObject[],axis?:1|2,cell?:number):(u:number,v:number)=>MossSurfaceHit|null;
export interface BryophyteCarpetOptions {
 id?:string;center?:Vec3;normal?:Vec3;size?:readonly[number,number];seed?:number;
 density?:number;humidity?:number;lod?:'high'|'medium'|'low';maxTriangles?:number;
 sample?:(u:number,v:number)=>MossSurfaceHit|null;
}
export function createBryophyteCarpet(options?:BryophyteCarpetOptions):SceneObject[];
