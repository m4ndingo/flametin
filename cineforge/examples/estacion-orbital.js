// ORBITA · Estación Espacial Helios-IV en órbita terrestre baja (10 s, 24 fps, 16:9).
// Lookdev fotográfico orbital: escala monumental, asimetría aeroespacial,
// metales cepillados/mecanizados (anisotropía GGX con surfacePhase), lámina MLI
// dorada facetada geométricamente, paneles fotovoltaicos grafito-bronce y Tierra
// con perspectiva atmosférica de limbo. 100 % procedural, sin activos externos.
import {
  Film, box, sphere, cylinder, torus, lathe, roundedBox, sweep, mesh,
  material, seeded, clamp, smooth, mix, fbm, withMachiningPhase, withSurfacePhase
} from '../src/engine.js';
import { add, sub, cross, dot, normalize, scale } from '../src/math.js';

const PI = Math.PI;
const TAU = PI * 2;
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const ease = t => smooth(clamp(t, 0, 1));

// ---------------------------------------------------------------------------
// Mesh builder helper: merges transformed sub-meshes per material + optional
// machining surfacePhase for anisotropic brushed/machined metals.
// ---------------------------------------------------------------------------
function createBuilder() {
  const groups = new Map();
  const group = mat => {
    let g = groups.get(mat);
    if (!g) { g = { p: [], n: [], i: [] }; groups.set(mat, g); }
    return g;
  };
  const basisIdentity = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

  function rotBasis(rx, ry, rz) {
    const cx = Math.cos(rx), sx = Math.sin(rx);
    const cy = Math.cos(ry), sy = Math.sin(ry);
    const cz = Math.cos(rz), sz = Math.sin(rz);
    return [
      [cz * cy, sz * cy, -sy],
      [cz * sy * sx - sz * cx, sz * sy * sx + cz * cx, cy * sx],
      [cz * sy * cx + sz * sx, sz * sy * cx - cz * sx, cy * cx]
    ];
  }

  function append(src, mat, pos = [0, 0, 0], sc = [1, 1, 1], rot = [0, 0, 0], customBasis = null) {
    const g = group(mat);
    const base = g.p.length / 3;
    const ax = customBasis || ((rot[0] || rot[1] || rot[2]) ? rotBasis(rot[0], rot[1], rot[2]) : basisIdentity);
    const sx = typeof sc === 'number' ? sc : sc[0];
    const sy = typeof sc === 'number' ? sc : sc[1];
    const sz = typeof sc === 'number' ? sc : sc[2];
    const p = src.positions, n = src.normals;
    for (let j = 0; j < p.length; j += 3) {
      const px = p[j] * sx, py = p[j + 1] * sy, pz = p[j + 2] * sz;
      g.p.push(
        pos[0] + ax[0][0] * px + ax[1][0] * py + ax[2][0] * pz,
        pos[1] + ax[0][1] * px + ax[1][1] * py + ax[2][1] * pz,
        pos[2] + ax[0][2] * px + ax[1][2] * py + ax[2][2] * pz
      );
      const nx = n[j] / sx, ny = n[j + 1] / sy, nz = n[j + 2] / sz;
      const wx = ax[0][0] * nx + ax[1][0] * ny + ax[2][0] * nz;
      const wy = ax[0][1] * nx + ax[1][1] * ny + ax[2][1] * nz;
      const wz = ax[0][2] * nx + ax[1][2] * ny + ax[2][2] * nz;
      const len = Math.hypot(wx, wy, wz) || 1;
      g.n.push(wx / len, wy / len, wz / len);
    }
    for (let k = 0; k < src.indices.length; k++) g.i.push(src.indices[k] + base);
  }

  function addRod(srcCyl, mat, a, b, r) {
    const d = sub(b, a);
    const len = Math.hypot(d[0], d[1], d[2]);
    if (len < 1e-6) return;
    const yAxis = [d[0] / len, d[1] / len, d[2] / len];
    const ref = Math.abs(yAxis[1]) > 0.92 ? [1, 0, 0] : [0, 1, 0];
    const xAxis = normalize(cross(ref, yAxis));
    const zAxis = cross(xAxis, yAxis);
    const mid = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
    append(srcCyl, mat, mid, [r, len, r], [0, 0, 0], [xAxis, yAxis, zAxis]);
  }

  function build(castShadow = true, prefix = 'part', phaseAxis = [0, 0, 1]) {
    const parts = [];
    let idx = 0;
    for (const [mat, g] of groups.entries()) {
      if (!g.i.length) continue;
      let built = mesh(g.p, g.i, g.n);
      if (mat.kind === 'brushed-metal' || mat.kind === 'machined-metal') {
        built = withMachiningPhase(built, {
          mode: 'parallel',
          axis: phaseAxis,
          pitch: mat.kind === 'machined-metal' ? 0.055 : 0.09
        });
      }
      parts.push({
        id: `${prefix}-${idx++}`,
        mesh: built,
        material: mat,
        castShadow
      });
    }
    return parts;
  }

  return { append, addRod, build };
}

// Geometrically crinkled multi-layer insulation (MLI Kapton foil) with flat
// faceted normals so hard space sunlight sparkles across real crumpled facets!
function makeCrinkledBox(w, h, d, subdiv = 4, amp = 0.022, seed = 101) {
  const base = roundedBox(w, h, d, Math.min(w, h, d) * 0.08, subdiv);
  const p = base.positions, idx = base.indices;
  const displaced = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    const n1 = fbm(x * 7.5 + z * 3.1, y * 7.5 - x * 2.4, 3, seed) - 0.5;
    const n2 = fbm(z * 11.2 - y * 4.7, x * 9.8 + y * 5.2, 2, seed + 47) - 0.5;
    const dOff = (n1 * 0.65 + n2 * 0.35) * amp * 2.2;
    displaced[i] = x + base.normals[i] * dOff;
    displaced[i + 1] = y + base.normals[i + 1] * dOff;
    displaced[i + 2] = z + base.normals[i + 2] * dOff;
  }
  // Unweld triangles for crisp metallic foil crinkle facets
  const fp = new Float32Array(idx.length * 3);
  const fn = new Float32Array(idx.length * 3);
  const fi = new Uint32Array(idx.length);
  for (let k = 0; k < idx.length; k += 3) {
    const a = idx[k] * 3, b = idx[k + 1] * 3, c = idx[k + 2] * 3;
    const ax = displaced[a], ay = displaced[a + 1], az = displaced[a + 2];
    const bx = displaced[b], by = displaced[b + 1], bz = displaced[b + 2];
    const cx = displaced[c], cy = displaced[c + 1], cz = displaced[c + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const o = k * 3;
    fp[o] = ax; fp[o + 1] = ay; fp[o + 2] = az;
    fp[o + 3] = bx; fp[o + 4] = by; fp[o + 5] = bz;
    fp[o + 6] = cx; fp[o + 7] = cy; fp[o + 8] = cz;
    for (let q = 0; q < 3; q++) {
      fn[o + q * 3] = nx; fn[o + q * 3 + 1] = ny; fn[o + q * 3 + 2] = nz;
      fi[k + q] = k + q;
    }
  }
  return mesh(fp, fi, fn);
}

