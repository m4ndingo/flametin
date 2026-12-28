# Explicit authored continuous vertex RGB (bounded opt-in)

Use a visible plain own-data scene object with `vertexColorMultiplier: Float32Array`, one RGB triple per original mesh vertex, exactly `mesh.positions.length` values in [0,2]. These are **linear-light relative multipliers**, not sRGB colors, encoded as signed 8-bit deltas around identity. At most 8 tagged objects and 262144 tagged vertices; all visible meshes indexed plain Float32 XYZ positions/normals and Uint32 triangle indices. All visible materials must be dry opaque nonmetallic nonemissive, one of sand/sandstone/stone/sedimentary-rock/weathered-limestone/sedimentary-rock-grain. No new geometry or texture. Fully validated encoded-zero selects the exact existing stock pipeline and pack, while untagged scenes retain normal behavior.

Use the generic authored-frame example included with this engine (not a registered catalog Film):

```js
import {Renderer} from './src/engine.js';
import {WebGpuRenderer} from './src/webgpu-renderer.js';
import {vertexRgbFrame} from './examples/vertex-rgb-direct.js';
const frame = vertexRgbFrame('active');  // stock | neutral | active
const p = await Renderer.createAsync(previewCanvas);
const popt = {quality:'cine', vertexColorExperiment:true};
await p.prepareFrameAsync(frame,popt);
p.render(frame,popt);

const r = await WebGpuRenderer.create(renderCanvas,{traversal:'fast'});
await r.setFrame(frame,{width:640,height:360,vertexColorExperiment:true});
await r.sample(16);
const proof = await r.verifyFrame();
```

Author the tag directly on the SceneObject in the Frame, e.g. a plain object returned by `World.generate` or `film.frame(t)`. Do not add the property to `World.add` options: that API does not transfer it to the resulting scene object.

Only direct P and ordinary stock-fast R still are implemented. Positive integer R dimensions and no geometry reuse. Direct preparation can block the main thread. The registered Film P/R viewer, Worker, compatible/mobile traversal, animation, export, inspection, specialized shader profile, clearcoat/substrate, atmosphere, lights/extensions, optics, phase/growth/face palette, and other protected routes are unsupported and explicitly refused. Use separate canvases for P and R. Tagged data always needs explicit opt-in, including neutral values. Keep mesh topology/arrays immutable. Geometry verification is an exact CPU/GPU first-hit-mask check, not a final visual quality score. No claim of browser/physical GPU latency, general materials, or cinematic artistic approval.

Run `node --test tests/vertex-color-direct-host.test.js tests/vertex-color-v3-stock-route.test.js` for direct host/mock and CPU packing checks, plus ordinary model/profile and legacy regression tests.
