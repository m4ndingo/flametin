import type {Vec3,SceneObject} from './types.js';
export interface WoodlandBackdropOptions {
 id?:string;
 position?:Vec3;
 width?:number;
 depth?:number;
 treeCount?:number;
 seed?:number;
 maxTriangles?:number;
 groundY?:(x:number,z:number)=>number;
 heightRange?:readonly [number,number];
 canopyDensity?:number;
 castShadow?:boolean;
}
export interface WoodlandLitterOptions {
 id?:string;
 center?:Vec3;
 extent?:readonly [number,number];
 seed?:number;
 count?:number;
 maxTriangles?:number;
 groundY?:(x:number,z:number)=>number;
 castShadow?:boolean;
}
export function createWoodlandBackdrop(options?:WoodlandBackdropOptions):SceneObject[];
export function createWoodlandLitter(options?:WoodlandLitterOptions):SceneObject[];
