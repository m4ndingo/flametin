import type {Mesh,Vec3} from './types.js';
export type SculptField=(position:Vec3,footprint?:number)=>number;
export type SculptFeatureKind='pit'|'ridge'|'chip'|'crevice';
export interface AnisotropicLayer {amplitude:number;frequency:number|Vec3}
export interface StrataField {amplitude?:number;frequency?:number;normal?:Vec3;warp?:number}
export interface SculptFeature {
  center:Vec3;radii:number|Vec3;depth:number;kind?:SculptFeatureKind;
  axis?:Vec3;normal?:Vec3;
}
export interface MultiscaleFieldOptions {
  seed?:number;macro?:Partial<AnisotropicLayer>|false|null;
  meso?:Partial<AnisotropicLayer>|false|null;micro?:Partial<AnisotropicLayer>|false|null;
  warp?:Partial<AnisotropicLayer>|false|null;strata?:StrataField|false;
  features?:SculptFeature[];
}
export interface ScatterSculptOptions {
  count?:number;seed?:number;radiusRange?:readonly[number,number];depthRange?:readonly[number,number];
  aspect?:number|Vec3;kind?:SculptFeatureKind;select?:(position:Vec3,normal:Vec3,index:number)=>boolean;
}
export interface SculptOptions {
  mode?:'normal'|'radial';center?:Vec3|((position:Vec3,index:number)=>Vec3);
  strength?:number;maxDisplacement?:number;preserveBoundary?:boolean;
  minFaceDot?:number;maxBacktracks?:number;
}
export interface SculptStats {
  triangles:number;vertices:number;movedVertices:number;lockedBoundaryVertices:number;
  effectiveScale:number;backtracks:number;rmsDisplacement:number;maxDisplacement:number;
}
export interface ImplicitSurfaceOptions {
  min?:Vec3;max?:Vec3;resolution?:number|Vec3;iso?:number;
  maxTriangles?:number;maxCells?:number;requireClosed?:boolean;gradient?:(position:Vec3)=>Vec3;
}
export function sculptNoise3(position:Vec3,seed?:number):number;
export function createMultiscaleField(options?:MultiscaleFieldOptions):SculptField;
export function scatterSculptFeatures(base:Mesh,options?:ScatterSculptOptions):SculptFeature[];
export function sculptMesh(base:Mesh,field:SculptField,options?:SculptOptions):{mesh:Mesh;stats:SculptStats};
export function implicitSurface(field:(position:Vec3)=>number,options?:ImplicitSurfaceOptions):Mesh;