function makeCrinkledCollar(r, h, segs = 28, rings = 6, amp = 0.028, seed = 211) {
  const p = [], idx = [];
  for (let j = 0; j <= rings; j++) {
    const v = j / rings;
    const y = (v - 0.5) * h;
    for (let k = 0; k < segs; k++) {
      const a = -TAU * (k / segs);
      const ca = Math.cos(a), sa = Math.sin(a);
      const crinkle = (fbm(ca * 5.2 + v * 4.5, sa * 5.2 - v * 3.8, 3, seed) - 0.5) * amp * 2.0;
      const rr = r + crinkle;
      p.push(rr * ca, y, rr * sa);
    }
  }
  for (let j = 0; j < rings; j++) {
    for (let k = 0; k < segs; k++) {
      const k1 = (k + 1) % segs;
      const a = j * segs + k, b = j * segs + k1, c = (j + 1) * segs + k, d = (j + 1) * segs + k1;
      idx.push(a, b, d, a, d, c);
    }
  }
  // Unweld for crisp crumpled foil highlights
  const fp = new Float32Array(idx.length * 3);
  const fn = new Float32Array(idx.length * 3);
  const fi = new Uint32Array(idx.length);
  for (let k = 0; k < idx.length; k += 3) {
    const a = idx[k] * 3, b = idx[k + 1] * 3, c = idx[k + 2] * 3;
    const ax = p[a], ay = p[a + 1], az = p[a + 2];
    const bx = p[b], by = p[b + 1], bz = p[b + 2];
    const cx = p[c], cy = p[c + 1], cz = p[c + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const o = k * 3;
    fp[o] = ax; fp[o + 1] = ay; fp[o + 2] = az;
    fp[o + 3] = bx; fp[o + 4] = by; fp[o + 5] = bz;
    fp[o + 6] = cx; fp[o + 7] = cy; fp[o + 8] = cz;
    for (let q = 0; q < 3; q++) {
      fn[o + q * 3] = nx; fn[o + q * 3 + 1] = ny; fn[o + q * 3 + 2] = nz;
      fi[k + q] = k + q;
    }
  }
  return mesh(fp, fi, fn);
}

// Extract Rz*Ry*Rx Euler angles from an orthonormal basis [bx, by, bz]
function basisToEuler(bx, by, bz) {
  const ry = Math.asin(clamp(-bx[2], -1, 1));
  const cy = Math.cos(ry);
  if (Math.abs(cy) > 1e-5) {
    const rx = Math.atan2(by[2], bz[2]);
    const rz = Math.atan2(bx[1], bx[0]);
    return [rx, ry, rz];
  }
  return [0, ry, Math.atan2(-by[0], by[1])];
}

// Exact marching-triangle iso-contour splitter
function lerpVert(a, b, t) {
  const nx = a.nx + (b.nx - a.nx) * t;
  const ny = a.ny + (b.ny - a.ny) * t;
  const nz = a.nz + (b.nz - a.nz) * t;
  const nLen = Math.hypot(nx, ny, nz) || 1;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    nx: nx / nLen,
    ny: ny / nLen,
    nz: nz / nLen,
    v: a.v + (b.v - a.v) * t,
    m: a.m + (b.m - a.m) * t,
    h: a.h + (b.h - a.h) * t
  };
}

function splitTriByThreshold(tri, T, belowOut, aboveOut) {
  const [a, b, c] = tri;
  const ba = a.v >= T, bb = b.v >= T, bc = c.v >= T;
  const count = (ba ? 1 : 0) + (bb ? 1 : 0) + (bc ? 1 : 0);
  if (count === 0) { belowOut.push(tri); return; }
  if (count === 3) { aboveOut.push(tri); return; }
  let v0, v1, v2, loneAbove;
  if (count === 1) {
    loneAbove = true;
    if (ba) { v0 = a; v1 = b; v2 = c; }
    else if (bb) { v0 = b; v1 = c; v2 = a; }
    else { v0 = c; v1 = a; v2 = b; }
  } else {
    loneAbove = false;
    if (!ba) { v0 = a; v1 = b; v2 = c; }
    else if (!bb) { v0 = b; v1 = c; v2 = a; }
    else { v0 = c; v1 = a; v2 = b; }
  }
  const t1 = clamp((T - v0.v) / (v1.v - v0.v || 1e-9), 0.001, 0.999);
  const t2 = clamp((T - v0.v) / (v2.v - v0.v || 1e-9), 0.001, 0.999);
  const q1 = lerpVert(v0, v1, t1);
  const q2 = lerpVert(v0, v2, t2);
  const loneTri = [v0, q1, q2];
  const quadA = [q1, v1, v2];
  const quadB = [q1, v2, q2];
  if (loneAbove) {
    aboveOut.push(loneTri);
    belowOut.push(quadA, quadB);
  } else {
    belowOut.push(loneTri);
    aboveOut.push(quadA, quadB);
  }
}

function splitTriList(tris, T) {
  const below = [], above = [];
  for (let i = 0; i < tris.length; i++) splitTriByThreshold(tris[i], T, below, above);
  return [below, above];
}

function packTrisToMesh(tris) {
  const p = new Float32Array(tris.length * 9);
  const n = new Float32Array(tris.length * 9);
  const idx = new Uint32Array(tris.length * 3);
  for (let i = 0; i < tris.length; i++) {
    const tri = tris[i];
    for (let k = 0; k < 3; k++) {
      const v = tri[k];
      const o = (i * 3 + k) * 3;
      p[o] = v.x; p[o + 1] = v.y; p[o + 2] = v.z;
      n[o] = v.nx; n[o + 1] = v.ny; n[o + 2] = v.nz;
      idx[i * 3 + k] = i * 3 + k;
    }
  }
  return mesh(p, idx, n);
}

// ---------------------------------------------------------------------------
// Palette & Calibrated Aerospace PBR Materials (using brushed-metal,
// machined-metal, mineral-microfacet-varied & faceted Kapton gold!)
// ---------------------------------------------------------------------------
const M = {
  // Multi-tonal aerospace hulls (subtle woven/anisotropic finish — never rocky stucco!)
  betaWhite: material('#d8d6cf', { roughness: 0.46, metallic: 0.12, grain: 0.06, kind: 'mineral-microfacet-varied' }),
  betaWarm: material('#c8c4bb', { roughness: 0.50, metallic: 0.14, grain: 0.08, kind: 'mineral-microfacet-varied' }),
  hullSilver: material('#b2bac4', { roughness: 0.28, metallic: 0.90, grain: 0.28, kind: 'brushed-metal' }),
  tiMachined: material('#8e97a3', { roughness: 0.24, metallic: 0.92, grain: 0.32, kind: 'machined-metal' }),
  trussAlum: material('#bcc2ca', { roughness: 0.32, metallic: 0.84, grain: 0.24, kind: 'brushed-metal' }),
  darkAlloy: material('#3c434d', { roughness: 0.36, metallic: 0.84, grain: 0.22, kind: 'brushed-metal' }),
  matteCarbon: material('#22262c', { roughness: 0.68, metallic: 0.16, grain: 0.18 }),

  // Real crinkled gold MLI Kapton foil (high-density crumpled facets + tight specular!)
  goldMli: material('#ebb23a', { roughness: 0.17, metallic: 0.96, grain: 0.06, kind: 'brass' }),
  copperRing: material('#bc743c', { roughness: 0.22, metallic: 0.92, grain: 0.24, kind: 'machined-metal' }),

  // Realistic NASA/ISS dark bronze-graphite solar photovoltaic cells & fine copper grid
  solarWafer: material('#1e1917', { roughness: 0.19, metallic: 0.72, grain: 0.08 }),
  solarAlt: material('#26201c', { roughness: 0.23, metallic: 0.66, grain: 0.10 }),
  solarGrid: material('#8f6f4c', { roughness: 0.32, metallic: 0.82, grain: 0.12, kind: 'brass' }),
  solarBack: material('#2a2d33', { roughness: 0.56, metallic: 0.32, grain: 0.14 }),

  // High-albedo white thermal control radiators
  radiatorWhite: material('#e4e7ec', { roughness: 0.34, metallic: 0.10, grain: 0.08 }),
  radiatorShade: material('#cfd5de', { roughness: 0.40, metallic: 0.14, grain: 0.10 }),
  heatShield: material('#242224', { roughness: 0.84, metallic: 0.06, grain: 0.42 }),

  // Subtle realistic scale interior lights & tiny dark armored viewports
  portholeDark: material('#0a111a', { roughness: 0.08, metallic: 0.35, grain: 0.02 }),
  cabinWarm: material('#ffcf86', { roughness: 0.25, metallic: 0.0, emissive: 2.2, kind: 'emissive' }),
  cabinSoft: material('#b8dcff', { roughness: 0.25, metallic: 0.0, emissive: 1.5, kind: 'emissive' }),
  beaconRed: material('#ff3324', { roughness: 0.2, metallic: 0.0, emissive: 4.4, kind: 'emissive' }),
  beaconGreen: material('#22ee78', { roughness: 0.2, metallic: 0.0, emissive: 4.4, kind: 'emissive' }),
  beaconWhite: material('#eef6ff', { roughness: 0.2, metallic: 0.0, emissive: 4.8, kind: 'emissive' }),
  beaconDim: material('#2a3038', { roughness: 0.45, metallic: 0.2, emissive: 0.0 }),

  // Continuous shader-driven orbital Earth, translucent clouds & spherical Rayleigh atmosphere
  planetSurface: material('#22588c', { kind: 'planetary-surface', roughness: 0.5, metallic: 0.0, grain: 0.95 }),
  planetClouds: material('#f0f5fb', { kind: 'orbital-clouds', roughness: 0.92, metallic: 0.0, grain: 0.90, opacity: 0.92 }),
  planetAtmo: material('#2474e8', { kind: 'atmosphere-shell', roughness: 1.0, metallic: 0.0, emissive: 1.45, opacity: 0.95 }),

  // Subtle realistic pinpoint stars (only faint/crisp specs visible in space exposure)
  starBlue: material('#a8d0ff', { roughness: 1, emissive: 2.2, kind: 'emissive' }),
  starWhite: material('#e8eef8', { roughness: 1, emissive: 1.7, kind: 'emissive' }),
  starWarm: material('#f5dbb2', { roughness: 1, emissive: 1.4, kind: 'emissive' }),
  starFaint: material('#7e94b2', { roughness: 1, emissive: 0.75, kind: 'emissive' }),
};

