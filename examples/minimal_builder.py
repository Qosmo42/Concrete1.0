"""Minimal runnable example: build, atlas-UV, export, and audit a faceted supply crate.

Usage:
    blender -b --factory-startup --python-exit-code 1 \
        --python examples/minimal_builder.py -- --out out/supply_crate.glb
"""

from __future__ import annotations

import argparse
import json
import os
import sys

import bpy

_REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_SCRIPTS_DIR = os.path.join(_REPO_ROOT, "scripts")
if _SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, _SCRIPTS_DIR)

import craft_audit  # noqa: E402
import craft_shapes  # noqa: E402

PALETTE = {
    "body_timber": ((0, 0), "#8A6240"),
    "frame_timber": ((1, 0), "#5B3E28"),
    "skid_dark": ((2, 0), "#413328"),
    "steel_trim": ((3, 0), "#4F565E"),
    "latch_accent": ((0, 1), "#C78B36"),
}


def build_supply_crate(atlas_png_path: str) -> bpy.types.Object:
    """Build a 0.90 x 0.65 x 0.60 m chamfered crate grounded at z = 0.0."""
    builder = craft_shapes.MeshBuilder("SupplyCrate")
    try:
        # Twin ground-contact skid runners (z: 0.00 -> 0.06)
        for sx in (-0.31, 0.31):
            craft_shapes.add_clipped_box(
                builder, "skid_dark", (sx, 0.0, 0.03), (0.10, 0.62, 0.06), clip=0.01, clip_edges="top"
            )
        # Main chamfered core body (z: 0.06 -> 0.52)
        craft_shapes.add_clipped_box(
            builder, "body_timber", (0.0, 0.0, 0.29), (0.82, 0.57, 0.46), clip=0.02, clip_edges="vertical"
        )
        # Recessed cross-braced wall panels on all four sides
        for face, ctr, size in [
            ("front", (0.0, -0.285, 0.29), (0.76, 0.05, 0.42)),
            ("back", (0.0, 0.285, 0.29), (0.76, 0.05, 0.42)),
            ("left", (-0.41, 0.0, 0.29), (0.05, 0.51, 0.42)),
            ("right", (0.41, 0.0, 0.29), (0.05, 0.51, 0.42)),
        ]:
            craft_shapes.add_recessed_panel(
                builder, "frame_timber", "body_timber", ctr, size,
                frame_width=0.045, recess_depth=0.022, face=face, cross_brace=True,
            )
        # Overhanging chamfered lid (z: 0.52 -> 0.60) + steel straps + front brass latch
        craft_shapes.add_clipped_box(
            builder, "frame_timber", (0.0, 0.0, 0.56), (0.90, 0.65, 0.08), clip=0.018, clip_edges="top"
        )
        for sx in (-0.28, 0.28):
            craft_shapes.add_clipped_box(
                builder, "steel_trim", (sx, 0.0, 0.562), (0.05, 0.65, 0.082), clip=0.006, clip_edges="top"
            )
        craft_shapes.add_clipped_box(
            builder, "latch_accent", (0.0, -0.32, 0.50), (0.10, 0.03, 0.09), clip=0.006, clip_edges="all"
        )

        # Collapse every face's UVs into its palette swatch and consolidate to slot 0.
        mat_names = builder.material_names
        for idx, name in enumerate(mat_names):
            col, row = PALETTE[name][0]
            faces = [f for f in builder.bm.faces if f.is_valid and f.material_index == idx]
            craft_shapes.assign_palette_uv(
                builder.bm, faces, col, row, grid_cols=4, grid_rows=2, collapse=True
            )
            for f in faces:
                f.material_index = 0

        atlas_mat = craft_shapes.create_palette_atlas_material(
            "CrateAtlas",
            {cell: hex_color for cell, hex_color in PALETTE.values()},
            grid_cols=4,
            grid_rows=2,
            cell_px=16,
            save_path=atlas_png_path,
        )
        obj = builder.to_object(recalc_normals=True)
        obj.data.materials.clear()
        obj.data.materials.append(atlas_mat)
        return obj
    finally:
        builder.finish()


def main() -> int:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Build and audit an example low-poly supply crate.")
    parser.add_argument("--out", default="out/supply_crate.glb", help="Output GLB file path.")
    args = parser.parse_args(argv)

    out_glb = os.path.abspath(args.out)
    out_dir = os.path.dirname(out_glb) or os.getcwd()
    os.makedirs(out_dir, exist_ok=True)
    atlas_png = os.path.splitext(out_glb)[0] + "_atlas.png"

    bpy.ops.wm.read_factory_settings(use_empty=True)
    build_supply_crate(atlas_png)
    bpy.ops.export_scene.gltf(
        filepath=out_glb, export_format="GLB", export_yup=True,
        export_materials="EXPORT", export_apply=True, export_normals=True,
    )

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=out_glb)
    report = craft_audit.audit_scene(asset_class="small_prop", expected_dims=(0.90, 0.65, 0.60))
    print(json.dumps(report, indent=2))
    return 1 if report["hard_failures"] else 0


if __name__ == "__main__":
    sys.exit(main())
