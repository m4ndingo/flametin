import test from 'node:test';
import assert from 'node:assert/strict';
import {
  box,
  MAX_POINT_LIGHTS,
  validatePointLights,
  ensureSurfacePhase,
  validateMaterialPhaseRequirements,
  EXTENDED_LIGHTING_UNIFORM_BYTES,
  volumetricFogUniforms,
  extendedLightingFrameEnabled,
  packExtendedLighting,
} from '../src/engine.js';
import { buildGpuScene } from '../src/gpu-scene.js';
import { packGpuParams } from '../src/webgpu-renderer.js';
import {
  traceWGSL,
  traceCompatibilityWGSL,
  traceDirectionalCompatibilityWGSL,
  traceNearCompatibilityWGSL,
} from '../src/webgpu-shaders.js';
import { extendedLightingTraceWGSL } from '../src/extended-lighting-wgsl.js';
import { presentWGSL } from '../src/webgpu-post.js';

const baseFrame = () => ({
  time: 0,
  camera: { eye: [0, 2, 6], target: [0, 0, 0], fov: 40 },
  sun: { direction: [0.3, 0.8, 0.4], color: [1, 0.9, 0.8], intensity: 2 },
  environment: { skyTop: [0.1, 0.2, 0.4], skyHorizon: [0.4, 0.5, 0.6], fogColor: [0.3, 0.35, 0.45], fogDensity: 0.01, ambient: 0.3, exposure: 1 },
  objects: [{ mesh: box(), material: { color: [0.6, 0.6, 0.6], roughness: 0.5 } }],
});

test('16-light and spotlight packing keeps 448-byte legacy Params ABI intact', () => {
  assert.equal(MAX_POINT_LIGHTS, 16);
  const legacy = baseFrame();
  legacy.lights = Array.from({ length: 8 }, (_, i) => ({ position: [i, 2, 0], color: [1, 0.8, 0.5], intensity: 10 }));
  const pLegacy = packGpuParams(legacy, 640, 360, 1);
  assert.equal(pLegacy.f32.byteLength, 448);
  assert.equal(pLegacy.u32[44], 8);
  assert.equal(pLegacy.lightingF32, undefined);
  assert.equal(extendedLightingFrameEnabled(legacy), false);

  const extended = baseFrame();
  extended.lights = Array.from({ length: 16 }, (_, i) => ({
    position: [i - 8, 3, 1],
    color: [0.9, 0.7, 0.4],
    intensity: 12,
    ...(i % 3 === 0 ? { direction: [0, -2, -1], innerAngle: 0.25, outerAngle: 0.55 } : {}),
  }));
  validatePointLights(extended.lights);
  assert.equal(extendedLightingFrameEnabled(extended), true);
  const pExt = packGpuParams(extended, 640, 360, 1);
  assert.equal(pExt.f32.byteLength, 448);
  assert.equal(pExt.u32[44], 8);
  assert.ok(pExt.lightingF32 instanceof Float32Array);
  assert.equal(pExt.lightingF32.byteLength, EXTENDED_LIGHTING_UNIFORM_BYTES);
  const u = new Uint32Array(pExt.lightingF32.buffer);
  assert.equal(u[0], 16);
  // Light 0 is spotlight: cosInner > -1.5, normalized direction
  assert.ok(Math.abs(pExt.lightingF32[12 + 7] - Math.cos(0.25)) < 1e-6);
  assert.ok(Math.abs(pExt.lightingF32[12 + 11] - Math.cos(0.55)) < 1e-6);
  // Light 1 is omnidirectional: cosInner = cosOuter = -2
  assert.equal(pExt.lightingF32[12 + 12 + 7], -2);
  assert.equal(pExt.lightingF32[12 + 12 + 11], -2);
});

test('volumetricFogUniforms validates opt-in controls and packs cleanly', () => {
  const off = volumetricFogUniforms({});
  assert.equal(off.enabled, false);
  assert.equal(off.density, 0);

  const on = volumetricFogUniforms({ volumetricFog: { density: 0.04, scattering: 1.5, anisotropy: 0.7, steps: 20, color: '#6688bb' } });
  assert.equal(on.enabled, true);
  assert.equal(on.steps, 20);
  assert.ok(Math.abs(on.anisotropy - 0.7) < 1e-6);

  const f = baseFrame();
  f.environment.fogDensity=0;
  f.environment.volumetricFog = { density: 0.03, scattering: 1.2, steps: 12, sunShafts: true, localShafts: true };
  assert.equal(extendedLightingFrameEnabled(f), true);
  const packed = packExtendedLighting(f);
  const u = new Uint32Array(packed.buffer);
  assert.equal(u[1], 12);
  assert.equal(u[2], 3);
  assert.ok(Math.abs(packed[4] - 0.03) < 1e-6);
  assert.throws(()=>packExtendedLighting({...f,environment:{...f.environment,fogDensity:.01}}),/fogDensity:0/);
  assert.throws(()=>packExtendedLighting({...f,lights:Array.from({length:9},()=>({position:[0,1,0],color:[1,1,1],intensity:1}))}),/separate/);

  assert.throws(() => volumetricFogUniforms({ volumetricFog: { density: -1 } }), /volumetricFog/i);
  assert.throws(() => volumetricFogUniforms({ volumetricFog: { steps: 99 } }), /volumetricFog/i);
  assert.throws(() => volumetricFogUniforms({ volumetricFog: { anisotropy: 0.99 } }), /volumetricFog/i);
});

test('extendedLightingTraceWGSL transforms all four base WGSL kernels with proper binding slot', () => {
  for (const base of [traceWGSL, traceCompatibilityWGSL, traceDirectionalCompatibilityWGSL, traceNearCompatibilityWGSL]) {
    const wgsl = extendedLightingTraceWGSL(base);
    const expectedSlot = base.includes('@binding(7)') ? '@binding(8)' : '@binding(7)';
    assert.ok(wgsl.includes(`@group(0) ${expectedSlot} var<uniform> extLight: ExtLighting;`));
    assert.ok(wgsl.includes('extPointLights('));
    assert.ok(wgsl.includes('extVolumetricSegment('));
    assert.ok(wgsl.includes('intersect(origin,z/len,len-eps,true,source)'));
  }
});

test('presentWGSL uses isotropic Vogel-disk optical bloom with firefly compression', () => {
  assert.ok(presentWGSL.includes('2.39996323'));
  assert.ok(presentWGSL.includes('1.0/(1.0+eLum*0.18)'));
  assert.ok(!presentWGSL.includes('*4.5*clamp(bloom.z'));
});

test('ensureSurfacePhase and validateMaterialPhaseRequirements prevent late WebGPU failures', () => {
  const m = box();
  const frameMissing = { objects: [{ mesh: m, material: { kind: 'phase-pigment-worn', color: [0.5, 0.3, 0.2] } }] };
  assert.throws(() => validateMaterialPhaseRequirements(frameMissing), /phase-pigment-worn.*surface phase/i);
  const wrapped = ensureSurfacePhase(m);
  assert.ok(wrapped.surfacePhase instanceof Float32Array);
  assert.equal(wrapped.surfacePhase.length, m.positions.length / 3);
  assert.strictEqual(ensureSurfacePhase(wrapped), wrapped);
  const frameValid = { objects: [{ mesh: wrapped, material: { kind: 'phase-pigment-worn', color: [0.5, 0.3, 0.2] } }] };
  assert.doesNotThrow(() => validateMaterialPhaseRequirements(frameValid));
  assert.doesNotThrow(() => buildGpuScene(frameValid));
});
