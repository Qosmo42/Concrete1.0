# Puffy Soft-Clay style guide

## Shape
- Chunky, friendly, and **clearly defined — never overly blobby or bubble-like**. Keep main planes readable with crisp-soft bevels (not soap bubbles) and include authentic real-world product details (e.g. a key has a sculpted bow with a real hole, shoulder stop, milled keyway groove, and stepped zigzag bitting teeth—never two stubby tubes; weight plates have raised outer rims and recessed faces; dice have countersunk `dimples`; headphones have flat ergonomic headbands, sliders, yokes, and contoured earcups).
- Main body: `rounded_box` with `puff` 0.04–0.22 for crafted products (0.3–0.4 only for soft plush/pillows), `radius` matched to the real object's bevel.
- Tubes (`arch`, `stroke`): use `depth_scale` when the real part is a flat strap/headband rather than a round hose; thickness sturdy enough to read at 64 px.
- Details (keyholes, symbols) are `profile` emblems that stick out slightly (0.02-0.04) from the face.
  Do not cut holes.
- **Joints.** Wherever one mechanical part enters another (shackle into body, handle into megaphone, crown into compass), add a visible joint (`torus` collar / dark hole). However, **always respect the real-world silhouette**: never add extra decorative collars, stacked plates, or stickers where the real object is smooth or organic (e.g. a real toggle switch is a single hollow `stadium` + clean sliding knob; a real plant sprout has no soil collar, no ball joint on the stem, and uses curved 3D `leaf` blades, not flat cutouts).
- **Rotationally symmetric objects (bell, cup, rocket, bottle) look flat at iso**: every yaw looks the same
  and a downward opening is hidden from a camera above. Tilt the rest pose about 30 degrees toward the camera
  (`rest_rot`), make it hollow (`lathe` with an inner wall), and give the cavity a darker `inner_color`.
  The opening and the inner parts (clapper) then read as 3D.
- **Emblems on curved surfaces** (star on a cup, logo on a ball): put the center in front of the surface by
  about half the depth and use depth >= 0.12. Otherwise the arms sink into the curve and the emblem reads
  as a splat.
- **Handles, cords, and swinging parts — exact clearance.** Never let rings poke into hollow cavities (`center - major - minor > inner radius`) or cords/tassels cut through a board corner. For a rotated square board of width `W` rotated 45°, the corner reaches `W / sqrt(2)`: route cords *over* the top surface past the corner, place the swing pivot *outside* the edge, and clamp inward swing smaller than outward swing so it never clips into the body on any frame.
- **Technical products must read as real products, not sci-fi toys.** Use authentic proportions and material contrast (e.g. a studio podcast mic = slender dark body + metallic silver-grey mesh head with fine thin grille bands + small subtle mute button, never a chubby teal capsule with thick neon rings and a giant center button).
- **Panels or windows on a puffy body**: keep them inside the flat zone (about 60 % of the face) and lower
  the body `puff` (0.2). Otherwise the panel edges float off the curve.
- Put joints on the flat area of a face, not on the curved bevel (padlock: legs at x = +/-0.4
  on a 1.7-wide body).
- Moving parts need the geometry to move correctly: a padlock hinge leg is longer (`legs`),
  so it stays inside while the short leg pulls free. Open ends get rounded caps.

## Color
- 2-3 colors per icon: saturated warm primary, a contrasting secondary, a dark accent for details.
- Proven palettes: coral `#FF6B4A` / sunflower `#FFC93C` / navy `#2B3A67`;
  cobalt `#3D5AFE` / cream `#FFE9C7` / pink `#FF7AA2`; mint `#3DDC97` / lemon `#FFE45E` / plum `#5B2A86`.
- Avoid pure white bodies (they clip under AgX) and pure black (it kills the warm AO).
- Bright yellows wash out to beige under AgX. Use an orange-leaning yellow (`#FFB300` body, `#F07F00` trim);
  `#FFC93C` only works as a small accent.
- **One hero object, no decorative overlays** (red notification dots, badges, floating sparkles). The user
  found them unnatural on the bell; the object and its motion tell the story. If an overlay is ever needed:
  face the camera (`rot` [90, 0, 35]), unparented, outside the swing envelope.

