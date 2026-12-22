---
name: ai3d-creative-craft
description: Creative form design, silhouette craft, proportional triangle density, core bmesh shape helpers, shared palette-atlas UVs, and 3-stage visual art-direction QA for faceted stylized low-poly props, buildings, machinery, vehicles, and organic assets. Engine-agnostic workflow with optional headless Blender 5.3 helper and audit scripts. Use when planning geometry, fixing boxy or generic assets, calibrating mesh density, or running craft_audit.py reviews.
---

# Creative Low-Poly Craft

Operational design discipline for faceted stylized low-poly 3D assets. Quality comes from **shaped primary masses, fitted structural parts, varied cross-sections, selective chamfers, and disciplined color blocking** — not triangle count alone.

> **Scope:** Engine-agnostic authoring workflow suitable for any glTF, FBX, or OBJ pipeline. The optional Python helpers and audit script under `scripts/` target headless Blender 5.3 (`"$BLENDER_BIN"`). Earlier Blender 4.5 LTS+ and other 5.x releases are untested.

---

## 1. Pre-Modeling Design Card

Write this YAML card **before** writing any builder code. Every major volume must serve a structural, functional, or visual purpose.

```yaml
asset: roadside maintenance shed
asset_class: standard_building
dimensions_m: [6.5, 5.0, 4.2]
primary_form: offset pitched workshop shell
secondary_forms:
  - projecting timber canopy
  - recessed loading doorway
  - raised masonry foundation
signature_feature: asymmetric roof extension
construction: timber frame with sheet cladding
palette:
  - faded olive (cladding)
  - warm timber (frame)
  - weathered slate (roofing)
  - dark iron (hardware)
  - rust accent (trim)
target_triangles: 3500-5500
interior_mode: exterior_only
```

Required fields:
- `asset` — plain object identity and role (no generic `prop_01` labels).
- `asset_class` — one of the 9 audit classes from Section 4 (`small_prop`, `simple_furniture`, `mechanical_prop`, `simple_shelter`, `standard_building`, `large_building`, `vehicle`, `rock`, `tree`).
- `dimensions_m` — real-world `[width, depth, height]` in meters (`1 unit = 1 m`).
- `primary_form` — dominant silhouette mass described as a shaped volume, never "a box".
- `secondary_forms` — 2–4 structural sub-masses that alter the contour, add depth, or show assembly.
- `signature_feature` — the one readable trait that identifies the asset from your target viewing profile (recommended default: `51–55°` angled top-down camera at `128 px` thumbnail size).
- `construction` — how loads travel, what encloses space, what moves, and how parts join.
- `palette` — 4–8 muted color families grouped by material and role.
- `target_triangles` — planning range from Section 4, matched to scale, interior mode, and camera distance.
- `interior_mode` — `exterior_only | window_staged | walkable_interior`; required for building classes (`simple_shelter`, `standard_building`, `large_building`). Omit or set `n/a` for props, vehicles, and organics.

---

## 2. Shape Hierarchy

Balance **visual weight** (not triangle share) across three layers:

| Layer | Visual weight | Role |
|---|---:|---|
| Primary | 60% | Dominant body mass and unmistakable outer contour |
| Secondary | 30% | Supports, overhangs, recesses, wheel arches, major mechanical assemblies |
| Tertiary | 10% | Brackets, fasteners, hinges, trim caps, localized wear accents |

Build and approve Primary and Secondary forms before adding Tertiary detail. Avoid competing equal-sized masses and evenly sprinkled surface clutter.

---

## 3. Form Grammar

Rectangular primitives are valid starting masses, not finished forms. Retain a plain rectangular volume only when real construction calls for one (for example, a straight load-bearing post or masonry lintel). Never apply blanket bevels to every edge, and never add unmotivated random tilts — justify asymmetry through load, access, repair, or wear.

When using `add_clipped_box`, pass `clip_edges="vertical"` (or a targeted selector such as `"top"`, `"bottom"`, `"horizontal"`, or a predicate) instead of defaulting to beveling every edge.

| Technique | Primary use |
|---|---|
| Taper | Base-to-top section changes, supports, hoppers, legs |
| Loft | Continuous shells, vehicle bodies, bottles, tanks, housings |
| Clipped corners | Armored panels, mechanical shrouds, heavy crates, consoles |
| Inset | Doorways, windows, service hatches, stamped metal panels |
| Extruded frame | Door/window casings, screen bezels, protective surrounds |
| Overhang | Roof eaves, rain hoods, overhanging caps, protruding lips |
| Stepped profile | Plinths, collars, flanges, layered bases |
| Offset | Functional lean-tos, asymmetric turrets, side-mounted bays |
| Ribbing | Structural stiffening fins, corrugated reinforcement |
| Bracing | Diagonal struts, gussets, trusses, load-transfer knees |
| Facet variation | Rocks, trunks, erosion cuts, directional wear |
| Negative space | Handles, wheel wells, arches, pass-through frames |

Detailed recipes, meter cues, boxy-stack anti-patterns, and helper pairings live in [`references/form-grammar.md`](references/form-grammar.md).

