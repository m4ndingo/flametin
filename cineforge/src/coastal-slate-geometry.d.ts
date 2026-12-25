import type {CoastalRockOptions} from './coastal-rock-geometry.js';
import type {SceneObject} from './types.js';
export function createCoastalSlate(options?:CoastalRockOptions):SceneObject[];
export function applyCoastalSlate<T extends {objects:SceneObject[]}>(frame:T,options?:CoastalRockOptions):T;
