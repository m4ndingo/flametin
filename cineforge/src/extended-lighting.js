/** Extended local lighting (up to 16 point/spot lights) and opt-in volumetric
 * scattering uniforms. Keeps the legacy 448-byte WebGPU Params ABI untouched. */
export const MAX_EXTENDED_LIGHTS = 16;
// Header (16 B) + volParams (16 B) + volColor (16 B) + 16 * 3 vec4f (768 B) = 816 B.
export const EXTENDED_LIGHTING_UNIFORM_BYTES = 816;

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const srgbToLinear = x => x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
const parseRgb = (c, fallback) => {
  if (typeof c === 'string' && /^#[\da-f]{6}$/i.test(c)) {
    return [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255);
  }
  if (Array.isArray(c) || ArrayBuffer.isView(c)) {
    if (c.length === 3 && Array.from(c).every(Number.isFinite)) {
      return Array.from(c, v => clamp(v, 0, 1));
    }
  }
  return fallback.slice();
};

/** Normalize optional spotlight cone fields on a local light descriptor.
 * Omnidirectional point lights return cosInner = cosOuter = -2. */
export function normalizeSpotLight(light) {
  if (!light || light.direction === undefined || light.direction === null) {
    if (light?.innerAngle !== undefined || light?.outerAngle !== undefined) {
      throw new RangeError('Invalid spot light: innerAngle/outerAngle require a direction vector');
    }
    return { isSpot: false, direction: [0, -1, 0], cosInner: -2, cosOuter: -2 };
  }
  const d = light.direction;
  if (!d || d.length !== 3 || !Array.from(d).every(Number.isFinite)) {
    throw new RangeError('Invalid spot light: direction must be a finite 3-vector');
  }
  const len = Math.hypot(d[0], d[1], d[2]);
  if (!(len > 1e-8)) {
    throw new RangeError('Invalid spot light: direction must be nonzero');
  }
  const dir = [d[0] / len, d[1] / len, d[2] / len];
  const outer = light.outerAngle === undefined ? 0.55 : light.outerAngle;
  const inner = light.innerAngle === undefined ? Math.min(0.35, outer * 0.72) : light.innerAngle;
  if (!Number.isFinite(inner) || !Number.isFinite(outer) || inner < 0 || outer <= 0 || outer > Math.PI || inner > outer) {
    throw new RangeError('Invalid spot light: expected 0 <= innerAngle <= outerAngle <= pi and outerAngle > 0');
  }
  return { isSpot: true, direction: dir, cosInner: Math.cos(inner), cosOuter: Math.cos(outer) };
}

/** Parse opt-in volumetric fog / light shaft settings. Zero/falsy retains exact legacy output. */
export function volumetricFogUniforms(environment = {}) {
  const raw = environment?.volumetricFog;
  const fallbackColor = parseRgb(environment?.fogColor, [0.45, 0.5, 0.58]);
  if (raw === undefined || raw === null || raw === false || raw === 0) {
    return {
      enabled: false,
      density: 0,
      scattering: 0,
      anisotropy: 0.62,
      color: fallbackColor,
      maxDistance: 35,
      heightFalloff: 0.06,
      steps: 16,
      sunShafts: true,
      localShafts: true,
    };
  }
  if (raw === true) {
    return {
      enabled: true,
      density: 0.025,
      scattering: 1.0,
      anisotropy: 0.62,
      color: fallbackColor,
      maxDistance: 35,
      heightFalloff: 0.06,
      steps: 16,
      sunShafts: true,
      localShafts: true,
    };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new TypeError('volumetricFog requires a boolean or configuration object');
  }
  if (raw.enabled === false) {
    return {
      enabled: false,
      density: 0,
      scattering: 0,
      anisotropy: 0.62,
      color: fallbackColor,
      maxDistance: 35,
      heightFalloff: 0.06,
      steps: 16,
      sunShafts: true,
      localShafts: true,
    };
  }
  const density = raw.density === undefined ? 0.025 : raw.density;
  const scattering = raw.scattering === undefined ? 1.0 : raw.scattering;
  const anisotropy = raw.anisotropy === undefined ? 0.62 : raw.anisotropy;
  const maxDistance = raw.maxDistance === undefined ? 35 : raw.maxDistance;
  const heightFalloff = raw.heightFalloff === undefined ? 0.06 : raw.heightFalloff;
  const steps = raw.steps === undefined ? 16 : raw.steps;
  const sunShafts = raw.sunShafts !== false;
  const localShafts = raw.localShafts !== false;
  if (
    ![density, scattering, anisotropy, maxDistance, heightFalloff, steps].every(Number.isFinite) ||
    density < 0 || scattering < 0 || anisotropy < -0.92 || anisotropy > 0.92 ||
    maxDistance <= 0.1 || heightFalloff < 0 || !Number.isInteger(steps) || steps < 4 || steps > 32
  ) {
    throw new RangeError('Invalid volumetricFog options');
  }
  const color = raw.color === undefined ? fallbackColor : parseRgb(raw.color, fallbackColor);
  const enabled = density > 0 && scattering > 0 && (sunShafts || localShafts);
  return {
    enabled,
    density: clamp(density, 0, 2),
    scattering: clamp(scattering, 0, 8),
    anisotropy: clamp(anisotropy, -0.92, 0.92),
    color,
    maxDistance: clamp(maxDistance, 0.5, 250),
    heightFalloff: clamp(heightFalloff, 0, 2),
    steps,
    sunShafts,
    localShafts,
  };
}

/** True iff the frame requires the extended lighting / volumetric GPU uniform buffer. */
export function extendedLightingFrameEnabled(frame) {
  if (!frame || typeof frame !== 'object') return false;
  const lights = Array.isArray(frame.lights) ? frame.lights : [];
  const hasExtendedCount = lights.length > 8;
  const hasSpot = lights.some(l => l && l.direction !== undefined && l.direction !== null);
  const vol = volumetricFogUniforms(frame.environment);
  return hasExtendedCount || hasSpot || vol.enabled;
}

/** Pack extended lighting (up to 16 omni/spot lights) + volumetric scattering parameters. */
export function packExtendedLighting(frame) {
  const buf = new Float32Array(EXTENDED_LIGHTING_UNIFORM_BYTES / 4);
  const u = new Uint32Array(buf.buffer);
  const lights = Array.isArray(frame?.lights) ? frame.lights.slice(0, MAX_EXTENDED_LIGHTS) : [];
  const vol = volumetricFogUniforms(frame?.environment);
  const flags = (vol.sunShafts ? 1 : 0) | (vol.localShafts ? 2 : 0);
  u.set([lights.length, vol.steps, flags, 0], 0);
  buf.set([vol.enabled ? vol.density : 0, vol.anisotropy, vol.maxDistance, vol.heightFalloff], 4);
  buf.set([...vol.color.map(srgbToLinear), vol.enabled ? vol.scattering : 0], 8);
  for (let i = 0; i < lights.length; i++) {
    const l = lights[i];
    const spot = normalizeSpotLight(l);
    const rgb = parseRgb(l.color, [1, 1, 1]).map(srgbToLinear);
    const off = 12 + i * 12;
    buf.set([l.position[0], l.position[1], l.position[2], l.intensity], off);
    buf.set([rgb[0], rgb[1], rgb[2], spot.cosInner], off + 4);
    buf.set([spot.direction[0], spot.direction[1], spot.direction[2], spot.cosOuter], off + 8);
  }
  return buf;
}
