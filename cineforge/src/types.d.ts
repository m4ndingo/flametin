/** Public frame contract. Coordinates Y-up, angles radians except camera FOV and explicitly degree-labeled APIs. */
export type Vec3 = [number, number, number] | readonly [number, number, number];
export type Mesh = {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  /** Optional continuous procedural surface phase (radians), one per vertex.
   * Generic mesh attribute; only materials that opt in interpret it. */
  surfacePhase?: Float32Array;
  /** Backward compatible alias for surfacePhase. */
  growth?: Float32Array;
};
export type MaterialKind = "sand" | "sandstone" | "weathered-rock" | "stone" | "copper" | "brass" | "steel" | "orb" | "emissive" | "bark" | "moss" | "soil" | "leaf" | "foliage" | "leaf-surface-parity" | "leaf-thin-parity" | "leaf-reflect-parity" | "water" | "water-surface-parity" | "water-clear-pool" | "water-clear-droplet" | "wet-rock" | "wood" | "masonry" | "aged-plaster" | "ice" | "glacial-ice" | "snow" | "shell-nacre" | "shell-nacre-interior" | "phase-pigment-worn" | "phase-laminate-worn" | "weathered-masonry" | "stained-masonry" | "rain-stained-masonry" | "sedimentary-rock" | "weathered-limestone" | "sedimentary-rock-grain" | "mineral-microfacet" | "mineral-microfacet-varied" | "glazed-ceramic" | "woven-linen" | "tactile-linen" | "planed-wood" | "speckled-glaze" | "planed-wood-varied" | "tactile-glaze" | "machined-metal" | "brushed-metal" | "planetary-surface" | "orbital-clouds" | "atmosphere-shell" | "weathered-cut-stone";
export interface Material {
  kind?: MaterialKind;
  color: Vec3;
  roughness?: number;
  metallic?: number;
  emissive?: number;
  /** Experimental dry opaque clearcoat study; 0 preserves exact prior material layout. See study domain. */
  clearcoat?: number;
  /** Experimental independent dielectric layer roughness [.08,.25], only in the studied domain. */
  clearcoatRoughness?: number;
  /** Experimental opaque isotropic dielectric entry/exit Fresnel energy study. No positive clearcoat in the same frame; legacy is exact OFF. */
  energySubstrate?: 'legacy' | 'paired-fresnel';
  grain?: number;
  /** Fallback depth for pool, approximate optical chord for closed spray in P; R intersects actual geometry. */
  depth?: number;
  /** Optional independent linear Beer–Lambert RGB absorption, inverse world units, clamped to [0,20]. */
  absorption?: Vec3;
  /** Optional mirrored-camera reflection pass in raster; one horizontal plane per frame. R unchanged. */
  planarReflection?: boolean;
  waterLevel?: number;
  /** Optional surface opacity in [0, 1]. Omitted or 1 remains fully opaque. */
  opacity?: number;
}
export interface SceneObject {
  /** Optional semantic instance identity for diagnostics and inventory. */
  id?:string;
  groupId?:string;
  category?:string;
  part?:string;
  mesh: Mesh;
  material: Material;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  castShadow?: boolean;
  /** Opt-in per-original-vertex linear RGB multiplier [0,2], exact length positions.length. Direct dry still P/R only. */
  vertexColorMultiplier?: Float32Array;
}
export interface Camera {
  eye: Vec3;
  target: Vec3;
  /** Vertical field of view, in degrees. */
  fov: number;
  near?: number;
  far?: number;
  /** Explicit camera starting medium; one authored clear pool with optical absorption and actual mesh coverage. Default air. */
  medium?: 'air'|'water-clear-pool'|'waterline';
}
export interface Sun {
  /** Vector from object toward light. */
  direction: Vec3;
  color: Vec3;
  intensity: number;
  /** Optional directional-light angular radius in radians. A disk approximation, not nearby area-light geometry. */
  angularRadius?: number;
}
export interface PointLight {
  /** World position, Y-up. Attenuates with distance. */
  position: Vec3;
  /** Normalized sRGB RGB components. */
  color: Vec3;
  /** Nonnegative intensity in engine-relative units. */
  intensity: number;
  /** Optional spotlight beam direction (light→target). Explicit spot requires all three cone fields. Omit all for omni. */
  direction?: Vec3;
  /** Inner cone half-angle in radians, full intensity inside. Required with direction and outerAngle. */
  innerAngle?: number;
  /** Outer cone half-angle in radians, smooth falloff. Required with direction and innerAngle; strict f32 cosine gap. */
  outerAngle?: number;
}
export interface VolumetricFogOptions {
  enabled?: boolean;
  /** Extinction/scattering medium density (1/m). */
  density?: number;
  /** Single-scattering albedo/strength multiplier (0..8). */
  scattering?: number;
  /** Henyey-Greenstein forward scattering anisotropy g (-0.92..0.92). */
  anisotropy?: number;
  /** Optional linear-converted sRGB scatter tint (defaults to fogColor). */
  color?: Vec3 | string;
  /** Maximum ray-march distance in world units (default 35). */
  maxDistance?: number;
  /** Exponential vertical height decay rate (default 0.06). */
  heightFalloff?: number;
  /** Ray-march step count (4..32, default 16). */
  steps?: number;
  /** Include shadowed directional sun/moon light shafts (default true). */
  sunShafts?: boolean;
  /** Include local point/spotlight volumetric cones (default true). */
  localShafts?: boolean;
}
/** Experimental clear spherical single scattering; no clouds or overlapping media.
 * Lengths in meters, center in scene world units, RGB linear inverse meters.
 * Requires explicit directional sun angularRadius:0, no old fog, vacuum or 2D cloud. */
