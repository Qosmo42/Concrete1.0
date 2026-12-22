# Apex Genesis — Model Brief for Astra

Low-poly stylized superhero city game, mobile (phone/tablet, WebGL via three.js). Light, bright, comic tone.
Read only this file. Do batches in order.

**How to deliver (new):** push your files straight to `main` at the exact paths below. You do not need to wait for anyone.
The game looks for every file listed here and uses a placeholder until it exists; each push to `main` rebuilds the live
game within a few minutes, so your work shows up on its own. Keep file names and node/material names exactly as written.
If a file breaks something, just push a fixed version at the same path. Post a short note when a batch is done.

**Status:** Batches 1 (hero), 2 (enemies, bosses) and 3 (people) ✅ received and live in the game. **Next: Batch 1B (hero customisation, small), then Batch 8 (look and lighting) together with Batch 5 (city look), then 4, 6, 7.**

## Tools you may use
- **Blender MCP** (github.com/ahujasid/blender-mcp) to build, rig and export.
- **Polyfork** (polyfork.dev, free GLB models, mesh files CC BY 4.0) as a starting point for vehicles, props and city pieces. Restyle to our colours and budgets. List every one used in `models/CREDITS.md` (name, link, licence).
- **TRELLIS.2** only for rough blockouts; always retopologise to the triangle budget.
- Must be allowed for commercial use. No ripped or trademarked assets.

## Rules (all models)
- Format: `.glb` (glTF 2.0), embedded textures, one file per model.
- Scale: 1 unit = 1 m. Adult human ≈ 1.8 m. Origin at feet center. Faces **+Z**. Y up.
- Style: flat/low-poly, simple shapes, bold colours, no photo textures. One 1024² texture atlas max per model (512² for props).
- Budgets (triangles): hero 6k · cast/boss 5k · enemy 3k · civilian 2k · vehicle 2.5k · building module 500 · prop 300.
- Characters: one **shared humanoid skeleton** (Mixamo bone names) so all animations retarget. Max 4 bone influences.
- Animations: inside the `.glb`, clip names exactly as listed, 30 fps, loops seamless.
- Recolour: keep main/secondary/accent on separate materials named `primary`, `secondary`, `accent` (the game tints them).
- Output path: `public/models/<folder>/<file>.glb`.

## Animation sets
- **BASE** (all humans): `idle`, `walk`, `run`, `hit`, `death`
- **CIV**: BASE + `flee`, `cheer`, `phone_film`, `cower`, `talk`
- **FIGHT** (enemies): BASE + `attack`, `attack_heavy`, `stagger`, `knockdown`, `getup`
- **HERO**: BASE + `sprint`, `jump`, `fall`, `land`, `wall_run`, `glide`, `fly_idle`, `fly_fwd`, `punch_1`, `punch_2`, `punch_3`, `dodge`, `slam`, `cast_flare`, `cast_heal`, `teleport`, `grab`, `throw`, `stagger`, `knockdown`, `getup`, `victory`

## Batch 1 — Hero (highest priority)
| File | Description | Anims |
|---|---|---|
| hero/hero_slim.glb | Lean build | HERO |
| hero/hero_athletic.glb | Medium build | HERO |
| hero/hero_heavy.glb | Broad build | HERO |

Each hero file holds two outfit meshes on the same skeleton; the game shows one:
- `outfit_courier`: street clothes before the powers (hoodie, jeans, sneakers, courier bag, cap). Used in the opening scene.
- `outfit_suit`: plain hero bodysuit (base for power attachments).
Also add `carry` (walk holding a parcel) to the HERO set.

