---
name: build-live2d
description: Build, repair and review Live2D Cubism and VTube Studio models from turnarounds, character sheets, layered PSDs or existing projects. Use for reference image generation, layer separation, ArtMesh and deformer setup, face tracking, hair physics, hand poses, sleeve deformation, frame inspection, hotkeys and packaging.
---

# From character sheet to live tracking

Follow the user's current character specification and latest corrections. On resuming a project, identify the editable source, last delivered build, active tracking configuration and worst reported frame. These may be different revisions. Read the project's instructions first. For configuration or packaging changes alone, preserve unrelated settings and skip artwork generation.

## Production sequence

1. Inventory front, side and back views, expressions, separated art, model and motions. Identify tools for image generation, native editing, export and playback. Keep an untouched baseline. List each visible discrepancy and the camera and pose that expose it. Mark inferred surfaces when views are missing. Ask only about unresolved conflicts that change character identity.
2. **Inspect matching references before editing.** Follow [Art preparation](references/art.md). Open the original art and actual playback frames, generate references for the target poses, inspect them and record differences before changing art, meshes, physics or motion. For a new character use the neutral drawing as the baseline. If generation is unavailable, mark the gap and continue independent preparation. A prompt alone does not count as a generated image.
3. Follow [Rigging and repairs](references/rig.md). Save a recoverable neutral pose. Test one eye, a diagonal head turn and a deeply bent arm before extending the rig. Change one variable at a time and replay the worst case. Check trajectory and occlusion before volume, then refine lighting and folds. For rubbery or flat sleeves, consult [cloth studies and experiments](references/cloth.md).
4. Follow [Playback and delivery](references/release.md). Reopen the native project and load the exported files. Compare baseline, independent reference and result at matching timestamps internally. Inspect normal speed, slow motion and enlarged details. Repair the worst frames and repeat. If playback is unavailable, decode ordered frames and report the scope of inspection. If the user requests AI generation for every frame, track each frame individually and disclose missing ones.
5. Present the finished model first. Keep iteration history private unless the user requests comparisons. Include pose names, relevant frame numbers, editable source, runtime package, usage notes and known limitations as appropriate. Separate generated files, checks actually run, clients opened and observed defects. Complete all checks the environment supports before handing off.

## Offline checks

Run from the skill root with Python 3 and its standard library. Quote paths containing spaces.

- `python3 scripts/audit.py model Avatar/Avatar.model3.json --vts Avatar/Avatar.vtube.json` checks file references and keyboard assignments. Omit the optional VTS argument when unavailable.
- `python3 scripts/audit.py widths frames.csv seam cap` reports peak deviations per gesture. Substitute the relevant column names. See the release guide for measurement rules.
- `python3 scripts/audit.py frames before reference after --count 78 --out compare.html` builds a local three-column viewer for one motion. Keep image paths intact. Open the page and inspect the frames.

Derive canvas size, anatomy, motion range, clothing and physics from each character. Use equivalent landmarks for nonhuman rigs. Never copy another character's measurements, assets or model ID into a new identity.
