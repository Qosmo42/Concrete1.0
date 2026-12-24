# spec.json reference

Units are Blender units. The icon is framed automatically over ALL frames (any absolute size
works; keep the main body at ~1.5 units for consistent bevel and light scale). Front = -Y, up = +Z.
Full working example: `icons/01_security_padlock/spec.json`.

```json
{
  "id": "01_security_padlock",          // = folder name, = export filename stem
  "style": "puffy_soft_clay",           // preset in presets/styles/
  "overrides": { "timing": { "cycle_frames": 108, "loops": 2 } },  // optional shallow merge into preset
  "palette": { "primary": "#FF6B4A", "secondary": "#FFC93C", "trim": "#D9472F", "accent": "#2B3A67", "hole": "#151935" },
  "parts": [ ... ],
  "motion": [ ... ],
  "preview_frames": [1, 30, 50, 89],    // the 4 key poses shown in the contact sheet
  "camera": { "preset": "iso34" },       // iso34 | front | side
  "meta": { "title": "...", "keywords": [...], "category": 19 }
}
```

## Part fields (common)

| field | meaning |
|---|---|
| `name` | unique id (motion `target`, `parent`) |
| `prim` | primitive (below) |
| `at` | `[x,y,z]` world position |
| `pivot` | `[x,y,z]` world point the part rotates/scales around (hinge, base). Default = `at` |
| `rot` | `[x,y,z]` degrees |
| `color` | palette key |
| `finish` | optional material override for this part, e.g. dark hole `{"sheen_weight": 0, "specular_ior_level": 0.1, "roughness": 0.8}` |
| `parent` | part name: moves with that part (body squash carries its details along) |
| `rest_rot` | `[x,y,z]` degrees: rest pose rotation around the `pivot`; motion is added on top. Tilts the whole sub-assembly (children follow). Toward the `iso34` camera by θ: `[-0.82θ, -0.57θ, 0]` |

> Always write `at`/`pivot` in **world** coordinates, also with `parent`; the build converts them.
> Set pivots where the real object hinges: lock body pivot = bottom (squash from the ground),
> shackle pivot = the long leg (it swings open around it), bell pivot = top hook.

## Primitives (`scripts/puffy_lib.py`)

| prim | params | use for |
|---|---|---|
| `rounded_box` | `size [x,y,z]`, `radius`, `puff 0..1` (0 = crisp rounded box, 0.05–0.2 = crafted product, 0.4 = soft pillow), optional `dimples [[x,y,z,r,depth],...]` | bodies, dice (with carved dimples), cards, bags, boxes |
| `pill` | `radius`, `length` (along Z) | capsules, bars, handles |
| `disc` | `radius`, `depth`, `edge` (truly round; built on `lathe`) | coins, buttons, snouts, collars/necks, wheels (use `rot` [90,0,0] to face front) |
| `blob` | `radius`, `scale [x,y,z]` | spheres, clouds (several), drops, flames, heads, **holes** (flattened, dark `finish`) |
| `lathe` | `profile [[radius, z], ...]` along the outline, start/end radius 0 (smooth Catmull-Rom). Hollow objects: start at the inside apex, go down the inner wall, round the lip, up the outer wall. `inner_until` (index of the lip point) + part `inner_color` = darker cavity | bells, cups, rockets, bottles, vases, domes, contoured earcups, rimmed weight plates |
| `stadium` | `width`, `height`, `depth`, `bevel`, `recess` (hollow front channel), `rim` + optional `inner_color` | real-life horizontal pill housings, toggle switches, recessed UI tracks |
| `leaf` | `length`, `width`, `thickness`, `arch`, `droop`, `cup` (starts at origin along +X) | natural curved 3D puffy leaves and sprouts |
| `torus` | `major`, `minor` (lies flat, XY) | rings, **collars/sockets where parts meet**, bell lip |
| `arch` | `span` (leg spacing), `thickness`, `height`, `legs [extra_left, extra_right]` | padlock shackle (long hinge leg), bag handles, magnets. Ends are rounded |
| `stroke` | `points [[x,z],...]` (front plane), `thickness`, `round_caps`, `depth_scale` (default 1.0; >1 widens Y into a flat strap/headband) | checkmarks, arrows, curves, flat ergonomic headbands, wifi arcs |
| `profile` | `shape` (`keyhole`, `heart`, `plus`, `star`, or custom `[[x,y(,"v")],...]` in -0.5..0.5), `scale`, `depth`, `bevel`, optional `holes` (inner 2D loops for real beveled cutouts) | sculpted key bows with holes, stepped key blades, flat emblems, badges |

