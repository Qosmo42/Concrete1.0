"""Headless Blender validator for the Blend -> Corona Asset Pack Standard.

Usage:
    blender -b path/to/Model.blend --python validate_asset_pack.py

Verifies:
  1. asset_materials.json exists next to the .blend file and matches schema v1.
  2. Every material uses one of the 12 valid material classes and valid mode (parametric|textured).
  3. Every non-studio scene mesh material is declared in asset_materials.json.
  4. Every mode="textured" material references existing image files under textures/.
  5. Every mesh using a mode="textured" material has at least one valid UV map with non-zero span.
"""
import json
import re
import sys
from pathlib import Path

import bpy
import numpy as np

VALID_CLASSES = {
    'METAL', 'SEMI_METAL', 'GLASS', 'CARPAINT_COAT', 'FABRIC', 'WOOD',
    'FOLIAGE', 'LEATHER', 'RUBBER_MATTE', 'CERAMIC_STONE', 'EMISSIVE', 'DIELECTRIC',
}
VALID_MODES = {'parametric', 'textured'}
SURFACES = {'MESH', 'CURVE', 'SURFACE', 'FONT', 'META'}
STUDIO_RE = re.compile(r'^(studio|references?.*|ref_.*|backdrop|cameras?|studio_lights?)$', re.IGNORECASE)


def main():
    blend_path = Path(bpy.data.filepath)
    if not blend_path.is_file():
        print('[ERROR] Run this script on a saved .blend file.')
        sys.exit(1)

    asset_dir = blend_path.parent
    spec_path = asset_dir / 'asset_materials.json'
    errors = []
    warnings = []

    if not spec_path.is_file():
        print(f'[ERROR] Missing {spec_path}')
        sys.exit(1)

    try:
        spec = json.loads(spec_path.read_text('utf-8-sig'))
    except Exception as exc:
        print(f'[ERROR] Invalid JSON in {spec_path}: {exc}')
        sys.exit(1)

    if spec.get('schema') != 'blend-corona-asset-materials' or spec.get('version') != 1:
        errors.append('Expected schema="blend-corona-asset-materials" and version=1')

    mats_spec = spec.get('materials')
    if not isinstance(mats_spec, dict) or not mats_spec:
        errors.append('materials dictionary is missing or empty')
        mats_spec = {}

    # 1. Validate passport entries & texture paths
    for mname, mdef in mats_spec.items():
        mcls = mdef.get('class')
        mode = mdef.get('mode')
        if mcls not in VALID_CLASSES:
            errors.append(f'Material "{mname}": invalid class "{mcls}"')
        if mode not in VALID_MODES:
            errors.append(f'Material "{mname}": invalid mode "{mode}" (expected parametric or textured)')
        if mode == 'textured':
            maps = mdef.get('maps') or {}
            if not maps.get('basecolor'):
                errors.append(f'Material "{mname}" (textured): missing maps.basecolor')
            if mcls == 'FOLIAGE' and not maps.get('opacity'):
                warnings.append(f'Material "{mname}" (FOLIAGE): no maps.opacity cutout map specified')
            for slot, rel in maps.items():
                if not rel:
                    continue
                p = (asset_dir / rel).resolve()
                if not p.is_file():
                    errors.append(f'Material "{mname}" maps.{slot}: file not found ({rel})')

    # 2. Collect model objects (skipping STUDIO / REFERENCES if model objects exist)
    sc = bpy.context.scene
    studio_objs = set()
    for col in sc.collection.children:
        if STUDIO_RE.match(col.name.strip()):
            studio_objs.update(col.all_objects)
    model_objs = [o for o in sc.objects if o.type in SURFACES and not o.hide_render and o not in studio_objs]
    if not model_objs:
        model_objs = [o for o in sc.objects if o.type in SURFACES and not o.hide_render]

    dg = bpy.context.evaluated_depsgraph_get()
    used_mats = set()
    textured_meshes_checked = 0

    for o in model_objs:
        ev = o.evaluated_get(dg)
        slots = [s.material.name for s in ev.material_slots if s.material is not None]
        if not slots:
            warnings.append(f'Object "{o.name}": has no material assigned')
            continue
        needs_uv = False
        for mn in slots:
            used_mats.add(mn)
            if mn not in mats_spec:
                errors.append(f'Object "{o.name}": material "{mn}" is NOT declared in asset_materials.json')
            elif mats_spec[mn].get('mode') == 'textured':
                needs_uv = True
        if needs_uv:
            textured_meshes_checked += 1
            me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
            try:
                if not me.uv_layers:
                    errors.append(f'Object "{o.name}": uses textured material but has NO UV map!')
                elif len(me.loops) > 0:
                    uvs = np.empty(len(me.loops) * 2, np.float32)
                    me.uv_layers[0].data.foreach_get('uv', uvs)
                    uvs = uvs.reshape(-1, 2)
                    span = uvs.max(0) - uvs.min(0)
                    if float(span[0]) < 1e-4 or float(span[1]) < 1e-4:
                        errors.append(f'Object "{o.name}": UV map "{me.uv_layers[0].name}" has zero span ({span.tolist()})!')
            finally:
                bpy.data.meshes.remove(me)

    unused = set(mats_spec.keys()) - used_mats
    for u in sorted(unused):
        warnings.append(f'Material "{u}" in asset_materials.json is not used by any renderable model object')

    print('=== Asset Pack Validation ===')
    print(f'Blend    : {blend_path.name}')
    print(f'Passport : {spec_path.name} ({len(mats_spec)} materials declared, {len(used_mats)} used)')
    print(f'Meshes   : {len(model_objs)} total, {textured_meshes_checked} textured UV-checked')
    for w in warnings:
        print(f'[WARN]  {w}')
    for e in errors:
        print(f'[ERROR] {e}')
    if errors:
        print(f'RESULT: FAILED ({len(errors)} error(s))')
        sys.exit(1)
    print('RESULT: PASS (0 errors)')


if __name__ == '__main__':
    main()
