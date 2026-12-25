import type {Material,SceneObject,Vec3} from './types.js';
export interface LinenFlatZone {center:[number,number];radius:number;fade?:number;}
export interface LinenOptions {id?:string;center?:Vec3;width?:number;length?:number;seed?:number;flatZones?:LinenFlatZone[];thickness?:number;revision?:'baseline'|'refined';material?:Material;stitches?:boolean;}
export function linenContactHeight(tableY?:number,thickness?:number):number;
export function createLinenSurface(options?:LinenOptions):{options:LinenOptions;map(u:number,v:number):{x:number,z:number,lift:number,hem:number,top:Vec3,bottom:Vec3,flat:boolean};contactY:number;flatWeight(x:number,z:number):number};
export function createLinenCloth(options?:LinenOptions):SceneObject[];
