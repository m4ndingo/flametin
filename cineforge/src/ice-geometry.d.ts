import type {Mesh} from './types.js';
export type CaveSectionField=number|((z:number,t:number)=>number);
export interface CaveShellOptions {
  startZ?:number; endZ?:number; width?:CaveSectionField; height?:CaveSectionField;
  centerX?:CaveSectionField; floorY?:CaveSectionField;
  segments?:number; rings?:number; seed?:number; roughness?:number;
  scallops?:number; archPower?:number; profile?:'legacy'|'smooth'|'sculpted'; strataAmplitude?:number; strataFrequency?:number;
}
export interface IcicleOptions {
  length?:number; radius?:number; seed?:number; sides?:number; rings?:number;
  drift?:[number,number]|readonly[number,number]; roughness?:number; taper?:number;
}
export function iceCaveShell(options?:CaveShellOptions):Mesh;
export function iceStalactite(options?:IcicleOptions):Mesh;
