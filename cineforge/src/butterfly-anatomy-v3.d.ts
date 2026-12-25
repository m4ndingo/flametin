import type {SceneObject} from './types.js';
import type {ButterflyPoint} from './butterfly-body.js';
export type ButterflyAnatomyOptions={eyes?:boolean;legs?:boolean};
export type ButterflyLegDetail={
 leg:string; root:ButterflyPoint;knee:ButterflyPoint;ankle:ButterflyPoint;foot:ButterflyPoint;
 paths:Record<'femur'|'shin'|'foot',ButterflyPoint[]>;
 radii:Record<'femur'|'shin'|'foot',number[]>;
};
export function applyButterflyAnatomyDetail<T extends {objects:SceneObject[]}>(body:T,options?:ButterflyAnatomyOptions):T&{
 anatomyRevision?:'inset-compound-envelope-articulated-legs';
 articulation?:ButterflyLegDetail[];
};
