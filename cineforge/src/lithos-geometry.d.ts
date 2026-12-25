import type {Mesh,Vec3,SceneObject} from './types.js';
export function createDryStone(options?:{size?:Vec3,seed?:number,revision?:'baseline'|'refined',segments?:number}):Mesh;
export function createStoneSurfaceSampler(stones:SceneObject[],axis?:1|2):(u:number,v:number)=>{position:Vec3,normal:Vec3}|null;
