/** Generic continuous scalar carried by each vertex, interpolated at the
 * hit/fragment. The mesh remains unchanged; individual materials choose how
 * to interpret the phase. Coordinate is in radians by convention. */
export const PHASE_REQUIRED_MATERIAL_KINDS = Object.freeze([
  'shell-nacre',
  'shell-nacre-interior',
  'phase-pigment-worn',
  'phase-laminate-worn',
  'machined-metal',
  'brushed-metal',
]);

const PHASE_REQUIRED_SET = new Set(PHASE_REQUIRED_MATERIAL_KINDS);

export function withSurfacePhase(mesh, valuesOrFunction) {
  if (!mesh?.positions || mesh.positions.length % 3 !== 0 || !mesh.indices || !mesh.normals) {
    throw TypeError('Expected indexed mesh with positions/normals');
  }
  const count = mesh.positions.length / 3;
  const phase = new Float32Array(count);
  if (typeof valuesOrFunction === 'function') {
    for (let i = 0; i < count; i++) {
      phase[i] = valuesOrFunction([mesh.positions[3 * i], mesh.positions[3 * i + 1], mesh.positions[3 * i + 2]], i, mesh);
    }
  } else {
    if (!valuesOrFunction || valuesOrFunction.length !== count) {
      throw RangeError('Surface phase requires one value per vertex');
    }
    phase.set(valuesOrFunction);
  }
  if (!phase.every(Number.isFinite)) throw Error('Surface phase must contain finite values');
  return { ...mesh, surfacePhase: phase };
}

/** Return the mesh unchanged if it already has a valid finite surfacePhase/growth
 * array; otherwise attach a deterministic continuous phase from vertex coordinates. */
export function ensureSurfacePhase(mesh, { mode = 'planar', scale = 1 } = {}) {
  if (!mesh?.positions || mesh.positions.length % 3 !== 0 || !mesh.indices || !mesh.normals) {
    throw TypeError('Expected indexed mesh with positions/normals');
  }
  const count = mesh.positions.length / 3;
  const existing = mesh.surfacePhase ?? mesh.growth;
  if (existing instanceof Float32Array && existing.length === count && existing.every(Number.isFinite)) {
    return mesh;
  }
  if (!Number.isFinite(scale) || scale <= 0) throw RangeError('Surface phase scale must be a positive finite number');
  if (mode === 'radial') {
    return withSurfacePhase(mesh, ([x, y, z]) => Math.atan2(z, x) + y * 0.5 * scale);
  }
  if (mode === 'planar') {
    return withSurfacePhase(mesh, ([x, y, z]) => (x * 0.85 + y * 1.15 + z * 0.65) * scale);
  }
  throw RangeError('Unknown ensureSurfacePhase mode: ' + mode);
}

/** Validate that every visible object using a phase-dependent material provides
 * a valid finite surfacePhase/growth vertex attribute before WebGPU packing. */
export function validateMaterialPhaseRequirements(frame) {
  const objects = frame?.objects;
  if (!Array.isArray(objects)) return frame;
  for (let i = 0; i < objects.length; i++) {
    const o = objects[i];
    if (!o || o.visible === false || !o.mesh) continue;
    const kind = o.material?.kind ?? o.material?.materialName;
    if (!PHASE_REQUIRED_SET.has(kind)) continue;
    const growth = o.mesh.surfacePhase ?? o.mesh.growth;
    const count = (o.mesh.positions?.length ?? 0) / 3;
    if (!(growth instanceof Float32Array) || growth.length !== count || !growth.every(Number.isFinite)) {
      const helper = kind === 'machined-metal' || kind === 'brushed-metal' ? 'withMachiningPhase(mesh)' : 'withSurfacePhase(mesh) or ensureSurfacePhase(mesh)';
      throw new Error(`Material "${kind}" on object #${i} requires one finite surface phase per vertex (wrap mesh with ${helper})`);
    }
  }
  return frame;
}
