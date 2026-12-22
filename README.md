# ai3d-creative-craft

A reusable, engine-agnostic creative workflow for designing, constructing, and reviewing stylized low-poly 3D assets with AI coding agents.

---

## Showcase

Both renders below were constructed from scratch using the design-card workflow, form-grammar techniques, core geometry helpers, shared palette atlas, and 3-stage visual critique documented in this repository.

| Timber Shack | Field Generator |
| :---: | :---: |
| ![Timber shack showcase — silhouette, clay, shaded 3/4, and 53-degree gameplay view](showcase/timber-shack.png) | ![Field generator showcase — silhouette, clay, shaded 3/4, and 53-degree gameplay view](showcase/field-generator.png) |
| *Silhouette rhythm, timber framing, porch bracing, offset roof overhang, and chimney massing.* | *Mechanical assembly — open roll-cage negative space, lofted shroud, wheel mounts, and recessed control face.* |

---

## What's Included

- **Pre-modeling design card** — structured YAML specification (`asset_class`, `dimensions_m`, `primary_form`, `secondary_forms`, `signature_feature`, `construction`, `palette`, `target_triangles`, `interior_mode`).
- **12 form-grammar techniques** — taper, loft, clipped corners, inset, extruded frame, overhang, stepped profile, offset, ribbing, bracing, facet variation, and negative space with meter-scale cues and anti-patterns ([`references/form-grammar.md`](references/form-grammar.md)).
- **Building `interior_mode` contracts** — `exterior_only`, `window_staged`, and `walkable_interior` depth, wall-thickness, clearance, and cutaway-hierarchy guidance.
- **9 proportional density classes** — typical and hero triangle ranges plus stylized low-poly reference distributions for normal, dihedral, island, and UV structure ([`references/density-and-construction.md`](references/density-and-construction.md)).
- **Shared palette atlas workflow** — compact swatch/gradient PNG guidance, value-stepped color blocking, configurable dark-value floor, and UV-layer portability.
- **9 core geometry helpers + 2 palette helpers + `MeshBuilder`** (`scripts/craft_shapes.py`) — composable headless `bmesh` helpers that keep creative decisions explicit in your builder scripts.
- **Automated geometry audit** (`scripts/craft_audit.py`) — separates hard technical failures, calibrated planning warnings, and manual visual checks, writing structured JSON reports while keeping all three visual reviews `PENDING`.
- **3-stage visual critique & 11 rejection criteria** — silhouette, structural assembly (matte clay), and final materials/lighting with target viewing angle and thumbnail checks ([`references/visual-review-and-rejection.md`](references/visual-review-and-rejection.md)).

---

## Multi-Agent Installation

Install this single canonical skill directory into your AI coding client's skill discovery path (do not fork separate copies of `SKILL.md`):

