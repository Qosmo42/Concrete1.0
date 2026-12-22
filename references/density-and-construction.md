# Proportional Density, Construction & Surface DNA

Practical general planning ranges for faceted stylized low-poly asset production spanning small items, props, vehicles, buildings, rocks, and trees. Use these targets to calibrate planning budgets and catch overly boxy or under-built drafts — never as blind quotas.

---

## 1. Planning Density Table

Recommended triangle ranges for production planning (avoiding extreme outliers):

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

Planning rules:
- Adjust density for physical scale, visible surface complexity, repeated structural modules, camera distance, and gameplay importance.
- Exceed a typical range whenever extra geometry demonstrably improves silhouette, shadow-catching depth, or structural readability — **interior-mode builds (`window_staged`, `walkable_interior`) legitimately exceed exterior-only typical minimums and hero caps.**
- Never subdivide a planar face just to hit a number, and never strip a defining silhouette feature just to stay under a nominal figure.
- Very large hero structures have no artificial hard ceiling when every face contributes from the target viewing camera.

---

## 2. Part Layering & Surface Balance Targets

Rather than chasing exact vertex or island counts, use largest-island share as a quick diagnostic for whether an asset is properly layered into structural parts. Connected pieces are evaluated by shared edges:

| Category | Typical largest-island tri share | General part-layering feel |
|---|---:|---|
| Small item / prop | ~55–80% | Single main body plus a few distinct caps, handles, or collars |
| Medium prop | ~45–70% | Core chassis or carcass with grouped fixtures, lids, or supports |
| Vehicle | ~10–25% | Hull, chassis, wheels, arches, mounts, and cab broken into separate sub-assemblies |
| Standard building | ~15–30% | Distinct frame members, roof planes, openings, trims, and attachments |
| Large building | ~10–25% | Multi-part structural bays, layered roofs, stairs, frames, and surface fixtures |
| Rock | ~90–100% | Typically one cohesive fractured mass |
| Tree | ~30–55% | Flared trunk and limbs paired with distinct canopy clusters |

**Key takeaway:** Complex buildings and vehicles break geometry into many distinct structural pieces rather than dumping most triangles into one giant box with a few glued cubes. Conversely, a single-island wooden crate can still look crisp at ~550 tris if shaped with true recesses, bevels, and battens — **island count is a diagnostic cue, never a score to game.**

*Note on hero outliers:* Large multi-part hero structures and multi-card foliage trees can exceed routine class ranges when every extra face improves silhouette or readability from the target camera.

> **Methodology note:** `craft_audit.py` uses fast internal heuristics (4-decimal welding, shared-vertex connectivity, face smooth flags for flatness, `<= 0.02` UV span for `compact_uv_tri_pct`, and loop triangles for surface areas reported via `"area_calc_method": "loop_triangles"`). Treat `craft_audit.py` metrics as internal hygiene checks rather than strict pass/fail equivalents of the planning ranges above.

---

## 3. Edge, Normal & Dihedral Character

General target bands for crisp faceted stylized low-poly surfaces:

| Metric | Target range | Notes |
|---|---:|---|
| Flat faces¹ | ~70–95% | Rocks near 100%; foliage cards may read slightly softer |
| Hard normals across creases² | ~85–95% | Split normals keep bevels and structural breaks crisp |
| Off-axis face area³ | ~30–55% (props, buildings, vehicles) | ~80–95% on rocks and trees |
| Selective single-segment chamfers⁴ | ~3–6% area | Exposed light-catching edges; ~0–1% on organic assets |

1. Triangles whose vertex normals stay closely aligned with the geometric face normal.
2. Shared edges with a clear geometric bend (`> 5°`) that keep a split/hard normal break.
3. Area share of faces tilted `> 10°` away from world cardinal axes (`X`, `Y`, `Z`).
4. Narrow quad strips flanked by parallel long edges turning moderate angles on both sides.

**General dihedral angle balance (shared edges):**

| Dihedral angle band | Target share |
|---|---:|
| `0–5°` (coplanar / gentle) | ~35–45% |
| `5–80°` (sloped / chamfered transitions) | ~35–45% |
| `80–100°` (crisp right angles) | ~10–15% |
| `100–180°` (sharp acute folds) | < 5% |

**Design reading:**
- Leaving every structural edge at `90°` makes forms look boxy and stiff (`80–100°` is typically only **~10–15%** of shared edges).
- Smoothing or rounding every edge equally breaks the crisp faceted character (**~70–95%** flat faces, **~85–95%** hard normals across creases).
- Aim for **dominant crisp planes**, roughly **30–55% off-axis face area** on props/buildings/vehicles (**80–95%** on rocks and trees), and **selective single-segment chamfers (~3–6% area)** on exposed light-catching edges (**~0–1%** on organic assets).

### Radial Segment Guide

