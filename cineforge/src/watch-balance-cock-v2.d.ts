import type {Frame,Mesh} from './types.js';
export function watchCockOutline(options?:{radius?:number;maxChord?:number}):[number,number][];
export function createSmoothBalanceCockMesh(options?:{radius?:number;base?:number;thickness?:number;bevel?:number;maxChord?:number}):Mesh;
export function applySmoothWatchBalanceCock(frame:Frame,options?:{objectId?:string;radius?:number;base?:number;thickness?:number;bevel?:number;maxChord?:number}):Frame;
