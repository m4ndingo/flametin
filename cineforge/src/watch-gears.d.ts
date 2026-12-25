import type {Mesh,Material,SceneObject,Vec3} from './types.js';
export interface GearOutlineOptions {teeth?:number;module?:number;pressureAngle?:number;backlash?:number;flankSamples?:number;tipSamples?:number;rootSamples?:number;}
export interface GearOptions extends GearOutlineOptions {thickness?:number;boreRadius?:number;hubRadius?:number;webOuterRadius?:number;spokes?:number;spokeHalfAngle?:number;spokePhase?:number;bevel?:number;}
export function involuteGearOutline(options?:GearOutlineOptions):{teeth:number;module:number;pitchRadius:number;baseRadius:number;rootRadius:number;outerRadius:number;pitchAngle:number;pressureAngle:number;backlash:number;polar:[number,number][]};
export function createInvoluteSpurGear(options?:GearOptions):Mesh;
export const WATCH_GEAR_LAYOUT:ReadonlyArray<{id:string;teeth:number;center:Vec3;spokes:number;hubRadius:number;webOuterRadius:number;spokeHalfAngle:number}>;
export function watchGearAngles(time?:number,options?:{revision?:'baseline'|'refined'}):[number,number,number,number];
export function createWatchGearTrain(time?:number,options?:{revision?:'baseline'|'refined';materials?:Partial<Record<'brass'|'steel',Material>>}):SceneObject[];
