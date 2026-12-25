import type {SceneObject} from './types.js';
import type {WatchHousingOptions,WatchPlanPoint} from './watch-housing.js';
export interface ScallopedBridgeOptions {pivot:WatchPlanPoint;foot:WatchPlanPoint;pivotOuter?:number;wingWidth?:number;wingDepth?:number;neck?:number;segments?:number;flareAt?:number;}
export function scallopedBridgeOutline(options:ScallopedBridgeOptions):WatchPlanPoint[];
export function createScallopedWatchHousing(options?:WatchHousingOptions):SceneObject[];
