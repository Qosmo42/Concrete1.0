# Reference reconstruction

For portals and world changes read [the portal and world transition guide](domain-burst.md) and the paired Varco note. When an environment erupts from an opening, use the burst transition. Check hand clearance, outward motion, floor crossing and sky timing separately. Keep a gradual fade when requested.


These are chat shortcuts. Run the corresponding command from this folder with python -I kit/forge.py. Use a fresh output folder per pass. Install requirements.txt and make FFmpeg and Blender available.

| Prompt | Command and intended use |
| --- | --- |
| /study | study VIDEO --out STUDY for source evidence only |
| /particles | particles VIDEO --out STUDY for tracks and emitter hypotheses |
| /replicate | replicate VIDEO --out STUDY for a motion draft |
| /exact | exact VIDEO --cache CACHE --out STUDY for an intensive matching pass |
| /inspired | inspired VIDEO --out STUDY for a looser interpretation |
| /weapon | create --weapon greatsword --motion rain --count 12 --movie --out BUILD |
| /compare | match-video VIDEO BUILD/preview.mp4 --direction STUDY/direction.json --fps 60 --out REVIEW |
| /fix | fix STUDY/source.json REVIEW/report.json --lock Sustain --out NEXT |
| /optimise | optimise STUDY/source.json --out BUDGET for profile estimates |

Use actual phase names from the report. For a render run `python -I kit/forge.py build STUDY/source.json --out BUILD --movie --fps 60 --profile high --offline --blender BLENDER_PATH`. The source video stays local. Use --direction FILE to supply observations and corrections. The matching preset in knowledge/replication/Varco.json is selected by clip content. Unknown clips need art direction. Treat exact as a target, never a guarantee.

## Read the shot

1. Inspect the frame sheet, timeline, native detail crops, particles, layers and scope. Inspect rapid contacts frame by frame. Distinguish cut, drawn flash, held shape, motion blur, sparks, solid summoned objects and transparency. Verify masks for UI, actor and unrelated scenery. Track the source camera only to separate its movement from the effect. Never animate the player's camera for these commands.
2. Verify depth with occlusion, contact and parallax. Screen tracks alone do not determine 3D shape. Use relative anchors, manual mesh silhouettes and timing overrides for uncertain cases. See kit/production/reconstruction.py apply_evidence for binding fields and impactArt. Keep the dark interior and sharp tips legible against bloom. Hands should grip, separate and release the seam.
3. When a source moves off screen, check if its color, stars or clouds persist. Keep that evidence even when excluding the shot from local shape comparison. Distinguish a local halo, surface spill and an entire world change. Inspect the reverse view and below the actor during both holds. A visible floor edge, horizon seam or local disc fails a full void request.
4. Review compare.mp4, slow.mp4, diagnostics.mp4 and individual phases. A high score cannot excuse a missing event, incorrect silhouette, wrong environment or camera movement. Exclusions are unscored. Rebuild edits and compare with --previous REPORT --lock PHASE. Profile in Studio on target hardware before making performance claims.

## Varco in Studio

Open the paired vault's Varco Burst.rbxlx and press Play. In burst mode the floor and sky have independent entry times and a shared closing interval. The portal stays in world space. The star layers and red nebula surround the viewer. The actor retains movement and collision.

For a custom map tag every floor Part, MeshPart or dedicated floor folder VFXDomainFloor, including visible subfloors. Alternatively pass floors = {workspace.Map.Floors} in the client playback options. Automatic discovery handles the ground hit and common top-level floor names. Exclude actors, gameplay props and walls from floor folders. Terrain needs a separate visual solution. Set hideFloor = false in playback options to retain the surface. Use groundField only for intentional surface lighting. Run playback on each intended client and stop the handle on cancellation. Test normal finish, overlapping casts, streamed pieces and prior local transparency. Verify the floor cannot be seen and remains walkable. Never change collision to conceal a surface.

## Reveal timing

Key the inner circle, rays and light leak together. Keep all three invisible through the full pry. Set an explicit zero key at hand clearance, then ease into the bright ring. Fade all three as the opening closes. Verify both casts at 60 Hz with kit/tests/rift_reveal_test.py SOURCE and inspect the two grips in Studio. A complete ring during a partial tear fails the review.
