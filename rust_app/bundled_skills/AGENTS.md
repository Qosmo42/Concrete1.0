# 3D Asset Production Rules (Blender -> 3ds Max Corona Legacy v2)

<!-- Managed by Blend2Corona v2 portable skills bundle -->

When creating or modifying 3D models in this folder for export via `blend2corona_v2.exe`, ALWAYS load and follow these 3 local skills (located in `.opencode/skills/` and `.agents/skills/`):

1. **`blend-corona-asset-pack`** — Plan materials first, generate/prepare seamless PBR maps in `textures/<slug>/` (using `scripts/pbr_map_gen.py`), write the standardized `asset_materials.json` passport, verify clean UVs on every textured mesh, and run `scripts/validate_asset_pack.py` before finishing.
2. **`professional-subd-topology`** — Build clean, lightweight, 100% quad SubD base cages (`0` triangles, `0` N-gons, `0` non-manifold edges, Grid Fill on caps, no pole pinching on highlights) with non-destructive `Subsurf` modifiers (level 1–2). Do NOT bake `Subsurf` or triangulate — `blend2corona_v2.exe` transfers the exact quad Editable Poly base cage and adds native `TurboSmooth` in 3ds Max.
3. **`procedural-product-modeling`** — Follow reference proportions, distinguish measured dimensions from visual assumptions, keep geometry parameterized, and visually inspect multi-angle preview + wireframe renders before handoff.
