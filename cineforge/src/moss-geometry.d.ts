import type {Vec3,SceneObject} from './types.js';
export interface MossPatchOptions {
 id?:string;
 center?:Vec3;
 position?:Vec3;
 normal?:Vec3;
 size?:readonly [number,number];
 width?:number;
 height?:number;
 seed?:number;
 density?:number;
 coverage?:number;
 thickness?:number;
 humidity?:number;
 profile?:'standard'|'bryophyte';
 lod?:'high'|'medium'|'low';
 maxTriangles?:number;
 sample?:(u:number,v:number)=>{position:Vec3;normal:Vec3}|null;
}
export function createMossPatch(options?:MossPatchOptions):SceneObject[];
export function createGroundHerbs(options?:{id?:string;position?:Vec3;seed?:number;scale?:number;maxTriangles?:number}):SceneObject[];