// Shared unit primitives
const uBox = box(1, 1, 1);
const uBevel = roundedBox(1, 1, 1, 0.12, 2);
const uCyl = cylinder(1, 1, 1, 24);
const uCylLow = cylinder(1, 1, 1, 8);
const uSphere = sphere(1, 18, 12);
const uOcta = sphere(1, 4, 2);

// High-detail geometrically crinkled MLI foil meshes (dense sharp metallic facets!)
const mliBoxA = makeCrinkledBox(0.86, 0.40, 0.76, 6, 0.032, 301);
const mliBoxB = makeCrinkledBox(0.56, 0.30, 0.44, 5, 0.026, 419);
const mliCollarHub = makeCrinkledCollar(1.36, 0.62, 42, 9, 0.034, 521);
const mliCollarPort = makeCrinkledCollar(0.68, 0.36, 28, 6, 0.024, 631);
const mliTank = makeCrinkledBox(0.68, 0.68, 0.84, 6, 0.036, 743);

// ---------------------------------------------------------------------------
// 1. CONTINUOUS SHADER-DRIVEN EARTH + TRANSLUCENT CLOUDS + RAYLEIGH SHELL
// ---------------------------------------------------------------------------
const EARTH_R = 440;
const CLOUD_R = 442.4;
const ATMO_R = 453.5;
const EARTH_CENTER = [0, -496, -42];

function buildSphericalDome(radius, segs = 64, span = 0.95, withPhase = true) {
  const stride = segs + 1;
  const p = [], n = [], idx = [];
  for (let j = 0; j <= segs; j++) {
    const v = (j / segs) * 2 - 1;
    for (let k = 0; k <= segs; k++) {
      const u = (k / segs) * 2 - 1;
      const tx = u * span, tz = v * span;
      const invLen = 1 / Math.hypot(tx, 1.0, tz);
      const nx = tx * invLen, ny = invLen, nz = tz * invLen;
      p.push(nx * radius, ny * radius, nz * radius);
      n.push(nx, ny, nz);
    }
  }
  for (let j = 0; j < segs; j++) {
    for (let k = 0; k < segs; k++) {
      const a = j * stride + k, b = a + 1, c = a + stride, d = c + 1;
      idx.push(a, d, b, a, c, d);
    }
  }
  const m = mesh(p, idx, n);
  return withPhase ? withSurfacePhase(m, pt => 2.0 + pt[2] / radius) : m;
}

function buildEarthAndClouds() {
  return {
    earthParts: [{ id: 'earth-surface', mesh: buildSphericalDome(EARTH_R, 64, 0.95, true), material: M.planetSurface, castShadow: false }],
    cloudParts: [{ id: 'earth-clouds', mesh: buildSphericalDome(CLOUD_R, 56, 0.95, true), material: M.planetClouds, castShadow: false }]
  };
}

function buildAtmosphereRings() {
  return [{ id: 'earth-atmosphere', mesh: buildSphericalDome(ATMO_R, 64, 1.05, false), material: M.planetAtmo, castShadow: false }];
}

// Subtle realistic starfield (smaller pinpoints matching sunlit orbital camera exposure)
function buildStarfield() {
  const rng = seeded(20260412);
  const b = createBuilder();
  const mats = [M.starBlue, M.starWhite, M.starWarm, M.starFaint];
  const R = 980;
  for (let i = 0; i < 680; i++) {
    const u = rng() * 2 - 1;
    const th = rng() * TAU;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    const pos = [R * s * Math.cos(th), R * u, R * s * Math.sin(th)];
    const r = rng();
    const mat = r < 0.14 ? mats[0] : r < 0.42 ? mats[1] : r < 0.62 ? mats[2] : mats[3];
    const size = (r < 0.05 ? 1.05 : 0.42 + rng() * 0.46);
    b.append(uOcta, mat, pos, [size, size, size]);
  }
  return b.build(false, 'stars');
}

