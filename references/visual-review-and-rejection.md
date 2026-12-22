# Visual Review Protocol, Rejection Criteria & Audit Gates

Automated geometry checks confirm structural hygiene, never artistic quality. Follow the full 3-stage visual critique on real rendered images before accepting any faceted stylized low-poly asset.

> **Configurable defaults:** Camera angle (`51–55°`), thumbnail size (`128 px`), peer lineup count (`≥2` reference assets), dark-value floor (matte charcoal around sRGB `#343630`, ~20% value), corridor clearance (`>= 1.2 m`), and cutaway naming (`Roof` / `Floor_*`) are recommended defaults. Adapt them to your target game camera, lighting rig, and engine conventions.

---

## 1. Mandatory 3-Stage Visual Critique

Stop and inspect renders at each stage. **Do not skip ahead to materials or tiny details while an earlier stage has defects.**

### Stage 1 — Primary Silhouette
- **Goal:** Verify the asset is recognizable purely by outline and proportion before trim, hardware, or color exist.
- **Required views:** Pure black silhouette (front, side, 3/4), orthographic front and side.
- **Inspect:** Dominant mass hierarchy (60/30/10 visual weight), clear negative space (handles, wheel arches, trusses, overhangs), directional asymmetry where functional, real-world proportions matching the Design Card.
- **Stop & revise if:** Outline collapses into stacked rectangles, key functional cutouts close up, or front/side proportions look interchangeable with a generic crate.