## Motion (`scripts/motion_lib.py`)

Choose in this order: **recipe > keys > periodic**. All three are loop-safe and can be mixed.

### 1. Recipes: function-driven choreography (preferred)

```json
{ "recipe": "padlock_unlock", "body": "body", "shackle": "shackle", "keyhole": "keyhole",
  "lift": 0.5, "swing_deg": -90, "squash": 0.1 }
```

| recipe | parts | story | params |
|---|---|---|---|
| `padlock_unlock` | `body`, `shackle`, `keyhole` (optional) | key turns, then the shackle winds up, pops up (overshoot), swings open around the long leg, holds, swings back, drops and locks with a clunk (body squash + shackle rebound) | `lift`, `swing_deg` (negative = toward camera), `squash` |

| `bell_ring` | `bell` (pivot = top hook), `clapper` (child of bell, pivot inside the bell), `badge` (optional; avoid, the user found it unnatural) | rest, wind-up tilt, then a damped swing (100/80/60/40/20 %); the clapper lags and swings opposite (hits the lip); the body squashes on the strike | `swing_deg`, `squash`, `clapper_lag` (0.035), `clapper_gain` (0.9) |

| `trophy_win` | `trophy` = ROOT part (the base, pivot at its bottom; everything else is its child) | crouch, jump with a 360 degree spin in the air, land with squash, settle | `jump`, `squash`, `spins` (integer) |
| `piggy_coin` | `pig` (body, pivot at the feet), `coin` (unparented, above the slot), `ears` [list] | coin pops in and spins, winds up, drops into the slot and vanishes; pig squashes, ears flop (staggered), happy hop | `drop` (coin to hidden), `hop` |
| `battery_charge` | `body` (pivot at the bottom), `bars` [bottom to top] (children of the panel) | bars pop in one by one, battery hops when full, holds, bars drain top-down | `jump`, `squash` |
| `compass_seek` | `body` (pivot at bottom), `needle` (center hub child of body), `ring` (optional crown ring child) | lifts and tilts while needle anticipates, spins 360+ with damped magnetic oscillation to lock on North; body lands with squash + micro-click, crown ring lags with follow-through | `lift`, `tilt_deg`, `squash`, `ring_deg`, `turns` |
| `megaphone_blast` | `body` (horn pivot at handle base), `trigger`, `dome` (inner speaker) | trigger presses in, horn recoils upward twice with radial puff expansion and pumping inner dome, damped settle | `recoil_deg`, `lift`, `squash`, `press` |
| `toggle_flip` | `body` (hollow stadium housing), `knob` (smooth slider inside track) | knob compresses in anticipation, slides smoothly ON/OFF without wall clipping, body recoils subtly on each stop | `travel`, `squash` |
| `plant_grow` | `pot`, `stem`, `node` (crown), `leaf_l`, `leaf_r`, `bud` (young shoot leaf) | pot anticipation squash, stem grows tall, curved 3D leaves unfold staggered + center shoot pops up, gentle breeze sway, folds back | `rise`, `squash`, `fold_deg` |
| `mug_stir` | `mug` (pivot at base), `spoon` (pivot at mug center axis) | mug lifts/sways warmly while spoon orbits smoothly around the inside of the mug (2 full turns) to stir coffee, settles gently | `turns`, `sway_deg`, `squash` |
| `dice_toss` | `die` (pivot at bottom) | crouch anticipation, high jump with dual-axis 360x360 tumble in mid-air, bouncy landing with squash and settle | `jump`, `squash` |
| `headphones_groove` | `band` (root pivot at bottom), `ear_l`, `ear_r` (children) | two bass beats: earcups pump inward/outward with squash while headband rocks left-right and does a joyful mini-hop on beat 2 | `rock_deg`, `pump`, `hop`, `squash` |
| `dumbbell_press` | `bar` (root pivot at plate bottom) | crouch anticipation, two weighted lift reps with subtle natural tilt and peak hold, heavy drop landing with bounce squash | `lift`, `tilt_deg`, `squash` |
| `key_turn` | `key` (pivot along shaft axis) | pulls back slightly, pushes in along X, turns 180 deg with crisp click-hold, turns remaining 180 deg (360 seamless), pulls back out | `push`, `squash` |
| `mic_broadcast` | `stand` (base root), `head` (capsule pivoted at yoke screws), `btn` (optional REC button) | REC button clicks in, mic capsule nods smoothly on yoke hinge with rhythmic speaking squash, settles upright | `nod_deg`, `squash` |
| `wallet_pay` | `wallet` (root), `bill1`, `bill2`, `clasp` (optional hinged strap) | clasp lifts, two framed banknotes slide and fan upward staggered out of top slot, slide back in, clasp snaps shut | `rise`, `squash` |
| `grad_toss` | `cap` (root), `tassel` (pivoted at board corner) | crouch anticipation, joyful graduation jump + 360 spin with tilt, hanging tassel lags wide with follow-through swing, lands with squash | `jump`, `squash`, `swing_deg` |
| `microscope_focus` | `base` (root), `stage` (child), `knob` (focus wheel), `head` (optional eyepiece tube) | focus knob turns to raise stage toward objective lens, fine-focus adjusts back-and-forth, locks in focus, resets smoothly | `travel`, `squash` |
| `parcel_unbox` | `box` (root), `flap_l`, `flap_r` (hinged at top box edges) | box hops as hinged cardboard flaps swing wide open (~112 deg) showing hollow interior, then fold shut staggered with settle clunk | `open_deg`, `hop`, `squash` |
| `controller_play` | `body` (root), `stick_l`, `stick_r`, `btn_a/b/x/y`, `bump_l/r`, `dpad` | controller lifts and tilts playfully while thumbsticks steer and colorful ABXY buttons & shoulder triggers press in a combo | `lift`, `tilt_deg`, `press`, `stick_deg`, `squash` |

