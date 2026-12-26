import type {Mesh,Vec3} from './types.js';
export interface SphereWaterContactOptions {
 center: Vec3 | Float32Array | Float64Array;
 radius: number;
 /** Scalar free-surface world Y at XZ, with the time closed over. */
 sample: (x:number,z:number)=>number;
 time?: number;
 /** Equilibrium angle measured through liquid, degrees. Default 72°. */
 contactAngle?: number;
 /** World metres. Freshwater default 0.0027. */
 capillaryLength?: number;
 bandMultiplier?: number;
 angularSamples?: number;
 volumeCompensation?: boolean;
 maxSlope?: number;
}
export interface SphereWaterContactPoint {active:boolean;radius:number;rise:number;x:number;y:number;z:number;}
export interface SphereWaterContact {
 readonly center: Vec3;
 readonly radius: number;
 readonly time: number;
 readonly band: number;
 readonly angularSamples: number;
 readonly hasContact: boolean;
 contactAt(theta:number): SphereWaterContactPoint;
 height(x:number,z:number): number;
 displacement(x:number,z:number): number;
 normalAt(x:number,z:number,delta?:number): Vec3;
 /** Radial cutout footprint, not a 3D sphere signed-distance test. */
 isInside(x:number,z:number): boolean;
}
export function createSphereWaterContact(options:SphereWaterContactOptions):SphereWaterContact;
export function radialWaterBoundary(center:Vec3,contains:(x:number,z:number)=>boolean,maxRadius:number):(theta:number)=>number;
export interface SphereContactMeshOptions {
 outerRadius:(theta:number)=>number;
 thetaSegments?: number;
 radialSegments?: number;
 contactSegments?: number;
 innerOverlap?: number;
 coarseExponent?: number;
}
export function buildSphereContactWaterMesh(contact:SphereWaterContact,options:SphereContactMeshOptions):Mesh;
