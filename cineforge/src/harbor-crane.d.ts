import type { SceneObject, Vec3 } from './types.d.ts';
export interface HarborCraneOptions {
  revision?: 'baseline'|'refined';
  seed?: number;
  position?: Vec3;
  yaw?: number;
}
export interface HarborCraneInventoryItem {id:string;type:'crane';label:string;objectIds:string[];position:Vec3;seed:number;}
export interface HarborCraneGeometry {
  objects:SceneObject[];
  inventory:HarborCraneInventoryItem[];
  landmarks:{pivot:Vec3;hinge:Vec3;tip:Vec3;hook:Vec3;cabinRoof:Vec3};
}
/** Historic harbor crane in metres, all parts editable procedural geometry.
 * Preserves scale and landmarks across baseline/refined versions. Not an
 * engineering or operational crane model. */
export declare function createHarborCrane(options?:HarborCraneOptions):HarborCraneGeometry;
