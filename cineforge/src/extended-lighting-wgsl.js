import { traceWGSL, traceCompatibilityWGSL, traceDirectionalCompatibilityWGSL, traceNearCompatibilityWGSL } from './webgpu-shaders.js';

export const extendedLightingFunctionsWGSL = /* wgsl */`
struct ExtLight {
  positionPower: vec4f,
  colorInner: vec4f,
  spotDirOuter: vec4f,
}
struct ExtLighting {
  header: vec4u,
  volParams: vec4f,
  volColor: vec4f,
  lights: array<ExtLight, 16>,
}
fn extSpotFactor(light: ExtLight, surfaceToLight: vec3f) -> f32 {
  let cosOuter = light.spotDirOuter.w;
  if (cosOuter <= -1.5) { return 1.0; }
  let cosTheta = dot(-surfaceToLight, light.spotDirOuter.xyz);
  let cosInner = light.colorInner.w;
  let t = clamp((cosTheta - cosOuter) / max(cosInner - cosOuter, 1e-4), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
fn extPointWeight(light: ExtLight, q: vec3f) -> f32 {
  let delta = light.positionPower.xyz - q;
  let d2 = dot(delta, delta);
  if (d2 < 1e-10 || light.positionPower.w <= 0.0) { return 0.0; }
  let l = delta * inverseSqrt(d2);
  let spot = extSpotFactor(light, l);
  if (spot <= 0.0) { return 0.0; }
  let brightness = dot(light.colorInner.xyz, vec3f(.2126, .7152, .0722));
  return max(0.0, light.positionPower.w * brightness * spot / max(d2, .0625));
}
fn extPointDirect(light: ExtLight, q: vec3f, n: vec3f, gn: vec3f, v: vec3f, base: vec3f, metal: f32, a: f32, kind: u32, source: u32, brush: BrushFrame) -> vec3f {
  let delta = light.positionPower.xyz - q;
  let d2 = dot(delta, delta);
  if (d2 < 1e-10 || light.positionPower.w <= 0.0) { return vec3f(0); }
  let dist = sqrt(d2); let l = delta / dist;
  let spot = extSpotFactor(light, l);
  if (spot <= 0.0) { return vec3f(0); }
  let ni = dot(n, l); let gi = dot(gn, l);
  let strength = light.colorInner.xyz * (light.positionPower.w * spot / max(d2, .0625));
  if (kind == 12u && ni < 0.0 && gi < 0.0) {
    if (intersect(rayOffset(q, -gn), l, max(.0001, dist - .018), true, source).index != MISS) { return vec3f(0); }
    return leafTransmit(base) * .24 * (-ni) / PI * strength;
  }
  if (ni <= 0.0 || gi <= 0.0) { return vec3f(0); }
  if (intersect(rayOffset(q, gn), l, max(.0001, dist - .018), true, source).index != MISS) { return vec3f(0); }
  if (kind == 13u || kind == 42u || kind == 43u) { return brdf(n, v, l, vec3f(.0204), 1.0, a) * ni * strength; }
  let leafReflect = select(1.0, .76, kind == 12u);
  return brushedMaterialBrdf(n, v, l, base, metal, a, kind, brush) * ni * strength * leafReflect;
}
fn extPointLights(q: vec3f, n: vec3f, gn: vec3f, v: vec3f, base: vec3f, metal: f32, a: f32, kind: u32, source: u32, bounce: u32, s: ptr<function,u32>, brush: BrushFrame) -> vec3f {
  let count = min(extLight.header.x, 16u);
  var result = vec3f(0);
  if (bounce == 0u || count <= 2u) {
    for (var i = 0u; i < count; i += 1u) { result += extPointDirect(extLight.lights[i], q, n, gn, v, base, metal, a, kind, source, brush); }
    return result;
  }
  var total = 0.0;
  for (var i = 0u; i < count; i += 1u) { total += extPointWeight(extLight.lights[i], q); }
  if (total <= 1e-8) { return vec3f(0); }
  let pick = rand(s) * total;
  var cumulative = 0.0;
  var chosen = 0u;
  var chosenWeight = 0.0;
  for (var i = 0u; i < count; i += 1u) {
    let w = extPointWeight(extLight.lights[i], q);
    if (w > 0.0) { chosen = i; chosenWeight = w; }
    cumulative += w;
    if (w > 0.0 && pick < cumulative) { break; }
  }
  if (chosenWeight <= 1e-8) { return vec3f(0); }
  return extPointDirect(extLight.lights[chosen], q, n, gn, v, base, metal, a, kind, source, brush) * (total / chosenWeight);
}
fn hgPhase(cosTheta: f32, g: f32) -> f32 {
  let g2 = g * g;
  let denom = max(1e-4, 1.0 + g2 - 2.0 * g * cosTheta);
  return (1.0 - g2) / (4.0 * PI * denom * sqrt(denom));
}
// Stratified single-scattering volumetric integration along primary camera ray.
fn extVolumetricSegment(o: vec3f, d: vec3f, distLimit: f32, s: ptr<function,u32>) -> vec4f {
  let density = extLight.volParams.x;
  let scatterScale = extLight.volColor.w;
  if (density <= 0.0 || scatterScale <= 0.0 || distLimit <= 0.02) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let marchDist = min(distLimit, extLight.volParams.z);
  let steps = clamp(extLight.header.y, 4u, 32u);
  let ds = marchDist / f32(steps);
  let g = extLight.volParams.y;
  let hFalloff = extLight.volParams.w;
  let flags = extLight.header.z;
  let sunOn = (flags & 1u) != 0u && p.sun.w > 0.0;
  let localOn = (flags & 2u) != 0u && extLight.header.x > 0u;
  let sunPhase = hgPhase(dot(d, p.sun.xyz), g);
  let sunEnergy = p.sunColor.xyz * p.sun.w;
  let lightCount = min(extLight.header.x, 16u);
  var T = 1.0;
  var L = vec3f(0.0);
  for (var i = 0u; i < steps; i += 1u) {
    let jitter = rand(s);
    let t = (f32(i) + jitter) * ds;
    let q = o + d * t;
    let rho = density * exp(-max(0.0, q.y) * hFalloff);
    if (rho > 1e-6) {
      var inScatter = vec3f(0.0);
      if (sunOn) {
        if (intersect(q, p.sun.xyz, 1e5, true, MISS).index == MISS) {
          inScatter += sunEnergy * sunPhase;
        }
      }
      if (localOn) {
        var totalW = 0.0;
        for (var li = 0u; li < lightCount; li += 1u) {
          let lt = extLight.lights[li];
          let delta = lt.positionPower.xyz - q;
          let d2 = dot(delta, delta);
          if (d2 > 1e-6 && lt.positionPower.w > 0.0) {
            let lDir = delta * inverseSqrt(d2);
            let spot = extSpotFactor(lt, lDir);
            if (spot > 0.0) {
              let lumL = dot(lt.colorInner.xyz, vec3f(.2126, .7152, .0722));
              totalW += lt.positionPower.w * lumL * spot / max(d2, 0.35);
            }
          }
        }
        if (totalW > 1e-6) {
          let pick = rand(s) * totalW;
          var accW = 0.0;
          var chosen = 0u;
          var chosenW = 0.0;
          for (var li = 0u; li < lightCount; li += 1u) {
            let lt = extLight.lights[li];
            let delta = lt.positionPower.xyz - q;
            let d2 = dot(delta, delta);
            var w = 0.0;
            if (d2 > 1e-6 && lt.positionPower.w > 0.0) {
              let lDir = delta * inverseSqrt(d2);
              let spot = extSpotFactor(lt, lDir);
              if (spot > 0.0) {
                let lumL = dot(lt.colorInner.xyz, vec3f(.2126, .7152, .0722));
                w = lt.positionPower.w * lumL * spot / max(d2, 0.35);
              }
            }
            if (w > 0.0) { chosen = li; chosenW = w; }
            accW += w;
            if (w > 0.0 && pick < accW) { break; }
          }
          if (chosenW > 1e-6) {
            let lt = extLight.lights[chosen];
            let delta = lt.positionPower.xyz - q;
            let dist = length(delta);
            let lDir = delta / max(dist, 1e-5);
            let spot = extSpotFactor(lt, lDir);
            if (spot > 0.0 && intersect(q, lDir, max(0.01, dist - 0.04), true, MISS).index == MISS) {
              let lPhase = hgPhase(dot(d, lDir), g * 0.85);
              let pdf = chosenW / totalW;
              let contrib = lt.colorInner.xyz * (lt.positionPower.w * spot * lPhase / max(dist * dist, 0.35)) / max(pdf, 1e-4);
              inScatter += min(contrib, vec3f(24.0));
            }
          }
        }
      }
      let stepT = exp(-rho * ds);
      let stepScatter = scatterScale * (1.0 - stepT);
      L += T * extLight.volColor.xyz * inScatter * stepScatter;
      T *= stepT;
      if (T < 0.01) { break; }
    }
  }
  return vec4f(L, T);
}
`;