// ---------------------------------------------------------------------------
// 2. SPACE STATION HELIOS-IV — MONUMENTAL SCALE & ASYMMETRIC AEROSPACE DETAIL
// ---------------------------------------------------------------------------
function buildStationCore() {
  const b = createBuilder();

  // --- A. Brushed-Aluminum Integrated Truss Backbone (X in [-13.6, +13.6]) ---
  const trussHalf = 0.56;
  const bayLen = 1.36;
  const bays = 20;
  const xStart = -bays * bayLen * 0.5;
  const corners = [
    [trussHalf, trussHalf],
    [-trussHalf, trussHalf],
    [-trussHalf, -trussHalf],
    [trussHalf, -trussHalf]
  ];
  // 4 brushed aluminum longeron rails + central utility spine
  for (const [cy, cz] of corners) {
    b.addRod(uCylLow, M.trussAlum, [xStart, cy, cz], [-xStart, cy, cz], 0.052);
  }
  // Longitudinal umbilical tray along the forward face of the truss (just like ISS S0/P1/S1!)
  b.append(uBox, M.betaWarm, [-7.2, 0.0, 0.58], [10.6, 0.34, 0.12]);
  b.append(uBox, M.betaWhite, [7.2, 0.0, 0.58], [10.6, 0.34, 0.12]);
  b.addRod(uCylLow, M.tiMachined, [-12.2, 0.24, 0.64], [12.2, 0.24, 0.64], 0.026);
  b.addRod(uCylLow, M.tiMachined, [-12.2, -0.24, 0.64], [12.2, -0.24, 0.64], 0.026);

  for (let k = 0; k <= bays; k++) {
    const x = xStart + k * bayLen;
    const inHub = Math.abs(x) < 1.25;
    if (!inHub) {
      for (let c = 0; c < 4; c++) {
        const [y0, z0] = corners[c], [y1, z1] = corners[(c + 1) % 4];
        b.addRod(uCylLow, M.trussAlum, [x, y0, z0], [x, y1, z1], 0.036);
      }
      for (const [cy, cz] of corners) {
        b.append(uBevel, M.tiMachined, [x, cy, cz], [0.13, 0.13, 0.13]);
      }
    }
    if (k < bays) {
      const x1 = x + bayLen;
      if (Math.abs((x + x1) * 0.5) < 1.30) continue;
      for (let c = 0; c < 4; c++) {
        const [y0, z0] = corners[c], [y1, z1] = corners[(c + 1) % 4];
        if ((k + c) % 2 === 0) {
          b.addRod(uCylLow, M.hullSilver, [x, y0, z0], [x1, y1, z1], 0.026);
        } else {
          b.addRod(uCylLow, M.hullSilver, [x1, y0, z0], [x, y1, z1], 0.026);
        }
      }
    }
  }

  // Asymmetric external avionics boxes, radiator pumps & faceted gold MLI ORUs along truss
  const trussOrus = [
    [-2.5, 0.72, 0.05, 'white'], [-4.2, 0.74, -0.04, 'mli'], [-5.2, -0.74, 0.08, 'silver'],
    [-8.1, 0.72, 0.10, 'white'], [-10.0, -0.72, -0.05, 'dark'],
    [2.4, 0.74, -0.04, 'mli'], [3.9, 0.72, 0.08, 'white'], [4.8, -0.72, -0.08, 'white'],
    [8.2, 0.74, -0.06, 'silver'], [10.4, 0.70, 0.12, 'mli']
  ];
  for (const [ox, oy, oz, kind] of trussOrus) {
    if (kind === 'mli') {
      b.append(mliBoxA, M.goldMli, [ox, oy, oz], [1, 1, 1]);
      b.append(uBox, M.tiMachined, [ox, oy, oz + 0.40], [0.58, 0.18, 0.05]);
    } else if (kind === 'white') {
      b.append(uBevel, M.betaWhite, [ox, oy, oz], [0.92, 0.42, 0.80]);
      b.append(uBox, M.darkAlloy, [ox, oy, oz + 0.41], [0.64, 0.16, 0.05]);
      b.append(uCyl, M.tiMachined, [ox + 0.30, oy + 0.24, oz], [0.06, 0.14, 0.06]);
    } else if (kind === 'silver') {
      b.append(uBevel, M.hullSilver, [ox, oy, oz], [0.78, 0.38, 0.72]);
      b.append(mliBoxB, M.goldMli, [ox, oy + 0.28, oz], [0.7, 0.65, 0.7]);
    } else {
      b.append(uBevel, M.darkAlloy, [ox, oy, oz], [0.82, 0.36, 0.74]);
      b.append(uBox, M.betaWarm, [ox, oy, oz + 0.38], [0.52, 0.18, 0.06]);
    }
  }

  // Solar Alpha Rotary Joints (SARJs) at X = +-6.8 (machined titanium & copper drive rings)
  for (const sx of [-1, 1]) {
    const sarjX = sx * 6.80;
    const sarjRing = lathe([
      [0.64, -0.24], [0.98, -0.24], [1.08, -0.15], [1.08, 0.15],
      [0.98, 0.24], [0.64, 0.24], [0.64, -0.24]
    ], 36);
    b.append(sarjRing, M.tiMachined, [sarjX, 0, 0], [1, 1, 1], [0, 0, PI / 2]);
    b.append(torus(1.09, 0.06, 40, 10), M.copperRing, [sarjX, 0, 0], [1, 1, 1], [0, 0, PI / 2]);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      b.append(uBevel, i % 2 ? M.betaWarm : M.darkAlloy, [sarjX, Math.cos(a) * 1.13, Math.sin(a) * 1.13], [0.28, 0.16, 0.16]);
    }
  }

  // --- B. Prominent Angled Accordion White Thermal Radiators (catching grazing sunlight!) ---
  for (const sx of [-1, 1]) {
    const rx = sx * 5.25;
    b.append(uBevel, M.tiMachined, [rx, 0.42, -0.68], [0.56, 0.42, 0.48]);
    // Angled dorsal-aft (+Y/-Z) at ~28 deg so accordion folds shine brightly just like ISS radiators!
    const radPitch = 0.48;
    const cp = Math.cos(radPitch), sp = Math.sin(radPitch);
    const pt = d => [rx, 0.42 + sp * d, -0.75 - cp * d];
    b.addRod(uCylLow, M.trussAlum, pt(0), pt(5.4), 0.048);
    for (let p = 0; p < 3; p++) {
      const ox = (p - 1) * 0.56;
      for (let seg = 0; seg < 7; seg++) {
        const d = 0.72 + seg * 0.66;
        const pos = [rx + ox, 0.42 + sp * d, -0.75 - cp * d];
        const fold = (seg % 2 === 0 ? 1 : -1) * 0.13;
        b.append(uBox, seg % 2 === 0 ? M.radiatorWhite : M.radiatorShade, pos, [0.48, 0.036, 0.62], [radPitch + fold, 0, 0]);
        b.append(uBox, M.darkAlloy, [pos[0], pos[1] + 0.02, pos[2] + 0.30 * cp], [0.50, 0.052, 0.03], [radPitch, 0, 0]);
      }
    }
  }

  // --- C. Central Pressurized Node (Harmony/Unity Hub at [0, 0, 0]) ---
  const nodeHull = lathe([
    [0, -1.68], [0.92, -1.68], [1.26, -1.28], [1.32, -1.12],
    [1.32, 1.12], [1.26, 1.28], [0.92, 1.68], [0, 1.68]
  ], 36);
  b.append(nodeHull, M.hullSilver, [0, 0, 0], [1, 1, 1], [PI / 2, 0, 0]);
  for (const z of [-1.08, -0.52, 0.52, 1.08]) {
    b.append(torus(1.34, 0.052, 40, 10), M.tiMachined, [0, 0, z], [1, 1, 1], [PI / 2, 0, 0]);
  }
  // Real faceted crinkled gold MLI wrap around central node waist
  b.append(mliCollarHub, M.goldMli, [0, 0, 0], [1, 1, 1], [PI / 2, 0, 0]);
  for (const sx of [-1, 1]) {
    b.append(uCyl, M.tiMachined, [sx * 1.44, 0, 0], [0.74, 0.44, 0.74], [0, 0, PI / 2]);
  }
  // Dorsal airlock / docking blister on Node top-starboard (authentic ISS asymmetry!)
  b.append(uCyl, M.betaWarm, [0.78, 1.18, 1.10], [0.54, 0.96, 0.54]);
  b.append(torus(0.55, 0.038, 24, 8), M.tiMachined, [0.78, 1.64, 1.10]);
  b.append(torus(0.55, 0.038, 24, 8), M.darkAlloy, [0.78, 1.18, 1.10]);

  // --- D. Forward Pressurized Laboratory Module (Z = +1.70 .. +5.45) ---
  // Multi-panel segmented skin alternating Beta-cloth & brushed aluminum
  const labRear = lathe([
    [0, -1.05], [0.88, -1.05], [1.24, -0.68], [1.24, 0.95], [0, 0.95]
  ], 36);
  const labFront = lathe([
    [0, -0.95], [1.24, -0.95], [1.24, 0.68], [0.88, 1.05], [0, 1.05]
  ], 36);
  b.append(labRear, M.betaWhite, [0, 0, 2.75], [1, 1, 1], [PI / 2, 0, 0]);
  b.append(labFront, M.hullSilver, [0, 0, 4.50], [1, 1, 1], [PI / 2, 0, 0]);
  // Fine micrometeoroid bumper seams & titanium ribs
  for (let i = 0; i < 8; i++) {
    const z = 2.15 + i * 0.42;
    b.append(torus(1.255, 0.032, 40, 8), i % 2 ? M.tiMachined : M.darkAlloy, [0, 0, z], [1, 1, 1], [PI / 2, 0, 0]);
  }
  // Curved external umbilical cable conduits (`sweep`!) & fine EVA handrails
  for (const ang of [0.38, -0.34, PI - 0.38, PI + 0.34]) {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const conduit = sweep([
      [ca * 1.30, sa * 1.30, 1.25],
      [ca * 1.36, sa * 1.36, 1.85],
      [ca * 1.31, sa * 1.31, 3.60],
      [ca * 1.34, sa * 1.34, 4.95],
      [ca * 1.18, sa * 1.18, 5.45]
    ], 0.032, 8);
    b.append(conduit, M.betaWarm, [0, 0, 0]);
    b.addRod(uCylLow, M.tiMachined, [ca * 1.38, sa * 1.38, 2.25], [ca * 1.38, sa * 1.38, 4.85], 0.014);
  }
  // Tiny realistic recessed lab portholes (small scale!)
  for (const sx of [-1, 1]) {
    for (const pz of [2.85, 3.55, 4.25]) {
      b.append(uCyl, M.darkAlloy, [sx * 1.23, 0.16, pz], [0.135, 0.10, 0.135], [0, 0, PI / 2]);
      b.append(uCyl, pz === 3.55 ? M.cabinWarm : M.portholeDark, [sx * 1.265, 0.16, pz], [0.088, 0.03, 0.088], [0, 0, PI / 2]);
    }
  }

  // --- E. Asymmetric Radial Science Modules + Kibo-Style Exposed Science Pallet ---
  const sidePodPort = lathe([
    [0, -1.25], [0.70, -1.25], [0.94, -0.92], [0.94, 0.86], [0.74, 1.16], [0, 1.20]
  ], 32);
  const sidePodStbd = lathe([
    [0, -1.45], [0.70, -1.45], [0.96, -1.12], [0.96, 1.05], [0.76, 1.36], [0, 1.40]
  ], 32);
  // Port module (shorter, brushed aluminum + crinkled gold berthing collar)
  b.append(mliCollarPort, M.goldMli, [-1.36, 0, 3.55], [1, 1, 1], [0, 0, PI / 2]);
  b.append(sidePodPort, M.hullSilver, [-2.52, 0, 3.55], [1, 1, 1], [0, 0, -PI / 2]);
  for (const x of [-2.05, -2.55, -3.05]) b.append(torus(0.955, 0.032, 32, 8), M.tiMachined, [x, 0, 3.55], [1, 1, 1], [0, 0, PI / 2]);
  // Port end-cap berthing hatch & micro-bolts
  b.append(torus(0.50, 0.042, 24, 8), M.darkAlloy, [-3.72, 0, 3.55], [1, 1, 1], [0, 0, PI / 2]);
  b.append(uCyl, M.tiMachined, [-3.75, 0, 3.55], [0.40, 0.08, 0.40], [0, 0, PI / 2]);
  b.append(uBevel, M.darkAlloy, [-3.79, 0, 3.55], [0.06, 0.34, 0.34]);
  b.append(mliBoxB, M.goldMli, [-2.65, 0.36, 4.46], [0.65, 0.60, 0.65]);

  // Starboard module (longer Kibo-style lab + exposed open experiment porch!)
  b.append(mliCollarPort, M.goldMli, [1.36, 0, 3.55], [1, 1, 1], [0, 0, PI / 2]);
  b.append(sidePodStbd, M.betaWhite, [2.72, 0, 3.55], [1, 1, 1], [0, 0, PI / 2]);
  for (const x of [2.05, 2.65, 3.25]) b.append(torus(0.975, 0.032, 32, 8), M.tiMachined, [x, 0, 3.55], [1, 1, 1], [0, 0, PI / 2]);
  b.append(torus(0.52, 0.042, 24, 8), M.darkAlloy, [4.12, 0, 3.55], [1, 1, 1], [0, 0, PI / 2]);
  b.append(uCyl, M.tiMachined, [4.16, 0, 3.55], [0.42, 0.08, 0.42], [0, 0, PI / 2]);
  // Exposed external experiment pallet jutting forward-starboard (authentic asymmetric ISS hardware!)
  b.append(uBevel, M.trussAlum, [4.85, -0.08, 3.55], [1.35, 0.16, 1.18]);
  b.append(uBevel, M.betaWarm, [4.62, 0.20, 3.85], [0.44, 0.38, 0.38]);
  b.append(mliBoxB, M.goldMli, [5.15, 0.18, 3.28], [0.72, 0.72, 0.72]);
  b.append(uBevel, M.hullSilver, [5.28, -0.26, 3.78], [0.40, 0.32, 0.42]);
  b.addRod(uCylLow, M.trussAlum, [4.22, -0.08, 3.12], [5.48, -0.08, 3.12], 0.024);
  b.addRod(uCylLow, M.trussAlum, [4.22, -0.08, 3.98], [5.48, -0.08, 3.98], 0.024);
  // Small sensor boom jutting from exposed pallet
  b.addRod(uCylLow, M.tiMachined, [4.90, 0.05, 3.55], [5.35, 0.92, 4.10], 0.022);
  b.append(uBevel, M.betaWhite, [5.38, 0.96, 4.14], [0.22, 0.18, 0.24]);

  // --- F. Nadir Earth-Observation Cupola (refined dark metallic mullions & subtle cabin glow) ---
  const cupolaBase = lathe([
    [0, 0.28], [0.84, 0.28], [0.80, 0.04], [0.68, -0.30], [0.42, -0.48], [0, -0.50]
  ], 8);
  b.append(cupolaBase, M.darkAlloy, [0, -1.28, 3.55]);
  const cupolaCore = lathe([
    [0, 0.0], [0.70, 0.0], [0.62, -0.26], [0.36, -0.42], [0, -0.43]
  ], 8);
  b.append(cupolaCore, M.portholeDark, [0, -1.30, 3.55]);
  b.append(uCyl, M.cabinWarm, [0, -1.70, 3.55], [0.22, 0.04, 0.22]);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + PI / 8;
    b.addRod(uCylLow, M.tiMachined,
      [Math.cos(a) * 0.80, -1.24, 3.55 + Math.sin(a) * 0.80],
      [Math.cos(a) * 0.42, -1.78, 3.55 + Math.sin(a) * 0.42],
      0.036
    );
  }
  b.append(torus(0.42, 0.045, 24, 8), M.tiMachined, [0, -1.78, 3.55]);

  // --- G. Forward Docking Adapter & Realistic White Crew Spacecraft (Orion/Dragon-style!) ---
  const ida = lathe([
    [0, -0.55], [0.86, -0.55], [0.86, -0.22], [0.60, 0.26], [0.60, 0.56], [0, 0.56]
  ], 32);
  b.append(ida, M.tiMachined, [0, 0, 5.86], [1, 1, 1], [PI / 2, 0, 0]);
  b.append(torus(0.65, 0.042, 32, 8), M.copperRing, [0, 0, 6.40], [1, 1, 1], [PI / 2, 0, 0]);

  const capsuleBody = lathe([
    [0, -1.10], [0.58, -1.10], [0.66, -0.88], [1.10, 0.34],
    [1.14, 0.56], [1.04, 0.72], [0, 0.76]
  ], 36);
  b.append(capsuleBody, M.betaWhite, [0, 0, 7.52], [1, 1, 1], [PI / 2, 0, 0]);
  b.append(torus(1.09, 0.062, 36, 10), M.heatShield, [0, 0, 8.12], [1, 1, 1], [PI / 2, 0, 0]);
  // Tiny authentic triangular/trapezoid cockpit windows
  for (const ang of [-0.52, 0.52, PI - 0.52, PI + 0.52]) {
    const wx = Math.cos(ang) * 0.90, wy = Math.sin(ang) * 0.90;
    b.append(uBevel, M.matteCarbon, [wx, wy, 7.42], [0.14, 0.12, 0.18], [0, 0, ang]);
    b.append(uBox, M.cabinWarm, [wx * 1.025, wy * 1.025, 7.42], [0.075, 0.065, 0.11], [0, 0, ang]);
  }
  // White/silver service module trunk + aft orbital main engine bell + twin mini fold-out solar wings!
  b.append(uCyl, M.betaWarm, [0, 0, 8.85], [1.04, 1.32, 1.04], [PI / 2, 0, 0]);
  b.append(torus(1.05, 0.036, 36, 8), M.tiMachined, [0, 0, 8.30], [1, 1, 1], [PI / 2, 0, 0]);
  b.append(torus(1.05, 0.036, 36, 8), M.darkAlloy, [0, 0, 9.48], [1, 1, 1], [PI / 2, 0, 0]);
  // Aft capsule main engine nozzle (like Orion/Apollo service module in reference F!)
  const capNozzle = lathe([
    [0.18, -0.32], [0.24, -0.14], [0.42, 0.24], [0.48, 0.44], [0.43, 0.44], [0.36, 0.24], [0.20, -0.14]
  ], 28);
  b.append(capNozzle, M.darkAlloy, [0, 0, 9.86], [1, 1, 1], [PI / 2, 0, 0]);
  // 4 RCS thruster quads
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + PI / 4;
    b.append(uBevel, M.darkAlloy, [Math.cos(a) * 1.09, Math.sin(a) * 1.09, 8.65], [0.16, 0.16, 0.28], [0, 0, a]);
  }
  // Twin small deployed capsule solar wings (matching reference F silhouette!)
  for (const sx of [-1, 1]) {
    b.addRod(uCylLow, M.tiMachined, [sx * 1.04, 0, 8.95], [sx * 3.45, 0, 8.95], 0.026);
    for (let k = 0; k < 5; k++) {
      const cx = sx * (1.36 + k * 0.42);
      b.append(uBox, M.solarWafer, [cx, 0, 8.965], [0.38, 0.86, 0.018], [0.35, 0, 0]);
      b.append(uBox, M.solarGrid, [cx + sx * 0.20, 0, 8.965], [0.024, 0.88, 0.026], [0.35, 0, 0]);
    }
  }

  // --- H. Aft Spine Tunnel + Propulsion & Propellant Service Module ---
  b.append(uCyl, M.hullSilver, [0, 0, -2.95], [0.82, 2.65, 0.82], [PI / 2, 0, 0]);
  for (const z of [-2.18, -3.72]) {
    b.append(torus(1.00, 0.068, 36, 10), M.copperRing, [0, 0, z], [1, 1, 1], [PI / 2, 0, 0]);
  }
  const aftHull = lathe([
    [0, -1.55], [0.90, -1.55], [1.22, -1.12], [1.22, 0.96], [0.84, 1.38], [0, 1.38]
  ], 36);
  b.append(aftHull, M.betaWarm, [0, 0, -5.45], [1, 1, 1], [PI / 2, 0, 0]);
  for (const z of [-4.75, -5.45, -6.15]) b.append(torus(1.235, 0.032, 36, 8), M.tiMachined, [0, 0, z], [1, 1, 1], [PI / 2, 0, 0]);
  // 4 Faceted Gold MLI propellant pods nested around aft waist
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + PI / 4;
    b.append(mliTank, M.goldMli, [Math.cos(a) * 1.14, Math.sin(a) * 1.14, -5.50], [1, 1, 1], [0, 0, a]);
  }
  const nozzle = lathe([
    [0.14, 0.45], [0.22, 0.25], [0.38, -0.10], [0.46, -0.45], [0.41, -0.45], [0.32, -0.10], [0.16, 0.25]
  ], 24);
  for (const sx of [-1, 1]) {
    b.append(nozzle, M.darkAlloy, [sx * 0.46, 0, -7.25], [1, 1, 1], [-PI / 2, 0, 0]);
  }

  // --- I. Dorsal Communications Mast (offset slightly to port for organic realism) ---
  b.addRod(uCylLow, M.trussAlum, [-0.46, 1.24, 0.95], [-0.28, 3.02, 1.08], 0.030);
  b.addRod(uCylLow, M.trussAlum, [-0.08, 1.24, 0.95], [-0.28, 3.02, 1.08], 0.030);
  b.addRod(uCylLow, M.trussAlum, [-0.28, 1.24, 1.36], [-0.28, 3.02, 1.08], 0.030);
  b.append(mliBoxB, M.goldMli, [-0.28, 3.06, 1.08], [0.58, 0.72, 0.62]);

  // --- J. Mobile Base System (MBS) Rail Carriage on Truss for Robotic Arm ---
  b.append(uBevel, M.betaWhite, [-1.95, 0.72, 0.56], [0.84, 0.28, 0.52]);
  b.append(uCyl, M.tiMachined, [-1.95, 0.92, 0.56], [0.22, 0.22, 0.22]);

  return b.build(true, 'station-core', [0, 0, 1]);
}

