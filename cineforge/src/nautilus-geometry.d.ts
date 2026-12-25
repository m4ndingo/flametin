import type { Mesh, Vec3 } from './types.d.ts';
/** Independently reusable mathematical shell. All dimensions in scene units. */
export interface NautilusShellOptions {
  revision?: 'baseline' | 'refined';
  seed?: number;
  turns?: number;
  segments?: number;
  sectionSegments?: number;
  radius?: number;
  growth?: number;
}
export interface NautilusShellPart {
  id: string;
  role: 'pigment' | 'lip' | 'chamber';
  zone: number;
  mesh: Mesh;
}
export interface NautilusShell {
  /** Complete connected indexed shell with true receding hollow chamber. */
  mesh: Mesh;
  /** Material zones, compact views retaining normals from the shared mesh. */
  parts: NautilusShellPart[];
  bounds: { min: Vec3; max: Vec3; dimensions: Vec3 };
  mouthCenter: Vec3;
  mouthAxis: Vec3;
  aperture: Vec3[];
  wallThickness: number;
  chamberLength: number;
  seed: number;
  revision: 'baseline' | 'refined';
}
export declare function createNautilusShell(options?: NautilusShellOptions): NautilusShell;
export interface BeachPebbleOptions { seed?: number; size?: Vec3; detail?: number; }
/** Finite seeded rounded pebble, centred X/Z and supported on its Y=0 base. */
export declare function createBeachPebble(options?: BeachPebbleOptions): Mesh;
export interface BeachGrainsOptions {
  seed?: number;
  count?: number;
  /** xmin, xmax, zmin, zmax */
  region?: readonly [number, number, number, number];
  heightAt?: (x: number,z: number)=>number;
  accept?: (x: number,z: number)=>boolean;
  paletteCount?: number;
}
export interface BeachGrainGroup { id: string; count: number; mesh: Mesh; }
/** Seeded bounded scatter of actual small mineral solids merged by pigment group. */
export declare function createBeachGrains(options?: BeachGrainsOptions): BeachGrainGroup[];