| Form | Recommended segments |
|---|---:|
| Thin linkage / pipe | 5–8 |
| Handle / small cylinder | 6–10 |
| Barrel / tank | 8–12 |
| Large wheel / main cylinder | 10–16 |
| Organic trunk | 5–9 |

Phase low-segment cylinders deliberately (flat face vs ridge toward the main viewing angle) so light breaks stay clean.

---

## 4. Starter Architectural & Prop Proportions

Representative meter-scale cues for stylized low-poly construction:
- **Small shed / utility booth:** offset pitched roof overhang extending past the wall footprint; distinct corner load-bearing posts (`~0.14–0.25 m`) supporting upper tie beams (`~0.15–0.25 m`).
- **Framed timber cabin:** wall thickness around `0.10–0.20 m`; recessed doorways containing a thinner inset door leaf; projecting window casings creating clear shadow reveals; stepped or multi-plane roof sections breaking the silhouette.
- **Revolved bottle silhouette:** build from one continuous `(radius, z)` revolved profile rather than stacked cylinders — wide cylindrical body tapering through a sloped shoulder into a narrow neck and a slightly flared lip.

### Architectural Starter Dimensions

| Element | Starter dimension | Basis |
|---|---|---|
| Wall thickness | `0.10–0.20 m` | Typical reference + class scaling |
| Main timber posts | `0.14–0.25 m` | Typical reference |
| Top beams | `0.15–0.25 m` | Typical reference |
| Door / window trim width | `0.06–0.15 m` | Starter cue |
| Opening recess depth | `0.06–0.18 m` | Starter cue / surround depth |
| Eaves / overhang | `0.12–0.45 m` | Starter cue |
| Roof fascia / edge thickness | `0.06–0.16 m` | Starter cue |

Use real-world meter scale (`1 unit = 1 m`). Keep structural members distinct from outer skins so posts, beams, fascia, and trims catch directional shadow lines cleanly.

---

## 5. Class-Specific Layering Order

### Architecture
Build strictly from structure outward:
1. **Load-bearing frame** — foundations/plinths, corner posts, intermediate studs, top plates, ridge beams, knee braces.
2. **Outer shell** — wall panels/cladding offset slightly relative to frame depth, pitched/stepped roof slabs with visible thickness and eaves.
3. **Openings** — real recessed doorways, windows, and vents with jambs, lintels, sills, and recessed inner panels/frames.
4. **Joints & trim** — roof fascia, ridge caps, corner battens, skirt boards, porch railings.
5. **Functional hardware** — hinges, handles, gutters, chimneys, awnings, electrical boxes, lamps.
6. **Wear & accents** — localized patch boards, crates, signage, weathering accents grouped purposefully near entries or damage zones.

#### Building Interior Modes (`interior_mode`)

Every building class (`simple_shelter`, `standard_building`, `large_building`) declares one of three interior contracts before modeling. Match geometry strictly to what the viewer can actually see or enter:

| Mode | When to use | Wall & opening setup | Visible interior depth | Engine hierarchy (example) | Extra triangle guidance |
|---|---|---|---|---|---|
| `exterior_only` | Closed background, utility, or sealed structures never entered or peeked into | Closed outer shell; deeply recessed (`0.06–0.18 m`) opaque/dark openings with real frames, jambs, lintels, sills, and mullions | Recess only (`0.06–0.18 m`); no core rooms | Single merged shell or standard exterior grouping | Base class range (0 interior overhead) |
| `window_staged` | Unenterable buildings with visible windows/open bays seen from exterior and target viewing angles (default: `51–55°`) | Open or low-alpha translucent glazed bays; never seal openings with an opaque core hull | `~1.8–2.6 m` behind visible glazing/bays; floor slabs, partitions, and grounded silhouette props (beds, desks, counters, shelving) | Exterior shell + interior staging grouped cleanly (no cutaway contract required) | Add roughly `+15–40%` over exterior-only range depending on bay count and staged props |
| `walkable_interior` | Enterable structures, shelters, multi-room depots, and multi-story interiors | True two-sided wall thickness (`0.12–0.22 m`); full door/window reveals and passable doorways | Full accessible room depth across interior floors, corridors, and stairs | Separable naming convention (e.g. `Roof`, `Floor_01`, `Floor_02`) as distinct objects/collections for cutaway hiding | Scale as needed for walls, floors, stairs, and functional props (often `+50–150%+` on multi-room/multi-story builds; may trigger expected over-density audit warnings against exterior ranges) |