// Articulated Canadarm2-Style Robotic Arm mounted asymmetrically on the dorsal truss!
function buildRoboticArm() {
  const b = createBuilder();
  // Shoulder pitch/yaw rotary joint
  b.append(uCyl, M.tiMachined, [0, 0.14, 0], [0.16, 0.28, 0.16]);
  // Upper boom angling up-starboard over the radiator bay
  const p0 = [0, 0.24, 0];
  const p1 = [1.85, 2.55, -0.55];
  const p2 = [3.65, 1.35, -1.65];
  const p3 = [3.95, 0.92, -1.95];
  b.addRod(uCyl, M.betaWhite, p0, p1, 0.105);
  b.addRod(uCyl, M.betaWhite, p1, p2, 0.098);
  // Dark machined elbow & wrist joints + gold thermal joint boots
  for (const pt of [p0, p1, p2]) {
    b.append(uSphere, M.darkAlloy, pt, [0.15, 0.15, 0.15]);
    b.append(torus(0.14, 0.025, 18, 6), M.goldMli, pt);
  }
  // Fine umbilical cable clipped along booms
  b.addRod(uCylLow, M.darkAlloy, [0, 0.36, 0.11], [1.85, 2.67, -0.44], 0.018);
  b.addRod(uCylLow, M.darkAlloy, [1.85, 2.67, -0.44], [3.65, 1.47, -1.54], 0.018);
  // Latching End Effector (LEE) grapple hand
  b.addRod(uCyl, M.tiMachined, p2, p3, 0.115);
  b.append(torus(0.125, 0.024, 18, 6), M.copperRing, p3);
  return b.build(true, 'robot-arm', [1, 1, 0]);
}