export interface PhysicalAtmosphere {
  enabled:boolean;
  center:Vec3;
  metersPerUnit:number;
  groundRadiusMeters:number;
  topRadiusMeters:number;
  rayleigh:{scaleHeightMeters:number;scattering:Vec3};
  mie:{scaleHeightMeters:number;scattering:Vec3;extinction:Vec3;g:number};
  viewSteps:number;
  sunSteps:number;
}
/** Explicit bounded finite dry R single-scatter route; legacy maxDistance
 * shaft remains a separate artistic approximation. P omits finite volume. */
export interface FiniteVolumetricFog {
  profile:'finite-aabb-single-scatter-v1'; enabled:true;
  min:Vec3; max:Vec3; density:number; heightFalloff:number; baseHeight:number;
  albedo:Vec3; anisotropy:number; steps:number;
}
/**
 * Ordinary raster preview-only finite spot and single scattering.
 * No source-side shadow map, multiple scattering, or change to WebGPU R.
 * Explicit optional transparent proxies/legacy points are hidden only in P.
 */
export interface RasterLightBeam {
  position: Vec3;
  direction: Vec3;
  color: Vec3;
  intensity: number;
  /** Relative peak (default) or total flux integrated over angular penumbra; normalized peak capped at 10000. */
  intensityMode?: 'peak' | 'flux';
  innerAngle: number;
  outerAngle: number;
  range: number;
  density: number;
  anisotropy?: number;
  fallbackObjectIds?: readonly string[];
  fallbackLightIndex?: number;
}
export interface Environment {
  /** P-only generic finite cone illumination and scattering. Disabled/off keeps exact stock shader. At most four beams. */
  rasterLightBeams?: false | {enabled:false} | {enabled?:true;beams:readonly RasterLightBeam[]};
  atmosphere?: PhysicalAtmosphere | {enabled:false};
  skyTop: Vec3;
  skyHorizon: Vec3;
  fogColor: Vec3;
  fogDensity: number;
  ambient: number;
  exposure?: number;
  /** Optional optical/display response; 0 preserves the legacy grade. */
  toneMap?: {shadows?:number;highlights?:number};
  /** Optional HDR linear-radiance optical bloom before tone map; 0 preserves legacy output. Gaussian is an explicit ordinary WebGPU R opt-in; the guarded extended punctual-light route also supports a complete explicit Gaussian descriptor with fogDensity:0. P retains legacy approximate preview. Standalone volumetric fog remains separate. */
  bloom?: number | {intensity?:number;threshold?:number;radius?:number;kernel?:'legacy'|'gaussian'};
  /** Experimental standalone artistic shaft approximation, <=8 omnidirectional lights, fogDensity:0. No combination with spot cones, >8 lights, active bloom, special materials or optics. */
  volumetricFog?: boolean | VolumetricFogOptions | FiniteVolumetricFog | {profile:'finite-aabb-single-scatter-v1';enabled:false} | (Omit<FiniteVolumetricFog,'enabled'> & {enabled:false});
  /** Opt-in confidence-adaptive spatial reconstruction, 0 exact legacy. */
  reconstructionDetail?: number;
  /** Optional raster-only radiometric parity approximation; not a path tracer. */
  /** Opt-in approximate local ambient visibility from actual raster opaque depth. World-unit radius. R unchanged. */
  rasterAO?: {enabled?:boolean;radius?:number;strength?:number};
  rasterLightingMode?: "legacy" | "physical-approx";
  /** Independent preview-only approximate parity controls; point lights still omit local shadows. */
  rasterSkyMode?: "legacy" | "physical-approx";
  rasterFogMode?: "legacy" | "physical-approx";
  rasterPointMode?: "legacy" | "physical-approx";
  /** Opt-in vacuum: constant linear RGB radiance, no terrestrial fill, global fog or halo. Default black. */
  vacuum?: {radiance?: Vec3};
  /** P-only mirrored camera overscan: 1 legacy crop, up to 1.65. */
  rasterPlanarOverscan?: number;
  /** P-only flat-interface shadow visibility experiment. air-exit ignores underwater casters; split adds a clipped Snell-direction depth pass. */
  rasterWaterShadows?: "air-exit" | "split";
  /** P-only nonlinear projection for one perfectly flat clear pool (grain 0, explicit absorption, opaque receivers). Preserves fallback for waves and other cameras. */
  rasterRefractionProjection?: "planar-snell";
  /** Opt-in P-only Lambertian floor irradiance approximation, not GI; linear albedo and positive average depth. */
  rasterWaterBedApprox?: {albedo:Vec3;depth:number};
  /** Optional bounded procedural moving caustic approximation, not physical focusing. P uses explicit horizontal pool region; R only applies behind actual transmitted water. */
  caustics?: {enabled?:boolean;intensity?:number;scale?:number;speed?:number;waterLevel?:number;center?:[number,number];radius?:[number,number]};
  /** Optional directional cirrus field (procedural, no image textures). */
  clouds?: {mode?:"cirrus"|"storm";enabled?:boolean;coverage?:number;scale?:number;elevation?:number;wind?:readonly [number,number];haze?:number;azimuth?:number;sunDisk?:number};
}
/** Experimental finite rectangle authored for ordinary full-frame R only.
 * Descriptor/packing alone do not enable rendering; the installed guarded host
 * must explicitly support this route. No P approximation or punctual carrier.
 * U and V are orthonormal; U×V emits. */
