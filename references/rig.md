# Native rigging and repairs

## Establish a clean project

Check Cubism version, target runtime, export constraints and available licensed tools. Consult the [Cubism Editor manual](https://docs.live2d.com/en/cubism-editor-manual/) for version-specific operations. Import layered art and save a native project plus a neutral snapshot. For existing projects, inventory parameter IDs, defaults, limits, hierarchy, draw order, clipping and physics groups. If only runtime files exist, preserve them. Separate motion and configuration edits from geometry changes requiring editable source or reconstruction.

Organize torso, neck, head and local features so each parent transform applies once. Use rotation deformers for pivots, warp deformers for volume and perspective, and ArtMesh edits for local edges. Place pivots before meshing. Concentrate vertices along eyelids, lip corners, silhouettes and bend lines. Pair edges that must stay together. Author minimum, default and maximum keyforms, then add intermediate and combination corrections where errors appear. Recheck asymmetry after mirroring. Isolate each driver, restore combinations and verify that defaults recover the reference drawing.

## Diagnose the visible failure

| Symptom | Inspect and repair | Replay |
| --- | --- | --- |
| Double eyelid lines or pasted-on smiles | Isolate sclera, iris, lids, contact shadow and lashes. Share corner anchors. Draw different curves for relaxed and smiling closure. Keep contact aligned, clip the iris and check crossfades for doubled lines. | Eye openness 1, 0.75, 0.5, 0.25 and 0, winks, smiles and blinks while turning |
| Jumping eyebrow or conflicting deformers | Disable expressions, physics and tracking. Restore parents individually. Compare parentage, IDs, mirrored signs, duplicate keys and repeated offsets. Apply head motion once and place brow lift on a child. | One brow, both brows, pitch and diagonal turns |
| Drifting mouth | Mark philtrum, lip center, corners and chin in head space. Isolate MouthOpenY from MouthForm. Stabilize the center before refining corners, teeth and tongue. Remove duplicate turn compensation. | Neutral, smile, open mouth and frown with diagonal turns and lip sync |
| Skewed chin or sliding features | Estimate skull depth about the ear axis. Project brows, nose, lips and chin separately. Rebuild the jaw silhouette from cheek and chin guides. Foreshorten the far eye. Resolve depth for bridge, rims, temples, ears and hair. | Corners of the pose grid, intermediate turns, circles back to neutral and roll against the neck |
| Inflated hat or rigid hair | Attach the hat opening to the skull and preserve crown drape and contact shadows separately. Split front, side, rear and inner locks. Anchor roots, transmit inertia through the middle and delay tips. | Slow turns, abrupt stops, reversals, breathing and long holds |
| Aged hands or uncanny joints | Compare palm-to-face ratio and knuckle arc. Soften dark rings, protruding knuckles, tendons and redundant palm lines. Check thumb side, visible digits, negative spaces and wrist width. | Palm, back, edge, face contact and hand-to-hand contact |

When transferring hair physics, map chain segments, input and output IDs, normalization, reflection, weights, damping and scale. Realign roots and local axes. Test one lock first. Send physics to dedicated parameters to avoid tracking conflicts. Reproduce preview motion in native deformers and physics data, reopen the project and verify exported references. Compare onset, peak, decay and idle drift at different frame rates.

## Shoulder, elbow and wrist

1. Estimate upper and lower arm lengths from front and profile. For unit directions u and v, compute E = S + L1·u and W = E + L2·v in 3D before projection. For hand targets, respect reach limits, choose a bend plane and preserve elbow continuity. Shorter projected length can reflect depth. When pointing toward the camera, use an end-on drawing before a single mesh collapses into a strip.
2. Attach shoulder seams to the chest. Rotate sleeve caps around shoulder landmarks and preserve overlap under the arm. Keep elbow motion from pulling the collar. Drive shrugs separately. Account for body turn, breath and camera scale when measuring. Track both sides separately to catch shifts hidden by constant total width.
3. Replace uniform tube sections with asymmetric profiles, forearm taper, a wrist transition and inner and outer cuff ellipses. Restore elbow tip, inner fold and rear coverage before adjusting draw order. A dark arc across the whole sleeve can split it into two tubes. Keep lines at contours and actual occlusions. Inspect layer switches for flashes, duplicates and gaps.
4. Plan anticipation, acceleration, contact, hold and return. Offset start and stop times between shoulder, elbow and wrist. Change hand shapes at plausible angles while maintaining cuff alignment. Cover single and double peace signs, wave, thumbs up, OK, pointing, shushing, cheering, heart, salute, reveal and open palm as appropriate. For a meme, verify the source pose, handedness, palm direction and timing first.
5. For streaming, offer full and arms-only motions when requested. Use an explicit parameter allowlist for arms-only export. Check curves for stray eye, mouth, head and body keys. Test shushing, salutes and hearts with live head offsets. Compensate for missed contacts or state the usable range. Distinguish preset hand shapes from finger tracking.
