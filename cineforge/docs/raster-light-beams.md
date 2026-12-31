# Directional lights and finite light-shafts in ordinary raster P

Opt-in in a Frame environment, independent of the legacy extended-lighting and finite volumetric study routes. It adds real cone-shaped direct BRDF illumination in WebGL2 P and approximates single scattering of that light in mist by integrating along the camera ray, clipped to the actual visible opaque fragment or sky far plane. It does not create translucent cone meshes and does not require external assets. Default/disabled frames compile and draw with the original shader pair. Shader programs are prepared asynchronously only when the feature is requested.

```js
environment.rasterLightBeams = {
  enabled: true,
  beams: [{
    position: [0, 5, 0],              // source, meters / world-space Y-up
    direction: [0, -1, 0],           // nonzero direction (normalized internally)
    color: [0.75, 0.86, 1],           // sRGB, [0,1]
    intensity: 12,                   // relative power in flux mode; peak in legacy mode
    intensityMode: 'flux',           // 'peak' (default) or angularly integrated 'flux'
    innerAngle: 0.08,                // radians from the axis, 0–1.3 (cone half-angle)
    outerAngle: 0.17,                // radians, > inner, max 1.4
    range: 8,                        // axial max meters: [0.15,250]
    density: 0.04,                   // beam-local scattering/extinction / meter: [0,0.25]
    anisotropy: 0.2,                 // [-0.85,0.85], default 0.25
    // Optional only when adapting an existing film with an R fallback:
    fallbackObjectIds: ['old-clear-beam-envelope'], // existing nonshadowing alpha proxy
    fallbackLightIndex: 6            // existing legacy point in frame.lights
  }]
};
```

At most four beams, bounded validated floats and complete non-collapsed angular penumbra; no arbitrary opaque-object hiding. Density zero retains directional surface-only P illumination; intensity zero disables that beam and leaves its legacy fallbacks unchanged. Range and angles have continuous soft edges. The 20 samples integrate only the solved finite positive cone interval in front of visible geometry; a narrow beam is not discarded merely because a uniform long-range step missed it. Inverse-square attenuation uses a finite soft source radius to avoid singularities. The shader includes a bounded, approximate Henyey–Greenstein phase, attenuation and the existing tone map/bloom.

Two intensity conventions are supported. `peak` retains the historical relative on-axis intensity. `flux` is relative total emitted power over the smooth angular cone, so the same power is concentrated into a narrow lighthouse/spot optic rather than spread into a wider floodlight. The exact angular integral for the smoothstep penumbra is `Ω = 2π × (1 − (cos(innerAngle) + cos(outerAngle))/2)`; the engine packs `peak = flux / Ω`. Both the input and normalized peak must lie in `[0,10000]`; invalid modes, collapsed penumbras and unsafe normalized power fail closed. No absolute lumen/candela calibration is claimed. Use moderate flux for tight optics rather than blindly copying the old peak number. 

Beam `density` belongs to the local illuminated cone, not to the total unrelated distance to a distant camera. The corrected camera-ray extinction starts at the intersection with the cone (`t - entry`) while the source leg still uses its source distance. Therefore a camera moving away through unlit space does not spuriously erase the same resolved beam. This is a local-medium approximation; independent global atmospheric extinction and heterogeneous participating media are separate routes. The direct surface light and scattering share the same normalized on-axis intensity, retaining soft angular and range edges without alpha sheets.

**Limits:** P-only, does not alter physical R transport. No source-to-sample or spotlight shadow rays, no multiple scattering, slit/gobo diffraction, mesh emitter transport, or certified spectral physics. Camera-side visibility clipping does not imply that light is shadowed from the source. In the adapted scene the original R fallback lights and transparent envelopes are retained exactly in R. The P renderer hides only explicitly named transparent nonshadowing fallback proxies and explicitly linked legacy points; a new scene may omit those fields. Ordinary legacy point lights, clouds, fog, bloom, opaque materials, ordinary transparent overlays, surface-parity water and the existing droplet route stay available; special water-clear-pool/refraction/inspection, area/extended/finite volumetric, vertex-color experimental, vacuum/atmosphere and other restricted shading experiments are separate, rejected if active and incompatible. Do not combine without a separately verified implementation.

Use for film lights, theatrical beams, searchlights on fictional visual props and rotating lighthouses where inexpensive preview feedback is wanted. Use a real volume/shadowed transport path when its documented scope permits. Never present this approximation as physical volumetric R. Check with an unrelated scene, off-state exact comparison, depth occlusion and matched P/R. Native preview bridge compiles the same optional variant and reads identical packed uniforms; no change to default CLI path.