export interface RectAreaLight {
  kind: "rect";
  id: string;
  center: Vec3;
  axisU: Vec3;
  axisV: Vec3;
  width: number;
  height: number;
  color: Vec3;
  radiance: number;
}
export interface Frame {
  /** Omit or [] for legacy OFF; one bounded rectangle maximum. */
  areaLights?: readonly RectAreaLight[];
  shadowTarget?: Vec3;
  shadowRadius?: number;
  time: number;
  objects: SceneObject[];
  camera: Camera;
  sun: Sun;
  /** Optional explicit point/spot lights (maximum 16). */
  lights?: readonly PointLight[];
  environment: Environment;
}
export interface Cue {
  start: number;
  end: number;
  es: string;
  en: string;
  formula: string;
}
export interface FilmInventoryItem {id:string;type:string;label:string;objectIds:string[];position:Vec3;supportIds?:string[];dimensions?:Vec3;seed?:number;}
export interface FilmDefinition {
  id: string;
  title: string;
  description: string;
  duration: number;
  fps: number;
  /** Advertises point-light controls without evaluating scene geometry. */
  hasLocalLights?: boolean;
  /** Own opt-in metadata for bounded finite dry R; P omits finite volume. */
  hasVolumetricFog?: boolean;
  /** Own true opt-in metadata for one finite RectLight, ordinary authored-camera R still only. */
  hasAreaLights?: boolean;
  /** Advertises the optional live cloud controls. */
  hasClouds?: boolean;
  /** Optional preview-only dielectric water response control. */
  hasWater?: boolean;
  /** Optional stable semantic inventory, not inferred from pixels. */
  inventory?:FilmInventoryItem[];
  frame(time: number): Frame;
  cues: Cue[];
}
export type Quality = 'draft' | 'auto' | 'cine';
export interface RenderOptions {
  quality?: Quality;
  mesh?: boolean;
  aspect?: number;
  /** Explicit direct authored vertex RGB route; not enabled by Film/player/export. */
  vertexColorExperiment?: boolean;
}
export interface WebGpuFrameOptions {
  width?: number;
  height?: number;
  reuseKey?: string | null;
  /** Explicit authored still only: stock-fast ordinary R, no reuse. */
  vertexColorExperiment?: boolean;
}
export interface RendererContract {
  render(frame: Frame, options?: RenderOptions): void | unknown;
  dispose(): void;
}
export type HeightFn = (x: number, z: number) => number;
export type ParametricFn = (u: number, v: number) => Vec3;

