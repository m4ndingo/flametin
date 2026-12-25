import type {SceneObject} from './types.js';
import type {WatchHousingOptions,WatchPlanPoint} from './watch-housing.js';
export const JOINED_SMOOTH_CONTROL_POINTS:ReadonlyArray<Readonly<WatchPlanPoint>>;
export function sampleMonotoneContour(points:ReadonlyArray<Readonly<WatchPlanPoint>>,options?:{maxStep?:number;maxDeviation?:number}):WatchPlanPoint[];
export function joinedSmoothOutline():WatchPlanPoint[];
export function createJoinedWatchHousingSmooth(options?:WatchHousingOptions):SceneObject[];
