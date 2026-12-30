# Optional exact frame preflight for ordinary WebGPU rendering

This is a low-level, opt-in engine facility for an explicit render job. It
does not change normal `setFrame()`, the viewer, or the default export path.
It does not create a cache, persistent store, network service, automatic GPU
job, or background task. The consuming application owns its workload,
cancellation, admission and output validation.

## What it does

`src/packed-frame-ticket.js` validates an ordinary authored frame and takes
a renderer-owned CPU snapshot of the exact packed world triangles, BVH nodes,
materials, parameter bytes, post-process bytes and escape table. It computes
a domain-separated SHA-256 fingerprint of those actual bytes, dimensions,
traversal, canvas format and a caller-supplied render namespace. It returns an
opaque single-use ticket, not raw transferable buffers. On a render miss, the
renderer can consume the ticket without rebuilding the packed scene. On a
verified cache hit, discard the ticket without allocating or submitting GPU
work.

This is exact packed-input equality, not approximate image similarity,
object ID equality, static geometry detection, or a guarantee of
deterministic output across devices. A caller must independently verify a
cached output and its settings before reusing it. The fingerprint alone is
not evidence that a frame was rendered.

## Supported scope

- Ordinary legacy authored-camera ABI8 render, compatible threaded traversal
  (`directional-xz-ropes` or `escape-left-first`), RGBA8/BGRA8 native format.
- CPU packing is bounded by the ordinary engine frame/geometry guards.
  Do not preflight many heavy scenes in parallel; release tickets promptly.
- Protected experimental routes are not silently reduced: authored RectLight,
  extended lights/fog, physical atmosphere, energy substrate, clearcoat,
  authored vertex RGB, finite dry volume, dense Gaussian bloom, guided/free
  inspection, lens aperture and shutter are excluded by ordinary admission.
- No WebGPU adapter/context is needed to prepare the ticket. An explicit
  native renderer is needed on misses. Hardware availability, shader
  compilation, renderer resource limits and verification still apply.
- No fingerprint (including unavailable crypto), rejected route, context loss
  or cancellation means no cache hit. Do not compare null/invalid keys.
  Fall back to the existing normal renderer route only if it supports the
  authored frame, at the same requested quality; never invent an approximation.

## Example: CPU preflight and native miss

The imports are low-level source modules within the local CineForge checkout.
The caller supplies the actual ordinary authored frame and a renderer already
created after an explicit user render request, with the exact native format
and traversal. This example does not implement a cache.

```js
import {
  prepareOrdinaryFingerprint,
  discardOrdinaryFingerprint
} from './src/packed-frame-ticket.js';

const width = 1280, height = 720;
const traversalDetail = renderer.traversalDetail;
const format = renderer.format;
// Bind actual revision, renderer/device class and output algorithm/settings.
// Include samples, reconstruction/filter, RNG schedule, encoder/codec/config,
// output profile and any other setting that could change the saved result.
const scopeKey = JSON.stringify({
  sourceRevision, deviceProfile, renderPlan, samplingSchedule, outputConfig
});

let ticket;
try {
  ticket = await prepareOrdinaryFingerprint(frame, {
    width, height, traversalDetail, format, scopeKey, signal
  });
  if (!ticket.fingerprint) {
    // No reliable digest. No cache lookup by this key.
    discardOrdinaryFingerprint(ticket);
    ticket = null;
    await renderer.setFrame(frame, { width, height });
  } else {
    // A real application could first check a *verified exact* stored output.
    // On a confirmed hit, discard the ticket and avoid the native render.
    // Otherwise:
    await renderer.setPreparedFingerprintFrame(ticket, { scopeKey, signal });
    ticket = null; // consumed exactly once, with the original scope/format/traversal
  }
  // Existing sample/capture and geometry/quality verification contract applies.
  await renderer.sample(samples);
} catch (error) {
  // Handle cancellation/loss/errors normally; do not mark a frame complete.
  throw error;
} finally {
  if (ticket) discardOrdinaryFingerprint(ticket);
}
```

A rejected preflight can be handled explicitly by the consumer
(`error.code === 'fingerprint-unsupported'`) without touching WebGPU. A miss
still requires the usual native render and verification. Do not call
`fingerprintPackedOrdinary` or `consumeOrdinaryFingerprint` directly on
outside data; these internal modules operate on private renderer-owned arrays
and must not become an arbitrary packet import API. Do not retain or use a
ticket after consumption or discard.

The fingerprint namespace is part of the safety boundary. Do not reuse
outputs between different source versions, shader algorithms, sampling/RNG
settings, device/driver classes, formats, traversal policies, filtering,
resolution or export configuration merely because geometry looks identical.
A stored video frame also needs its own correct timestamp/duration and
independent verification; the ticket does not manage codecs or storage.

## Verification

Run the focused CPU/host tests:

```sh
node --test tests/packed-frame-ticket.test.js
```

They exercise exact native upload-byte equivalence against ordinary
`setFrame()` in both threaded traversal modes, nonconsecutive repeated
inputs, forbidden reuse, cancellation, one-time ownership and unsupported
route admission. These are CPU/host mock checks, not a physical GPU speed
measurement. Use the existing CineBench and real hardware workflow for
runtime measurements. Actual elapsed time depends on scene generation,
packing, digest cost, device and output validation; a movie with unique
frames might not benefit from cache reuse.