export type Temporal<T> = T | ((time: number) => T);
export interface EntityOptions {
  position?: Temporal<Vec3>;
  rotation?: Temporal<Vec3>;
  scale?: Temporal<Vec3 | number>;
  material?: Temporal<Material>;
  castShadow?: boolean;
}
export interface EntityContract {
  animate(fn: (time: number) => EntityOptions): EntityContract;
  at(time: number): SceneObject;
}
export interface WorldContract {
  sun: Temporal<Sun>;
  lights?: Temporal<readonly PointLight[]>;
  areaLights?: Temporal<readonly RectAreaLight[]>;
  environment: Temporal<Environment>;
  add(mesh: Mesh, material: Material, options?: EntityOptions): EntityContract;
  generate(fn: (time: number) => SceneObject[]): WorldContract;
  at(time: number): SceneObject[];
}
export interface FilmOptions {
  id?: string;
  title?: string;
  description?: string;
  duration?: number;
  fps?: number;
  seed?: number;
  resolution?: [number, number];
}
export interface FilmContract {
  readonly world: WorldContract;
  readonly duration: number;
  readonly fps: number;
  shot(start: number, end: number, camera: Temporal<Camera>): FilmContract;
  cue(start: number, end: number, es: string, en: string, formula?: string): FilmContract;
  validate(): FilmContract;
  frame(time: number): Frame;
  descriptor(): FilmDefinition;
}
export interface SphereBody {
  radius: number;
  mass: number;
  position: Vec3;
  velocity?: Vec3;
  friction?: number;
  restitution?: number;
}
export interface BakedSpheres {
  duration: number;
  hz: number;
  contacts: Array<{time: number; a: number; b: number | 'ground'; impulse: number}>;
  sample(time: number): Array<{position: number[]; velocity: number[]}>;
}

export function box(w?: number, h?: number, d?: number): Mesh;
export function sphere(r?: number, segments?: number, rings?: number): Mesh;
export function cylinder(r1?: number, r2?: number, h?: number, segments?: number): Mesh;
export function torus(radius?: number, tube?: number, segments?: number, sides?: number): Mesh;
export function plane(w?: number, d?: number, n?: number, m?: number, heightFn?: HeightFn): Mesh;
export function parametric(fn: ParametricFn, uSegments?: number, vSegments?: number, options?: {wrapU?:boolean;wrapV?:boolean;poleVStart?:boolean;poleVEnd?:boolean}): Mesh;
export function mesh(positions: ArrayLike<number>, indices: ArrayLike<number>, normals?: ArrayLike<number>): Mesh;
export function roundedBox(w?:number,h?:number,d?:number,radius?:number,segments?:number):Mesh;
/** Planar chamfer face setback, not a circular rounding radius. One segment
 * across all true edges of a closed outward convex trihedral mesh. */
export interface ConvexChamferOptions {
  radius?: number;
  width?: number;
  segments?: 1;
  angleThreshold?: 0;
}
export interface ConvexChamferStats {
  neutral: boolean; width: number; semantics?: string;
  inputFaces?: number; inputEdges?: number; inputVertices?: number;
  outputFaces?: number; baseFaces?: number; edgeFaces?: number; cornerFaces?: number;
  weldedVertices?: number; weldedEdges?: number; triangles?: number; euler?: number;
  inputVolume?: number; outputVolume?: number; minTriangleArea?: number; scale?: number;
  facePlanes?: {role:'base'|'edge'|'corner';id:string;normal:Vec3;offset:number}[];
}
export function bevelMesh(input: Mesh, opts?: ConvexChamferOptions): Mesh;
export function bevelMeshAudit(input: Mesh, opts?: ConvexChamferOptions): {mesh:Mesh;stats:ConvexChamferStats};
export function extrudeProfile(contour: ReadonlyArray<readonly [number,number]>, depth:number, opts?:ConvexChamferOptions):Mesh;
export function extrudeSimpleProfile(contour: ReadonlyArray<readonly [number,number]>, depth:number, opts?:{radius?:0;width?:0;segments?:1;angleThreshold?:0}):Mesh;
export interface GrillePanelOptions {
  width?:number; height?:number; depth?:number; slats?:number; frameWidth?:number; slatWidth?:number; jointGap?:number; radius?:number; orientation?:'vertical'|'horizontal';
}
export interface GrillePanelPart {id:string;mesh:Mesh;position:Vec3;size:Vec3}
export interface GrillePanelSlot {id:string;center:Vec3;width:number;height:number}
export interface GrillePanel {parts:GrillePanelPart[];openSlots:GrillePanelSlot[];size:Vec3;jointGap:number;semantics:string}
export interface GrillePanelStats {orientation:'vertical'|'horizontal';parts:number;uniqueMeshBuilds:number;reusedMeshBuilds:number;triangles:number;expandedMeshBytes:number}
export function grillePanel(opts?:GrillePanelOptions):GrillePanel;
export function grillePanelAudit(opts?:GrillePanelOptions):{panel:GrillePanel;stats:GrillePanelStats};

