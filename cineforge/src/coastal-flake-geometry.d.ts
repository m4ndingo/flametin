import type {Mesh,Vec3} from './types.js';
export interface CoastalFlakeOptions {macroMesh?:Mesh;seed?:number;support?:{center:Vec3,radius:number}|null;detailBounds?:{minX?:number,maxX?:number,minZ?:number,maxZ?:number}|null;detail?:1|2;strength?:number;edgeFeather?:number;waterLevel?:number}
export function refineCoastalFlakes(source:Mesh,options?:CoastalFlakeOptions):Mesh;