// Monumental-Scale Sleek Ribbed Habitation Centrifuge Ring (TINY realistic windows!)
function buildCentrifugeRing() {
  const b = createBuilder();
  const R = 4.45;
  const segs = 24; // finer 24-segment circular aerospace ring (sleek, monumental!)

  // Central rotary hub drum with machined titanium flanges
  b.append(uCyl, M.hullSilver, [0, 0, 0], [1.02, 1.24, 1.02], [PI / 2, 0, 0]);
  for (const z of [-0.52, -0.22, 0.22, 0.52]) {
    b.append(torus(1.05, 0.042, 36, 8), M.tiMachined, [0, 0, z], [1, 1, 1], [PI / 2, 0, 0]);
  }

  // 4 Slimmer pressurized elevator spokes with fine structural ribs & crinkled gold boots
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    const ca = Math.cos(a), sa = Math.sin(a);
    b.addRod(uCyl, M.betaWhite, [ca * 0.96, sa * 0.96, 0], [ca * (R - 0.38), sa * (R - 0.38), 0], 0.27);
    for (const r of [1.45, 2.15, 2.85, 3.55]) {
      b.addRod(uCyl, M.tiMachined, [ca * (r - 0.055), sa * (r - 0.055), 0], [ca * (r + 0.055), sa * (r + 0.055), 0], 0.305);
    }
    b.addRod(uCyl, M.darkAlloy, [ca * 1.04, sa * 1.04, 0], [ca * 1.24, sa * 1.24, 0], 0.295);
    b.addRod(uCyl, M.darkAlloy, [ca * 3.75, sa * 3.75, 0], [ca * 3.98, sa * 3.98, 0], 0.295);
  }

  // Continuous sleek torus core + 24 segmented micrometeoroid shield jackets + TINY portholes!
  b.append(torus(R, 0.44, 72, 16), M.hullSilver, [0, 0, 0], [1, 1, 1], [PI / 2, 0, 0]);

  const segLen = 2 * R * Math.sin(PI / segs) * 0.88;
  for (let i = 0; i < segs; i++) {
    const a = ((i + 0.5) / segs) * TAU;
    const cx = Math.cos(a) * R, cy = Math.sin(a) * R;
    // Outer Beta-cloth thermal cladding shell (subtle warm/cool alternation)
    b.append(uBevel, i % 3 === 0 ? M.betaWarm : M.betaWhite, [cx, cy, 0], [0.68, segLen, 0.86], [0, 0, a]);

    // Fine structural titanium expansion ring at every segment seam
    const ja = (i / segs) * TAU;
    b.append(uBevel, M.tiMachined, [Math.cos(ja) * R, Math.sin(ja) * R, 0], [0.74, 0.11, 0.92], [0, 0, ja]);
    b.append(uBevel, M.darkAlloy, [Math.cos(ja) * R, Math.sin(ja) * R, 0], [0.76, 0.045, 0.94], [0, 0, ja]);

    // TINY realistic ISS-scale portholes (only 1/6 area of Pass 4, sparse & subtle!)
    for (const sz of [-1, 1]) {
      // Pair of tiny recessed circular/slot portholes per bay
      for (const offset of [-0.22, 0.22]) {
        const ax = Math.cos(a) * R - Math.sin(a) * offset;
        const ay = Math.sin(a) * R + Math.cos(a) * offset;
        b.append(uBevel, M.matteCarbon, [ax, ay, sz * 0.425], [0.11, 0.16, 0.04], [0, 0, a]);
        // Only ~40% of tiny cabin windows lit warmly/softly — authentic inhabited spacecraft!
        const lit = ((i * 7 + (sz > 0 ? 3 : 1) + (offset > 0 ? 2 : 0)) % 5) < 2;
        const wMat = !lit ? M.portholeDark : (i % 6 === 0 ? M.cabinSoft : M.cabinWarm);
        b.append(uBox, wMat, [ax, ay, sz * 0.442], [0.068, 0.105, 0.018], [0, 0, a]);
      }
    }

    // Outer radial whipple bumper & fine EVA handrail / antenna blister
    const ox = Math.cos(a) * (R + 0.36), oy = Math.sin(a) * (R + 0.36);
    b.append(uBox, M.tiMachined, [ox, oy, 0], [0.04, segLen * 0.72, 0.46], [0, 0, a]);
    if (i % 4 === 1) {
      b.append(mliBoxB, M.goldMli, [Math.cos(a) * (R + 0.40), Math.sin(a) * (R + 0.40), 0.14], [0.12, 0.55, 0.38], [0, 0, a]);
    }
  }
  // Inner structural stiffening rings & external wire-tray rails
  b.append(torus(R - 0.42, 0.036, 72, 8), M.trussAlum, [0, 0, 0.28], [1, 1, 1], [PI / 2, 0, 0]);
  b.append(torus(R - 0.42, 0.036, 72, 8), M.trussAlum, [0, 0, -0.28], [1, 1, 1], [PI / 2, 0, 0]);
  b.append(torus(R + 0.42, 0.024, 72, 8), M.darkAlloy, [0, 0, 0.24], [1, 1, 1], [PI / 2, 0, 0]);
  b.append(torus(R + 0.42, 0.024, 72, 8), M.darkAlloy, [0, 0, -0.24], [1, 1, 1], [PI / 2, 0, 0]);

  return b.build(true, 'centrifuge', [0, 0, 1]);
}