export function rock(seed?:number,detail?:number):Mesh;
export function terrain(w?:number,d?:number,subdivisions?:number,options?:{seed?:number;amplitude?:number;frequency?:number;octaves?:number}):Mesh;
export function lathe(profile: ReadonlyArray<readonly [number, number]>, segments?: number): Mesh;
export function sweep(path: ReadonlyArray<Vec3>, radius?: number, sides?: number): Mesh;
export function noise2(x:number,y:number,seed?:number):number;
export function fbm(x:number,y:number,octaves?:number,seed?:number):number;
export const geometry: {
  box: typeof box; sphere: typeof sphere; cylinder: typeof cylinder;
  roundedBox:typeof roundedBox;rock:typeof rock;terrain:typeof terrain;
  torus: typeof torus; plane: typeof plane; parametric: typeof parametric; mesh: typeof mesh;
  lathe(profile: ReadonlyArray<readonly [number, number]>, segments?: number): Mesh;
  sweep(path: ReadonlyArray<Vec3>, radius?: number, sides?: number): Mesh;
  noise2(x: number, y: number, seed?: number): number;
  fbm(x: number, y: number, octaves?: number, seed?: number): number;
};
export function palette(hex: string): Vec3;
export function material(color: string | Vec3, options?: Partial<Material>): Material;
export function seeded(seed?: number): () => number;
export function clamp(x: number, lo?: number, hi?: number): number;
export function smooth(t: number): number;
export function mix<T extends number | number[]>(a: T, b: T, t: number): T;
export function keyframes<T extends number | number[]>(
  keys: ReadonlyArray<readonly [number, T]>,
  options?: {ease?: 'linear' | 'smooth' | ((value: number) => number)}
): (time: number) => T;
export const MAX_POINT_LIGHTS: 16;
export function validatePointLights<T extends readonly PointLight[]>(lights:T):T;
export const EXTENDED_LIGHTING_UNIFORM_BYTES: 816;
/** Targeted punctual cone authoring. Angles are explicit half-angle degrees.
 * Plain dense world vectors, finite bounded values; no default or clamping.
 * Returns existing ordinary PointLight cone fields in radians, not a new route.
 * The authored Frame must still satisfy its existing extended-light eligibility. */
