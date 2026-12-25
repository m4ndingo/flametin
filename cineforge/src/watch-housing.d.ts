import type {Material,Mesh,SceneObject,Vec3} from './types.js';
export type WatchPlanPoint=[number,number];
export interface WatchPlateOptions {outline:WatchPlanPoint[];bores:{center:WatchPlanPoint;radius:number}[];y0?:number;y1?:number;bevel?:number;spacing?:number;outerInset?:(p:WatchPlanPoint,bevel:number)=>WatchPlanPoint;}
export interface WatchScrewOptions {headRadius?:number;headHeight?:number;shaftRadius?:number;shaftLength?:number;slotWidth?:number;slotDepth?:number;chamfer?:number;segments?:number;angle?:number;}
export interface WatchHousingOptions {revision?:'baseline'|'refined';position?:Vec3;yaw?:number;scale?:number;}
export const WATCH_HOUSING_MATERIALS:Readonly<Record<'case'|'base'|'bridge'|'column'|'screw',Material>>;
export const WATCH_BRIDGES:ReadonlyArray<{name:string;pivot:WatchPlanPoint;foot:WatchPlanPoint;pivotOuter:number;footOuter:number}>;
export const WATCH_PLATE_FASTENERS:ReadonlyArray<WatchPlanPoint>;
export function perforatedMechanicalPlate(options:WatchPlateOptions):Mesh;
export function turnedMechanicalProfile(profile:[number,number][],segments?:number):Mesh;
export function slottedMechanicalScrew(options?:WatchScrewOptions):Mesh;
export function createWatchHousing(options?:WatchHousingOptions):SceneObject[];
