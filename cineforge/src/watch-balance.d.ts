import type {Material,Mesh,SceneObject} from './types.js';
export type WatchBalanceRevision='baseline'|'refined';
export type WatchPivot={id:string;center:[number,number];axleTop:number};
export const watchBalanceMaterials:Readonly<Record<string,Material>>;
export function createBalanceWheelMesh(options?:{radius?:number;thickness?:number;revision?:WatchBalanceRevision}):Mesh;
export function createHairspringMesh(options?:{innerRadius?:number;outerRadius?:number;turns?:number;width?:number;height?:number;y?:number;outerAngle?:number;samplesPerTurn?:number}):Mesh;
export function createPivotJewelMesh(options?:{bore?:number;radius?:number;lo?:number;hi?:number;revision?:WatchBalanceRevision}):Mesh;
export function createWatchBalance(t?:number,options?:{revision?:WatchBalanceRevision;id?:string;center?:[number,number];radius?:number;baseY?:number;pivots?:WatchPivot[];materials?:Record<string,Material>}):SceneObject[];