const bases = [traceWGSL, traceCompatibilityWGSL, traceDirectionalCompatibilityWGSL, traceNearCompatibilityWGSL];

export function extendedLightingTraceWGSL(input, active = true) {
  if (!active) return input;
  if (!bases.includes(input)) throw Error('Extended lighting requires ordinary legacy trace; no combined experimental shader');
  let source = input;
  const once = (from, to) => {
    if (!source.includes(from) || source.indexOf(from) !== source.lastIndexOf(from)) {
      throw Error('Extended lighting shader anchor missing/ambiguous: ' + from);
    }
    source = source.replace(from, to);
  };
  const slot = source.includes('@binding(7)') ? 8 : 7;
  once(
    'fn sky(d: vec3f,primary:bool) -> vec3f {',
    `@group(0) @binding(${slot}) var<uniform> extLight: ExtLighting;\n` + extendedLightingFunctionsWGSL + '\nfn sky(d: vec3f,primary:bool) -> vec3f {'
  );
  // Route direct local lighting through extPointLights (16 omni + spot lights).
  once(
    'if(p.lightHeader.x>0u&&!inWater&&!inDrop){\n   radiance+=limitIndirect(throughput*pointLights(q,n,gn,v,base,metal,a,kind,hit.index,bounce,s,brush),bounce);\n  }',
    'if(extLight.header.x>0u&&!inWater&&!inDrop){\n   radiance+=limitIndirect(throughput*extPointLights(q,n,gn,v,base,metal,a,kind,hit.index,bounce,s,brush),bounce);\n  }'
  );
  // Integrate volumetric scattering along primary air ray (both miss and hit).
  once(
    '  let hit=intersect(o,d,1e5,false,source);\n  if(hit.index==MISS){',
    `  let hit=intersect(o,d,1e5,false,source);
  if(bounce==0u&&passCount==0u&&!inWater&&!inDrop&&extLight.volParams.x>0.0){
   let volDist=select(hit.t,extLight.volParams.z,hit.index==MISS);
   let vol=extVolumetricSegment(o,d,volDist,s);
   radiance+=throughput*vol.xyz;
   throughput*=vol.w;
  }
  if(hit.index==MISS){`
  );
  return source;
}
