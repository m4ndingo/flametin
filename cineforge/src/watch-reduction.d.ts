import type {SceneObject} from './types.js';
export interface ReductionOptions {center?:[number,number];direction?:number;module?:number;teethA?:number;teethB?:number;baseY?:number;height?:number;thickness?:number;}
export interface ReductionLayout {center:[number,number];other:[number,number];alpha:number;rA:number;rB:number;module:number;teethA:number;teethB:number;baseY:number;height:number;thickness:number;}
export function reductionLayout(options?:ReductionOptions):ReductionLayout;
export function reductionAngles(angleA:number,layout:ReductionLayout):[number,number];
export function createAuxiliaryReduction(angleA?:number,options?:ReductionOptions&{id?:string}):SceneObject[];
