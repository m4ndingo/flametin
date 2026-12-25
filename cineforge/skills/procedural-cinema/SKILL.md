---
name: procedural-cinema
description: Create or revise silent procedural 3D short films with the Cineforge engine from a natural-language shot or film brief. Use to author new geometry, timed action, art direction, technical captions, interactive previews and verified exports without external models or diffusion.
---

# Procedural Cinema

Turn the requested film into editable, time-driven scene code using the existing Cineforge motor. Do not write a separate renderer for each film. The engine is a WebGL2 renderer, not a text-to-video model; your code is responsible for translating the creative brief to the scene and motion.

## Default contract — the user does not need to repeat it

The creative brief is sufficient: **the user describes what they want to see**, optionally the duration, aspect or style. In a CineForge project this skill applies automatically to requests for a scene, cinematic still, animation or short film. Do not make the user restate the rules below or ask them for an implementation plan.

On every such request, automatically:

1. Use the existing CineForge API and renderer; read the actual types and relevant examples. Never create a separate one-off renderer. Prefer the reusable component library and author new mathematical components where required. No imported models, external textures, or diffusion-generated final frames. Keep the scene editable in a separate `examples/<id>.js` module, deterministic and seeded.
2. Infer camera, lighting, materials, scene staging, composition and shot design within the brief. If duration/FPS/aspect are unspecified, default to a 10-second short, 24 fps, 16:9; for a still, one meaningful frame. Respect explicitly requested duration and aspect. Ask only if a missing creative constraint materially changes the result.
3. Start or reuse the local CineForge server automatically, before giving the viewer link. Run `python scripts/serve_local.py` (Windows: `py scripts/serve_local.py`) from the project root. It checks `/src/engine.js` against the local bytes, reuses the correct existing server or starts a loopback-only Python HTTP server on port 8000, falling back to an unused nearby port without terminating unrelated processes. Verify its JSON URL and use the actual returned port for preview, GPU and new project links. If Python is missing or policy prevents start, report the concrete blocker. Produce an early real preview, not just code or a promise. Verify the requested objects, relations, events and timing; inspect actual frames in the renderer and movement when requested. Generate a physical R and a matching raster P with the same pose, camera and resolution. When a reference F is available, compare P/R/F; if generating an independent visual reference is available and appropriate, use it for evaluation only, never as a scene asset. Label missing evidence honestly.
4. Improve visually one causal family per iteration (geometry, materials, lighting, composition, physical plausibility, cleanliness). Test individual objects/materials at neutral same-camera conditions, then the full scene. Keep references and previous evidence unchanged, and do not promote changes failing visual comparison or regressions. Aim for ≥7/10 on each of six visual criteria; never claim this score merely because tests pass. Use the agreed time budget; if not specified, do up to three meaningful review passes before reporting honest remaining gaps.
5. Keep controls editable and meaningful: the preview and A/B changes should apply without rebuild, with parameters, presets and explicit renderer differences. Reuse shared components, never hard-code scene-specific hacks into the engine. Preserve previous projects and check regressions.
6. Deliver runnable local source plus a still or preview, and an export only if requested. No music, paid APIs, or external publishing unless explicitly asked. Report actual hardware, resolution, samples, measured times and verification limits. Do not promise arbitrary cinematic quality or speed. A beautiful still does not verify a moving film.

Example brief: “Un corto de 12 segundos de una estación científica durante una tormenta de arena.” No additional technical instructions are needed.

## Reference reconstruction contract — fidelity before beauty

If the user supplies a reference and asks to **reproduce, recreate, model, or adapt it into 3D**, treat visible identity, proportions, silhouette, pose and distinctive features as requirements, not optional art direction. Inspiration/creative reinterpretation is allowed only when requested. A visually attractive but different subject is a failed reconstruction.

Before modeling, inspect the supplied image at its native resolution (and enlarge with nearest-neighbor for pixel art), record what is visible and what is ambiguous. Identify the main parts and measure normalized landmark bounds against the subject silhouette: overall height/width, each part’s ratio to overall size and to the adjacent part, positions/spacing of distinctive landmarks, shape and color blocks, pose/orientation, and negative spaces. For a character, explicitly check head/face silhouette, hair/hat, eyes, nose, mouth, ears, body, limbs, clothing, accessories and pose. For a building/object, check its corresponding structural parts and distinctive relief/materials. Do not invent unrequested accessories, expressions, body proportion, gesture, hairstyle or camera angle. Do not map the reference pixels to geometry, texture, billboard or background; construct corresponding procedural geometry and materials.