// Realistic Dark Bronze-Graphite Solar Array Wing Pair (18 fine accordion panels + lattice mast!)
function buildSolarWingPair() {
  const b = createBuilder();
  const wingLen = 8.4;
  const startY = 0.88;
  const panels = 18; // fine photographic photovoltaic blanket slats (NOT 10 giant blue squares!)
  const panelLen = wingLen / panels;

  // Machined rotary yoke & deployment canisters
  b.append(uBevel, M.tiMachined, [0, 0, 0], [0.64, 0.64, 0.68]);
  for (const sy of [-1, 1]) {
    b.append(uCyl, M.betaWarm, [0, sy * 0.62, 0], [0.24, 0.44, 0.24]);
    b.append(torus(0.25, 0.03, 20, 6), M.goldMli, [0, sy * 0.82, 0]);

    // Open miniature lattice deployment mast down the wing center (3 longerons + cross ties!)
    const mR = 0.095;
    const mTop = sy * (startY + wingLen + 0.14);
    for (let c = 0; c < 3; c++) {
      const a = (c / 3) * TAU;
      b.addRod(uCylLow, M.trussAlum, [Math.cos(a) * mR, sy * startY, Math.sin(a) * mR], [Math.cos(a) * mR, mTop, Math.sin(a) * mR], 0.016);
    }
    for (let k = 0; k < 14; k++) {
      const y0 = sy * (startY + (k / 14) * wingLen);
      const y1 = sy * (startY + ((k + 1) / 14) * wingLen);
      b.addRod(uCylLow, M.darkAlloy, [mR, y0, 0], [-mR * 0.5, y1, mR * 0.86], 0.011);
      b.addRod(uCylLow, M.darkAlloy, [-mR * 0.5, y0, -mR * 0.86], [mR, y1, 0], 0.011);
    }

    // Two dark bronze-graphite photovoltaic blanket strips (-X and +X of lattice mast)
    for (const sx of [-1, 1]) {
      const bx = sx * 0.78;
      // Ultra-fine copper-tan longitudinal collector rails (3 thin rails per blanket)
      for (const subX of [-0.38, 0.0, 0.38]) {
        b.addRod(uCylLow, M.solarGrid, [bx + subX, sy * startY, 0.022], [bx + subX, sy * (startY + wingLen), 0.022], 0.0085);
      }
      for (let p = 0; p < panels; p++) {
        const yc = sy * (startY + (p + 0.5) * panelLen);
        // Subtle alternating angle (micro-ripple along blanket tension!) catches gleaming orbital light
        const microTilt = (p % 2 === 0 ? 0.018 : -0.018);
        const wMat = (p % 3 === 0) ? M.solarAlt : M.solarWafer;
        b.append(uBox, wMat, [bx, yc, 0.014], [1.18, panelLen * 0.92, 0.016], [microTilt, 0, 0]);
        b.append(uBox, M.solarBack, [bx, yc, -0.010], [1.18, panelLen * 0.92, 0.012], [microTilt, 0, 0]);
        // Thin metallic batten fold hinge between slats
        b.append(uBox, M.solarGrid, [bx, yc + sy * panelLen * 0.48, 0.005], [1.20, 0.020, 0.026]);
      }
    }
    // Fine tip spreader bar & tension cables
    b.append(uBevel, M.trussAlum, [0, sy * (startY + wingLen + 0.14), 0], [2.84, 0.09, 0.10]);
  }
  return b.build(true, 'solar-pair', [0, 1, 0]);
}

// Gimbaled Parabolic High-Gain Dish Antenna (anchored cleanly into mast gimbal)
function buildDishAssembly() {
  const b = createBuilder();
  const dishProfile = [];
  for (let i = 0; i <= 14; i++) {
    const u = i / 14;
    dishProfile.push([u * 0.88, 0.26 * u * u]);
  }
  for (let i = 14; i >= 0; i--) {
    const u = i / 14;
    dishProfile.push([u * 0.88, 0.26 * u * u - 0.038]);
  }
  b.append(lathe(dishProfile, 36), M.betaWhite, [0, 0.20, 0]);
  b.append(torus(0.88, 0.022, 36, 8), M.copperRing, [0, 0.46, 0]);
  b.append(uCyl, M.tiMachined, [0, 0.04, 0], [0.095, 0.34, 0.095]);
  b.append(uBevel, M.darkAlloy, [0, 0.16, 0], [0.24, 0.09, 0.18]);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    b.addRod(uCylLow, M.darkAlloy, [Math.cos(a) * 0.66, 0.34, Math.sin(a) * 0.66], [0, 0.86, 0], 0.015);
  }
  b.append(uCyl, M.goldMli, [0, 0.88, 0], [0.075, 0.14, 0.075]);
  return b.build(true, 'comm-dish', [0, 1, 0]);
}

// Prebuild all immutable procedural meshes once
const { earthParts, cloudParts } = buildEarthAndClouds();
const atmoParts = buildAtmosphereRings();
const starParts = buildStarfield();
const coreParts = buildStationCore();
const armParts = buildRoboticArm();
const centrifugeParts = buildCentrifugeRing();
const solarPairParts = buildSolarWingPair();
const dishParts = buildDishAssembly();
const beaconMesh = sphere(0.062, 10, 8);

// ---------------------------------------------------------------------------
// 3. FILM TIMELINE, HARD SPACE LIGHTING & CINEMATIC CHOREOGRAPHY (10 s, 24 fps)
// ---------------------------------------------------------------------------
const filmBuilder = new Film({
  id: 'estacion-orbital',
  title: 'ORBITA · Estación Helios-IV',
  description: 'Estación espacial modular de escala real con brazo robótico, anillo centrífugo, lámina MLI facetada y paneles grafito-bronce en órbita terrestre baja.',
  duration: 10,
  fps: 24,
  seed: 202604,
  resolution: [1920, 1080]
});

// Hard raking orbital sunlight (true 0.5 deg solar angular radius = 0.0046 rad!)
function orbitalSun(t) {
  const u = t / 10;
  // Raking high-side key light creating dramatic dark space shadows & crisp speculars
  const dir = normalize([mix(-0.62, 0.42, u), mix(0.42, 0.54, u), mix(0.66, 0.72, u)]);
  const color = mix3([1.0, 0.94, 0.86], [1.0, 0.98, 0.95], ease(u));
  return {
    direction: dir,
    color,
    intensity: mix(3.9, 4.2, ease(u)),
    angularRadius: 0.0046
  };
}

filmBuilder.world.sun = orbitalSun;

filmBuilder.world.environment = t => ({
  skyTop: [0.0, 0.0, 0.0],
  skyHorizon: [0.0, 0.0, 0.0],
  fogColor: [0.0, 0.0, 0.0],
  fogDensity: 0.0,
  ambient: 0.04,
  exposure: 1.04,
  vacuum: {},
  bloom: { intensity: 0.18, threshold: 1.25, radius: 1.05 },
  toneMap: { shadows: 0.04, highlights: 0.34 },
  rasterLightingMode: 'physical-approx',
  rasterSkyMode: 'physical-approx',
  rasterFogMode: 'physical-approx',
  rasterPointMode: 'physical-approx'
});

// Delicate realistic cerulean Earthshine bounce (subtle separation, never neon blue!)
filmBuilder.world.lights = t => {
  const strobe = Math.sin(t * TAU * 1.25) > 0.72 ? 1.0 : 0.05;
  return [
    { position: [0.0, -18.0, 2.0], color: [0.44, 0.70, 0.96], intensity: 46.0 },
    { position: [-11.0, -16.0, -2.0], color: [0.42, 0.66, 0.94], intensity: 28.0 },
    { position: [11.0, -16.0, -2.0], color: [0.42, 0.66, 0.94], intensity: 28.0 },
    { position: [0.0, -2.15, 3.55], color: [1.0, 0.80, 0.50], intensity: 1.4 },
    { position: [0.0, 1.05, 9.65], color: [0.90, 0.96, 1.0], intensity: 1.2 * strobe },
  ];
};

