import type {createButterflyBody,ButterflyPoint} from './butterfly-body.js';
export type ButterflyAntennaPose='raised'|'tall'|'arched';
export function applyButterflyAntennaRefinement<T extends ReturnType<typeof createButterflyBody>>(body:T,options?:{pose?:ButterflyAntennaPose}):T&{antennaRevision:ButterflyAntennaPose;antennaLandmarks:{id:string;part:string;root:ButterflyPoint;tip:ButterflyPoint;path:ButterflyPoint[];length:number;maxRadius:number}[]};
