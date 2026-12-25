# Image-quality skills regression: Flametín

The V2 avatar had correct silhouette but a pale, flat appearance. The V3 candidate retains the exact V2 procedural geometry and changes only the studio lighting/exposure tone family. Both raster P and physical R were actually calculated at 960×540; R24 used native wgpu, Mesa llvmpipe CPU software, not a browser or mobile benchmark.

The general-purpose `scripts/image_quality_review.py` requires matched P/R, named regions, and a pose note. A previous pair and an independently framed reference are optional. It outputs descriptive color/exposure/contrast measurements and an unreviewed worksheet; the agent must inspect and fill the criteria. No asset reference is needed for the tool to work. A region can deliberately be black or bright; metrics alone do not declare a failure or a pass.

See `avatar-lighting-review.json` for the actual matched comparison, and `avatar-regions.json` for the test ROI definitions. The revised helmet and flame are more vivid and have directional shading; the face is darker. This is a partial improvement, not a universal setting or an automatic quality approval. Do not copy its lighting values into arbitrary scenes.

Real 1-spp diagnostic readbacks also accompany the matched pair's report: geometry guides, albedo and normal layers are compared byte-for-byte, and regional direct/indirect/lit radiance is measured before tone mapping. The lighting-family revision does not replace those material/geometry buffers; the captures verify the causal intervention.
The albedo RGB and normal/roughness layers are byte-identical; the fourth channel of the albedo-containing buffer differs (it is not albedo). Face median direct radiance 0.673→0.277 before display mapping, consistent with overstrong lighting in V2. This does not imply the same correction is suitable for other scenes.