Make a neutral frontal or matched-camera render first (same scale/pose and simple illumination). Compare the actual silhouette and landmark locations to the supplied reference, preferably side-by-side at a comparable scale; record proportional errors and visible discrepancies. Pixel metrics are only diagnostic; when poses/projections cannot be aligned, state that instead of using a false alignment. For a single-view reference, label hidden surfaces as inferred. Correct the greatest mismatches one part at a time; verify their isolated views and the assembled character/object again. Only then add cinematic lighting/camera staging without compromising identity.

Acceptance gate: the final result must retain the distinctive visible features, shape, relative dimensions, color palette and pose to a recognizable degree. It must not be approved because it is beautiful, has a high aesthetic score, or passes engine tests. If the identity is still recognizably wrong, keep it as a draft, report the exact mismatches and continue within the requested budget. If the user asks for an exact match and the reference is too ambiguous, ask a focused question or request an additional view instead of inventing major identity details. This is automatic and does not need to be included in the user's prompt.

## Locate the engine and make a plan

- From the project containing this skill, read its `README.md`, `src/types.d.ts`, `src/engine.js`, and `examples/films.js`. If installed outside the project, find the actual Cineforge checkout first; do not generate against invented APIs or install an unrelated engine.
- Extract the subject, required objects/counts, spatial relationships, action/event order, camera, environment, visible style, duration and output. Default to 24 fps and 16:9 when unmentioned; choose a concrete duration if omitted.
- Plan economical, visually distinct shots with exact start/end times; include a continuous shot instead if the brief asks for one. Make the scene readable before adding detail.
- Preserve the original creative brief while iterating. If a capability is unavailable, state the gap rather than silently omitting an object or substituting a prerecorded clip.

## Build a new film

Create a new source module in `examples/`. Export a film descriptor as `film` or an array as `films`; preview it with `/?module=filename.js&film=ID`. For browser-based export of a custom module, pass `--module filename.js`; for native EGL export register the exported film definition in `examples/films.js`. Use a distinct identifier and leave approved films intact. Work with the actual current import/export signatures.

Prefer the high-level API when convenient: create `new Film({id,title,description,duration,fps,seed,resolution})` from `src/engine.js`, add objects with `film.world.add(mesh,material,options).animate(t=>({...}))`, define camera intervals with `film.shot(start,end,cameraOrFn)`, define timed captions with `film.cue(start,end,es,en,formula)`, and register the result of `film.descriptor()`. The camera shots must cover the entire duration without overlaps or gaps. Use `material('#RRGGBB', options)`, `keyframes`, `seeded`, `mix` and `smooth` when useful. The README contains a working example based on this API.

The equivalent low-level contract is a film object:

```js
{
  id: 'my-film',
  title: 'Título',
  description: 'Descripción',
  duration: 10,
  fps: 24,
  frame(t) { return /* Frame */ },
  cues: [{start: 0, end: 3, es: '...', en: '...', formula: '...'}]
}
```

Each frame has `time`, `objects`, `camera`, `sun` and `environment`. Objects contain mesh, material, position, rotation and scale. The scene uses Y-up, object rotations in radians, camera FOV in degrees. Mesh attributes are typed arrays. Read `src/types.d.ts` for the precise contract.

Procedural geometry functions include `box(w,h,d)`, `sphere(r,segments,rings)`, `cylinder(r1,r2,h,segments)`, `torus(radius,tube,segments,sides)`, `plane(w,d,n,m,heightFn)`, `parametric(fn,uSegments,vSegments)` and `mesh(positions,indices,normals?)`. Version 0.2 adds `roundedBox(w,h,d,radius,segments)`, `rock(seed,detail)`, and `terrain(w,d,subdivisions,options)`. Compose these mathematical generators with bespoke indexed meshes and functions to create new shapes. They are code operations rather than imported assets. If the user prohibits primitive factories, use calculated meshes and custom parametric surfaces instead.

