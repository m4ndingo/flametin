import test from 'node:test';
import assert from 'node:assert/strict';
import { sphere } from '../src/geometry.js';
import { bloomUniforms } from '../src/bloom.js';
import { packGpuParams } from '../src/webgpu-renderer.js';
import { buildGpuScene, MATERIAL_KIND, GPU_TRIANGLE_FLOATS, GPU_MATERIAL_FLOATS } from '../src/gpu-scene.js';
import { rasterMaterialKind } from '../src/renderer.js';
import { traceWGSL, traceCompatibilityWGSL, traceDirectionalCompatibilityWGSL, presentWGSL } from '../src/webgpu-shaders.js';
import { films as vacuumFilms } from '../examples/orbital-vacuum-coupon.js';

test('bloomUniforms defaults to exact legacy zero and validates opt-in options', () => {
  assert.deepEqual(bloomUniforms(), { intensity: 0, threshold: 1.05, radius: 1 });
  assert.deepEqual(bloomUniforms({ bloom: 0 }), { intensity: 0, threshold: 1.05, radius: 1 });
  assert.deepEqual(bloomUniforms({ bloom: false }), { intensity: 0, threshold: 1.05, radius: 1 });
  assert.deepEqual(bloomUniforms({ bloom: 0.35 }), { intensity: 0.35, threshold: 1.05, radius: 1 });
  assert.deepEqual(bloomUniforms({ bloom: { intensity: 0.25, threshold: 1.4, radius: 1.5 } }), { intensity: 0.25, threshold: 1.4, radius: 1.5 });
  assert.throws(() => bloomUniforms({ bloom: -0.1 }), /bloom/);
  assert.throws(() => bloomUniforms({ bloom: { intensity: NaN } }), /bloom/);
  assert.throws(() => bloomUniforms({ bloom: [] }), /bloom/);
});

test('bloom packs in distinct post-only buffer without changing 448-byte GPU ABI or vacuum/light data', () => {
  const base = vacuumFilms[1].frame(0);
  const legacy = packGpuParams(base, 640, 360, 7);
  assert.equal(legacy.f32.byteLength, 448);
  assert.equal(legacy.f32[42], 0);
  const withBloom = packGpuParams({
    ...base,
    environment: { ...base.environment, vacuum: { radiance: [0.02, 0.04, 0.08] }, bloom: { intensity: 0.3, threshold: 1.25 } },
    lights: Array.from({ length: 8 }, (_, i) => ({ position: [i, 1, 2], color: [0.8, 0.9, 1], intensity: 2 }))
  }, 640, 360, 7);
  assert.equal(withBloom.f32.byteLength, 448);
  assert.ok(Math.abs(withBloom.postF32[0] - 0.3) < 1e-6);
  assert.ok(Math.abs(withBloom.postF32[1] - 1.25) < 1e-6);
  assert.equal(withBloom.f32[42], 0);assert.equal(withBloom.f32[43], 0);assert.equal(withBloom.postF32.byteLength,16);assert.equal(withBloom.u32[44], 8);
  assert.equal(withBloom.f32[87], 1);
  assert.ok(presentWGSL.includes('let bloomIntensity=bloom.x;'));
});

test('new orbital material kinds and opt-in opacity preserve GPU material & triangle ABI', () => {
  assert.equal(GPU_TRIANGLE_FLOATS, 24);
  assert.equal(GPU_MATERIAL_FLOATS, 8);
  assert.equal(MATERIAL_KIND['planetary-surface'], 39);
  assert.equal(MATERIAL_KIND['orbital-clouds'], 40);
  assert.equal(MATERIAL_KIND['atmosphere-shell'], 41);
  assert.equal(rasterMaterialKind('planetary-surface'), 47);
  assert.equal(rasterMaterialKind('orbital-clouds'), 48);
  assert.equal(rasterMaterialKind('atmosphere-shell'), 49);

  const s = sphere(1, 16, 8);
  const frame = {
    time: 0,
    camera: { eye: [0, 0, 5], target: [0, 0, 0], fov: 40 },
    sun: { direction: [1, 1, 1], color: [1, 1, 1], intensity: 2 },
    environment: { skyTop: [0, 0, 0], skyHorizon: [0, 0, 0], fogColor: [0, 0, 0], fogDensity: 0, ambient: 0.1, vacuum: {} },
    objects: [
      { id: 'planet', mesh: s, material: { kind: 'planetary-surface', color: [0.2, 0.4, 0.7], grain: 0.9 }, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      { id: 'clouds', mesh: s, material: { kind: 'orbital-clouds', color: [0.95, 0.97, 1], grain: 0.8, opacity: 0.85 }, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1.01, 1.01, 1.01] },
      { id: 'atmo', mesh: s, material: { kind: 'atmosphere-shell', color: [0.25, 0.62, 1], emissive: 1.2, opacity: 0.9 }, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1.04, 1.04, 1.04] },
      { id: 'opaque', mesh: s, material: { kind: 'steel', color: [0.7, 0.7, 0.7], metallic: 0.8 }, position: [3, 0, 0], rotation: [0, 0, 0], scale: [0.3, 0.3, 0.3] }
    ]
  };
  const gpu = buildGpuScene(frame);
  assert.equal(gpu.materialCount, 4);
  // Opaque materials keep exact integer kind with zero fractional bits
  assert.equal(gpu.materials[0 * 8 + 7], 39);
  assert.equal(gpu.materials[3 * 8 + 7], MATERIAL_KIND.steel);
  // Translucent materials decode exact integer kind via Math.floor and preserve exact opacity via fraction
  const cloudPacked = gpu.materials[1 * 8 + 7];
  assert.equal(Math.floor(cloudPacked), 40);
  assert.ok(Math.abs((1 - (cloudPacked - Math.floor(cloudPacked)) / 0.99) - 0.85) < 1e-4);
  const atmoPacked = gpu.materials[2 * 8 + 7];
  assert.equal(Math.floor(atmoPacked), 41);
  assert.ok(Math.abs((1 - (atmoPacked - Math.floor(atmoPacked)) / 0.99) - 0.90) < 1e-4);
});

test('all three WebGPU WGSL traversal variants include matched planetary, cloud and atmosphere shaders', () => {
  for (const wgsl of [traceWGSL, traceCompatibilityWGSL, traceDirectionalCompatibilityWGSL]) {
    assert.ok(wgsl.includes('fn planetarySurface('));
    assert.ok(wgsl.includes('fn orbitalCloudEval('));
    assert.ok(wgsl.includes('fn atmosphereShellEval('));
    assert.ok(wgsl.includes('if(kind==41u){'));
    assert.ok(wgsl.includes('if(kind==40u){'));
    assert.ok(wgsl.includes('else if(kind==39u){'));
  }
});
