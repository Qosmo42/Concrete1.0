# Production manual

The installed Python command is in SKILL.md. Use Python 3.11+ with NumPy, SciPy, Pillow, PyYAML and FFmpeg/ffprobe on PATH. Blender 5.3 was used in isolated factory mode. No live scene is required. All outputs should be new folders. Source files remain local. No automatic publishing.

## References

Codex is the art director. Inspect every original visually. For every reference record what to borrow, what to ignore and confidence. Identify the main silhouette, directional gesture, colour roles, scale in avatar heights, target, lighting, world geometry, camera and screen layers. Name each element and assign it to a beat. Compare the reference to the authored effect from the reference angle and at least two gameplay angles. Never infer the internals of a game from a recording with certainty.

- For a video, run `analyze clip.mov --config direction.json --out study`. Inspect the timeline image plus original frames on each side of all major events. Mark cast, charge, release, flight, first contact, collapse, second hit, residue and clear. Cut and repeat guesses are provisional. Select one continuous window. Separate cuts and replay segments into separate builds. All hit overrides are seconds from the window start. Distinct events can be keyed independently. Fast flashes may need exact source frame inspection. Use fresh output directories.
- For images, use repeated `--image`. Earlier stills influence the outline and proportions. Supply the main colour image last. The default analysis weights bright and saturated pixels and uses a radial profile. Camera angle, text, sky, water and cropping can bias it. Mask unrelated content, crop around the element for vault lookup, and override automatic guesses visually. A still only implies movement. Design a plausible cadence and disclose that decision.
- For text, extract named objects, verbs, timing, mood, camera, palette, budget and constraints. The CLI recognises some common words. Translate freeform intent into deliberate new geometry, animation, layer overrides and custom assets yourself. The generator cannot interpret every semantic detail. When mixing inputs honour explicit instructions first, use footage for motion, stills for design and the text for changes. Never push everything into the nearest template.
- Use `create ... --draft --out draft`, review source.json, change any missing behaviours and build with `build draft/source.json --review --movie --out review1`. For a second pass edit the same source and use review2. `--profile low_mobile|mobile|desktop|high|cinematic` controls layer retention separately from the art tier. `--aim` and `--distance` adjust the Blender framing in unscaled author units. Use `--fbx` for a second static mesh catalogue.
- Extra author controls in `--direction file.json` include window, masks, imageMasks, tracks, followTrack, screenStuds, family, tier, palette, referenceShape, hit, duration, scale, meshes, layers, anchorKeys, markers, omit and overrides. Only supply what you need. Masks and tracks are normalized x,y,width,height. Tracking is a patch match, sensitive to occlusion, independent camera motion and cuts. A tracked Aura path is a flat preview approximation. Override with measured world coordinates or live Roblox attachments. Additional layers and anchor keys use final seconds and studs.

```json
{
  "window":[0,6.86],
  "family":"lotus",
  "tier":"mythic",
  "scale":8,
  "palette":["e433af","ffba73","581be8"],
  "hit":5.4,
  "markers":{"Collapse":5.0},
  "overrides":{"ring_000":{"color":"9a47fe"}}
}
```

## Review and revise

`forge.py compare study/analysis.json review1/preview.mp4 --out comparison.json` compares normalized bright area and motion envelopes and suggests timing offsets. A camera cut may be stronger than the hit. `kit/refcompare.py --ref clip.mov --ours review1/preview.mp4 --ref-at 0 --ours-at 0 --times 0.5,1.2,2.3 --out comparison` produces paired images. Add relative times from the entire action, including the recovery. Use matching camera framing before making quantitative comparisons. Record which changes improved the playtest. Stop when the tell, contact, silhouette, timing, composition and cleanup hold up from game cameras. If a device or capture is unavailable, say so.

## Working in Blender

Meshes.glb stores individual editable templates at the design origin. The .blend stores keyed objects, parent empties, shader graphs, packed masks, camera, markers and glow. Inspect solid views and local orientation first. When authoring a custom mesh, use a pivot at its joint, UVs along flow, real thickness or double-sided rendering as needed, intentional seams and clean winding. Bake physics or complex rigs to an appropriate texture sheet or translate their motion to reusable rigid tracks. Keep final source JSON and exported meshes in sync. Avoid one mesh per frame. The CLI never exports an entire Blender simulation as a live Roblox shader.

Procedural masks include a warped mist, fire breakup, streaks, petal veins, a rim gradient and a looping 4x4 plume atlas. For a custom effect render an isolated square transparent sequence from Blender. Use `pack frames --out atlas.png` with 4, 16 or 64 numbered PNGs. Inspect edge fringing, gutters and playback. Link the approved texture URI to a particle layer with the matching grid. Blender shows authored meshes, light and compositing. Native particles, beams, trails, camera shake and Studio lighting require the game review.