Keep reusable meshes and static data outside `frame(t)`; animate transforms, not mesh topology, unless deformation actually requires it. Use a stable seed for estimated detail and object placement; never use unseeded randomness on each frame. `frame(t)` must be safe to evaluate out of sequence and produce the same result at the same time. For actual stateful simulations, precompute/cache the state at a fixed timestep and interpolate it for playback. Do not claim physical simulation if motion is authored analytically. For simple falling or colliding spheres use `bakeSpheres` from `src/physics.js`; inspect its actual interface, `contacts`, and `sample(t)`. Do not claim arbitrary-mesh, rotational or deformable simulation from this limited solver.

Model light, materials, atmosphere and framing together. Use Cine for critical frames, compare matched timestamps before and after revision, and retain the last approved look. V0.2 offers analytic sky reflection, filtered shadows, procedural surface-gradient bump and height-dependent atmospheric haze, not true path tracing, volumetric scattering or DOF. Use lower geometry counts for distant elements and avoid unnecessarily dense meshes. Make shots distinguishable through composition and light rather than excessive effects. Technical ES/EN cues describe the visible procedural technique at the cue's actual time, not fiction or unimplemented features. Do not add soundtrack or external models/textures.

## Run and inspect the real viewer

Automatically ensure the project root is served (not the HTML alone) with `python scripts/serve_local.py` or `py scripts/serve_local.py` on Windows. Do not ask the user to start it if the agent has command access. Use the actual returned URL; if the port is occupied by a different service, the helper selects another. Open the viewer, choose the new film, pause on representative times and visually check the canvas output. For automated fixed-time capture, use the actual viewer API `window.cineforge.select(id)`, `setTime(t)` or `renderFrame(t)` per current implementation. A passing Node test or successful shader compilation does not establish a correct image.

Inspect one frame near the beginning, one near each important event/shot transition and one near the end. Observe a short moving segment for sliding, flicker, discontinuous camera motion and unjustified penetration. If possible test landscape/portrait, formula/mesh overlays and orientation controls. Mark device checks separately from emulated viewport checks.

Check each required object, relation, action, order and exact duration; compare the actual visual evidence with the prompt, not just generated identifiers. Fix only the failing portion when possible. Keep the last valid preview. If a requested requirement remains unresolved, report it explicitly.

## Visual director: reference-driven revision

When the user asks for cinematic parity, gives a reference, or requests a visual-quality comparison, use the repository's `docs/visual-director.md` and `scripts/visual_review.py` workflow. A generated or supplied reference is an art target only, never scene geometry, texture, background or finished-film content.

- Separate the user's mandatory scene/time/action checklist from aesthetic qualities. Use a real reference file, not just remembered appearance. For the procedural candidate, capture the same film, seed, camera, FOV, aspect and time across iterations. If the style reference is not camera-calibrated, label the match approximate rather than claiming exact correspondence.
- Prepare the comparison sheet and machine-readable review with `python scripts/visual_review.py --reference PATH --candidate PATH --film ID --time SECONDS --framing matched|approximate|unverified --framing-note NOTE --brief BRIEF --style-target TARGET --out NEW_DIR`. Pass `--baseline PATH` for the previous revision, `--candidate-renderer` for actual backend/device, and iteration/time budgets when appropriate; see `--help`.
- Open the actual stills (full-size when evaluating detail). Fill the JSON requirement checklist and visual review: geometry, strata/microdetail, materials, real versus approximate lighting/reflections, atmosphere, composition and motion. Pixel metrics are exposure/contrast diagnostics, not visual or photorealism scores. Keep uninspected checks unreviewed and speculative conclusions unverified.
- Improve the biggest observable gap first, in a small bounded revision. Keep previous images/source, compare the same timestamp and scene framing, and stop after meeting requirements or exhausting the agreed iteration/time budget (default 3 reviews, 15 minutes). Record changes, explicit gaps, stop reason and actual stage timing.
- A still is never motion proof. Check the moving result across contact/action intervals and cuts, validate decoded frame count and duration, and save explicit timing evidence. Do not equate render counts or successful compilation with prompt fidelity.
- If the project's optional physically based Blender/Cycles backend is present and installed, use the documented `node scripts/cycles_export_scene.js ID TIME 1 FPS` plus `blender -b -P scripts/cycles_render.py -- ...` single-frame workflow first, or `python scripts/cycles_export.py --film ID --output path.mp4 --width 1280 --height 720 --samples 24` for an explicitly requested film export. Check the actual command options in the checkout. It is an offline backend, not evidence that the interactive WebGL renderer supports the same effects or performs at the same speed. Do not add a scene-specific handcrafted substitute or claim the backend supports a feature until tested.

