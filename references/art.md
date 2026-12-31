# Reference images and layered art

## Establish identity

Open each supplied image. Check profile direction, mirroring and left/right correspondence in the rear view. Distinguish character left from viewer left. Align the skull crown, chin, shoulders, pelvis and soles. Measure hat and hair separately. Compare eye and shoulder lines for perspective drift. Normalize scale before measuring views drawn with different lenses. Use the front for widths and spacing, the profile for nose, chin, ear axis, brim and chest depth, and the rear for hair roots, seams and accessory attachment points. Preserve natural differences in projected width.

Record each feature's source view, landmarks, base color, occluders, asymmetry, permitted variation and uncertainties. Normalize by head width or pupil distance. Check the glasses bridge, hair clip side and visibility of rear bows in profile. For a beret, establish head circumference, opening, gravity and overhang. Let the crown settle asymmetrically. Consult real object references when construction is uncertain and record sources.

## Generate and inspect references

Supply the original design, relevant view and a pose frame or skeleton guide. Calibrate with a neutral pose before generating turns and expressions. Request individual images for critical views. Use grids for screening. Enlarge each result and reject identity drift, mirroring, missing digits, cropped elbows, incorrect seams or impossible folds. Regenerate only failed regions or frames. Keep originals and a rejection log.

Adapt this prompt to the shot.

> Draw the character from turnaround A. Use image B only for pose. Match the orthographic camera, framing, shoulder width, lighting, garment panels, line weight and base colors. Preserve [features and laterality]. Change only [joint, direction or expression]. Show [visible surfaces] with [occluder] covering [hidden surface]. Keep [crop boundaries]. Use a plain background without text or rulers. Correct any stretching or displacement in B.

- Sample minimum, neutral and maximum yaw and pitch in a nine-pose grid. Add intermediate angles, corner transitions and isolated roll. Request close-ups of relaxed closure, smiling eyes, half blinks, open mouth and raised brows.
- For arms, specify shoulder, elbow and wrist positions, palm orientation, depth ordering, inner elbow and cuff ellipse. Verify proportions in the full shot before requesting details. For sequences, anchor every frame to the original design and target pose. Use neighbors only for continuity. Check each hand independently.
- Log clip, frame, time, target parameters, source path, reference type, generation batch and cell, acceptance, rejection reason and correction. Use source timestamps. At constant frame rate, one-based frame k occurs at (k−1)/fps. Endpoints alone cannot establish intermediate motion.
- Label independently rendered volumetric guides as 3D references. Sharing a skeleton isolates projection and overlap but cannot validate the trajectory itself. Count AI-generated poses, interpolated images, procedural renders and inspected frames separately. Never substitute renders for requested AI-generated frames.

## Prepare the layers

Separate parts by depth while keeping common canvas coordinates and registration marks. Reconstruct skin, sclera, scalp, neck, sleeve interiors and rear hair exposed at extreme poses. Sweep the motion range for uncovered areas. Separate linework, fill, contact shadows and moving highlights where independent controls are useful. Preserve semi-transparent edges. Check on black, white and saturated backgrounds for halos, gaps and color bleed. Toggle layers individually and overlay the neutral composite on the original. After import, check blending, masks, opacity, order, color and size again. Keep reference images separate from production art.
