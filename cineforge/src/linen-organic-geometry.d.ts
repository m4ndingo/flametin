import type {SceneObject} from './types.js';
import type {LinenOptions,LinenFlatZone} from './linen-geometry.js';
export interface OrganicLinenOptions extends LinenOptions {protectedZones?:LinenFlatZone[];}
export function createOrganicLinenLift(options?:OrganicLinenOptions):{lift(x:number,z:number):number;weight(x:number,z:number):number;};
export function deformOrganicLinen(objects:SceneObject[],options?:OrganicLinenOptions):SceneObject[];
export function createOrganicLinenCloth(options?:OrganicLinenOptions):SceneObject[];
