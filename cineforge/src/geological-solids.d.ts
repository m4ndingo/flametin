import type {Mesh} from './types.js';
export interface GeologicalSolidOptions {size?:readonly[number,number,number];seed?:number;detail?:number;}
export interface FracturedChunkOptions extends GeologicalSolidOptions {kind?:'ice'|'rock';fractures?:number;roughness?:number;}
export interface SnowDriftOptions extends GeologicalSolidOptions {lobes?:number;}
export function fracturedChunk(options?:FracturedChunkOptions):Mesh;
export function snowDrift(options?:SnowDriftOptions):Mesh;
