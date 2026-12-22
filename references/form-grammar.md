# Form Grammar & Core Helper Mapping

Detailed construction recipes, meter-scale cues, and anti-patterns for the 12 form-grammar techniques in faceted stylized low-poly asset craft. Pair each technique with the core `bmesh` helpers in `scripts/craft_shapes.py` instead of falling back to stacked rectangular boxes.

> **API note:** Descriptions below match the implemented geometry behavior of `scripts/craft_shapes.py`. Always verify exact keyword names and defaults in `scripts/craft_shapes.py` before calling a helper in Python.

---

## Core Helpers (`scripts/craft_shapes.py`)

Use the standalone `MeshBuilder` class for persistent multi-material builds: it maintains an explicit material registry so named materials keep consistent slot indices across multiple helper calls. When passing a raw `BMesh` directly to a helper, use integer material indices.

| Helper | Actual geometric behavior | Key inputs |
|---|---|---|
| `MeshBuilder` | Persistent builder wrapper holding the target `BMesh` and explicit material registry for reliable multi-material slot assignment | mesh/bmesh handle, material registration |
| `add_profiled_shell` | Continuous lofted hull bridging **pre-built equal-length 3D vertex rings**; callers compute ring scaling, offsets, bends, and corner cuts beforehand | ordered list of equal-length 3D rings, cap options, material |
| `add_clipped_box` | Rectangular block sliced with a **single `clip` distance** across edges chosen by `clip_edges` (`"all"`, `"vertical"`, `"top"`, `"bottom"`, `"horizontal"`, `"none"`, or a predicate callable) | dimensions, `clip`, `clip_edges`, transform, material |
| `add_recessed_panel` | Constructs **separate raised frame members** around a recessed interior back plate, plus an optional **single diagonal `cross_brace`** (does not cut a host plane) | panel size, frame width/depth, recess depth, optional `cross_brace`, transform, material |
| `add_framed_opening` | Builds a framed architectural opening insert with explicit `backing=True\|False` and `threshold=True\|False`, jambs, lintel, optional mullions/sill. **Callers build surrounding wall geometry separately** — it does not cut an existing wall | opening size, depth, frame members, `backing`, `threshold`, transform, material |
| `add_pitched_roof` | Sloped `"gable"` or `"shed"` roof slab with selectable `ridge_axis`, eave overhang, slab thickness, and fascia trim built in (no ridge-offset or fascia-disable switch) | footprint, style (`"gable"`/`"shed"`), `ridge_axis`, rise, overhang, thickness, material |
| `add_beam_between` | Oriented **constant rectangular cross-section** structural member spanning accurately from `p0` to `p1`, with optional edge bevel (no taper) | `p0`, `p1`, width/depth, up hint, optional bevel, material |
| `add_profile_sweep` | Sweeps a 2D cross-section profile along a 3D path using **right-handed parallel-transport frames** for rails, moldings, bumpers, and trim | 2D profile loop, 3D path points, closed/cap flags, material |
| `chamfer_selected_edges` | Applies a single-segment flat chamfer strictly to an **explicit list of BMesh edges**, with optional `mat_index` and `clamp_overlap` | bmesh, explicit edge list, chamfer width, `mat_index`, `clamp_overlap` |
| `add_radial_profile` | Revolved lathe form generating **regular circular rings around local Z** from station tuples in **`(radius, z)` order** | list of `(radius, z)` tuples, radial segment count, angular phase, cap flags, material |

Avoid monolithic generators that build an entire building or vehicle in one function call. Compose assets explicitly from these helpers so structural decisions stay inspectable.

---

## 12 Form-Grammar Techniques

### 1. Taper
- **Recipe:** Narrow or widen a cross-section continuously between base and top (or rear and front) so load transfer and directional stance read immediately.
- **Scale cues:** Structural legs and posts taper `10–25%` across their height; armored hoods or hoppers often drop `20–40%` from shoulder to nose; roof gables pull inward sharply over a `0.8–2.0 m` rise.
- **Anti-pattern:** Vertical plumb-sided slab sitting straight on a ground plane with no widening at the base or narrowing toward the top.
- **Helpers:** `add_profiled_shell` (pass pre-tapered equal-length 3D rings), `add_radial_profile` (cylindrical taper via `(radius, z)` stations). For angled constant-section struts between tapered anchors, use `add_beam_between`.

### 2. Loft
- **Recipe:** Span 3–7 ordered cross-sections along a primary axis to form one unified shell instead of colliding separate boxes.
- **Scale cues:** Vehicles need distinct stations for bumper/chin, wheel shoulder, beltline, windshield slope, roof crown, and rear drop (`4–6+` stations). Bottles and tanks benefit from neck/shoulder/body breaks as tight as `0.02–0.05 m` apart along height.
- **Anti-pattern:** A van or generator made from one box stacked on another box with a wedged cube for the hood.
- **Helpers:** `add_profiled_shell` with pre-built equal-length 3D rings for rectangular/clipped hulls; `add_radial_profile` with `(radius, z)` stations for revolved vessels, barrels, canisters, and flanges.

