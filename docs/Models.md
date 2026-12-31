# Kestrel · model library

Each GLB contains an editable skeleton, separate character and weapon meshes, and one four-second action. The two skins share the same motion and joint names for a given weapon. The action starts at 0 seconds. Frame numbers below refer to the 60 fps editing timeline.

| File | Action | Markers |
| --- | --- | --- |
| `greatsword.glb` | Falling Star | Thrust 49 · rising cut 90 · turning cut 110 · cleave 159 |
| `spear.glb` | Needle Rain | Low jab 50 · rising jab 65 · reap 148 |
| `daggers.glb` | Crosswind | Low cut 43 · back cut 88 · spiral 126 · cross cut 149 |
| `hammer.glb` | Anvil Break | Drag 47 · slam 138 |
| `bow.glb` | Skyfall | Level shot 50 · air shot 146 |

## Choose a file

The folder `glb/dummy/` contains Porcelain. The folder `glb/warden/` contains Ash Warden. Open the same filename in each folder for matching takes. The Blender files are in `blender/`. If you built the files from source, these folders sit in `dist/`.

## Use the GLBs

Import either the `dummy` or `warden` version into a glTF 2.0 application. Play its named action. Both files carry color images, tangent-space normal maps and vertex colors. The porcelain dummy uses six material pairs. The Ash Warden uses twelve. For reflective metal, light the model with a studio environment or a sky and broad area lights.

The rig faces +X, with +Y up and +Z toward the character's right. Positions use meters. The `root` bone carries horizontal travel along X and Z. The pelvis supplies the rise, fall and body rotation. Each move returns to its opening stance. To keep the character in place, omit the root translation track and handle displacement in your game. Use one source of horizontal movement so a lunge does not travel twice. The files include 481 samples at 120 Hz with a closing pose at 4 seconds. A 60 fps loop plays frames 0 through 239. Timings are also stored in the GLB extras and in `glb/attacks.json`. Some importers discard extras.

The body shares 23 joints from `root` through the feet. The red tails use 32 more. A weapon can add one joint, two daggers, or a bow with twelve finger joints, two tips, a string center and two projectiles. Use the matching weapon rig for a direct swap. An unrelated character needs a retargeting pass for its joint names, rest axes and proportions. Recheck both hands and the planted foot after retargeting.

The bow moves each arrow with the string for 1.25 frames after release, then hands it off to free flight. For gameplay, launch your own projectile at the release marker and hide the visual projectile if needed. A disappearing arrow is scaled to a very small positive size to keep the transform invertible.

## Work in Blender

Open `Kestrel-dummy.blend` or `Kestrel-warden.blend` and choose a weapon from the scene selector. Each scene has a camera, lights, a render floor, an armature action and named timeline markers. Press Space to play. Use Material Preview or Rendered shading to see the packed images on either skin. Inspect or edit the curves in the Graph Editor. The files were built and reopened in Blender 5.2.4. Each action runs from frame 0 through 240, with preview playback ending at 239 so the loop does not hold the first pose twice.

The courtyard, weapon trails, ice, lightning, debris, light pulses and audio run separately from the GLBs and Blender actions. The offline viewer shows the complete performance. To replay an attack in your own scene, use Kestrel's Three.js player with `effects` enabled.