export interface SpotLightAtOptions {
  position: Vec3;
  target: Vec3;
  color: Vec3;
  intensity: number;
  innerDeg: number;
  outerDeg: number;
}
export function spotLightAt(options: SpotLightAtOptions): PointLight & {direction: Vec3; innerAngle: number; outerAngle: number};
export function normalizeSpotLight(light:PointLight):{isSpot:boolean;direction:number[];cosInner:number;cosOuter:number};
export function volumetricFogUniforms(environment?: Partial<Environment>): Required<VolumetricFogOptions>;
export function extendedLightingFrameEnabled(frame: Partial<Frame>): boolean;
export function packExtendedLighting(frame: Partial<Frame>): Float32Array;
export const defaultSun: Sun;
export const defaultEnvironment: Environment;
export class World implements WorldContract {
  geometry: typeof geometry;
  sun: Temporal<Sun>;
  lights?: Temporal<readonly PointLight[]>;
  areaLights?: Temporal<readonly RectAreaLight[]>;
  environment: Temporal<Environment>;
  add(mesh: Mesh, material: Material, options?: EntityOptions): EntityContract;
  generate(fn: (time: number) => SceneObject[]): this;
  at(time: number): SceneObject[];
}
export class Film implements FilmContract {
  constructor(options?: FilmOptions);
  id: string;
  title: string;
  description: string;
  duration: number;
  fps: number;
  seed: number;
  resolution: [number, number];
  world: World;
  cues: Cue[];
  shot(start: number, end: number, camera: Temporal<Camera>): this;
  cue(start: number, end: number, es: string, en: string, formula?: string): this;
  validate(): this;
  frame(time: number): Frame;
  descriptor(): FilmDefinition;
}
export class Renderer implements RendererContract {
  constructor(canvas: HTMLCanvasElement);
  static createAsync(canvas: HTMLCanvasElement, options?: {signal?: AbortSignal; onStatus?: (event: unknown)=>void; yieldToMain?: (ms: number)=>Promise<void>; maxWaitMs?: number}): Promise<Renderer>;
  prepareFrameAsync(frame: Frame, options?: RenderOptions & {signal?: AbortSignal; onStatus?: (event: unknown)=>void; yieldToMain?: (ms: number)=>Promise<void>; maxWaitMs?: number}): Promise<this>;
  render(frame: Frame, options?: RenderOptions): unknown;
  dispose(): void;
}

export {appendLeaf,leafMesh,appendFernFrond} from './organic-geometry.js';
export type {MeshBatch,LeafOptions,FernOptions} from './organic-geometry.js';

export {iceCaveShell,iceStalactite} from './ice-geometry.js';
export type {CaveSectionField,CaveShellOptions,IcicleOptions} from './ice-geometry.js';

export {sculptNoise3,createMultiscaleField,scatterSculptFeatures,sculptMesh,implicitSurface} from './multiscale-geometry.js';
export type {SculptField,SculptFeatureKind,AnisotropicLayer,StrataField,SculptFeature,MultiscaleFieldOptions,ScatterSculptOptions,SculptOptions,SculptStats,ImplicitSurfaceOptions} from './multiscale-geometry.js';

export {fracturedChunk,snowDrift} from './geological-solids.js';
export type {GeologicalSolidOptions,FracturedChunkOptions,SnowDriftOptions} from './geological-solids.js';

export {createFruit,createBasket,createStall} from './fruit-geometry.js';
export type {FruitType,GeometryRevision,MarketPartRole,MarketPart,FruitOptions,FruitGeometry,BasketOptions,BasketGeometry,StallOptions} from './fruit-geometry.js';

export {createBotanicalFruit,sectionSupports} from './botanical-fruit.js';
export type {BotanicalFruitOptions,BotanicalFruitGeometry} from './botanical-fruit.js';
export {createNautilusShell,createBeachPebble,createBeachGrains} from './nautilus-geometry.js';
export type {NautilusShellOptions,NautilusShellPart,NautilusShell,BeachPebbleOptions,BeachGrainsOptions,BeachGrainGroup} from './nautilus-geometry.js';

export {withSurfacePhase,ensureSurfacePhase,PHASE_REQUIRED_MATERIAL_KINDS,validateMaterialPhaseRequirements} from './surface-phase.js';
export type {SurfacePhaseOptions,MeshWithSurfacePhase,MaterialPhaseFrameLike} from './surface-phase.js';

export {createHarborCrane} from './harbor-crane.js';
export type {HarborCraneOptions,HarborCraneGeometry,HarborCraneInventoryItem} from './harbor-crane.js';
export {createHarborBench,createHarborRailing,createMooringBollard,createHarborBin,createHarborPerson,createFishingRod,createHarborGull,createHarborBuoy,createLifebuoyStand} from './harbor-props.js';
export type {HarborPropOptions,HarborBenchOptions,HarborRailingOptions,HarborBinOptions,HarborPersonOptions,FishingRodOptions,HarborGullOptions,LifebuoyStandOptions} from './harbor-props.js';

/** Generic roughness calibration for an opaque dielectric; preserves other fields. */
export function calibrateDielectricMaterial(material:Material,options?:{offset?:number;scale?:number}):Material;

export {createBryophyteCarpet,makeMossSurfaceSampler} from "./bryophyte-carpet.js";
export type {BryophyteCarpetOptions,MossSurfaceHit} from "./bryophyte-carpet.js";