### Stage 2 — Structural Assembly
- **Goal:** Confirm every part sits on a believable load-bearing mount and surface planes catch oblique light with crisp planar rhythm.
- **Required views:** Neutral matte clay render (3/4 elevated, orthographic front/side, close-ups of joints/openings/roof eaves), plus target viewing camera (recommended default: `51–55°` angled top-down).
- **Inspect:** Wall/frame/roof layering order, real opening recesses (jambs, lintels, sills), roof overhang & fascia thickness, brackets/collars under cantilevered parts, selective single-segment chamfers preserving broad flat faces, zero unintentional gaps or awkward overlaps.
- **Interior-mode checks (buildings):**
  - Confirm no opaque core hull plugs `window_staged` or `walkable_interior` window/door openings.
  - Visually inspect interior floor slabs, partitions, and silhouette props for flush seating with zero floating parts. (Do **not** rely solely on `craft_audit.py`'s approximate AABB floating check or `--allow-floating`.)
  - Confirm `walkable_interior` door and corridor clearances meet your target clearance (recommended default: `>= 1.2 m`) with true two-sided wall thickness (`0.12–0.22 m`), and verify upper-floor/roof objects (e.g. `Roof` / `Floor_*`) are cleanly separable for cutaway hiding.
- **Stop & revise if:** Parts float or clip awkwardly, openings look flat or plugged by an inner hull, roofs lack edge thickness, interior clearances are cramped, upper floors/roof are fused into lower walls, chamfers round away planar character, or top surfaces read barren from the target viewing angle.

### Stage 3 — Final Materials & Lighting
- **Goal:** Verify value separation, readability, scale, and craftsmanship alongside peer references under target lighting.
- **Required views:** Target viewing camera (recommended default: `51–55°` under overcast or oblique directional light), **`128 px` readability thumbnail**, and **same-scale side-by-side lineup against ≥2 reference same-class assets** (when building a multi-asset kit).
- **Inspect:** Muted 4–8 color family hierarchy, value contrast between recesses and trim, dark-value floor (recommended default: matte charcoal around sRGB `#343630`, ~20% value, avoiding crushed black silhouettes), low restrained emissives, zero color reliance for identity (cross-check against the Stage 1/2 clay/silhouette renders), density and polish parity with peers at identical physical scale.
- **Interior-mode check (`window_staged`):** Confirm staged rooms remain legible from both 3/4 hero and target viewing cameras — glazing alpha must stay low enough to read through, and interior slabs/partitions/props must contrast cleanly against darker outer recesses without flat self-glow.
- **Stop & revise if:** Asset vanishes into clutter at `128 px`, `window_staged` bays turn black or milky-flat under target lighting, materials look noisy/neon/crushed, or the piece looks noticeably simpler or noisier than adjacent reference assets.

---

## 2. Required Render Views Checklist

| View | Primary check |
|---|---|
| Pure black silhouette (front, side, 3/4) | Outer contour, primary mass shape, negative space |
| Neutral matte clay (3/4 + close-ups) | Depth, recesses, joint seating, selective chamfers, plane rhythm |
| Orthographic front & side | Real-world proportions, structural members, roof/hull profiles |
| Target viewing camera (default: `51–55°`) | Top surfaces, eaves, overhangs, practical readability |
| Small-footprint thumbnail (default: `128 px`) | Instant object recognition at small on-screen size |
| Same-scale peer lineup (≥2 reference assets) | Triangle economy, structural craft parity, scale & palette harmony |

Record defects explicitly, modify the builder geometry, save the updated source file, and re-render until every gate passes. Never claim visual acceptance without opening and inspecting the output renders.

---

## 3. Complete 11 Rejection Criteria

Return immediately to modeling if **any** criterion applies:

| # | Criterion | Concrete symptom | Fix |
|---|---|---|---|
| 1 | Stacked-primitive silhouette | Outline reads as unshaped boxes or plain stacked cylinders | Replace body with `add_profiled_shell`, `add_clipped_box` (`clip_edges="vertical"`), or `add_radial_profile`; establish taper, shoulders, and overhangs |
| 2 | Color-dependent identity | Desaturating or switching to flat clay makes the asset unrecognizable | Convert painted shapes (doors, grilles, vents, panels, trims) into real recessed/framed geometry |
| 3 | Unmounted major attachments | Pipes, tanks, lamps, canopies, or tools float against or pierce flat walls | Add `add_beam_between` braces, mounting pads, collars, flanges, or brackets touching both parts cleanly |
| 4 | Painted-only openings | Windows, hatches, or doorways are flat rectangles flush with the wall | Replace with `add_framed_opening` (framed insert with explicit `backing`/`threshold` inside separately built walls) or `add_recessed_panel` with real reveal depth |
| 5 | Featureless roof edge | Roof ends flush at the wall plane as a razor-thin sheet or flat box | Rebuild with `add_pitched_roof` using overhang (`0.12–0.45 m`), visible thickness (`0.06–0.16 m`), and built-in fascia trim |
| 6 | Uniformly scattered detail | Rivets, patches, or debris distributed evenly across every face | Concentrate tertiary detail around high-use zones (entries, joints, mounts) while keeping quiet resting planes |
| 7 | Accidental visual monotony | Repeated identical modules, evenly spaced posts, or mirrored clones create a stiff grid | Introduce functional offsets, secondary extensions, asymmetric trim, or varied spacing where construction allows |
| 8 | Over-chamfered planes | Broad flat facets disappear under wide or multi-segment bevels | Restrict to single-segment chamfers on selected exposed edges sized proportionally to part scale and view distance |
| 9 | Unjustified under-building | Asset is markedly simpler than comparable same-class peers with no design reason | Add missing structural layer (frame, bracing, opening depth, roof trim, base plinth) — do not merely subdivide flat planes |
| 10 | Invisible wasted triangles | Dense micro-details or flat-plane subdivisions disappear at target camera distance and `128 px` | Remove zero-impact geometry and reallocate budget to contour, recesses, and silhouette-changing sub-masses |
| 11 | Fails target-camera read | Asset merges into noise, looks like an abstract blob, or loses key cues from the target angle | Strengthen top-plane contrast, roof/hood slopes, overhang shadows, silhouette breaks, and value separation |

---

## 4. `craft_audit.py` Automated Gates vs Manual Review

`scripts/craft_audit.py` strictly separates **automated hard failures**, **automated calibrated warnings**, and **manual visual rejection criteria**. It **never auto-passes visual review**.

### Category 1 — Automated Hard Failures (implemented)
These trigger a failing `hard_failures` entry in `craft_audit.py`:
- **0 triangles:** The audited geometry contains no triangles after triangulation.
- **Non-finite coordinates:** `NaN`, `+inf`, or `-inf` vertex coordinates.
- **Zero-area / degenerate faces:** Faces with computed loop-triangle area `< 1e-7`.
- **Approximate floating-island check:** Connected-component **AABB proximity heuristic** (reported as `"floating_check_method": "aabb_proximity"`). Components reaching the ground height (minimum Z or explicit `--ground-z`) propagate groundedness across bounding boxes touching within `--contact-tol` (default `0.03 m`). Passing `--allow-floating` disables this check and reports `"floating_islands": null` / `"SKIPPED"` rather than claiming zero floating parts. Known limitations: nested floating objects inside hollow enclosures, rotated beams whose boxes touch without mesh contact, and tiny hovering gaps under `--contact-tol` can pass falsely; always verify seating visually.
- **Missing / undefined material assignments:** Eligible meshes lacking material slots (skipped when `--no-require-materials` is passed).
- **`expected_dims` mismatch:** Bounding-box dimensions deviating beyond tolerance when `--expected-dims X Y Z` is supplied.

### Category 2 — Automated Calibrated Warnings (implemented)
Starting heuristics derived from stylized low-poly planning ranges — they never cause a hard failure on their own:

| Warning | Exact implemented trigger | Applies to |
|---|---|---|
| Under-density | `< 50%` of the class's typical minimum | All 9 classes |
| Over-density | `> 125%` of the class's hero maximum | All 9 classes (expected on rich `window_staged` / `walkable_interior` builds) |
| Low off-axis area | `< 10%` face area tilted `> 10°` from cardinal axes | `mechanical_prop`, `simple_shelter`, `standard_building`, `large_building`, `vehicle` |
| Right-angle dominance | `> 80%` of non-coplanar shared edges in `80–100°` | `mechanical_prop`, `simple_shelter`, `standard_building`, `large_building`, `vehicle` |
| Dominant island | Single connected component `> 80%` of triangles | `standard_building`, `large_building`, `vehicle` |
| High material count | `> 8` materials | All 9 classes |

### Category 3 — Manual Visual Rejection Criteria (NOT automated)
`craft_audit.py` does **not** detect the following — inspect them explicitly during Stages 1–3:
- Coplanar overlapping faces / Z-fighting.
- Inverted or broken face normals.
- Silhouette rectangularity.
- Subpixel micro-detail waste at gameplay camera distance / thumbnail size.
- Missing or skipped visual review stages.
- Unnecessary extra material roles that do not differ in shader behavior (the script only counts total materials).
- All 11 creative rejection criteria in Section 3 (hierarchy, mounting believability, painted-only openings, roof edge craft, visual monotony, color-dependent identity, etc.).

### Example Audit JSON Report (abbreviated illustrative schema)

```json
{
  "asset_class": "standard_building",
  "triangles": 4280,
  "islands": 47,
  "largest_island_tri_share": 0.24,
  "off_axis_area_pct": 31.0,
  "area_calc_method": "loop_triangles",
  "material_count": 2,
  "materials": ["Atlas", "Glass"],
  "has_uv": true,
  "compact_uv_tri_pct": 94.2,
  "floating_check_method": "aabb_proximity",
  "floating_islands": 0,
  "hard_failures": [],
  "warnings": [],
  "visual_reviews": {
    "silhouette_review": "PENDING",
    "assembly_review": "PENDING",
    "gameplay_review": "PENDING"
  },
  "overall_status": "PENDING_VISUAL_REVIEW"
}
```

### Why Visual Reviews Stay `PENDING`
`craft_audit.py` evaluates topology, math, bounds, UV presence/compactness, and approximate distributions — it **cannot** judge silhouette elegance, believable load paths, functional asymmetry, or readability next to peers. Therefore `silhouette_review`, `assembly_review`, and `gameplay_review` always remain `"PENDING"` in automated output until a human or visual-review pass inspects the actual rendered images listed in Section 2.