Power attachments — static meshes, no animation, fitted to `hero_athletic`. Origin at the bone's pivot; the game parents them to that bone. Paired parts (hands, feet, shoulders, arms) = two nodes named `_l` and `_r` in one file:
| File | Bone | Look |
|---|---|---|
| hero/att_gauntlets.glb | hands | Metal gauntlets, glowing knuckles |
| hero/att_collar.glb | spine2 | Hex-plate collar + chest trim |
| hero/att_pauldrons.glb | shoulders | Heavy pauldrons with vents |
| hero/att_exoframe.glb | spine | Muscular exo-frame, glowing ribs |
| hero/att_titan_reactors.glb | shoulders | Twin shoulder reactor cores |
| hero/att_ankle_fins.glb | feet | Ankle thrusters, calf fins |
| hero/att_conduits.glb | arms | Glowing lines on arms/torso |
| hero/att_jetpack.glb | spine2 | Twin-nozzle jetpack |
| hero/att_wings_aero.glb | spine2 | Swept metal wings |
| hero/att_phase_blades.glb | spine2 | Floating blades behind shoulders |
| hero/att_visor.glb | head | Glowing visor band |
| hero/att_flare_orbs.glb | spine2 | 2 floating fire orbs |
| hero/att_ember_wings.glb | spine2 | Fire-energy wings |
| hero/att_shards.glb | spine | Orbiting green crystal shards |
| hero/att_halo.glb | head | Radiant crown halo |

## Batch 1B — Hero customisation (uniforms, mask, cloak)
The player now picks a uniform, mask on/off, cloak on/off and three colours. The game builds simple
stand-ins in code; your files replace them automatically when they exist.
- In each `hero_<build>.glb`, add two more outfit meshes on the same skeleton, next to `outfit_suit`:
  - `outfit_armored`: suit plus chest plate, shoulder plates, shin guards.
  - `outfit_stealth`: dark matte suit, utility belt with pouches, chest strap.
  The game shows exactly one of `outfit_courier` / `outfit_suit` / `outfit_armored` / `outfit_stealth`.
- `mask`: a domino eye mask, skinned to `Head` (or parented to it), in the same files. Shown or hidden by the game.
- `hero/att_cloak.glb`: a cape fitted to `hero_athletic`, parented to `Spine2`. Put the cape mesh under a
  node named `cloak` whose origin is at the top edge (between the shoulder blades): the game swings that node
  backwards as the hero runs. Gold shoulder clasps in the `accent` material.
- Materials: `primary` = suit colour, `secondary` = trim and cloak colour, `accent` = glow (lenses, clasps, core).
  The player picks these colours, so keep the textures light/neutral and let the material colour tint them.

## Textures
- Stylised, flat-shaded, bold colours. PNG, power-of-two, embedded in the `.glb`.
- Tileable ground set in `textures/` (512², seamless): `road`, `road_lines`, `sidewalk`, `brick_paving`, `grass`, `dock_planks`, `rail_gravel`, `velvet_tiles`.
- City kits: one 1024² atlas **per district** shared by all its pieces; windows on a separate material named `windows` (the game makes them glow at night).
- Characters: keep `primary` / `secondary` / `accent` materials plain white-ish so the game can tint them.

## Breakable things (physics)
The game has real physics. For every breakable prop and vehicle also ship `<name>_broken.glb`: the same object pre-cut into 4–8 chunks, each a separate node named `chunk_1…chunk_8`, origin at the chunk's centre. The game throws the chunks around.

## Batch 2A — Act 1 cast (do first: the story rewrite uses these)
| File | Description | Anims |
|---|---|---|
| enemies/thug.glb | Street thug, hoodie, bat (prologue muggers, Old Brick Quarter) | FIGHT |
| enemies/brawler.glb | Vektor Syndicate brawler, grey-red jacket, shock baton | FIGHT |
| enemies/enforcer.glb | Armoured, big front shield | FIGHT + `block` |
| enemies/drone.glb | Hover drone, 1 m | `idle`, `move`, `shoot`, `death` |
| bosses/sledge.glb | Captain Sledge: huge brute, hydraulic hammer, Act 1 boss | FIGHT + `slam`, `roar` |
| bosses/voss.glb | Director Victor Voss: sleek, long coat over an energy suit. In Act 1 he beats you in a scripted fight, so he must look untouchable | FIGHT + `cast`, `levitate`, `roar`, `grab`, `throw` |

## Batch 2B — Later enemies and bosses
| File | Description | Anims |
|---|---|---|
| enemies/sniper.glb | Visor, long rifle | FIGHT + `aim` |
| enemies/medic.glb | Backpack healer | FIGHT + `heal` |
| enemies/mobster.glb | Suit, tommy-style gun (Velvet Row) | FIGHT |
| enemies/spark.glb | Rival meta-human, energy cracks | FIGHT + `cast` |
| enemies/mech.glb | 3.5 m walker | `idle`, `walk`, `attack`, `stagger`, `death` |
| bosses/krell.glb | Armoured warden, chains | FIGHT + `chain_pull`, `roar` |
| bosses/voss_apex.glb | Voss transformed, 3 m | FIGHT + `cast`, `levitate`, `roar` |