---

## 4. Proportional Geometry Density

Low-poly means **deliberate silhouette and structural economy**, not the fewest possible triangles. Use these typical stylized low-poly ranges as planning guidance only:

| Asset class (`asset_class`) | Typical triangles | Detailed / hero |
|---|---:|---:|
| Small handheld prop (`small_prop`) | 150–550 | 550–1,000 |
| Simple furniture / storage (`simple_furniture`) | 250–900 | 900–1,600 |
| Mechanical prop (`mechanical_prop`) | 800–1,800 | 1,800–3,000 |
| Simple shelter (`simple_shelter`) | 700–2,000 | 2,000–3,500 |
| Standard building (`standard_building`) | 2,000–5,000 | 5,000–6,500 |
| Large building (`large_building`) | 4,500–7,500 | 7,500–9,500+ |
| Vehicle (`vehicle`) | 5,000–8,000 | 8,000–12,000+ |
| Rock (`rock`) | 100–450 | 450–1,400 |
| Tree (`tree`) | 300–1,500 | 1,500–3,500+ |

- Never subdivide a flat surface merely to hit a target number.
- Never delete a silhouette-defining feature merely to fit inside a range.
- Buildings authored with `window_staged` or `walkable_interior` legitimately push above exterior-only typical ranges.
- No artificial hard ceiling applies to large hero structures when extra triangles demonstrably improve silhouette, depth, or construction readability from the target camera.

---

## 5. Class-Specific Construction

- **Architecture:** Design footprint, roof profile, load-bearing frame, and entrances together. Layer strictly: `load-bearing frame → outer shell → openings → joints/trim → functional hardware → wear/accents`. Give roofs visible thickness, eaves, and fascia; recess openings with jambs, lintels, and sills; seat posts onto foundations and beams. Declare an `interior_mode` for every building (dimensions and naming below are recommended defaults — adapt to your target engine and character scale):
  - `exterior_only` — closed outer shell with deeply recessed (`0.06–0.18 m`) opaque/dark openings, frames, and mullions.
  - `window_staged` — open or low-alpha translucent glazed bays revealing real interior floor slabs, room partitions (`~1.8–2.6 m` visible depth), and chunky low-poly interior silhouette props (beds, desks, counters, shelving) grounded on the slabs.
  - `walkable_interior` — true wall thickness (`0.12–0.22 m`), passable door/corridor clearances (recommended default `>= 1.2 m`), interior floors/stairs, and a separable object/collection naming convention (for example `Roof`, `Floor_01`, `Floor_02`) so your target engine can hide upper floors when entered.
- **Mechanical / Vehicle:** Build the main hull from connected cross-sections (`loft` / `profiled shell`) before accessories. Shape shoulders, slopes, wheel clearances, guards, and service hatches early. Separate structural frames from outer skin, and anchor attachments with hubs, collars, brackets, or mounting pads.
- **Organic:** Follow a clear directional growth or erosion axis. Vary cross-sections, bend axes, facet sizes, and mass distribution coherently — never scatter uniform random vertex noise. Keep rocks built from broad planar faces; group tree foliage into readable primary and secondary clusters.

Starter architectural dimensions, reference distributions, and normal/dihedral stats live in [`references/density-and-construction.md`](references/density-and-construction.md).

---

## 6. Edge Treatment, Shading & Radial Segment Guide

- Keep **flat shading** as the default so planar facet rhythm stays crisp under oblique lighting.
- Apply **single-segment selective chamfers** only on exposed, light-catching edges scaled to part size and viewing distance. Keep structural seams sharp where construction requires crisp breaks.
- Never blanket-bevel an entire mesh or globally smooth low-facet forms. When calling `add_clipped_box`, pass `clip_edges="vertical"` or a targeted edge selector rather than leaving every edge beveled.

| Radial form | Segments |
|---|---:|
| Thin linkage / pipe | 5–8 |
| Handle / small cylinder | 6–10 |
| Barrel / tank | 8–12 |
| Large wheel / main cylinder | 10–16 |
| Organic trunk | 5–9 |

Orient low-segment profiles deliberately (flat face vs ridge toward the primary camera) so facets read cleanly.

---

## 7. Palette & Color Blocking

- **Shared Palette Atlas Texture (recommended default workflow):** Use one shared PBR material sampling a compact color-swatch/gradient PNG, with face UVs mapped to target swatch cells via `assign_palette_uv()` and materials built via `create_palette_atlas_material()`. This locks cross-asset color cohesion and keeps draw calls low.
- Start with **4–8 main color families** with clear value contrast across base body, projecting trim highlight, and dark recess tones — one dominant material family, supporting structural tones, and restrained functional accents.
- **Dark-value floor (recommended default):** Keep charcoal steel, rubber, tires, and scorched crevices at or above a matte charcoal value around **sRGB `#343630`** (~20% HSV value / ~3.6% relative luminance) so dark shapes do not crush to unreadable black under neutral or gameplay lighting. Treat this as a configurable palette floor matched to your lighting setup.
- Keep surfaces muted and matte with controlled highlights, grouped by construction and function. Paint **never** substitutes for missing geometry — two differently colored flat boxes are still two flat boxes.
- **Extra material slots:** Add materials only when shader behavior genuinely differs (translucent glass/alpha, emissive lights, or distinct metallic/roughness response — keeping most assets at **1–2 materials**). Named flat materials remain valid for rapid prototyping or engine-side per-surface material swaps.

