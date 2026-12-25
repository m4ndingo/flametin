import type {Frame,SceneObject} from './types.js';
export function dampWaterGeometry(frame:Frame,options?:{strength?:number;level?:number|null;select?:(object:SceneObject)=>boolean}):Frame;