## Batch 3 — People
| File | Description | Anims |
|---|---|---|
| people/civ_01.glb … civ_10.glb | Mixed ages, body types and outfits (casual, office, worker, jogger, elder) | CIV |
| people/marcus.glb | Store owner, apron | CIV |
| people/vance.glb | Police captain | CIV |
| people/rosa.glb | Dockmaster, hi-vis | CIV |
| people/thorne.glb | Scientist, lab coat | CIV |
| people/dev.glb | Rail engineer, hard hat | CIV |
| people/jules.glb | Courier dispatcher, cap, headset, Swift Couriers orange | CIV |
| people/silk.glb | Velvet Row informant, sharp purple suit, sunglasses | CIV |
| people/kai.glb | Kai Okafor, teenage dock kid with new powers: teal hoodie, cyan glow on hands | CIV + `cast` |
| people/officer.glb | Police officer (precinct, crime scenes) | CIV |
| people/clerk.glb | Shop/diner worker, apron, recolourable | CIV |

## Batch 4 — Vehicles (no skeleton; wheels as separate nodes `wheel_fl/fr/rl/rr`)
`vehicles/<name>.glb`, front faces +Z, about 4.2 m long for a sedan. Traffic uses `sedan`, `taxi`, `van`, `sports_car`, `bus` (whichever exist).
Also `police_car`, `syndicate_truck`, `armoured_truck` for missions. Destroyed variant: `vehicles/<name>_wreck.glb`.

## Batch 5 — City look (do this next)
Buildings in the game are simple boxes, so the look comes from **facade textures**, not wall-piece models (thousands of
modules would be too heavy for phones). Plus one landmark model per district.

**5a. Facade textures** in `public/textures/city/` (PNG, 512 × 512, tileable left↔right and top↔bottom, one tile = 2 floors × 4 windows, about 8 m × 8 m):
| File | District look |
|---|---|
| `brick_facade.png` | Old Brick Quarter: brownstones, white sash windows, stone bands, fire-escape hints |
| `glass_facade.png` | Midtown: blue glass curtain wall, thin steel mullions |
| `industrial_facade.png` | Rail Yard: corrugated steel, high strip windows, hazard stripe at the base |
| `harbor_facade.png` | Harborfront: painted timber, warehouse windows |
| `velvet_facade.png` | Velvet Row: dark plum walls, gold trim, neon window frames |

Optional night version of each, same name ending `_facade_night.png`: black everywhere except lit windows (warm yellow), neon in colour. Without it the game lights windows by itself.

**5b. Landmarks** in `public/models/city/<district>/landmark.glb`. Match the placeholder size; origin at the base centre; moving parts as separate nodes with these exact names:
| Folder | Look | Landmark (size) | Moving nodes |
|---|---|---|---|
| brick | Brownstones, fire escapes | Clock Tower, brick + green roof (8 × 8 × 47 m) | `hand_hour`, `hand_minute` |
| green | Park pavilions, terraces | Sky Wheel, Ferris wheel (30 m wheel, 12 cabins) | `wheel`, `cabin_1…12` |
| harbor | Warehouses, timber | Lighthouse, red/white stripes (6 m wide, 31 m) | `lamp` |
| rail | Steel sheds, brick depots | Power Plant, hall + 3 chimneys (22 × 26 m, 41 m) | none |
| midtown | Glass towers | Apex Tower, 3 glass tiers + spire (16 × 16 m, 112 m) | none |
| velvet | Neon clubs, casino | Velvet Crown Casino with a gold crown on top (24 × 20 m, 32 m) | `crown`; neon on a material named `neon` |

## Batch 8 — Look and lighting (richer light, shadows, textures, sky)
Goal: a moodier, more detailed city (warm lights against cool shadows, grime, real clouds, haze), still
smooth on a phone. The game handles shadows, fog, haze and colour grading; you supply maps and light sources.
Every file below is optional and swaps in automatically when it exists at this path.

