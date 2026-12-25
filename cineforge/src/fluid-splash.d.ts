import type { SceneObject, Mesh } from './types.js';
export interface SplashLandingEvent {
  id:string; time:number; x:number; z:number; radius:number; volume:number;
  amplitude:number; energy:number; vy:number;
}
export interface SplashStats {
  activeDrops:number; activeVolume:number; sheetVolume:number; foamBubbles:number;
  foamArea:number; sheetFragments:number; crownTriangles:number; maxHeight:number;
}
export interface SplashOptions {
  impactTime?:number; impactSpeed?:number; centerX?:number; centerZ?:number;
  ballRadius?:number; waterLevel?:number; seed?:number; densityRatio?:number;
  waterDensity?:number; dropCount?:number;
  /** Optional background surface prior to secondary pulse bake. */
  surfaceAt?:(time:number,x:number,z:number)=>number;
}
export interface SplashSystem {
  readonly impactTime:number;
  readonly impactSpeed:number;
  readonly centerX:number;
  readonly centerZ:number;
  readonly ballRadius:number;
  readonly densityRatio:number;
  readonly landingEvents:readonly SplashLandingEvent[];
  readonly ejectedBudget:number;
  readonly dropVolume:number;
  readonly impactEnergy:number;
  readonly approximation:string;
  sample(time:number,surfaceAt?:(time:number,x:number,z:number)=>number,ballAt?:(time:number)=>number|{y:number}):{objects:SceneObject[];stats:SplashStats};
}
export function createSplashSystem(options?:SplashOptions):SplashSystem;
export function signedMeshVolume(mesh:Mesh):number;
