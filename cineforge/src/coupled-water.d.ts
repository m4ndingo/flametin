/** A deterministic linear free-surface model, not 3D CFD. SI units (m, s, kg). */
export interface CoupledWaterLandingEvent {
  /** Optional splash-system identifier (not interpreted by the solver). */
  id?: string;
  time: number;
  x: number;
  z: number;
  /** Positive local disturbance length scale, metres. */
  radius: number;
  /** Drop volume in m³; optional fallback to derive disturbance height. The pulse is net volume-neutral. */
  volume?: number;
  /** Nonnegative requested disturbance height in metres. Internally bounded. */
  amplitude?: number;
  /** Optional nonnegative energy cap for isolated pulse potential, joules. */
  energy?: number;
  /** Incoming vertical speed (optional splash metadata, not used by the pulse). */
  vy?: number;
}
export interface CoupledFloatingSphereOptions {
  radius?: number;
  densityRatio?: number;
  initialY?: number;
  initialVY?: number;
  release?: number;
  duration?: number;
  gravity?: number;
  waterDensity?: number;
  drag?: number;
  viscous?: number;
  entryDrag?: number;
  surfaceY?: number;
  ballX?: number;
  ballZ?: number;
  /** Grid extents, which must cover the custom wet domain. Defaults to 2.30 m and 1.77 m. */
  basinRadiusX?: number;
  basinRadiusZ?: number;
  /** True for wet points. False blocks adjacent numerical fluxes. Default ellipse. */
  domainContains?: (x: number, z: number) => boolean;
  /** Positive still-water depth in metres; nonpositive values are dry. Default tapered basin. */
  depthAt?: (x: number, z: number) => number;
  /** Integration time step. Default 1/240 s. Explicit CFL and work-budget checks apply. */
  dt?: number;
  /** Square grid cell spacing in metres, default .065. */
  spacing?: number;
  /** Stored surface frames per second, default 24; not the simulation step rate. */
  fps?: number;
  fluidDamping?: number;
  shoreDamping?: number;
  shoreWidth?: number;
  /** Displace changing sphere cap volume into the water when true (default). */
  coupling?: boolean;
  /** Feed local water plane and vertical velocity back into the sphere when true (default). */
  feedback?: boolean;
  sourceRadius?: number;
  sourceWidth?: number;
  sampleRadius?: number;
  sampleWidth?: number;
  /** Optional bounded, volume-neutral local landing disturbances. */
  landingEvents?: readonly CoupledWaterLandingEvent[];
}
export interface CoupledSphereState {
  time: number;
  y: number;
  vy: number;
  fraction: number;
  submergedVolume: number;
  /** Local mean world Y used by spherical-cap buoyancy. */
  waterY: number;
  /** Local predicted fluid-only vertical velocity; not a full flow vector. */
  waterVY: number;
  /** Signed force on the sphere, newtons. */
  dragForce: number;
  buoyancyForce: number;
  /** Seconds since first wet contact, null before contact. */
  impact: number | null;
}
export interface CoupledSurfaceSample {
  /** Whether the point satisfies the wet-domain predicate. */
  wet: boolean;
  /** Elevation relative to still water (metres). */
  height: number;
  /** Absolute world Y of the surface (metres). */
  y: number;
  /** Stored-height time derivative (m/s), not horizontal flow. */
  velocity: number;
  slopeX: number;
  slopeZ: number;
}
export interface CoupledWaterGrid {
  nx: number;
  nz: number;
  dx: number;
  x0: number;
  z0: number;
  /** Row-major mask, 1 for wet and 0 for dry. Do not mutate. */
  readonly mask: Uint8Array;
  /** Row-major still-water depth. Do not mutate. */
  readonly depth: Float64Array;
}
export interface CoupledWaterMetrics {
  cfl: number;
  wetCells: number;
  wetArea: number;
  /** Maximum sampled displaced-volume conservation residual, m³. */
  volumeError: number;
  /** Maximum sampled absolute surface excursion, m. */
  peakEta: number;
  /** Minimum sampled wet depth, m. */
  minDepth: number;
  /** Peak/end dynamic shallow-water energy relative to mean surface rise, J. */
  peakWaveEnergy: number;
  endWaveEnergy: number;
  peakDrag: number;
  peakBuoyancy: number;
  peakSourceRate: number;
  limiterActivations: number;
  sourceLimitActivations: number;
  eventLimitActivations: number;
  landingEventsApplied: number;
  /** Sum of isolated injected pulse energies, J. */
  landingEnergy: number;
  equilibriumError: number;
  finalVY: number;
  sphereVolume: number;
  ballMass: number;
  initialVolume: number;
}
export interface CoupledFloatingSphere {
  readonly radius: number;
  readonly densityRatio: number;
  readonly release: number;
  readonly duration: number;
  readonly surfaceY: number;
  readonly ballX: number;
  readonly ballZ: number;
  /** Absolute time of first wet contact, or null if no contact occurs. */
  readonly contact: number | null;
  /** Alias for contact (absolute time). */
  readonly impact: number | null;
  readonly minY: number;
  readonly maxY: number;
  readonly states: readonly CoupledSphereState[];
  /** Row-major Float32 relative-height snapshots. Do not mutate. */
  readonly frames: readonly Float32Array[];
  readonly frameTimes: readonly number[];
  readonly grid: CoupledWaterGrid;
  readonly metrics: CoupledWaterMetrics;
  /** Interpolated state, time clamped to [0,duration]. */
  at(time: number): CoupledSphereState;
  /** Absolute world Y at XZ. Outside the wet-domain predicate returns still-water level. */
  surfaceAt(time: number, x: number, z: number): number;
  /** Interpolated surface height/velocity/slope, time clamped to [0,duration]. */
  sample(time: number, x: number, z: number): CoupledSurfaceSample;
}
export function sphericalCapVolume(radius: number, height: number): number;
/** Synchronous fixed-step bake; no work is performed by importing this module. */
export function bakeCoupledFloatingSphere(options?: CoupledFloatingSphereOptions): CoupledFloatingSphere;