### 3. Clipped corners
- **Recipe:** Slice major vertical or top corners with one bold planar cut so bulky forms catch oblique top-down light cleanly and lose the sterile raw-cube feel.
- **Scale cues:** On handheld gear (`0.2–0.5 m`), `0.015–0.04 m` corner cuts; on crates and electrical cabinets (`0.8–1.5 m`), `0.04–0.10 m`; on vehicle hulls and bunkers (`2.0–6.0 m`), `0.10–0.35 m`. Varying cuts asymmetrically (larger top bevel, tighter base) improves directionality.
- **Anti-pattern:** Every corner left dead-sharp at `90°`, or conversely leaving `clip_edges="all"` so every edge is chamfered identically and bold flat planes disappear.
- **Helpers:** `add_clipped_box` with a single `clip` distance and a targeted `clip_edges` selector (recommended default: `"vertical"` instead of `"all"`); `chamfer_selected_edges` with explicit edge lists for asymmetric or post-construction cuts.

### 4. Inset
- **Recipe:** Push a panel face inward along its normal to create real shadow-catching depth around hatches, shutters, crate interiors, and armored maintenance plates.
- **Scale cues:** Small mechanical access plates: `0.015–0.04 m` recess; structural wall panels and cargo doors: `0.06–0.18 m`; heavy recessed bays: `0.25–0.60 m`.
- **Anti-pattern:** Painting a darker rectangle onto a flat face and expecting lighting to sell depth.
- **Helpers:** `add_recessed_panel` for standalone blind framed recesses with separate raised frame members and optional single diagonal `cross_brace`; `add_framed_opening` with `backing=True` for recessed architectural inserts (placed within wall geometry built separately).

### 5. Extruded frame
- **Recipe:** Wrap openings, lids, screens, and panels with a protruding perimeter surround so the seam between host surface and insert reads physically assembled.
- **Scale cues:** Architectural door/window trim `0.06–0.15 m` wide and proud by `0.03–0.08 m` beyond the wall face; small instrument bezels `0.01–0.03 m`; crate corner battens `0.04–0.08 m` thick.
- **Anti-pattern:** Raw rectangular cutout with zero jamb, lintel, sill, or perimeter lip.
- **Helpers:** `add_framed_opening` for architectural doorways/windows (set `backing=False` and `threshold=False` as needed, building surrounding walls separately); `add_profile_sweep` for continuous perimeter rails, bumper frames, and gaskets.

### 6. Overhang
- **Recipe:** Extend upper planes past the supporting walls below so the asset casts crisp self-shadows from an elevated oblique camera (recommended default: `51–55°`).
- **Scale cues:** Small cabinet lids and control hoods: `0.03–0.08 m`; shed and cabin roof eaves: `0.12–0.45 m`; loading canopies and porches: `0.8–2.2 m`; fascia/edge thickness `0.06–0.16 m`.
- **Anti-pattern:** Roof slab matching the exact footprint width and depth of the walls beneath it (zero drip edge, zero cast shadow).
- **Helpers:** `add_pitched_roof` with non-zero overhang and built-in fascia; `add_clipped_box` or `add_profile_sweep` for rain hoods and drip rails.

### 7. Stepped profile
- **Recipe:** Transition between ground, base, body, and cap using 2–3 discrete width/depth tiers rather than a single extruded block.
- **Scale cues:** Foundation plinths step outward `0.08–0.25 m` and rise `0.15–0.45 m`; mechanical base flanges step `0.03–0.08 m`; radial collars and bottle lips step `0.005–0.02 m`.
- **Anti-pattern:** Walls, cabinets, or columns stabbing directly into flat ground with no footing, plinth, or collar.
- **Helpers:** Stacked `add_clipped_box` tiers (`clip_edges="vertical"` or `"top"`), `add_radial_profile` for round flanges and collars, `add_profile_sweep` for continuous foundation water tables.

### 8. Offset
- **Recipe:** Shift sub-volumes off the centerline or pair separate roof sections asymmetrically where function, entry clearance, or additions justify it.
- **Scale cues:** A porch or lean-to shed bay projecting `1.2–2.5 m` from one side, an off-center wing joined with a second `"shed"` roof, or a generator fuel tank slung to one side balanced by an exhaust stack opposite.
- **Anti-pattern:** Mirror-symmetric structures stacked on center axes with identical massing on all four sides — or random tilted cubes added purely to fake "stylized charm."
- **Helpers:** Combine an `add_pitched_roof(style="gable")` main mass with an offset `add_pitched_roof(style="shed")` extension, or position `add_clipped_box` / `add_profiled_shell` sub-masses anchored cleanly to the primary frame.