## Physical cinema: quality gate for a moving sequence

Do not approve a physical film from a beautiful isolated still. Path tracing at too few samples may leave random speckles; reducing resolution loses actual scene detail, and aggressive spatial denoising can smear that detail as the camera moves. Before calling a deliverable cinematic:

- Record backend, **native** resolution, FPS, frames/duration, samples per pixel, denoising method and seed strategy. Diagnostic clips (e.g. 384×216, 5 spp, 12 fps) are only motion/technical checks, never final-quality proof. The CLI's minimum for a normal export is not itself a quality rating.
- At intended final resolution and using a difficult scene interval, first render several consecutive frames. Compare the same camera and scene times using different sample counts and a verified denoiser. Default to a target of 1080p/24 fps for final quality when unspecified; test 32–64 spp or more as needed, and revise budget based on measured hardware. Do not silently upscale a low-resolution clip or substitute post-blur for adequate sampling. If the agreed time budget cannot support it, label the delivered quality/length honestly.
- Prefer the renderer's documented guide-aware or physically informed denoiser when available; distinguish per-frame spatial filtering from actual temporal denoising, and check that material microdetail and thin edges are preserved. More samples may matter more than denoiser strength. Avoid changing exposure, camera, codec or scene between noise comparisons.
- Use `scripts/sequence_review.py` to extract original-resolution decoded PNGs and neighboring frames at matched scene timestamps; supply start offsets, sample counts and denoise mode. Inspect both the raw render frames if available and decoded playback, at the beginning/middle/end and during the hardest moving interval. Record speckles, smeared texture, temporal shimmer/flicker, ghosting and compression separately. Numeric adjacent-frame differences contain real camera/object motion, not isolated noise; use stationary same-pose repeated renders or matched surface patches for noise experiments.
- If the high-quality moving sample fails, increase sampling, revise rendering/denoising or reduce scene/render cost before a full-length final export. Re-test the actual delivered MP4, decode all frames, verify expected resolution/FPS/duration and play back the whole output. Keep previous clips. A low-resolution diagnostic, a still, or a passing ffprobe check alone is not final cinema.

## Experimental WebGPU backend: run on the user's own device

When the user selects the local GPU option, follow `docs/gpu-check.md`. This is a third backend alongside WebGL2 and optional offline Blender/Cycles; it evaluates the same `film.frame(t)` meshes, transforms, camera and environment, but approximates physical render effects and is not Cycles parity.

- Ask for GPU-intensive work via the application's explicit activation control; do not start WebGPU work, a heavy benchmark or film export upon page load or while hidden. Request `high-performance` adapter after consent; it is a preference, not proof of a discrete GPU. Check actual device result, renderer output, errors, loss, pause/cancellation. Do not silently switch to remote or paid inference.
- Use progressive accumulation only for an unchanged pose. Reset on time/camera/scene/quality/internal resolution changes; test paused refinement and continuous movement separately. Keep the same source and scene timestamps as WebGL/Cycles when comparing. A reference image remains an art target, not a render asset.
- Measure elapsed frame work using queue completion (`onSubmittedWorkDone`) and wall-clock timings, with warm-up and fixed resolution/sample count. Record medians/p95 and preparation/capture/encoding separately. Queue completion elapsed time is not exclusive shader GPU timing; target FPS, samples per second and monitor frequency are distinct. Do not guess speed, hardware, thermal behavior or physical phone support.
- Export exactly `N = duration * fps` integer poses using `t = start + i/fps`. Render the requested samples and capture each pose before stepping, independent of how slow the real clock advances. The current export produces VP8/VP9 WebM via WebCodecs and a local muxer. Verify decoded duration/frame count if available; otherwise deliver an ordered lossless PNG ZIP with timing manifest, not an alleged MP4. Detect errors and incomplete exports and leave them labeled partial.
- Review multiple decoded frames and playback for noise, ghosting and detail before final delivery. State native resolution, spp, timing, effect limitations and actual observed hardware/browser capability. If no backend execution was verified, do not claim a working GPU render.

