# Rift Lance

Use for directional ground attacks, rail shots, rifts with travelling crescents and charged linear attacks. Vary the beam with the user's design. Do not substitute a vertical pillar, generic central explosion or swirling orb. In the local vault see the Rift Lance note under KyronixStudiosVFX Originals for the recording, cast and alternate camera.

## Impact revision

Read `knowledge/impact-study.md`. The shot has a coherent blue centre. Separate the broken white markings on its surface from the black rim, flash, upright launch sector and airborne bursts. Do not braid a bundle of full-length strips for this shot. The floor uses one mirrored, branching outline with a dark underlay. The high profile has 30 native emitters, including impact, wind-up and late white and black flecks. At 3.74 s there is just one bright ground streak. Never leave the airborne projectile running alongside it.

## Shadow and glow pass

The six Charge layers use dished spirals with irregular gaps. Keep inkWash dark, undertow blue and corona sparse. Rotor gives the inner curls a shorter lifetime. On the high profile Undercurrent binds the separated curls into one rotating body. Its three polar masks share a shallow basin with a ragged dark perimeter, blue fill and turbulent foam. Keep the bright curls low to preserve the rising black silhouette. Watch the near rim pass in front of the player between 1.05 and 2.12 s. Check that it still turns when the highlights are hidden.

At 0.86 s check for a second, upright vortex around the palm. Focus, Iris, Palm and Flick follow the CastHand anchor. Pass `anchors = {CastHand = character:FindFirstChild("RightHand")}` in cast.play options, or point CastHand at an attachment on the actual casting rig. The forearm can rotate freely while the effect retains the attack heading. A missing hand uses the six-stud guide’s authored pose. Edit anchorKeys for other proportions or left-handed stances. Never bind the warning lane to the wrist.

Compare the 3.04 and 3.15 s Rebound layers with the replay. The shadow crosses above the shot and curls down its far side. Use rotating, broken sectors with a black cutInk silhouette, luminous cutFlare marks and a separate cutAura layer on higher profiles. Check for a hollow centre and thin points against the sky. Preserve transparent Billow dust and the glint particles above the single trail. Run `kit/tests/lance_test.py` to check all profiles.

## What to watch

1. The perspective shifts between two presentations of one move. Read 0 to 5.15 seconds for action timing. The later view around 7.1 to 12.3 seconds reveals the launcher's depth and staggered wave positions. Do not treat the black transition as a winding-up event.
2. Start with the player at about 22 percent across the side view. Inspect the violet lane at 0.45 s. The review camera closes on the caster as the energy rises, pushes in at release and pulls back in recovery. Check the angle again before changing the world size. A small curl ignites around 0.6 s, then rotating ink slashes spread across the floor. Dark quills extend above them. At 1.46 and 2.12 s the outer radius remains large. A single shrinking ring misses the held pose.
3. At 2.28 s a four-point flash with a scalloped rim, halftone dots and speed lines snaps into a tapered bright leading edge. Inspect 2.29 and 2.34 seconds independently. Keep the flash brief so it gives way to the bright shaft. It travels forward. The ink contour and internal luminous swath move at different rates. Keep the opening, full extension, trailing crescents, ground debris and scar on separate keyed intervals.
4. After 3 s broken arches sweep across the track as the shaft narrows. Dust falls. The violet incision fades last. Do not spin a symmetric stack of hoops in place.
5. The animated mannequin and sky are Blender review aids. The game kit uses the game's existing player and environment. In the game hold the floor orientation from telegraph through impact. Pass a floor origin and options.aim as a world position or attachment. Exclude the caster from the floor raycast. The shot uses local negative Z, with the width and length configured at build time. One local floor plane is assumed. Split or reproject the lane for a sharply uneven surface.

## Reproduce and adapt

Run from the active root with the Python environment in SKILL.md. `create --video path.mov --movie --out new-shot` recognizes the studied recording by its content even if renamed. For a different source pass `--family lance` and a new direction JSON. `--range-studs` accepts 15 to 180 and `--lane-width` accepts 5 to 40. The studied warning spans 32 studs across a 60-stud lane. A text-only draft defaults to 16. Choose from the observed ground marking and avatar scale. A standard cast drops extra marks. Arena includes the staggered wake. Mythic adds waves and fragments. Mobile profiles retain the floor warning, early charge, held silhouette, bright edge, travelling release and scar.

`knowledge/references/rift-lance.json` is a working phase profile. To register a different recording create a new uniquely named JSON there with its actual file length in sourceBytes, SHA-256 in sha256 and the selected window, family, palette and named phases. This does not embed the media or train a model. A clean baseline frame improves the measurements. Masks and reviewRegion use normalized x, y, width, height. Phases are seconds from the selected window start. Optional renderPhases are seconds in the output. A new camera or crop requires visual recalibration. The paired sheet and the motion review are both required for a reference match.