// Camera choreography: 3 distinct 50mm IMAX-style orbital shots covering [0, 10]
function shot1Camera(t) {
  // Wide hero establishing sweep showing full wing span, robotic arm, centrifuge & Earth limb
  const u = ease(t / 3.6);
  return {
    eye: mix3([-24.0, 7.6, 19.5], [-13.5, 6.0, 17.5], u),
    target: mix3([0.2, -1.6, 0.8], [0.2, -0.8, 1.2], u),
    fov: mix(39, 36, u),
    near: 0.2,
    far: 1800
  };
}

function shot2Camera(t) {
  // Intimate telephoto tracking pass along Kibo pallet, brushed aluminum modules, robotic arm & full spinning ring
  const u = ease((t - 3.6) / 3.4);
  return {
    eye: mix3([12.8, 5.2, 11.4], [15.8, 6.2, -10.8], u),
    target: mix3([0.4, -0.3, 2.2], [-0.5, -0.3, -2.0], u),
    fov: mix(33, 36, u),
    near: 0.2,
    far: 1800
  };
}

function shot3Camera(t) {
  // Forward crew spacecraft & exposed pallet reveal pulling out to an epic 3/4 orbital portrait
  const u = ease((t - 7.0) / 3.0);
  return {
    eye: mix3([-9.6, 3.6, 16.4], [21.5, 8.8, 20.5], u),
    target: mix3([0.2, -0.8, 3.8], [0.0, -1.4, 0.2], u),
    fov: mix(35, 39, u),
    near: 0.2,
    far: 1800
  };
}

filmBuilder
  .shot(0.0, 3.6, shot1Camera)
  .shot(3.6, 7.0, shot2Camera)
  .shot(7.0, 10.0, shot3Camera);

function activeCamera(t) {
  if (t < 3.6) return shot1Camera(t);
  if (t < 7.0) return shot2Camera(t);
  return shot3Camera(t);
}

// World scene generator
filmBuilder.world.generate(t => {
  const objs = [];
  const cam = activeCamera(t);
  const sun = orbitalSun(t);

  // 1. Starfield
  const starRot = [t * 0.0018, t * 0.0012, 0];
  for (const part of starParts) {
    objs.push({
      id: part.id,
      mesh: part.mesh,
      material: part.material,
      position: [0, 0, 0],
      rotation: starRot,
      scale: [1, 1, 1],
      castShadow: false
    });
  }

  // 2. Continuous procedural Earth + translucent cloud deck + 3D Rayleigh atmosphere shell
  const earthRot = [t * 0.0072, 0, 0];
  const cloudRot = [t * 0.0086, 0, 0];
  for (const part of earthParts) {
    objs.push({
      id: part.id,
      mesh: part.mesh,
      material: part.material,
      position: EARTH_CENTER,
      rotation: earthRot,
      scale: [1, 1, 1],
      castShadow: false
    });
  }
  for (const part of cloudParts) {
    objs.push({
      id: part.id,
      mesh: part.mesh,
      material: part.material,
      position: EARTH_CENTER,
      rotation: cloudRot,
      scale: [1, 1, 1],
      castShadow: false
    });
  }
  for (const part of atmoParts) {
    objs.push({
      id: part.id,
      mesh: part.mesh,
      material: part.material,
      position: EARTH_CENTER,
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      castShadow: false
    });
  }

  // 4. Space Station Core
  const trimRoll = Math.sin(t * 0.30) * 0.012;
  const trimPitch = Math.cos(t * 0.24) * 0.008;
  for (const part of coreParts) {
    objs.push({
      id: part.id,
      mesh: part.mesh,
      material: part.material,
      position: [0, 0, 0],
      rotation: [trimPitch, 0, trimRoll],
      scale: [1, 1, 1],
      castShadow: true
    });
  }

  // 5. Articulated Canadarm2-style Robotic Arm (slow graceful orbital grapple sweep)
  const armYaw = -0.18 + Math.sin(t * 0.38) * 0.14;
  for (const part of armParts) {
    objs.push({
      id: part.id,
      mesh: part.mesh,
      material: part.material,
      position: [-1.95, 0.98, 0.56],
      rotation: [trimPitch, armYaw, trimRoll],
      scale: [1, 1, 1],
      castShadow: true
    });
  }

  // 6. Monumental Rotating Habitation Centrifuge Ring (smooth weighty omega = 0.42 rad/s)
  const ringAngle = t * 0.42;
  for (const part of centrifugeParts) {
    objs.push({
      id: part.id,
      mesh: part.mesh,
      material: part.material,
      position: [0, 0, -2.95],
      rotation: [trimPitch, 0, ringAngle],
      scale: [1, 1, 1],
      castShadow: true
    });
  }

  // 7. 4 Dual-Wing Dark Bronze-Graphite Solar Array Sets (8 wings total) tracking the Sun
  const solarTrack = -0.54 + t * 0.044;
  const solarMounts = [-12.1, -9.05, 9.05, 12.1];
  for (let m = 0; m < solarMounts.length; m++) {
    const sx = solarMounts[m];
    const slightOffset = (m % 2 === 0 ? 0.04 : -0.04);
    for (const part of solarPairParts) {
      objs.push({
        id: `${part.id}-${m}`,
        mesh: part.mesh,
        material: part.material,
        position: [sx, 0, 0],
        rotation: [solarTrack + slightOffset, 0, trimRoll],
        scale: [1, 1, 1],
        castShadow: true
      });
    }
  }

  // 8. Articulated High-Gain Parabolic Dish Antenna (port-offset mast)
  const dishPitch = -0.40 + Math.sin(t * 0.45) * 0.15;
  const dishYaw = 0.38 + t * 0.08;
  for (const part of dishParts) {
    objs.push({
      id: part.id,
      mesh: part.mesh,
      material: part.material,
      position: [-0.28, 3.16, 1.08],
      rotation: [dishPitch, dishYaw, 0],
      scale: [1, 1, 1],
      castShadow: true
    });
  }

  // 9. Flush-Mounted Navigation & Docking Strobe Beacons
  const navPulse = Math.sin(t * TAU * 1.1) > 0.30;
  const dockPulse = Math.sin(t * TAU * 1.25) > 0.72;
  const beacons = [
    { id: 'nav-port', pos: [-13.6, 0.60, 0], mat: navPulse ? M.beaconRed : M.beaconDim },
    { id: 'nav-stbd', pos: [13.6, 0.60, 0], mat: navPulse ? M.beaconGreen : M.beaconDim },
    { id: 'nav-dock', pos: [0, 1.09, 9.48], mat: dockPulse ? M.beaconWhite : M.beaconDim },
    { id: 'nav-aft', pos: [0, 1.23, -5.90], mat: !navPulse ? M.beaconWhite : M.beaconDim },
  ];
  for (const bc of beacons) {
    objs.push({
      id: bc.id,
      mesh: beaconMesh,
      material: bc.mat,
      position: bc.pos,
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      castShadow: false
    });
  }

  return objs;
});

// Technical bilingual captions
filmBuilder
  .cue(
    0.0, 3.6,
    'Órbita terrestre baja: metales cepillados anisotrópicos (GGX), lámina MLI facetada y atmósfera Rayleigh con bruma de horizonte.',
    'Low Earth orbit: anisotropic brushed metals (GGX), faceted gold MLI foil, and Rayleigh horizon haze.',
    'D_aniso(h) = (π αₓ αᵧ [(h·tₓ/αₓ)²+(h·tᵧ/αᵧ)²+(h·n)²]²)⁻¹'
  )
  .cue(
    3.6, 7.0,
    'Vuelo rasante junto a la plataforma expuesta, brazo robótico articulado, radiadores y anillo centrífugo de 24 segmentos.',
    'Tracking pass past the exposed science pallet, articulated robotic arm, radiators, and 24-segment centrifuge.',
    'θ_ring(t) = 0.42t;  r_sun = 0.0046 rad'
  )
  .cue(
    7.0, 10.0,
    'Cápsula tripulada con alas solares secundarias, cúpula nadir y ocho mantas fotovoltaicas grafito-bronce siguiendo al Sol.',
    'Docked crew vehicle with twin solar wings, nadir cupola, and eight bronze-graphite solar arrays tracking the Sun.',
    'L_sun(t) = normalize(mix(L₀, L₁, t/10))'
  );

const baseDescriptor = filmBuilder.descriptor();
export const film = {
  ...baseDescriptor,
  frame(t) {
    const f = baseDescriptor.frame(t);
    f.shadowTarget = [0, 0, 0];
    f.shadowRadius = 18.0;
    return f;
  }
};
export const films = [film];