Clearance and structural defaults (adapt to your target engine and character capsule):
- **Structural walls (`walkable_interior`):** `0.12–0.22 m` true thickness with separate interior and exterior faces; avoid single-sided planes that vanish from inside.
- **Passable clearances (`walkable_interior`):** recommended default `>= 1.2 m` clear doorway and corridor width so characters navigate and camera sightlines stay unobstructed.
- **Staged room depth (`window_staged`):** model `~1.8–2.6 m` of interior depth behind open/glazed bays with solid floor slabs, partial/full back partitions to prevent light leaks, and chunky low-poly silhouette props seated flush on the slab.
- **Separable cutaway hierarchy (`walkable_interior`):** name roof and floor levels cleanly (for example `Roof`, `Floor_01`, `Floor_02`) as separate objects or collections without merging ceiling/roof geometry into ground-floor walls, so any engine can hide upper layers on entry.
- **Proportional budget discipline:** `craft_audit.py`'s class density warnings do not automatically adjust for `interior_mode`. Expect detailed `window_staged` and `walkable_interior` buildings to exceed exterior-only typical minimums and hero caps — never strip exterior silhouettes or room-defining forms to silence a density warning, and never furnish sealed occluded rooms nobody can see.

### Mechanical & Vehicles
1. **Chassis & frame** — axles, skids, roll cage, undercarriage rails, wheel-clearance envelope.
2. **Main body shell** — continuous lofted/clipped hull establishing hood slope, beltline, shoulder, and rear drop before accessories.
3. **Functional cavities** — wheel wells, intake recesses, radiator grilles, service hatches, recessed cab glazing.
4. **Connections & mounts** — hubs, collars, gussets, suspension arms, mounting brackets connecting every external piece to the frame.
5. **Hardware & details** — exhaust stacks, mirrors, tow hooks, gauges, hoses, protective cages reserved for focal areas.

### Organic (Rocks & Trees)
1. **Directional vector** — establish a clear geological bedding/erosion plane (rocks) or wind-lean/growth axis (trees).
2. **Primary massing** — broad planar fracture faces for rocks; flared base trunk and forked main limbs with stepped taper for trees.
3. **Secondary clustering** — stepped rock shelves/ledges; distinct primary and secondary canopy clusters with deliberate negative space between groups.
4. **Surface refinement** — selective edge breaks and directional facet-size variation. Avoid uniform random vertex jitter and avoid identical stacked cone primitives.

---

## 6. UV & Palette Compactness

General material and UV habits for cohesive low-poly kits:
- Most props and structures use **1–2 materials** wired to a **connected base-color palette atlas** rather than separate flat shaders per color.
- Keep face UVs **compact inside swatch cells** so color blocking stays crisp and draw calls remain low.
- Larger buildings may reserve **broader UV regions** for trim, signage, or broad surface variation where plain swatches would feel flat.

### Shared Palette Atlas Authoring Guidelines

Default to a **Shared Palette Atlas Texture** (one shared PBR material sampling one compact swatch/gradient PNG) across every asset in an environment kit or project palette:

- **Grid swatch layout:** Author `8×8` or `16×16` cells at **`16 px` per swatch** (`128×128` or `256×256` PNG shared across a kit). Treat row `0` as the **top** of the PNG when indexing swatches.
- **Texture filtering:** Use **`Closest`** for crisp flat color swatches, or **`Linear`** for subtle vertical gradient strips.
- **UV swatch mapping:** Collapse or pack face UVs inside inset swatch centers (`±0.2` cell margin or a collapsed center point) to **reduce** mipmap and filtering bleed between neighboring colors — especially when paired with `Closest` filtering. Note that very coarse mip levels can still blend adjacent swatches at far distances unless your engine disables mipmaps or applies gutter padding.
- **Portability & custom UV layers:** When generating an atlas image, write it to `save_path` and call `img.pack()` when self-contained `.blend` files are desired (loaded external images remain external references unless packed). If authoring on a non-default UV layer name, pass that exact `uv_layer_name` to `assign_palette_uv()`, wire it explicitly into the material via `ShaderNodeUVMap`, and pass `--uv-layer NAME` to `craft_audit.py` so authoring, shading, and auditing all read the same UV map.
- **Value-stepped swatches:** Reserve grouped cells for value steps — **base**, **highlight trim**, and **dark recess** — instead of creating separate materials for every hue or tone variation.
- **Separate material slots:** Keep most assets at **1–2 materials**. Add extra slots solely for genuine shader differences (translucent glass/alpha, emissive lights, or distinct metallic/roughness contrast). Named flat materials remain valid for rapid prototyping or engine-side per-surface material swaps.

Practical palette rules:
- Use **4–8 main color families** per asset (dominant body, secondary structure, trim/hardware, restrained functional accent).
- **Dark-value floor (recommended default):** Keep dark iron, rubber, tires, and recessed cavities at or above a matte charcoal value around **sRGB `#343630`** (~20% HSV value / ~3.6% relative luminance) so edges stay legible under overcast or oblique directional light. Adapt the floor to your target lighting rig.
- Color separates parts that **already have real geometry**; it never compensates for missing frames, bevels, or recesses.