**8a. Sky** in `public/textures/sky/` (equirectangular JPG, 2048 × 1024, no sun disc: the game draws the sun):
| File | Look |
|---|---|
| `sky_day.jpg` | Blue sky, big soft cumulus clouds, lighter haze toward the horizon |
| `sky_sunset.jpg` | Orange/pink clouds lit from below, purple top |
| `sky_night.jpg` | Deep blue, thin clouds catching city glow, a few stars |
Plus distant skyline cards `public/textures/sky/skyline_1.png` … `skyline_3.png` (PNG with transparency, 2048 × 512):
flat silhouettes of far towers with a few lit windows, placed in a ring beyond the city.

**8b. Surface detail maps.** For every facade texture in Batch 5 and every ground texture below, add:
- `<name>_normal.png`: normal map (OpenGL / +Y), same size, for bricks, mullions, planks, cracks.
- `<name>_orm.png`: R = ambient occlusion, G = roughness, B = metalness (glTF layout), same size.
Ground textures in `public/textures/ground/` (512 × 512, tileable, one tile = 4 m × 4 m):
`road.png` (asphalt, patches, oil stains), `sidewalk.png` (paving slabs, kerb wear), `plaza.png` (stone),
`park_grass.png`, `boardwalk.png` (planks, nail heads), `railyard.png` (gravel, sleepers), each with `_normal` and `_orm`.

**8c. Grime and wear:** `public/textures/city/base_grime.png` (PNG with transparency, 512 × 128, tileable
left↔right): dirt, water stains and soot for the bottom 3 m of every building. `public/textures/city/roof.png` (+ `_normal`): tar, vents, gravel.

**8d. Light sources** in `public/models/props/` (Batch 6 rules). The game adds a real light at every node
whose name starts with `light_` (warm 2700 K unless the node's material is coloured) and makes `accent` glow at night:
| File | Look | Light node |
|---|---|---|
| `street_lamp.glb` | Iron lamp post, glass lantern | `light_bulb` at the lantern |
| `fire_barrel.glb` | Rusty barrel with flames (flame as a separate node `fire`) | `light_fire` |
| `neon_sign_a.glb` … `neon_sign_c.glb` | Shop/bar neon signs, 2–3 m wide | `light_neon` |
| `string_lights.glb` | Festoon bulbs between poles, 10 m | `light_1`, `light_2`, `light_3` |
| `brazier.glb` | Stone fire bowl for Velvet Row / park | `light_fire` |

**8e. Characters and landmarks:** include `normalTexture` and `occlusionTexture` in the .glb materials (hero 1024 px,
others 512 px). Glowing parts (visors, power lines, neon) in the `accent` material with an emissive texture.

**Budgets:** colour maps JPG or WebP where there is no transparency; normals PNG. Keep all of Batch 8 under 25 MB.
Test the look by eye at dusk: warm windows and lamps should pop against blue shadows.

## Batch 6 — Props (in `props/`)
Already wired (they replace placeholders as soon as they exist): `tree` (about 4.6 m tall), `lamp` (street lamp, 5 m, light head on a material named `glow`), `hydrant`, `crate`, `barrier`.
Also wanted: bench, kiosk, billboard, scaffolding, traffic_light, bus_stop, planter, trash_bin, atm. Breakable ones also as `<name>_broken.glb`.

## Batch 7 — Interiors (in `interiors/`, no animation)
The game has rooms you walk into. Each file replaces the placeholder of the same name and is scaled to its size. Furniture, 1 unit = 1 m, origin at floor centre, front faces +Z, ≤ 400 triangles each, one 512² atlas shared by the whole set.
bed, sofa, tv (screen on a material named `screen`), counter, table, chair, shelf, plant, desk, rug, fridge, lab_bench, canister (glowing liquid on a material named `glow`), register, booth, locker, cell, laundry_pile, floor_lamp, card_table, slot_machine, bar_counter.
Sizes the game already uses (w × h × d): bed 2.2 × 0.6 × 3 · sofa 2.6 × 0.9 × 1 · counter 3 × 1 × 0.8 · shelf 2.6 × 1.9 × 0.6 · booth 2.4 × 0.8 × 1.8 · lab_bench 3.2 × 0.95 × 1.1 · cell 3 × 2.6 × 2.6.