## Pre-Approval Consistency Audit (check on every `contact_sheet.png`)
Run these 6 checks before moving from `preview` to `motion` so every icon shares one cohesive studio art style:
1. **No bubble/pillow look:** Main crafted bodies use `puff` 0.03–0.18 with readable flat/contoured planes and crisp-soft bevels (never balloon-like `puff` 0.4 unless intentionally plush/organic).
2. **Authentic product micro-details:** Include 2–4 real functional details of the physical object (lock cylinder + side bands, bell crown ring + shoulder rib, trophy stepped base + nameplate + knop, battery end caps + insulator collar, key hole + shoulder + zigzag blade + keyway, rimmed coins/plates, carved dice dimples) — never stubby tubes or bare blobs.
3. **No artificial add-ons:** Zero floating overlays, decorative soil rings, stem balls, or stacked front plates (`side` view must read as a real physical profile).
4. **Solid attachment & zero floating limbs:** Check `front` and `side` views to verify legs, handles, axles, and brackets seat firmly into the main body with no air gaps.
5. **Exact motion clearance:** Check all 4 motion poses for zero clipping (slider stops inside `stadium`, hinged flaps/clasps swing outward, cords route past `W/sqrt(2)` corners with asymmetric inward clamp).
6. **Color discipline under AgX:** Saturated warm/modern real-world palettes, zero pure white/black, `#FFB300` (not pale `#FFC93C`) for brass/gold, and strong legibility on the `on white` tile.

## Light and material (preset defaults, change only via `overrides`)
- Warm 3-point softbox lighting relative to the camera; warm low world light for colored AO; no floor.
- Clay: roughness 0.5, a little SSS (0.12), sheen 0.15, specular 0.4, AgX Medium High Contrast.

## Motion: it must show what the object does
Buyers search for "unlock", "ringing", "upload". The motion is the selling point. Generic
floating or pulsing on a mechanical object looks wrong and cheap (user feedback, Pilot 1).

**Story structure** (use cycle 108 = 3.6 s x 2):
1. Rest pose (a short hold, so the loop seam happens at a calm moment).
2. Anticipation: a small move the opposite way (`in_back`, or a small dip).
3. Action, with overshoot (`out_back`). Moving parts lead; the body reacts.
4. Hold the "result" pose long enough to read (about 15 % of the cycle).
5. Return, then impact (`in` for falling), then squash on the body and a rebound on the part.
6. Settle back to the exact rest pose before the cycle ends.

**Function map** (recipe if one exists, otherwise keys):

| object | story |
|---|---|
| padlock | `padlock_unlock`: key turn, shackle up, swing open, hold, close, clunk |
| bell | `bell_ring`: tilted hollow bell, wind-up, damped swing on the top hook, clapper lags inside |
| heart / like | `pop` beat x2, then rest |
| gear / settings | `spin` (integer turns), plus a second gear counter-rotating |
| envelope / mail | flap opens (`rot_x` keys), letter peeks out, then closes |
| cloud upload | cloud `float` (idle) + arrow rises and fades through the cloud (keys) |
| trophy | `trophy_win`: crouch, jump + 360 spin, land squash |
| piggy bank | `piggy_coin`: coin pops, spins, drops in the slot; pig squash, ear flop, hop |
| battery | `battery_charge`: bars fill one by one, hop when full, drain |
| compass | `compass_seek`: lifts and tilts, needle spins 360+ with damped magnetic settle to North, crown ring follows through |
| megaphone | `megaphone_blast`: trigger presses in, horn blasts twice with upward recoil and pumping inner dome |
| toggle switch | `toggle_flip`: smooth round slider snaps ON and OFF inside a true hollow stadium track with subtle housing recoil |
| plant sprout | `plant_grow`: terracotta pot squashes, stem grows tall, organic 3D curved leaves unfold and center shoot emerges |
| coffee mug | `mug_stir`: spoon orbits twice inside the dark coffee while the ceramic mug sways warmly |
| dice | `dice_toss`: crouches, jumps high with dual-axis 360x360 spin, lands with bounce squash |
| headphones | `headphones_groove`: earcups pump on two bass beats while headband rocks and mini-hops |
| dumbbell | `dumbbell_press`: two heavy weighted lift reps with natural tilt, heavy drop bounce |
| key | `key_turn`: pushes in along shaft, turns 180 deg with click-hold, finishes 360 turn, pulls out |
| podcast mic | `mic_broadcast`: REC button clicks, capsule nods on yoke hinge with spoken squash pulses |
| wallet | `wallet_pay`: clasp strap lifts, two banknotes fan upward out of slot, slide back, clasp shuts |
| graduation cap | `grad_toss`: joyful jump + 360 spin while tassel swings wide with follow-through lag |
| microscope | `microscope_focus`: focus wheel turns, stage elevates to focus on slide, fine-tunes, resets |
| delivery box | `parcel_unbox`: hops while twin hinged cardboard flaps swing wide open, then fold shut staggered |

Amplitudes: idle `amp` 0.03-0.08 and angles 3-12 degrees. Story actions can be big (lift 0.5,
swing 90 degrees). Auto-framing keeps every frame inside the safe margin.
