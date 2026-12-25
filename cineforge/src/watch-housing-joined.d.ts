import type {Mesh,SceneObject} from './types.js';
import type {WatchHousingOptions,WatchPlanPoint} from './watch-housing.js';
export interface ContouredMechanicalPlateOptions {outline:WatchPlanPoint[];bores:{center:WatchPlanPoint;radius:number}[];y0?:number;y1?:number;bevel?:number;segments?:number;}
export function contouredMechanicalPlate(options:ContouredMechanicalPlateOptions):Mesh;
export function createJoinedWatchHousing(options?:WatchHousingOptions):SceneObject[];
