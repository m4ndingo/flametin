import type {Material,Mesh,SceneObject,Vec3} from './types.js';
export interface CeramicOptions {id?:string;position?:Vec3;seed?:number;yaw?:number;height?:number;radius?:number;wall?:number;segments?:number;profile?:'classic'|'full-belly'|'broad-dish';seatHeight?:number;materials?:Partial<Record<'body'|'inner'|'foot',Material>>}
export function createCeramicVase(options?:CeramicOptions):SceneObject[];
export function createCeramicCup(options?:CeramicOptions):SceneObject[];
export function createCeramicSaucer(options?:CeramicOptions):SceneObject[];
export function ceramicSaucerSeat(options?:CeramicOptions):number;
export function createCeramicWholeMesh(type:'vase'|'cup'|'saucer',options?:CeramicOptions):{mesh:Mesh;labels:string[];profile:object;dimensions:{height:number;radius:number;wall:number}};
