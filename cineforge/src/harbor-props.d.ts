import type {Material, SceneObject, Vec3} from './types.d.ts';
export interface HarborPropOptions {id?:string;position?:Vec3;yaw?:number;scale?:number;seed?:number;material?:Material;groupId?:string}
export interface HarborBenchOptions extends HarborPropOptions {width?:number;seatHeight?:number;armrests?:boolean}
export interface HarborRailingOptions extends HarborPropOptions {length?:number;spacing?:number;height?:number;rails?:number;lean?:number;includeFirstPost?:boolean;includeLastPost?:boolean}
export interface HarborBinOptions extends HarborPropOptions {rectangular?:boolean}
export interface HarborPersonOptions extends HarborPropOptions {pose?:'standing'|'walking'|'seated'|'fishing';height?:number;seatHeight?:number;hood?:boolean;coatColor?:Vec3}
export interface FishingRodOptions extends HarborPropOptions {reach?:number;angle?:number;curve?:number}
export interface HarborGullOptions extends HarborPropOptions {pose?:'standing'|'flying'}
export interface LifebuoyStandOptions extends HarborPropOptions {ringHeight?:number}
export declare function createHarborBench(o?:HarborBenchOptions):SceneObject[];
export declare function createHarborRailing(o?:HarborRailingOptions):SceneObject[];
export declare function createMooringBollard(o?:HarborPropOptions):SceneObject[];
export declare function createHarborBin(o?:HarborBinOptions):SceneObject[];
export declare function createHarborPerson(o?:HarborPersonOptions):SceneObject[];
export declare function createFishingRod(o?:FishingRodOptions):SceneObject[];
export declare function createHarborGull(o?:HarborGullOptions):SceneObject[];
export declare function createHarborBuoy(o?:HarborPropOptions):SceneObject[];
export declare function createLifebuoyStand(o?:LifebuoyStandOptions):SceneObject[];
