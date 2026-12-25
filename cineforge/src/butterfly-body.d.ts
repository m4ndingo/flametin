import type {Material, SceneObject} from './types.js';
export type ButterflyBodyRevision='baseline'|'refined';
export type ButterflyPoint=[number,number,number];
export type ButterflyContacts={yLeaf?:number;footHeight?:(x:number,z:number)=>number};
export type ButterflyBodyOptions=ButterflyContacts&{id?:string;revision?:ButterflyBodyRevision};
export type ButterflyBodyObject=SceneObject&{strandCount?:number;spotCount?:number;contact?:ButterflyPoint;leg?:string};
export const butterflyBodyMaterials:Readonly<Record<string,Omit<Material,'kind'>&{kind:'default'}>>;
export function butterflyFootContacts(options?:ButterflyContacts):ButterflyPoint[];
export function createButterflyBody(options?:ButterflyBodyOptions):{
 objects:ButterflyBodyObject[];feet:ButterflyPoint[];
 landmarks:{thorax:ButterflyPoint;head:ButterflyPoint;abdomenTail:ButterflyPoint;wingRoots:ButterflyPoint[];legs:ButterflyPoint[][]};revision:ButterflyBodyRevision;
};
