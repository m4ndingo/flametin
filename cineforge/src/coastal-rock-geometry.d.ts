import type {Material,SceneObject,Vec3} from './types.js';
export interface CoastalRockOptions {id?:string;seed?:number;revision?:'baseline'|'refined';bounds?:{min:Vec3,max:Vec3};lighthouse?:{center:Vec3,radius:number};material?:Material}
export function coastalRockHeight(x:number,z:number,options?:CoastalRockOptions):number|null;
export function createCoastalRock(options?:CoastalRockOptions):SceneObject[];
export function createCoastalShoreSampler(options?:CoastalRockOptions,waterY?:number):(x:number,z:number)=>number;
export function coastalShoreDistance(x:number,z:number,options?:CoastalRockOptions,waterY?:number):number;
