import type {Mesh,Vec3} from './types.js';
export interface MeshBatch {p:number[];i:number[]}
export interface LeafOptions {
  segments?:number; curve?:number; fold?:number; serration?:number; asymmetry?:number;
  seed?:number; up?:Vec3; droop?:number; taper?:number;
}
export interface FernOptions {
  pairs?:number; segments?:number; spread?:number; arch?:number; widthRatio?:number;
  sweep?:number; seed?:number; up?:Vec3; tip?:boolean; leafOptions?:LeafOptions;
}
export declare function appendLeaf<T extends MeshBatch>(batch:T,origin:Vec3,direction:Vec3,length:number,halfWidth:number,options?:LeafOptions):T;
export declare function leafMesh(origin:Vec3,direction:Vec3,length:number,halfWidth:number,options?:LeafOptions):Mesh;
export declare function appendFernFrond<T extends MeshBatch>(batch:T,origin:Vec3,direction:Vec3,length:number,options?:FernOptions):{batch:T,rachis:Vec3[]};