## Diagnose persistent speckles and slow sample convergence

For slow or visibly noisy WebGPU results, use `docs/noise-diagnostic.md` and `scripts/noise_review.py`. Hold scene, camera, time, seed sequence, render dimensions and look fixed. Compare a lower-SPP image before/after a small correction against a higher-SPP reference from the same renderer; label any changes of shader, geometry or material so differences are not falsely attributed solely to noise. Never treat another backend, an AI style image or reduced resolution as a matched pixel reference.

Report actual wall-clock sampling/preparation times, matched display-RGB absolute differences, percentile errors and count of isolated bright *candidate* outliers within stable areas. These metrics help locate defects; they are not aesthetic or physical scores and can mistake a legitimate thin highlight for a firefly. Inspect full-size images; distinguish stochastic noise from aliasing, geometry/normals, material/shading, encoding and temporal ghosting. A shared deterministic sample prefix is correlated, so higher-SPP reference error may be optimistic. A moving temporal pair includes true motion; a repeated same-seed still only establishes repeatability; independent seeds at fixed pose can probe sample variation when the backend supports them.

## Export and deliver

Run `npm test`. For export use `python scripts/export.py --film ID --output path.mp4 --width 1280 --height 720` where the documented dependencies are available; only use `--software` for fallback or explicitly labeled CPU-renderer tests. Where WebGL2 is unavailable but native EGL/GLES is supported, use `python scripts/native_export.py --film ID --output path.mp4 --width 1280 --height 720 --shadow 2048`. Label such renders as offline native output rather than verified browser playback. For video export the fixed sample time is `t = i / fps`, and frame count is `duration * fps`. The Film API rejects a duration that cannot be represented exactly at its chosen integer FPS. Choose an appropriate compatible FPS if possible; otherwise disclose and resolve quantization instead of silently rounding. Check that the decoded video duration and frame count match the chosen values, dimensions and codec. Keep source, seed, camera and timeline next to artifacts. Produce silent video unless the user supplies audio and explicitly wants it edited in.

Show a rendered still or short preview as soon as one is available on long operations. Report the resulting film, editable sources and verification evidence. Give playback performance and export speed as actual measured values from the stated hardware/resolution/quality; do not promise 60/120 fps, universal generation, cinematic AAA quality, full physically coupled deformation, or automatic prompt understanding. No paid API or external deployment unless explicitly authorized.

For a minor camera/material/timing revision, reopen the saved film and update only that parameter. Do not regenerate the entire world or spend model quota to make a local deterministic change.

### Publicar un proyecto para ambos visores

Cada proyecto procedural debe exportar un descriptor `film` o `films[]` compatible, con identificador estable y único, duración/FPS y `frame(t)`. Registra globalmente los proyectos nuevos en `examples/films.js` o crea un módulo propio en `examples/` y prueba ambos enlaces con `module=<archivo>.js&film=<id>&t=<instante>`. Verifica ida y vuelta, el cursor y el catálogo, y una exportación real de un intervalo exacto. No presentar el catálogo de ejemplos como generación autónoma por prompt. El último WebM local por proyecto se reproduce también en el visor principal mediante IndexedDB; informar si se agota cuota y ofrecer descarga opcional, nunca representar un ZIP como vídeo.


## CineForge 0.5.36: ruta de calidad actual
Para nuevas escenas usa el WebGL2 preview y WebGPU R físico; analiza P/R/F con misma pose y cámara y F independiente semántica. Usa `scripts/gpu_native_smoke.py`, `scripts/native_preview.py` y `scripts/compare_research_triple.py` según entorno. Separa seis ejes: composición, geometría, materiales, iluminación, plausibilidad, limpieza; 7/10 sólo si todos resultan convincentes tras revisión visual. Mejora una familia a la vez; prueba cada pieza y material aislado con la biblioteca `experiments/component-library/index.mjs` y contratos `registry.json`, confirma en la escena completa, guarda evidencia y regresiones. No sustituyas un resultado por más muestras si el problema es geometría/material. Mantén parámetros en tiempo real cuando proceda y etiqueta límites de GPU/dispositivo. Esta edición local no incluye hosting ni su histórico de pruebas.
