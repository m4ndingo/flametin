import type {Mesh} from './types.js';
export interface CoastalForegroundOptions {startZ?:number;fullZ?:number;shift?:number;westX?:number;eastX?:number}
export function widenCoastalForeground(source:Mesh,options?:CoastalForegroundOptions):Mesh;
export function createShoreSamplerFromMesh(source:Mesh,waterY?:number):(x:number,z:number)=>number;