Atlas sizing, filtering, portability, and swatch-UV inset rules live in [`references/density-and-construction.md`](references/density-and-construction.md#6-uv--palette-compactness).

---

## 8. Companion Scripts

Optional headless Blender scripts live in `$SKILL_ROOT/scripts/` (set `BLENDER_BIN` to your Blender executable, e.g. `blender`, and `SKILL_ROOT` to the installed skill directory):

```bash
# Run a builder that imports core helpers from scripts/craft_shapes.py
"$BLENDER_BIN" -b --factory-startup --python-exit-code 1 \
  --python path/to/build_asset.py

# Run the built-in self-test (mutually exclusive with --input)
"$BLENDER_BIN" -b --factory-startup --python-exit-code 1 \
  --python "$SKILL_ROOT/scripts/craft_audit.py" -- \
  --self-test

# Audit an exported GLB/glTF or .blend file and write a clean JSON report
"$BLENDER_BIN" -b --factory-startup --python-exit-code 1 \
  --python "$SKILL_ROOT/scripts/craft_audit.py" -- \
  --input path/to/asset.glb \
  --asset-class standard_building \
  --expected-dims 6.5 5.0 4.2 \
  --contact-tol 0.03 \
  --ground-z 0.0 \
  --uv-layer UVMap \
  --evaluated \
  --json \
  --json-out path/to/report.json
```

Useful optional flags (see `craft_audit.py --help` for the exact active flag list):
- `--json` — suppresses the script's human-readable summary prefix on stdout.
- `--json-out PATH` — writes pure JSON directly to a file (preferred for automation, because host importers can print to stdout).
- `--allow-floating` — disables floating-island hard failures (reports floating check as skipped instead of claiming zero floating parts).
- `--ground-z FLOAT` — sets an explicit ground height for the approximate floating-island check.
- `--uv-layer NAME` — inspects a specific UV map name consistently with palette authoring.
- `--evaluated` — reads evaluated modifier geometry when auditing `.blend` scenes.
- `--no-require-materials` — allows untextured clay/silhouette WIP audits without material hard-fails.
- `--self-test` and `--input` are **mutually exclusive** modes.

Core shape helpers in `scripts/craft_shapes.py`:
`MeshBuilder`, `add_profiled_shell`, `add_clipped_box`, `add_recessed_panel`, `add_framed_opening`, `add_pitched_roof`, `add_beam_between`, `add_profile_sweep`, `chamfer_selected_edges`, `add_radial_profile`.

Palette-atlas helpers in `scripts/craft_shapes.py`:
`assign_palette_uv`, `create_palette_atlas_material`.

These helpers compose repeatable geometry and shared-atlas swatch mapping without generating whole finished assets in one call — keep creative decisions explicit in the builder script. `scripts/craft_audit.py` checks technical validity, reports informational `has_uv` and `compact_uv_tri_pct` metrics (never hard-FAIL on UV metrics), and **always leaves `silhouette_review`, `assembly_review`, and `gameplay_review` as `PENDING`** until actual renders are visually inspected.

---

## 9. Mandatory 3-Stage Visual Critique & Rejection Criteria

Inspect real rendered images at three gates — never declare visual acceptance from metrics or code alone:

1. **Primary silhouette** — pure black silhouette (front, side, 3/4) plus orthographic front and side.
2. **Structural assembly** — neutral matte clay (3/4 elevated, orthographic front/side, close-ups of joints/openings/roof edges) plus target viewing angle (recommended default: `51–55°`).
3. **Final materials & lighting** — target viewing camera (recommended default: `51–55°` under overcast/oblique directional light), `128 px` readability thumbnail, and same-scale lineup against ≥2 reference same-class assets (configurable peer set).

Return to modeling whenever **any** of the 11 rejection criteria triggers:

1. Primary silhouette reads as stacked primitives.
2. Removing color destroys the asset's identity.
3. Major attachments lack believable mounting geometry.
4. Openings appear only as painted rectangles where depth is expected.
5. Roofs lack readable edge thickness, overhang, or construction.
6. Details are uniformly scattered without hierarchy.
7. Repeated parts create accidental visual monotony.
8. Chamfers consume the broad planar surfaces.
9. Geometry is materially simpler than comparable assets without a justified design reason.
10. Extra triangles do not improve the visible result.
11. The asset fails to read cleanly from the target viewing camera (recommended default: `51–55°`).

Full stage checklists, view requirements, symptom/fix pairs, and the separation between `craft_audit.py` hard failures, calibrated warnings, and manual rejection criteria live in [`references/visual-review-and-rejection.md`](references/visual-review-and-rejection.md).
