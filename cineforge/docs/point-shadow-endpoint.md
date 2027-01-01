# Finite endpoint for ordinary point-light visibility

The ordinary WebGPU `pointDirect` function previously launched toward the light
using the direction from the unoffset hit point, then truncated that ray by
18 mm. That interval was neither the mathematical line from the actual offset
origin to the source nor a floating-point tolerance. Thin occluders near the
point emitter were incorrectly illuminated; some grazers were also falsely
shadowed. The fix is ordinary R, shared by stock traversal variants, not a
scene option. It does not change the renderer's public parameters or material
ABI.

`pointVisible` now computes the actual origin using the existing geometric
normal offset (minimum 35 μm, world-scale factor 1.2e−6), re-aims to the
mathematical point position, and traces that finite segment except the small
endpoint margin `max(2 μm, 2e−6 * segmentLength)`. Segments no longer than that
margin have zero direct contribution. Triangle exclusion, traversal's minimum
t, material shadow flags, BRDF direction from the original hit, inverse-square
attenuation/floor, source choice and its RNG/PDF are unchanged. The transmitted
thin-leaf branch keeps its opposite geometric-normal side. There is no new
transmission through opaque geometry and this is not a general dielectric or
participating-medium solution.

The 18 mm omission must not be used as an implicit radius for luminous bulbs:
an authored opaque visible lamp shell that surrounds its mathematical point
source correctly blocks it. Author a point outside the opaque mesh or an
explicit non-shadow surface where appropriate; no blanket exemption is
introduced for near-lamp geometry. Existing extended/spot and finite/Rect
routes keep their own visibility implementations and their previous guards.

The small endpoint margin and existing lower ray threshold still exclude
near-coincident intersections. There is no claim of exact continuous-real
geometry at micrometre or extreme world scales, no raster P change, no universal
PBR/water/fog support and no enlargement of any experimental domain. Actual
native software rendering is not a browser or physical GPU certification.
