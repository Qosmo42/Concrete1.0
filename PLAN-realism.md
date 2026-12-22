# Isleforge: realism plan ("make it look like a real 3D world")

Status: **approved 2026-12-21** · decisions: quiet days stay **parks** · README **real render: yes** · default view **cinematic low angle**

## 1. Why the current city looks fake

| # | Problem | What the eye notices |
|---|---|---|
| 1 | **Camera**: high, far, top-down view of the whole island | It reads as a table-top model or board game, not a place you're standing in. |
| 2 | **Flat lighting**: one sun and one ambient light, no ambient occlusion, no bloom | Buildings don't sit on the ground (there are no contact shadows), and night lights don't glow. |
| 3 | **Simple sky and water**: a gradient sky and a flat blue plane | No horizon haze, no sun glare, no waves or reflections. |
| 4 | **Simple materials**: windows painted on flat boxes, every building one uniform colour | Nothing to show depth (rooms, frames, blinds), weathering or variety. |
| 5 | **Simple geometry**: only boxes; trees are single blobs; cars are bricks | Real cities have cornices, rooftop clutter, curbs, crosswalks, street lights and varied shapes. |
| 6 | **Empty context**: one island in an infinite flat sea; your quiet days make ~90% of lots identical parks | It feels like a diorama floating in nothing. |
| 7 | **README** shows an illustration, not a render | Even a perfect 3D page doesn't show on the profile. |

## 2. Goals and rules

- **The data stays the truth.** Every building still comes from one day; height, materials, streaks and
  landmarks keep their documented meaning. Anything purely decorative (distant mainland, boats, clouds)
  is **outside the island**, described in the README as scenery, and never confused with data.
- **Original work only.** Own shaders and geometry; three.js and its official add-ons are vendored at
  the same pinned 0.187.0, all MIT.
- **Performance budget.** High quality around 60 fps on a mid-range laptop, a Low tier for phones,
  automatic quality selection, and the frame loop still pauses when the tab is hidden.
- **Accessibility unchanged**: keyboard cursor, live region, reduced motion (no fly-through, no auto-orbit).

## 3. Decisions I need from you (asked separately)

1. **Quiet days**: keep **parks** (current), or make them **low houses with gardens** (a real
   residential neighbourhood around your busy downtown, much more city-like)?
2. **Realistic README image**: add a GitHub Action step that opens the 3D page in headless Chrome
   (Playwright, **CI-only**, not a runtime dependency) and saves a real **PNG render** daily for the
   README, with the animated SVG kept below it? *Unverified: WebGL in GitHub's runners uses software
   rendering. I'll test it, and if it fails, the README keeps the SVG.*
3. **Default view**: **cinematic low angle** at golden hour (looks most real), or the current **whole-city aerial**?

## 4. Implementation phases (one commit or more each; tests must pass; screenshot before/after)

### Phase 1: Rendering pipeline (biggest win)
- Import map (`three`, `three/addons/`) + vendored add-ons from the same verified 0.187.0 tarball:
  `Sky`, `EffectComposer`, `RenderPass`, `GTAOPass` (ambient occlusion), `UnrealBloomPass`, `SMAAPass`,
  `OutputPass` and their shader files.
- **Physical sky** (atmospheric scattering) with a real sun position; **time of day** drives the sun,
  sky, fog colour, exposure and light colour (golden hour by default, night = moon).
- **Ambient occlusion** (contact shadows at every base, corner and street).
- **Bloom** on lit windows, street lamps, headlights and aviation lights at night.
- AgX tone mapping, SMAA anti-aliasing, softer shadows that follow the camera.
- **Quality tiers** (High/Medium/Low) picked from device + measured FPS, with a manual selector.

### Phase 2: Materials (facade shader v2)
- **Interior mapping**: fake 3D rooms behind each window (ceiling, floor, back wall, varied per room),
  so windows have depth as you orbit. Reflective glass by day, lit rooms at night.
- Per-pane variation (blinds half down, curtains, darker panes), window frames and mullions with
  normal perturbation, spandrel panels.
- Weathering: grime darkening near the ground and under ledges, subtle per-building tint and
  roughness variation, roof textures (gravel and membrane) with procedural noise.

### Phase 3: Geometry and street detail
- Cornices and ledges every few floors, parapets, rooftop clutter (AC units, vents, water towers,
  antennas, helipad on the biggest landmark), ground-floor canopies.
- More shapes: L-shaped and stepped footprints, rounded glass towers for the biggest days.
- Streets: raised curbs, crosswalks at intersections, street lights along every street (lit at
  night; the **current-streak lamps become warmer and taller "heritage" lamps** so the meaning stays
  visible), traffic lights.
- Cars with body, cabin and wheels, colour variety, headlights and tail-lights; buses on avenues.
- Trees: several species (round deciduous, conifer, palm by the beach) with layered canopies; park
  paths and benches.

### Phase 4: World context (scenery, not data)
- **Ocean**: procedural normal-mapped waves (generated in code, no image files), sun glints, fresnel
  reflections of the sky, shoreline foam, depth colour.
- Beach and seawall around the island; a harbour pier with a few boats.
- **Distant mainland**: low hills and a faint far skyline in the haze for scale; drifting clouds.
- Atmospheric perspective: height fog and distance haze.

### Phase 5: Camera and experience
- View presets: **Skyline** (low cinematic, default if chosen), **Aerial** (whole city), **Street**
  (eye level down an avenue), plus the current orbit and zoom.
- A short **fly-in intro** that ends on the home view (skipped under reduced motion), and a slow idle
  auto-orbit that stops on any input.
- A time-of-day slider (dawn → noon → golden hour → night) alongside the day/night toggle.
- No tilt-shift or depth-of-field blur (that's what makes cities look like miniatures).

### Phase 6: README realism (if decision 2 = yes)
- New CI job: build the site, open `web/?capture` in headless Chromium at 2400×1260, wait for a
  "ready" flag, and save `assets/isleforge-render-day.png` and `-night.png`.
- README hero: a `<picture>` of the PNG render (night for dark mode, day for light), linking to the
  live 3D city; the animated SVG stays below as "README-safe animated version".

### Phase 7: QA before asking to push
- Unit tests for new pure code (building variants deterministic and inside their lot, quality-tier
  selection, time-of-day sun maths). All existing tests stay green.
- Visual check of each phase (day, golden hour, night, street view, phone size) with screenshots.
- Measure FPS and draw calls in the browser, and say clearly what I couldn't measure (real phones, GPU time).
- **Ask before pushing.**

## 5. Honest risks and unknowns

- GTAO + bloom + shadows are heavy. Phones will get the Low tier (no AO, smaller shadows), so they'll look
  less realistic than desktop.
- Interior mapping and procedural noise add shader cost on each building pixel. Medium/Low tiers turn them down.
- Headless WebGL in GitHub Actions is **unverified**. If it's too slow or broken, Phase 6 is dropped and I tell you.
- "Photorealistic" isn't reachable in a real-time browser page without huge assets. The target is
  "a convincing, cinematic real city", like a modern city-builder game, not a photograph.
- Vendoring the add-ons adds roughly 150–250 KB of JavaScript (exact size reported when done).

## 6. Order of work

Phase 1 → 2 → 3 → 4 → 5 → 6 → 7, committing after each, with a short progress note and screenshots.
