import bpy
import json
import math
import sys
from pathlib import Path
from mathutils import Vector

if not bpy.app.background or '--factory-startup' not in sys.argv:
    raise RuntimeError('Run in background with --factory-startup')

root = Path(__file__).resolve().parents[1]
folder = root / 'dist' / 'glb'
takes = json.loads((folder / 'attacks.json').read_text())
dest = root / 'dist' / 'blender'
dest.mkdir(exist_ok=True, parents=True)
args = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
expected = json.loads(Path(args[0]).read_text()) if args else None


def focus(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()


def light(scene, name, pos, color, power, width):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy = power
    data.color = color
    data.shape = 'DISK'
    data.size = width
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = pos
    focus(obj, (0, 0, 1))


def set_up(scene):
    scene.frame_start = 0
    scene.frame_end = 239
    scene.render.fps = 60
    scene.render.fps_base = 1
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080
    scene.render.resolution_percentage = 100
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 40
    scene.cycles.use_denoising = True
    scene.unit_settings.system = 'METRIC'
    scene.world = bpy.data.worlds.new('Charcoal')
    scene.world.color = (.128, .158, .217)
    light(scene, 'Key', (-2.6, -2.8, 5.1), (1, .851, .674), 396, 3.6)
    light(scene, 'Fill', (3.6, -1.1, 2.7), (.665, .779, 1), 263, 2.4)
    light(scene, 'Rim', (1.7, 2.5, 4.5), (.547, .732, 1), 758, 2.6)
    light(scene, 'Bounce', (-3.4, 1.9, 1.41), (1, .47, .14), 251, 1.3)
    camera = bpy.data.objects.new('Study camera', bpy.data.cameras.new('Study lens'))
    scene.collection.objects.link(camera)
    camera.data.lens = 53
    camera.location = (4.19, -7.37, 6.28)
    focus(camera, (.22, 0, 1.065))
    scene.camera = camera
    bpy.ops.mesh.primitive_plane_add(size=84, location=(0, 0, -.008))
    stage = bpy.context.object
    stage.name = 'Shadow floor'
    material = bpy.data.materials.new('Slate')
    material.diffuse_color = (.042, .051, .065, 1)
    material.roughness = .654
    if material.node_tree is not None:
        shader = material.node_tree.nodes.get('Principled BSDF')
        if shader:
            shader.inputs['Base Color'].default_value = (.039, .052, .069, 1)
            shader.inputs['Roughness'].default_value = .627
    stage.data.materials.append(material)
    stage.hide_set(True)


def inspect(scene, obj, take, skin):
    action = obj.animation_data.action
    if tuple(round(n, 3) for n in action.frame_range) != (0., 240.):
        raise ValueError(action.frame_range)
    if expected:
        maximum = 0
        for frame, pose in expected[take['id']].items():
            scene.frame_set(int(frame))
            for name, point in pose.items():
                bone = obj.pose.bones[name]
                x, y, z = (obj.matrix_world @ bone.matrix).translation
                maximum = max(maximum, (Vector((x, z, -y)) - Vector(point)).length)
        print('Checked', skin, take['name'], 'max joint error', round(maximum, 8), flush=True)
        if maximum > .00005:
            raise ValueError(maximum)
    return action


def library(skin):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    first = bpy.context.scene
    materials = {}
    for index, take in enumerate(takes):
        scene = first if index == 0 else bpy.data.scenes.new(take['name'])
        bpy.context.window.scene = scene
        scene.name = str(index + 1).zfill(2) + '  ' + take['name']
        set_up(scene)
        source = folder / skin / (take['id'] + '.glb')
        result = bpy.ops.import_scene.gltf(filepath=str(source), bone_heuristic='BLENDER', import_pack_images=True)
        if 'FINISHED' not in result:
            raise RuntimeError(source)
        obj = next(a for a in scene.objects if a.type == 'ARMATURE')
        obj.name = 'Kestrel  /  ' + take['weapon']
        obj.data.name = take['name']
        obj.data.display_type = 'STICK'
        obj['weapon'] = take['weapon']
        obj['skin'] = skin
        for mesh in obj.children:
            if mesh.type != 'MESH':
                continue
            for slot in mesh.material_slots:
                if slot.material is None:
                    continue
                key = slot.material.name.split('.')[0]
                slot.material = materials.setdefault(key, slot.material)
        action = inspect(scene, obj, take, skin)
        action.name = take['name']
        action.use_fake_user = True
        if hasattr(action, 'asset_mark'):
            action.asset_mark()
            action.asset_data.description = take['weapon'] + ' attack for the Kestrel ' + skin + ' rig'
        for hit in take['hits']:
            scene.timeline_markers.new(hit['kind'], frame=hit['frame'])
        scene.frame_set(round(take['hero']))
        bpy.ops.object.select_all(action='DESELECT')
        bpy.context.view_layer.objects.active = obj
    bpy.context.window.scene = first
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type != 'VIEW_3D':
                continue
            space = area.spaces.active
            space.region_3d.view_rotation = first.camera.rotation_euler.to_quaternion()
            space.region_3d.view_location = (.12, 0, 1.08)
            space.region_3d.view_distance = 4.95
            space.overlay.show_extras = False
            space.overlay.show_relationship_lines = False
            space.overlay.show_cursor = False
            space.shading.type = 'SOLID'
            space.shading.color_type = 'MATERIAL'
            space.shading.light = 'STUDIO'
            space.shading.show_cavity = True
    bpy.data.orphans_purge(do_recursive=True)
    for image in bpy.data.images:
        if image.packed_file:
            image.filepath_raw = '//' + image.name + '.jpg'
    bpy.ops.wm.save_as_mainfile(filepath=str(dest / ('Kestrel-' + skin + '.blend')), compress=True, relative_remap=False)


for model in ['dummy', 'warden']:
    library(model)
