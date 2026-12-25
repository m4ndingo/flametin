import type {Material,PointLight,SceneObject,Vec3,Mesh} from './types.js';
export interface LighthouseOptions {id?:string;position?:Vec3;height?:number;radius?:number;yaw?:number;seed?:number;revision?:'baseline'|'refined';materials?:Partial<Record<'tower'|'band'|'stone'|'trim'|'roof'|'metal'|'glass'|'lamp'|'door'|'window',Material>>;glassMode?:'proxy'|'open'|'solid-proxy';lightIntensity?:number;lightColor?:Vec3;}
export interface LighthouseInfo {height:number;radius:number;base:Vec3;lampCenter:Vec3;galleryY:number;whiteTopY:number;front:Vec3;glassMode:string;glassPhysical:false;}
export function lighthouseInfo(opts?:LighthouseOptions):LighthouseInfo;
export function createLighthouse(opts?:LighthouseOptions):SceneObject[];
export function createLighthouseWallMesh():Mesh;
export function createLighthouseAssembly(opts?:LighthouseOptions):{objects:SceneObject[];inventory:{id:string;parentId?:string;type:string;label:string;objectIds:string[];position:Vec3}[];pointLight:PointLight&{id:string};info:LighthouseInfo};
