# Orbital and general scene capability roadmap
Feedback from a local user's orbital-station generation with 0.5.36 exposed concrete limitations. Treat these as general rendering requirements, not a bespoke orbital scene or a promise to solve them all in one release.

| Capability | Verified limitation / scope | Next independent evidence |
|---|---|---|
| Vacuum environment | The old raster sky reflection has hard-coded warm lower bounce, opposite fill/rim and a broad sun lobe, even if `skyTop` and `skyHorizon` are black. Physical path has a broad sky halo and ambient clamp. | **Opt-in `environment.vacuum: {}`** removes those artificial contributions, global distance fog, atmospheric sun halo in both P/R. Only explicit light and real reflected scene geometry should illuminate the vacuum; optional constant `vacuum.radiance: [r,g,b]` is linear RGB. For the actual Sun omit radius to use about .00465 rad; authored overrides allowed. Use `rasterLightingMode: 'physical-approx'` for best direct-light parity. It does not create earthshine or GI in P. |
| Continuous surface fields | Current mesh supports positions, normals, indices and a scalar phase, no generic UV/vertex-RGB, public Material has fixed kinds. Several existing materials already evaluate continuous procedural functions; not every object needs a separate flat color mesh. | New general surface-coordinate/material attribute contract; first implement and test a continuous spherical field (ocean/depth, coast, land, biomes, polar caps, roughness). Use continuous mathematical fields and an identical P/R implementation, no reference photographs mapped as texture. Compare same sphere with flat patches vs continuous albedo, silhouette/temporal consistency, no triangle increase. Avoid hard-coded Earth map or pretending a fictional planet matches an exact Earth photograph. |
| Transparent/volumetric media | Raster main pass is opaque; physical path has specialized water transport, not arbitrary volumetric integration. Existing isolated optical drop prototype is not a general media system. | Transparent surface transport with correct depth, ordering and shading; then bounded spherical atmosphere with Rayleigh/Mie optical depths, directional scattering, matched physical/raster evidence and controllable cost; separate clouds with absorption/transmission and soft shadows projected onto planet. Verify camera outside/inside, grazing limb, day/night, shadow and geometry occlusion. |
| Illumination/contact | Native physical tracer has local point shadow visibility and bounce/reflection; raster uses approximate directional shadow plus unshadowed local points, analytic fill, no true GI. | Screen-space contact AO (opt-in, linear space, distinguish from lighting, preserve thin edges) and bounded local point-light shadow selection; explicit large diffuse bounce / Earth light with occlusion rather than 3 unshadowed points. Measure P/R contact regions and avoid dark halos. |
| Multiple scales | One orthographic shadow map around subject with `shadowRadius`. Station and planet have hugely different scale. Physical tracing does not require the raster shadow frustum. | Multiple/cascaded shadow volumes or separate bounded sun occlusion that preserves close station detail and cloud shadows. Verify moving camera stability, seam continuity and no nonexistent shadow. |
| HDR optical response | Raster directly tonemaps to output; no HDR bloom pass. Tone mapping alone cannot create a lens PSF. | Optional HDR linear-radiance bright-pass/PSF before display tone map in both backends, no global overexposure or arbitrary softening. Test impulse, moving highlights, dark edges, cost/mobile budget. |

## Usage: vacuum profile
```js
environment: {
  ...existingEnvironment,
  vacuum: {},  // true global black vacuum, opt-in and independent of sky colors
  ambient: 0.4,
  exposure: 1.0,
  rasterLightingMode: 'physical-approx'
},
sun: { direction: [-.8,.57,.40], color:[1,.97,.94], intensity:1.55, angularRadius:.00465 }
```

Unlike setting the sky RGB to black alone, the option removes implicit terrestrial sky/ground reflection/fill. Existing scenes stay on their previous mode. Optional nonblack constant radiance is explicit, not actual planetary bounce. Shadowed P surfaces can be black while R reflects real nearby surfaces; never describe that as a bug in R or compensate by arbitrary global light. Sun disk is angular geometry without broad halo; HDR lens bloom is a separate future feature.

`examples/orbital-vacuum-coupon.js` contains neutral matched controls and candidate. `tests/vacuum-environment.test.js` guards legacy mode and the 448-byte uniform ABI, including 8 simultaneous point lights. Actual native P/R evidence is in `experiments/orbital-vacuum/proof`. Keep native CPU verification distinct from on-device browser performance.

## Verification
- Native P and R16, 640×360. Both physical geometry probes 144/144, exactly 5,964 triangles. Lower metal region median display luma P/R .170/.071 → .060/.071. R retains the genuine support reflection; P has no GI.
- ALTA unchanged with no opt-in: actual P PNG, R PNG, R accumulation all exact byte/hash.
- Visible sun test: .045 rad enlarged for testing only; P/R at 384×216 had 759/760 bright upper-sky pixels, respectively, and black ordinary sky corner. No diffuse halo.
- Directional tiled 1-spp diagnostic (256×144): 144/144 full and compact geometry probes, finite AOV. Native CPU software, not user hardware verification.