Recipe timing is written as fractions of the cycle, so it works with any `cycle_frames`
(108 recommended for stories). New working choreographies are added to `RECIPES`.

### 2. Keys: custom stories

```json
{ "target": "lid", "arch": "keys", "channel": "rot_x",
  "keys": [[0, 0], [20, 0], [30, -12, "in_back"], [42, 70, "out_back"], [80, 70], [96, 0, "out_bounce"], [108, 0]] }
```

- `keys`: `[frame, value, ease]`. Frames run 0..cycle. The first key must be 0, the last the
  cycle, both with the same value (for `rot_*`, a multiple of 360 also counts as the same). `ease` shapes the motion INTO that key (default `inout`).
- `channel`: `loc_x|y|z` (units, added), `rot_x|y|z` (degrees, added), `scale`, `scale_x|y|z`
  (multipliers), `squash` (volume-preserving Z scale, e.g. 0.9 = squashed).
- Eases: `linear`, `in` (accelerate: falling), `out` (decelerate: arriving), `inout`,
  `in_back` (wind-up / anticipation), `out_back` (overshoot and settle), `out_bounce`
  (landing), `out_elastic` (springy).

### 3. Periodic: idle and secondary motion only

`period` (frames) must divide the cycle. `delay` shifts the phase (follow-through).

| arch | params | look |
|---|---|---|
| `bob` | `amp`, `axis` (z) | up/down hover |
| `float` | `amp`, `tilt_deg` | hover + gentle tilt (for objects with no mechanism: cloud, balloon) |
| `swing` / `pendulum_follow` | `amp_deg`, `axis` (y), `delay` | rocking / clapper lagging behind body |
| `pulse` | `amp` | breathing scale (soft UI glows only, **not** for mechanical objects) |
| `squash` | `amp` | volume-preserving squash & stretch on Z |
| `pop` | `amp`, `width` (0..1 of cycle) | quick soft beat, then rest (heart, notification badge) |
| `spin` | `turns` (integer), `axis` (z) | continuous rotation (gears, loaders) |
| `wobble` | `amp_deg` | circular jelly wobble |

Motions on the same target add up (location, rotation) or multiply (scale).

## Reading `preview` output

- `margins`: each must be >= 0.15 (auto-framed over all frames; lower = a warning appears).
- `loop_err`: must be 0.
- `cycle`, `preview_frames`: timing used; pick frames that show the key poses of the story.