export {expandMossCanopy} from "./bryophyte-canopy.js";
export {dampWaterGeometry} from './water-geometry.js';
export {createCeramicVase,createCeramicCup,createCeramicSaucer,createCeramicWholeMesh,ceramicSaucerSeat} from './ceramic-geometry.js';
export type {CeramicOptions} from './ceramic-geometry.js';
export {createLinenCloth,createLinenSurface,linenContactHeight} from './linen-geometry.js';
export {createOrganicLinenLift,deformOrganicLinen,createOrganicLinenCloth} from './linen-organic-geometry.js';
export type {OrganicLinenOptions} from './linen-organic-geometry.js';
export {createLighthouse,createLighthouseAssembly,createLighthouseWallMesh,lighthouseInfo} from './lighthouse-geometry.js';
export type {LighthouseOptions,LighthouseInfo} from './lighthouse-geometry.js';
export {createCoastalRock,coastalRockHeight,createCoastalShoreSampler,coastalShoreDistance} from './coastal-rock-geometry.js';
export type {CoastalRockOptions} from './coastal-rock-geometry.js';
export {createStormOcean} from './storm-ocean-geometry.js';
export type {StormOceanOptions,OceanFrameOptions,OceanSample,OceanStats,OceanFoamProfile} from './storm-ocean-geometry.js';
export {createCoastalSlate} from './coastal-slate-geometry.js';
export {createCoastalSlatePlates} from './coastal-slate-plates.js';
export {widenCoastalForeground,createShoreSamplerFromMesh} from './coastal-foreground-geometry.js';
export type {CoastalForegroundOptions} from './coastal-foreground-geometry.js';
export {refineCoastalFlakes} from './coastal-flake-geometry.js';
export type {CoastalFlakeOptions} from './coastal-flake-geometry.js';
export {involuteGearOutline,createInvoluteSpurGear,watchGearAngles,createWatchGearTrain} from './watch-gears.js';
export type {GearOptions,GearOutlineOptions} from './watch-gears.js';
export {perforatedMechanicalPlate,turnedMechanicalProfile,slottedMechanicalScrew,createWatchHousing} from './watch-housing.js';
export type {WatchPlateOptions,WatchScrewOptions,WatchHousingOptions} from './watch-housing.js';
export {createBalanceWheelMesh,createHairspringMesh,createPivotJewelMesh,createWatchBalance} from './watch-balance.js';
export type {WatchBalanceRevision,WatchPivot} from './watch-balance.js';
export {withMachinedGearNormals} from './machined-gear-normals.js';
export {withMachiningPhase} from './machining-phase.js';
export type {MachiningPhaseOptions} from './machining-phase.js';
export {reductionLayout,reductionAngles,createAuxiliaryReduction} from './watch-reduction.js';
export type {ReductionOptions,ReductionLayout} from './watch-reduction.js';
export {contouredMechanicalPlate,createJoinedWatchHousing} from './watch-housing-joined.js';
export type {ContouredMechanicalPlateOptions} from './watch-housing-joined.js';
export {sampleMonotoneContour,createJoinedWatchHousingSmooth} from './watch-housing-joined-smooth.js';
export {createSmoothBalanceCockMesh} from './watch-balance-cock-v2.js';

/** Deterministic procedural water interaction: reusable independent modules. */
export {bakeCoupledFloatingSphere,sphericalCapVolume} from './coupled-water.js';
export type {CoupledWaterLandingEvent,CoupledFloatingSphereOptions,CoupledSphereState,CoupledSurfaceSample,CoupledWaterGrid,CoupledWaterMetrics,CoupledFloatingSphere} from './coupled-water.js';
export {createSphereWaterContact,radialWaterBoundary,buildSphereContactWaterMesh} from './water-contact.js';
export type {SphereWaterContactOptions,SphereWaterContactPoint,SphereWaterContact,SphereContactMeshOptions} from './water-contact.js';
export {createSplashSystem,signedMeshVolume} from './fluid-splash.js';
export type {SplashLandingEvent,SplashStats,SplashOptions,SplashSystem} from './fluid-splash.js';

export {recedingPassageBoxes} from './receding-passage.js';
export type {RecedingPassageOptions,PassageBox} from './receding-passage.js';

export const earthAtmosphere: Readonly<PhysicalAtmosphere>;
export function atmosphereFrameEnabled(frame:Frame):boolean;
export function packAtmosphere(frame:Frame):Float32Array|null;