| Client | Project installation destination |
|---|---|
| [Claude Code](https://code.claude.com/docs/en/skills) | `.claude/skills/ai3d-creative-craft/` |
| [Antigravity](https://antigravity.google/docs/skills/) | `.agents/skills/ai3d-creative-craft/` |
| [Cursor](https://cursor.com/docs/skills) | `.cursor/skills/ai3d-creative-craft/` |
| [Codex](https://developers.openai.com/codex/skills/) | `.agents/skills/ai3d-creative-craft/` |
| [OpenCode](https://opencode.ai/docs/skills/) | `.opencode/skills/ai3d-creative-craft/` |

Example clone:

```bash
git clone https://github.com/<your-org>/ai3d-creative-craft.git .agents/skills/ai3d-creative-craft
```

---

## Prerequisites

- **Creative guidance (`SKILL.md`, `references/`):** zero dependencies; works with any 3D authoring tool and any game engine (glTF, FBX, OBJ).
- **Optional Python scripts (`scripts/craft_shapes.py`, `scripts/craft_audit.py`):** headless Blender runtime.
  - **Tested runtime:** Blender **5.3**
  - **Untested:** Blender 4.5 LTS+ and other 5.x releases (runtime compatibility matrix not yet verified).

Set portable environment variables so commands stay OS-independent:

```bash
export BLENDER_BIN="blender"                               # path or binary name
export SKILL_ROOT=".agents/skills/ai3d-creative-craft"     # installed location
```

---

## 5-Minute Quick Start

```bash
# 1. Build the supply crate and its palette atlas in out/
"$BLENDER_BIN" -b --factory-startup --python-exit-code 1 \
  --python "$SKILL_ROOT/examples/minimal_builder.py" -- --out out/supply_crate.glb

# 2. Run the audit script self-test (mutually exclusive with --input)
"$BLENDER_BIN" -b --factory-startup --python-exit-code 1 \
  --python "$SKILL_ROOT/scripts/craft_audit.py" -- \
  --self-test

# 3. Audit an exported asset and write a clean JSON report
"$BLENDER_BIN" -b --factory-startup --python-exit-code 1 \
  --python "$SKILL_ROOT/scripts/craft_audit.py" -- \
  --input out/supply_crate.glb \
  --asset-class small_prop \
  --expected-dims 0.90 0.65 0.60 \
  --contact-tol 0.03 \
  --ground-z 0.0 \
  --uv-layer UVMap \
  --evaluated \
  --json \
  --json-out out/supply_crate.json
```

Useful audit flags: `--json`, `--json-out PATH`, `--allow-floating`, `--ground-z FLOAT`, `--contact-tol FLOAT`, `--expected-dims X Y Z`, `--uv-layer NAME`, `--evaluated`, `--no-require-materials`. `--self-test` and `--input` are mutually exclusive.

---

## Helper API & Reference Docs

- [`SKILL.md`](SKILL.md) — complete workflow, design card template, shape hierarchy, density ranges, palette rules, CLI guide, and 11 rejection criteria.
- [`references/form-grammar.md`](references/form-grammar.md) — `MeshBuilder`, all 9 core geometry helpers (`add_profiled_shell`, `add_clipped_box`, `add_recessed_panel`, `add_framed_opening`, `add_pitched_roof`, `add_beam_between`, `add_profile_sweep`, `chamfer_selected_edges`, `add_radial_profile`), and 12 form-grammar recipes.
- [`references/density-and-construction.md`](references/density-and-construction.md) — planning benchmarks, dihedral/normal DNA, architectural starter dimensions, `interior_mode` rules, and shared palette-atlas UV guidelines (`assign_palette_uv`, `create_palette_atlas_material`).
- [`references/visual-review-and-rejection.md`](references/visual-review-and-rejection.md) — 3-stage render review checklists, exact automated hard-failure and warning triggers, manual-only checks, and abbreviated JSON output schema.

---

## Limitations & Manual QA Disclosure

- **Automated checks are hygiene only:** `craft_audit.py` **always** leaves `silhouette_review`, `assembly_review`, and `gameplay_review` as `"PENDING"`. Final acceptance requires visually inspecting real rendered images.
- **Approximate floating detection:** floating-island checks use an AABB proximity heuristic (`"floating_check_method": "aabb_proximity"`). Nested floating parts, bounding-box contacts without mesh contact, and gaps smaller than `--contact-tol` can pass falsely. `--allow-floating` marks the check as skipped rather than asserting zero floating islands.
- **Manual-only defects:** coplanar Z-fighting, inverted/broken normals, silhouette rectangularity, subpixel micro-detail waste, and redundant material roles are not automatically detected and must be inspected during Stages 1–3.
- **Runtime coverage:** scripts are currently verified on Blender 5.3; Blender 4.5 LTS+ and other 5.x releases remain untested. Multi-client skill discovery paths follow each client's published documentation.
- **`.blend` vs exported glTF:** auditing an exported `.glb`/`.gltf` is recommended for final delivery checks; pass `--evaluated` when inspecting `.blend` scenes with unapplied modifiers.

---

## License

- **Skill, documentation, and scripts:** [MIT License](LICENSE) — Copyright (c) 2026 Vefa Caglar.
- **Showcase renders (`showcase/*.png`):** Copyright (c) 2026 Vefa Caglar. Provided for documentation and visual reference within this repository; contact the copyright holder before redistributing them separately or incorporating them into third-party asset packs.