### 9. Ribbing
- **Recipe:** Add repeated, evenly spaced strengthening fins or standing ribs along broad faces to break large flat expanses and express material stiffness.
- **Scale cues:** Small fuel cans and ammo cases: `0.008–0.02 m` rib depth; heat sinks and motor housings: `0.02–0.06 m`; corrugated shed cladding or structural buttresses: `0.04–0.12 m`. Keep spacing tight enough to group visually, wide enough not to turn into noisy moiré at small screen sizes (recommended check: `128 px` thumbnail).
- **Anti-pattern:** Leaving a 4 m wide sheet-metal wall or cylindrical drum totally barren — or over-packing microscopic ribs that vanish in the target camera view.
- **Helpers:** Repeated `add_beam_between` slats, `add_radial_profile` circumferential bands, or `add_profile_sweep` standing-seam strips.

### 10. Bracing
- **Recipe:** Connect spanning beams, overhanging canopies, antennae, and legs with angled diagonal struts or corner knees that physically explain how weight transfers.
- **Scale cues:** Timber knee braces `0.08–0.16 m` thick spanning `0.4–1.0 m` diagonally; steel cross-bracing rods `0.02–0.05 m`; roof rafters and purlins matching `0.08–0.18 m` depth.
- **Anti-pattern:** Cantilevered awnings, roofs, racks, or fuel tanks hanging in mid-air from flat vertical faces with no brackets or braces.
- **Helpers:** `add_beam_between` (constant rectangular section) directly between real structural anchor nodes on posts, beams, and frames; `add_recessed_panel` with `cross_brace=True` for single-diagonal braced panel inserts.

### 11. Facet variation
- **Recipe:** Shape organic and weathered surfaces with intentional, directionally aligned plane breaks and uneven facet sizes rather than regular grids or uniform noise.
- **Scale cues:** Rocks use broad primary fracture planes (`0.3–1.2 m` across) clipped asymmetrically; trunks lean gently along a growth vector with flare at the base (`+25–60%` radius) and subtle twists across height stations.
- **Anti-pattern:** Icosphere with random per-vertex jitter (crumpled-paper noise) or identical stacked cones for trees.
- **Helpers:** `add_profiled_shell` (pass pre-bent, twisted, or asymmetrically flared 3D rings), `chamfer_selected_edges` (selective fracture cuts). For straight regular rings before manual deformation, start from `add_radial_profile` and offset ring vertices intentionally.

### 12. Negative space
- **Recipe:** Carve genuine open air through the silhouette — handles, wheel arches, ladder rungs, open frames, and pass-through undercarriages — so the asset reads unmistakably in a pure black silhouette render.
- **Scale cues:** Handheld grips/handles need `>= 0.025–0.045 m` clear gap to read cleanly; structural open bays, trusses, and wheel wells need clear gaps visible from the target camera (recommended default: `51–55°` above, `>= 0.15–0.40 m` on buildings and vehicles).
- **Anti-pattern:** Solid lump silhouettes where a fuel-can handle, chair legs, or truss frame are fused into an opaque block.
- **Helpers:** `add_beam_between` open frames, `add_profile_sweep` loops for handles/bars, `add_framed_opening(backing=False, threshold=False)` paired with separately built surrounding wall segments for true pass-through bays, or `add_profiled_shell` hulls arranged around open voids.

---

## Multi-Technique Combination Patterns

| Asset type | Typical combination |
|---|---|
| Handheld fuel can | `add_profiled_shell` (pre-built tapered, clipped rings) + `add_recessed_panel` (recessed side panels with optional single diagonal `cross_brace`) + `add_profile_sweep` (negative-space handle) + `add_radial_profile` (stepped `(radius, z)` spout/cap) |
| Utility crate | `add_clipped_box` (`clip_edges="vertical"`) + `add_recessed_panel` (framed faces with optional diagonal `cross_brace`) + `add_beam_between` (perimeter battens) + `chamfer_selected_edges` (explicit exposed corners) |
| Small generator | `add_clipped_box` (stepped skid base) + `add_profiled_shell` (clipped engine shroud rings) + `add_radial_profile` (tank & muffler) + `add_beam_between` (open roll-cage negative space & bracing) + ribbing fins |
| Timber shelter / shed | `add_beam_between` (posts, top beams, diagonal bracing) + `add_clipped_box` (foundation plinth & offset wall planes) + `add_framed_opening` (set `backing` and `threshold` explicitly; frame wall around opening) + `add_pitched_roof` (`"gable"` + offset `"shed"` porch with overhang & fascia) |
| Utility vehicle | `add_profiled_shell` (lofted body rings + hood taper) + negative-space wheel wells + `add_radial_profile` (wheels/hubs) + `add_recessed_panel` (doors/hood) + `add_profile_sweep` (bumpers/rails) |
| Stratified rock / cliff | Broad tapered/offset `add_profiled_shell` mass + directional facet-variation cuts via `chamfer_selected_edges` + stepped shelf ledges (no random vertex noise) |
