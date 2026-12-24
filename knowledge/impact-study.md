# Studying particle-led impacts

Use a clean frame and adjacent frames on both sides of the release. For each feature record its origin, direction, visible lifetime, opacity, colour and whether it remains connected to the caster. Keep any continuous stroke that the source actually shows. Preserve small, disconnected accents by giving them separate emission times.

## Four independent checks

1. Overlay the **floor** in plan view. Locate the tip relative to the feet, side boundaries, forks, intersections, different stroke weights and negative space. Compare the turn at the far end. Keep the warning aligned with the intended gameplay footprint when projected back to world scale. Verify it from an oblique angle. A dark marking can be missed by a brightness threshold.
2. Keep the **wind-up** centred on the actor. Track the height, outer radius, centre opening and dark edge in early, middle and final frames. Distinguish spinning detail from a large shrinking disk. Use grouped, independently timed short chips for flicker. Preserve the contour and any repeated arcs underneath them.
3. Find the **impact front** in the first three release frames. Isolate the momentary flash, coherent mass, fast streaks on the surface and radial fragments. A flash that lasts two frames should not persist for the whole projectile. Distinguish the stabilised world direction from camera push. Keep a separate secondary angle for depth review.
4. In **recovery**, count luminous tracks and watch when the airborne mass disappears. Retire the original shape before adding a replacement stroke if the reference has only one line. Compare the height of remaining debris against the caster. Use separate births for upward sparks, dark ejecta, diffuse dust and the final glow. Reduce the number of batches before removing a whole phase on lower profiles.

## Implementation and verification

Use `treatment` set to `impact` in a direction file to enable specific audit warnings. This flag requests review. It does not force a beam motif on another family. For custom sources use `scatter` with mode `spin`, `spray`, `wake` or `spall`, count and seed for disconnected marks, and native particles for ballistic motion. `pressure` with mode `core`, `rim`, `fire` or `ink` follows local negative Z. `breaker` uses count, width and seed for fractured impact sectors. See kit/production/impact.py and lance.py for working layers and UVs. Omit ground features for an air-only effect.

Native particle layers use count, speed, lifetime, drag, width, spread, acceleration and lightEmission. The optional Size and Transparency sequences are normalized lifetime curves. In Blender, each emitter is represented by one animated proxy mesh with independent velocities, animated dispersion, gravity, size and opacity. Proxies use the launch pose and approximate the envelope. Masked particles use crossed alpha sprites. Other emitters have simple stand-ins. The preview omits engine billboarding, image flipbooks, per-particle sequence randomness and engine-specific sorting. They remain outside the GLB and FBX. Never duplicate the preview proxies in Studio.

Inspect `phaseAudit` for continuous sheets, live burst counts and active shapes at the authored markers. In the reference profile, set `detailRegions` per named phase to normalized [left, top, width, height] for matching cameras. The comparison measures bright bands, white and dark coverage and small contrast regions in addition to bounds. Inspect the side-by-side video at normal speed and scrub the flagged phases. Scene reflections, compression and camera motion can alter these measurements. Compare both images before changing the design. Do not tune thresholds to hide differences.

## Sharp silhouettes and 3D rotation

Identify the axis before drawing the edge. For each rotating element, mark the centre, nearest and farthest points, direction of travel and highest tip at three times. Check the second view. On a horizontal strike, a section wrapping around the shot sweeps across the axis in projection. A plume that grows in place has a fixed foot. Use `orbitCut` for the former and `shade` for the latter. Review at full speed and frame by frame.

* When the caster has a glowing hand inside a low vortex, draw the floor sweep, hand orbit and advancing shot separately. Use an animated CastHand pivot with `handCurl` and `inkNeedle` accents. Tilt successive arcs on different planes. Preserve the gap around the centre and check occlusion on both sides of the palm. A single horizontal spin cannot reproduce the depth. Keep the gameplay lane fixed at release.
* For a broken wake use `orbitCut` around the attack's local Z axis. Set sweep in radians, width and pitch relative to radius, phase in radians and roll keys in degrees. Vary the pitch, start time and roll. Check that the shadow crosses the top, descends and breaks apart. Avoid a repeated row of solid hoops.
* Use `cutInk` for sharp notches and tapered points, `cutFlare` for the short bright edges, and `cutAura` for their soft light. Inspect with the glow disabled first. Restore glare and check that the ink still cuts cleanly into the sky. Keep full-frame blur off. Dust, sparks and spill can stay soft alongside hard edges.
* Test both full and reduced profiles. Inspect compiled pivot names, silhouettes and sampled motion after style overrides. Check untextured fallbacks in Studio before shipping. The ink shape depends on mask access.

## Soft materials and particle light

Check a bright particle against both a dark ground and the sky. In a matching exposure, the core should be smaller than the surrounding coloured haze. For an ink vortex, trace two dark tips for three frames. They should sweep around the player with changing gaps. For powder, track a known edge such as the floor line through successive puffs. It should lose contrast and return as the particles disperse. Keep solid debris separate. Apply these cues only where the reference calls for them.

Use material names from `kit/production/soft.py` on source layers. Build through forge to bake the PNGs and embedded masks. Inspect final `compiled.json` after palette, style and device changes. A late generic material assignment can silently erase the mask.

| Intended appearance | Starting point | Failure to check |
| --- | --- | --- |
| Bright sparks | Particle material `glint`, radiant true, lightEmission 1, brightness 3.7. Set Size for the full sprite including its faint edge. | A sharp white dot with no surrounding colour, or white fog covering its neighbours |
| Airglow and dark motes | `falloff`. Enable radiant for glow only. Keep ink near black with low emission. | Solid diamonds or an illuminated shadow |
| Curling shadow | `eddy` geometry with `inkWash`, `undertow` and intermittent `corona` on separate layers. Vary sweep, radial width, spin and birth. | Parallel stripes, a full disk or a bright outline tracing the whole mesh |
| Shared centre for a deep vortex | `basin` geometry with `inkRim`, `blueWell` and `foam` in ascending order. The radial masks occupy a common surface with small height offsets. Keep a few `eddy` tips above it. | A stack of thin bands where the reference has one luminous mass |
| Rising wake | `shade` geometry with dark `wisp` and separate radiant `flareTip`. Offset bursts along the shot. | Continuous ribs or uniformly luminous pillars |
| Dust | Particle material `powder`, lightEmission 0, expanding Size and Transparency that starts and ends at 1. Set texture to `rbxasset://textures/particles/smoke_main.dds` for fallback. | Opaque banks, repeated disks or visible sprite corners |

Run the phases comparison at matched angles. Include phase names in `glowPhases` in the reference JSON to flag weak spill. `haloLift` measures the 60th percentile of the strongest channel increase around changed highlights, 2 to 9 pixels away at 720p, corrected for median drift. A null result means too little evidence. Use a tight detailRegions crop to separate sparks from the floor line. Check whiteFill and the original frames too. Reflections, a changing background and overlapping particles can all raise the reading.

For Roblox call `warm({editable=true})` before playback to cache shared masks where supported. To use published PNGs, pass the same `masks` table keyed by material with owned texture asset URLs to warm and play. Supply mesh templates separately if needed. With neither image path the kit uses fallback textures or reduced mesh opacity via fallbackAlpha. Inspect fallback shapes and overlap in Studio, including low graphics quality and several simultaneous casts. Keep the game's global lighting unchanged. Record which path was actually tested.
