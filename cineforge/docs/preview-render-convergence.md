# Preview and physical render convergence

The product goal is one coherent visual result: interactive 3D (P) should progressively approach the physical render (R), instead of becoming a separate art direction. Interaction must remain responsive; a provisional raster image is a startup/low-capacity fallback, not the target look.

## Contract

- One immutable authored scene state, timestamp, camera, geometry, animation, light units, material parameters, exposure, transfer function and tone mapping. Do not fork creative parameters for P and R to hide discrepancies.
- Physical R remains the reference. Every feature offered as an approximation in P is explicitly labelled in technical metadata until P and R share its transport or demonstrate acceptable parity. For example, `environment.rasterLightBeams` currently improves WebGL2 preview using a finite cone and camera-side visibility; it has no source-side shadow or physical R integration. Preserve existing R fallback until equivalent transport is implemented and validated.
- Avoid destroying accumulated work merely because the user changes views. Separate interactive ownership and background export; preserve verified frame checkpoints and exact render identities. Never let background rendering pause playback. No hardware promise without device measurements.

## Implementation sequence

1. **Parity contract and instrumentation.** Extend CineBench with matched P/R camera and scene hashes, effective quality, GPU, time to first useful image, frame cadence, convergence time, memory, and exact P/R differences. Validate original material/light features against fixed scene/time/seed; compare exposure, edges, illumination, reflections and actual sampled noise. Use pixel checks for invariant controls, visual review for quality.
2. **Abstraction convergence.** Move reusable physically meaningful spotlight, beam/medium and material parameters out of P-only descriptors toward a canonical scene representation. Validate R single scattering and visibility for lights, shared attenuation/penumbra, and P approximation against R. Keep P-only compatibility adapters outside canonical R until equivalence is demonstrated. Do not silently downgrade R or claim physical scattering from cosmetic geometry.
3. **Progressive interactive WebGPU.** Provide an opt-in interactive R-backed viewer: fast first frame, then budgeted sample batches while pose unchanged. On new camera/time/parameter input, invalidate only dependent accumulation, render the latest pose, keep controls and animation responsive. Start with fixed-camera/still and deterministic test scenes; then compare moving-camera low-spp reconstruction/reprojection with exact high-spp references and gate temporal artifacts. This is a staged design, not an already implemented capability.
4. **Quality scheduler.** Adaptive frame resolution/samples based on measured presentation cadence, device capacity and workload. Reserve display responsiveness; background R advances in bounded chunks/resource reuse, not at the expense of P. When idle, converge toward the same fixed resolution, sample target and postprocess as the final render. On low-capacity devices, expose honest effective quality and preserve the last valid image.

Acceptance: same-pose output converges demonstrably toward physical R as samples increase without changing scene content. Report actual GPU measurements separately for NVIDIA/other desktop, Android/mobile, and CPU software. A passed unit test or still screenshot alone does not establish real-time or cinematic quality.
