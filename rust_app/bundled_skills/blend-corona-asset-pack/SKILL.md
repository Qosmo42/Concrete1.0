---
name: blend-corona-asset-pack
description: Standard for building photo-referenced 3D models in Blender prepared for unambiguous automatic conversion to 3ds Max CoronaLegacyMtl (v2 bridge). Use when creating or preparing any Blender model (.blend) with mixed materials (wood, fabric, foliage/leaves, leather, lacquered carpaint/metal, ceramic, rubber, glass, metal) so it ships with a standardized asset_materials.json passport, textures/ PBR maps, and verified UV maps.
---

# Blend -> Corona Asset Pack Standard

Use this workflow whenever building a Blender `.blend` model from a reference image or description that will be exported to 3ds Max + Corona (`CoronaLegacyMtl` / `CoronaLayeredMtl`) via `blend2corona_v2`.

The goal is **zero ambiguity**: never rely on fragile Cycles-only procedural noodle graphs for organic or textured materials (fabric, wood, leaves, leather, soil, ceramic, rubber). Every asset ships with an explicit `asset_materials.json` passport and real PBR maps in `textures/`.

## Required Output Folder Layout

```text
<AssetFolder>/
├── <AssetName>.blend           # Clean geometry, real-world meters, valid UVs on all textured meshes
├── asset_materials.json        # Authoritative material passport (schema v1)
└── textures/                   # Only for mode="textured" materials
    └── <material_slug>/
        ├── basecolor.png       # sRGB
        ├── roughness.png       # Linear / Non-Color
        ├── normal.png          # Linear, tangent-space OpenGL (+Y)
        ├── bump.png            # Optional, Linear height
        ├── opacity.png         # Optional (required for FOLIAGE cutout)
        ├── translucency.png    # Optional (recommended for FOLIAGE / thin FABRIC)
        └── metallic.png        # Optional (Linear mask)
```

## Workflow

### Step 1: Analyze Reference & Plan Material Table FIRST
Before creating meshes, list every distinct material visible in the reference and classify each into ONE of the 12 standard classes:
- **Parametric (`mode: "parametric"`)** — no textures needed:
  - `METAL` (chrome, brass, bronze, aluminum, steel)
  - `SEMI_METAL` (patinated/oxidized metal)
  - `GLASS` (clear/tinted glass, crystal, bulb glass)
  - `CARPAINT_COAT` (lacquered bike fender, automotive paint, glossy enamel over metal/paint — becomes 2-layer `CoronaLayeredMtl` with Fresnel clearcoat!)
  - `EMISSIVE` (LED filaments, lamps, screens)
  - `DIELECTRIC` (solid matte/satin plastic, painted metal without coat)
- **Textured (`mode: "textured"`)** — real PBR maps in `textures/<slug>/` + valid UV map required:
  - `FABRIC` (upholstery, bouclé, linen, velvet, lampshade cloth — adds grazing `Falloff` sheen in Corona!)
  - `WOOD` (oak, walnut, bark, lacquered wood — set `clearcoat > 0` if varnished)
  - `FOLIAGE` (plant leaves, petals — uses `opacity.png` cutout + `translucency.png` backlit glow + `normal.png` veins + `thin: true`)
  - `LEATHER` (saddle, sofa leather)
  - `RUBBER_MATTE` (bike tires, grips, matte seals)
  - `CERAMIC_STONE` (terracotta pot, glazed ceramic, soil, marble, concrete)

### Step 2: Generate / Prepare PBR Maps in `textures/<slug>/`
- For unique/organic textures (specific leaf species, patterned fabric, wood grain, bark, upholstery), generate a clean flat front-lit albedo image (e.g., via image generation or reference crop), then convert it into a full PBR set using `scripts/pbr_map_gen.py` (relative to this skill's base directory — works with system Python OR Blender's bundled Python `blender -b --python scripts/pbr_map_gen.py -- ...`, even if Pillow is not installed):
  ```powershell
  python <skill_dir>\scripts\pbr_map_gen.py from-albedo `
    --input path\to\raw_albedo.png `
    --out-dir <AssetFolder>\textures\<slug> `
    --class FABRIC --seamless
  ```
- For rapid offline/procedural PBR sets (`wood`, `fabric`, `leather`, `soil`, `terracotta`, `rubber`, `leaf`), use the `synth` mode of `scripts/pbr_map_gen.py`:
  ```powershell
  python <skill_dir>\scripts\pbr_map_gen.py synth `
    --preset wood --out-dir <AssetFolder>\textures\wood_oak --size 1024
  ```
- Never leave complex unbaked Cycles procedural chains (`Wave` + `Voronoi` + `Noise` + `ColorRamp`) on textured materials — bake or generate real PNGs in `textures/<slug>/`!

### Step 3: Build Geometry, Clean UVs & Matching Blender Materials
- Model in real-world **meters** (1 BU = 1 m), Z-up, front facing `-Y`, resting cleanly at `Z = 0` (or ceiling-anchored for pendants).
- Build clean all-quad SubD base cages with non-destructive `Subsurf` modifiers (do not bake Subsurf or triangulate — `blend2corona_v2` preserves the clean quad Editable Poly base cage and adds native `TurboSmooth` in 3ds Max).
- Keep any temporary studio lights/cameras/backdrop in a top-level collection named `STUDIO` (so `AUTO` export skips them cleanly). Keep internal product lights (e.g. lamp bulbs) inside the model collection.
- **UV rule (mandatory)**: Every mesh assigned a `mode: "textured"` material MUST have at least one valid UV map with non-zero area and consistent orientation (wood grain running along leg length, fabric weave aligned, foliage leaves mapped `0..1` per leaf card).
- Connect the exact PNG files from `textures/<slug>/` to `Principled BSDF` in Blender (`sRGB` for `basecolor`/`translucency`, `Non-Color` for `roughness`/`normal`/`bump`/`opacity`/`metallic`) so Blender viewport/Cycles matches 3ds Max Corona.
- Ensure material names in Blender match the keys in `asset_materials.json` **exactly** (case-sensitive).

### Step 4: Write `asset_materials.json` & Validate
Write `asset_materials.json` next to `<AssetName>.blend` following the exact schema in `references/AI_ASSET_SPEC.md`, then run the validator before handing off:
```powershell
blender -b "<AssetFolder>\<AssetName>.blend" --python "<skill_dir>\scripts\validate_asset_pack.py"
```
Fix any reported error (missing texture, missing UV, mismatched material name, invalid class) before converting with `blend2corona_v2.exe`.

## Sharing the Standard with Other AIs
When creating a Blender model using another AI assistant (even a web chat without skill support), attach or paste `references/AI_ASSET_SPEC.md` alongside your reference image.
