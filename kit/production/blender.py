"""Batch-only Blender author. Launch via forge.py build (isolated factory scene)."""

from pathlib import Path
import bpy, math, json, sys
from mathutils import Matrix, Euler, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from design import sample

assert bpy.app.background, "Use an isolated background process"
out = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
data = json.loads((out / "compiled.json").read_text(encoding="utf8"))
options = data["render"]
fps = options["fps"]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.samples = options["samples"]
sc.cycles.use_denoising = "lane" in data or "intent" in data
sc.cycles.max_bounces = 0
sc.cycles.transparent_max_bounces = 36 if data.get("softMasks") else 16
sc.render.fps = fps
sc.frame_end = math.ceil(data["duration"]*fps-1e-4) if data.get("fixedView") else 1 + math.ceil(data["duration"] * fps)
sc.render.resolution_percentage = 100
sc.render.resolution_x = options["width"]
sc.render.resolution_y = round(options["width"] * (360 / 914 if "lane" in data else 9 / 32)) * 2
sc.render.image_settings.file_format = "PNG"
sc.render.image_settings.color_mode = "RGBA"
sc.view_settings.view_transform = "AgX"
sc.world = bpy.data.worlds.new("Indigo")
sc.world.color = (0.007, 0.009, 0.025)
axis = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))


def color(h):
    return tuple((v / 255) ** 2.2 for v in bytes.fromhex(h)) + (1,)


def obj(n, dat):
    o = bpy.data.objects.new(n, dat)
    sc.collection.objects.link(o)
    return o


catalog = {}
for n, m in data["geometry"].items():
    me = bpy.data.meshes.new(n)
    me.from_pydata([axis @ Vector(v) for v in m["vertices"]], [], m["triangles"])
    uv = me.uv_layers.new()
    for i, tri in enumerate(m["uv"]):
        for j, (u, v) in enumerate(tri):
            uv.data[i * 3 + j].uv = (u, 1 - v)
    for f in me.polygons:
        f.use_smooth = n not in ("Steel", "Core", "Filigree", "Wrap") and m["shape"] not in (
            "blade",
            "shard",
            "stone",
            "crystal",
            "spike",
        )
    me.update()
    ob = obj(n, me)
    catalog[n] = ob
    white = bpy.data.materials.new(n + "Template")
    white.diffuse_color = (1, 1, 1, 1)
    white.use_backface_culling = False
    me.materials.append(white)
    ob.select_set(True)
if catalog:
    bpy.ops.export_scene.gltf(
        filepath=str(out / "Meshes.glb"),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_animations=False,
    )
    if options.get("fbx"):
        bpy.ops.export_scene.fbx(
            filepath=str(out / "Meshes.fbx"),
            use_selection=True,
            axis_forward="-Z",
            axis_up="Y",
            add_leaf_bones=False,
            bake_anim=False,
        )
for ob in catalog.values():
    bpy.data.objects.remove(ob, do_unlink=True)


def material(l):
    c = color(l["color"])
    mat = bpy.data.materials.new(l["id"])
    mat.diffuse_color = c
    mat.use_nodes = True
    if hasattr(mat.cycles, "emission_sampling"):
        mat.cycles.emission_sampling = "NONE"
    nt = mat.node_tree
    nt.nodes.clear()

    def node(k, x, y):
        n = nt.nodes.new("ShaderNode" + k)
        n.location = (x, y)
        return n

    link = nt.links.new
    emit = node("Emission", 150, 0)
    emit.inputs[0].default_value = c
    emit.inputs[1].default_value = l["power"]
    mix = node("MixShader", 400, 80)
    alpha = node("Value", -450, 480).outputs[0]
    link(node("BsdfTransparent", 130, 160).outputs[0], mix.inputs[1])
    link(emit.outputs[0], mix.inputs[2])
    link(mix.outputs[0], node("OutputMaterial", 640, 80).inputs[0])
    mode = l.get("material", "flat")
    if mode == "ignition":
        # Render the same one-shot atlas at discrete particle ages.
        tex = node("TexImage", -480, 130)
        tex.image = bpy.data.images.load(str(out / "ignition.png"), check_existing=True)
        tex.interpolation = "Closest"
        mapping = node("Mapping", -720, 140)
        link(node("TexCoord", -940, 140).outputs["UV"], mapping.inputs[0])
        mapping.inputs[3].default_value = (0.25, 0.25, 1)
        for f in range(1, sc.frame_end + 1):
            cell = min(15, max(0, int(((f - 1) / fps - l["keys"][0][0]) * 16 / l["lifetime"])))
            mapping.inputs[1].default_value = (cell % 4 * 0.25, (3 - cell // 4) * 0.25, 0)
            mapping.inputs[1].keyframe_insert(data_path="default_value", frame=f)
        link(mapping.outputs[0], tex.inputs[0])
        mul = node("Math", -30, 170)
        mul.operation = "MULTIPLY"
        link(tex.outputs["Alpha"], mul.inputs[0])
        link(alpha, mul.inputs[1])
        alphaOut = mul.outputs[0]
    elif mode in data.get("softMasks", {}):
        # Use the alpha field, not RGB luminance. The same alpha is embedded in the game kit.
        tex = node("TexImage", -775, 70)
        tex.image = bpy.data.images.load(str(out / (mode + ".png")), check_existing=True)
        tex.extension = "CLIP"
        coverage = node("Math", -204, 354)
        coverage.operation = "MULTIPLY"
        link(tex.outputs["Alpha"], coverage.inputs[0])
        link(alpha, coverage.inputs[1])
        alphaOut = coverage.outputs[0]
        if l.get("radiant"):
            # Linear light addition keeps the dim halo from masking other layers.
            gain = node("Math", -55, -72)
            gain.operation = "MULTIPLY"
            gain.inputs[1].default_value = l["power"]
            link(alphaOut, gain.inputs[0])
            link(gain.outputs[0], emit.inputs[1])
            add = node("AddShader", 377, 118)
            link(node("BsdfTransparent", 114, 285).outputs[0], add.inputs[0])
            link(emit.outputs[0], add.inputs[1])
            link(add.outputs[0], next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL").inputs[0])
            if mode == "glint":
                tint = node("ValToRGB", -345, 33)
                tint.color_ramp.elements[0].color = (0.023, 0.11, 1, 1)
                tint.color_ramp.elements[1].color = c
                link(tex.outputs["Alpha"], tint.inputs[0])
                link(tint.outputs[0], emit.inputs[0])
    elif "lane" in data and mode == "frost":
        uv = node("TexCoord", -1060, 70)
        mapping = node("Mapping", -838, 70)
        link(uv.outputs["UV"], mapping.inputs[0])
        mapping.inputs[3].default_value = (4.3, 1.8, 1.0)
        for t in (0, data["duration"]):
            mapping.inputs[1].default_value[0] = t * l["scroll"] * 3
            mapping.inputs[1].keyframe_insert(data_path="default_value", frame=1 + t * fps)
        tex = node("TexNoise", -600, 70)
        tex.inputs["Scale"].default_value = 2.1
        tex.inputs["Detail"].default_value = 2.9
        tex.inputs["Distortion"].default_value = 0.66
        link(mapping.outputs[0], tex.inputs[0])
        ramp = node("ValToRGB", -270, 90)
        link(tex.outputs[0], ramp.inputs[0])
        cr = ramp.color_ramp
        cr.elements[0].position = 0.25
        cr.elements[1].position = 0.74
        cr.elements[0].color = (0.0004, 0.001, 0.022, 1)
        cr.elements.new(0.405).color = tuple(x * 0.23 for x in c[:3]) + (1,)
        cr.elements.new(0.55).color = tuple(x * y for x, y in zip(c[:3], (0.32, 0.44, 1.13))) + (1,)
        cr.elements[1].color = tuple(x * 1.33 + 0.055 for x in c[:3]) + (1,)
        if l["id"].startswith(("Pressure", "Gate", "Stamp", "Rebound", "Cinder")):
            # Use broad pools of colour and broken hot islands. Avoid fine axial striations.
            mapping.inputs[3].default_value = (1.28, 1.72, 1)
            tex.inputs["Scale"].default_value = 2.46
            for e, b in zip(cr.elements, (0.24, 0.63, 1.04, 1.52)):
                e.color = tuple(c[i] * b for i in range(3)) + (1,)
        link(ramp.outputs[0], emit.inputs[0])
        alphaOut = alpha
    elif mode != "flat":
        uv = node("TexCoord", -1020, -120)
        mapping = node("Mapping", -815, -120)
        link(uv.outputs["UV"], mapping.inputs[0])
        if l.get("scroll"):
            for t in [0, data["duration"]]:
                mapping.inputs[1].default_value[0] = t * l["scroll"]
                mapping.inputs[1].keyframe_insert(data_path="default_value", frame=1 + t * fps)
        tex = node("TexImage", -594, -110)
        tex.image = bpy.data.images.load(str(out / (mode + ".png")), check_existing=True)
        tex.image.colorspace_settings.name = "Non-Color"
        link(mapping.outputs[0], tex.inputs[0])
        ramp = node("ValToRGB", -237, -88)
        link(tex.outputs["Color"], ramp.inputs[0])
        cr = ramp.color_ramp
        cr.elements[0].color = tuple(x * 0.14 for x in c[:3]) + (1,)
        cr.elements[1].color = tuple(x * 1.6 + 0.22 for x in c[:3]) + (1,)
        cr.elements.new(0.64).color = c
        link(ramp.outputs[0], emit.inputs[0])
        edge = node("LayerWeight", -612, 201)

        def mathnode(a, b, op, x, y):
            n = node("Math", x, y)
            n.operation = op
            link(a, n.inputs[0])
            if isinstance(b, float):
                n.inputs[1].default_value = b
            else:
                link(b, n.inputs[1])
            return n.outputs[0]

        rim = mathnode(edge.outputs["Facing"], 2.0, "POWER", -411, 203)
        bright = mathnode(rim, 0.16 if mode == "rim" else 0.88, "ADD", -213, 224)
        link(mathnode(bright, l["power"] * 1.5, "MULTIPLY", -32, 50), emit.inputs[1])
        if mode in ("fire", "frost", "mist"):
            alphaOut = mathnode(alpha, tex.outputs["Alpha"], "MULTIPLY", -68, 421)
        else:
            alphaOut = alpha
    else:
        alphaOut = alpha
    if l.get("finish") in ("Steel", "Filigree", "Wrap"):
        name = l["finish"]
        bs = node("BsdfPrincipled", 128, -345)
        bs.inputs["Base Color"].default_value = c
        bs.inputs["Metallic"].default_value = 0.68 if name != "Wrap" else 0.04
        bs.inputs["Emission Color"].default_value = c
        bs.inputs["Emission Strength"].default_value = 0.36
        for field in ["Roughness", "Normal"]:
            tex = node("TexImage", -780, -400 if field == "Normal" else -190)
            tex.image = bpy.data.images.load(str(out / (name + field + ".png")), check_existing=True)
            tex.image.colorspace_settings.name = "Non-Color"
            signal = tex.outputs[0]
            if field == "Normal":
                norm = node("NormalMap", -240, -440)
                norm.inputs[0].default_value = 0.26
                link(signal, norm.inputs["Color"])
                signal = norm.outputs[0]
            link(signal, bs.inputs[field])
        link(bs.outputs[0], mix.inputs[2])
    link(alphaOut, mix.inputs[0])
    return mat, alpha


anchors = {}
for n in sorted(
    {"Origin", "Caster", "Target", "Ground"} | {l.get("anchor", "Origin") for l in data["layers"]}
):
    empty = obj("Anchor_" + n, None)
    empty.empty_display_type = "ARROWS"
    empty.empty_display_size = 0.45
    anchors[n] = empty
    for k in data.get("anchorKeys", {}).get(n, []):
        t, p, r, s, a = k
        empty.rotation_mode = "QUATERNION"
        empty.location = axis @ Vector(p)
        empty.rotation_quaternion = (
            axis @ Euler(tuple(map(math.radians, r)), "ZYX").to_matrix() @ axis.transposed()
        ).to_quaternion()
        for prop in ["location", "rotation_quaternion"]:
            empty.keyframe_insert(data_path=prop, frame=1 + t * fps)
for l in data["layers"]:
    if l["kind"] == "mesh":
        me = bpy.data.meshes[l["mesh"]]
        o = obj(l["id"], me)
        if l.get("world"):o.visible_shadow=False
        mat, alpha = material(l)
        o.material_slots[0].link = "OBJECT"
        o.material_slots[0].material = mat
    elif l["kind"] in ("beam", "trail"):
        import strand_preview

        strand_preview.build(l, data, axis, obj, bpy, material, fps)
        continue
    elif l["kind"] == "particles":
        import burst_preview

        burst_preview.build(
            l, data.get("seed", 17), axis, obj, bpy, anchors[l.get("anchor", "Origin")], material, fps
        )
        continue
    elif l["kind"] == "light":
        light = bpy.data.lights.new(l["id"], "POINT")
        light.color = color(l["color"])[:3]
        light.shadow_soft_size = 1.5
        o = obj(l["id"], light)
    else:
        continue
    o["anchor"] = l.get("anchor", "Origin")
    o["rank"] = l["rank"]
    o.parent = anchors[o["anchor"]]
    o.rotation_mode = "QUATERNION"
    last = None
    for f in range(1, sc.frame_end + 1):
        k = sample(l["keys"], (f - 1) / fps, l.get("ease"))
        if l["kind"] == "mesh":
            o.hide_render = o.hide_viewport = not k or k[4] <= 0.001
            o.keyframe_insert(data_path="hide_render", frame=f)
            o.keyframe_insert(data_path="hide_viewport", frame=f)
        else:
            light.energy = (
                0 if not k else k[4] * l["power"] * 130 * data.get("arena", {}).get("scale", 1) ** 2
            )
            light.keyframe_insert(data_path="energy", frame=f)
        if not k:
            continue
        t, p, r, s, a = k
        o.location = axis @ Vector(p)
        o.keyframe_insert(data_path="location", frame=f)
        if l["kind"] != "mesh":
            continue
        rot = (
            axis @ Euler(tuple(map(math.radians, r)), "ZYX").to_matrix() @ axis.transposed()
        ).to_quaternion()
        if last is not None and rot.dot(last) < 0:
            rot.negate()
        o.rotation_quaternion = rot
        last = rot
        o.scale = (s[0], s[2], s[1])
        for name in ("rotation_quaternion", "scale"):
            o.keyframe_insert(data_path=name, frame=f)
        alpha.default_value = a
        alpha.keyframe_insert(data_path="default_value", frame=f)
for n, t in data["markers"].items():
    sc.timeline_markers.new(n, frame=round(t * fps) + 1)
bpy.ops.mesh.primitive_plane_add(size=1500, location=(0, 0, -0.035))
floor = bpy.context.object
floor.name = "Review floor"
mat = bpy.data.materials.new("Obsidian")
mat.use_nodes = True
bsdf = mat.node_tree.nodes.get("Principled BSDF")
bsdf.inputs["Base Color"].default_value = (0.021, 0.028, 0.055, 1)
bsdf.inputs["Roughness"].default_value = 0.36
floor.data.materials.append(mat)
if data.get("world",{}).get("hideFloor"):
    # Fade the review surface without changing the fixed camera.
    nodes=mat.node_tree.nodes
    mix=nodes.new("ShaderNodeMixShader")
    trans=nodes.new("ShaderNodeBsdfTransparent")
    mat.node_tree.links.new(bsdf.outputs[0],mix.inputs[1])
    mat.node_tree.links.new(trans.outputs[0],mix.inputs[2])
    mat.node_tree.links.new(mix.outputs[0],nodes.get("Material Output").inputs[0])
    for a,b,c,d in data["world"]["intervals"]:
        for t,v in [(a,0),(b,1),(c,1),(d,0)]:
            mix.inputs[0].default_value=v
            mix.inputs[0].keyframe_insert(data_path="default_value",frame=1+t*fps)
light = bpy.data.lights.new("Softbox", "AREA")
scale = data.get("arena", {}).get("scale", 1)
light.energy = 540 * scale**2
light.size = 8 * scale
obj("Softbox", light).location = Vector((1, -4, 8)) * scale
if "arena" in data:
    # Plain six-stud measuring figure. Preview only, excluded from the mesh library.
    guide = bpy.data.materials.new("Guide")
    guide.use_nodes = True
    gs = guide.node_tree.nodes.get("Principled BSDF")
    gs.inputs[0].default_value = (0.045, 0.055, 0.073, 1)
    gs.inputs["Metallic"].default_value = 0.4
    for x, z, w, h in [
        (0, 5.36, 1.18, 1.24),
        (0, 3.5, 2, 2.45),
        (-0.51, 1.15, 0.92, 2.28),
        (0.51, 1.15, 0.92, 2.28),
        (-1.44, 3.51, 0.76, 2.27),
        (1.44, 3.51, 0.76, 2.27),
    ]:
        bpy.ops.mesh.primitive_cube_add(size=1, location=(-3.9 * scale + x, -3.42 * scale, z))
        ob = bpy.context.object
        ob.name = "Scale guide"
        ob.dimensions = (w, 1, h)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        mod = ob.modifiers.new("Soft edge", "BEVEL")
        mod.width = 0.13
        mod.segments = 3
        ob.data.materials.append(guide)
    for i in range(2):
        lamp = bpy.data.lights.new("Rim", "AREA")
        lamp.energy = 780
        lamp.size = 4
        lamp.color = (0.64, 0.8, 1)
        obj("Guide key", lamp).location = (-3.9 * scale + 3 - 6 * i, -3.42 * scale + 3, 7)
if "weapon" in data:
    for x, z, c in [(-5, 8, (0.25, 0.45, 1)), (6, 6, (1, 0.48, 0.15))]:
        lamp = bpy.data.lights.new("Edge", "AREA")
        lamp.energy = 1450
        lamp.size = 5
        lamp.color = c
        ob = obj("Contour", lamp)
        ob.location = (x, 3, z)
        ob.rotation_euler = (Vector((0, 0, 3)) - ob.location).to_track_quat("-Z", "Y").to_euler()
cam = obj("Gameplay", bpy.data.cameras.new("Gameplay"))
sc.camera = cam


def view(v):
    if data.get("studioStage") and v==views["hero"]:
        cam.data.clip_end=2000
        cam.location=(0,-36,2.1)
        cam.rotation_euler=(Vector((0,0,4.87))-cam.location).to_track_quat("-Z","Y").to_euler()
        cam.data.lens=43.2
        return
    if "lane" in data:
        lane = data["lane"]
        if len(v) == 6:
            target = Vector(v[3:])
            cam.location = target + (Vector(v[:3]) - target) * options.get("distance", 1)
            cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
            cam.data.lens = 36
            return
        target = Vector((0, lane["span"] * 0.448, lane["height"] * 1.18))
        cam.location = target + Vector(v) * max(lane["span"] / 60, lane["width"] / 22, 0.54) * options.get(
            "distance", 1
        )
        cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = 43
        return
    if "framing" in data:
        height, dist = data["framing"]
        target = Vector((0, 0, height))
        cam.location = target + Vector((v[0], v[1], v[2] - 5)) * options.get("distance", 1) * dist
        cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = 43
        return
    cam.location = Vector(v) * options.get("distance", 1) * scale
    cam.rotation_euler = (
        (Vector((0, 0, options["aim"] * scale)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    )
    cam.data.lens = 43


tree = bpy.data.node_groups.new("Bloom", "CompositorNodeTree")
sc.compositing_node_group = tree
tree.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
src = tree.nodes.new("CompositorNodeRLayers")
glow = tree.nodes.new("CompositorNodeGlare")
glow.location = (230, 0)
if glow.inputs.get("Type"):
    glow.inputs["Type"].default_value = "Fog Glow"
    glow.inputs["Quality"].default_value = "High"
else:
    glow.glare_type = "FOG_GLOW"
    glow.quality = "HIGH"
for name, val in [("Threshold", 0.69), ("Strength", 1.38), ("Size", 0.71)]:
    if glow.inputs.get(name):
        glow.inputs[name].default_value = val
dst = tree.nodes.new("NodeGroupOutput")
dst.location = (500, 0)
tree.links.new(src.outputs[0], glow.inputs[0])
tree.links.new(glow.outputs[0], dst.inputs[0])
views = {
    "hero": (5, -20, 10.5),
    "front": (0, -19, 4),
    "side": (19, 0, 5),
    "high": (0, -6, 19),
    "far": (12, -36, 14),
    "day": (6, -18, 8.6),
}
if "lane" in data:
    views = dict(
        hero=(76, 18, 14.4, 0, 21.1, 8.15),
        front=(-47, 100, 43, 0, 25, 7),
        side=(102, 0, 18),
        high=(35, 1, 88),
        day=(78, 52, 32),
        far=(122, 71, 49),
    )
    sc.world.use_nodes = True
    sc.world.node_tree.nodes.get("Background").inputs[0].default_value = (0.025, 0.066, 0.2, 1)
    bsdf.inputs["Emission Color"].default_value = (0.018, 0.035, 0.091, 1)
    bsdf.inputs["Emission Strength"].default_value = 0.96
    sc.cycles.max_bounces = 1
    sc.cycles.diffuse_bounces = 0
    sc.cycles.glossy_bounces = 1
    sc.cycles.sample_clamp_indirect = 1.5
    light.energy = 14000
    light.size = 35
    bpy.data.objects["Softbox"].location = (6, data["lane"]["span"] / 2, 32)
    bsdf.inputs["Roughness"].default_value = 0.27
    sc.world.color = (0.016, 0.028, 0.096)
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.exposure = -1.02
    import lane_stage

    lane_stage.set_stage(sc, mat, bsdf, light, fps, data["markers"])
    if glow.inputs.get("Strength"):
        glow.inputs["Strength"].default_value = 3.12
        glow.inputs["Threshold"].default_value = 0.74
        glow.inputs["Size"].default_value = 0.58
        # Selective glare preserves sharp ink contours without full-frame blur.
if data["name"] == "CrossCut":
    views["hero"] = (2, -20, 5.12)
def stage():
    if not data.get("studioStage"):return
    sc.render.resolution_y=round(options["width"]*.2225)*2
    sc.world.use_nodes=True
    sc.world.node_tree.nodes.get("Background").inputs[0].default_value=(.00012,.00006,.00036,1)
    sc.cycles.use_denoising=True
    sc.view_settings.exposure=-.38
    sc.view_settings.view_transform="Standard"
    bsdf.inputs["Base Color"].default_value=(.003,.004,.009,1)
    bsdf.inputs["Roughness"].default_value=.235
    light.energy=215
    sc.cycles.transparent_max_bounces=16
    sc.cycles.max_bounces=2
    if glow.inputs.get("Strength"):
        glow.inputs["Strength"].default_value=1.45
        glow.inputs["Threshold"].default_value=.64
        glow.inputs["Size"].default_value=.68
stage()
view(views["hero"])
if "lane" in data and not data.get("fixedView"):
    # Match the changing framing around the player independently of world range.
    # Motion here belongs exclusively to the review camera.
    for t, zoom, left in [
        (0, 1, 0.22),
        (0.51, 1, 0.22),
        (0.68, 1.22, 0.19),
        (1.22, 1.26, 0.19),
        (2.18, 1.23, 0.21),
        (2.31, 1.36, 0.24),
        (2.46, 1.62, 0.21),
        (3.07, 1.55, 0.18),
        (3.33, 1.29, 0.20),
        (3.69, 1, 0.22),
        (5.15, 1, 0.22),
    ]:
        hit = data["hit"]
        t = hit * t / 2.28 if t <= 2.28 else hit + (t - 2.28) * (data["duration"] - hit) / (5.15 - 2.28)
        d = 68 * min(1, max(0.65, data["lane"]["width"] / 16)) / zoom
        lift = 0.034 if 0.52 * hit / 2.28 < t < hit else 0
        view(
            (
                d,
                0.488 * d,
                (0.183 + lift) * d + 0.34,
                0,
                (0.5 - left) * d * 1.11,
                (0.087 + lift * 0.85) * d + 0.34,
            )
        )
        for prop in ("location", "rotation_euler"):
            cam.keyframe_insert(data_path=prop, frame=1 + t * fps)
hero = data["markers"].get("Show", data["hit"] * 0.71)
sc.frame_set(round(hero * fps) + 1)
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(out / (data["name"] + ".blend")), compress=True)


def shoot(n, t):
    sc.frame_set(round(t * fps) + 1)
    sc.render.filepath = str(out / (n + ".png"))
    bpy.ops.render.render(write_still=True)


import os

if os.getenv("VFX_GPU") == "OPTIX":
    prefs = bpy.context.preferences.addons["cycles"].preferences
    if "OPTIX" in {k[0] for k in prefs.get_device_types(bpy.context)}:
        prefs.compute_device_type = "OPTIX"
        prefs.refresh_devices()
        for device in prefs.devices:
            device.use = device.type == "OPTIX"
        if any(device.use for device in prefs.devices):
            sc.cycles.device = "GPU"
            sc.render.use_persistent_data = True
            sc.cycles.denoiser = "OPTIX"
            sc.render.compositor_device = "GPU"
if options["preview"]:
    hero_camera = cam
    for n, v in views.items():
        if not options["review"] and n != "hero":
            continue
        if n != "hero" and cam is hero_camera and cam.animation_data:
            cam = hero_camera.copy()
            cam.data = hero_camera.data.copy()
            cam.animation_data_clear()
            sc.collection.objects.link(cam)
            sc.camera = cam
        view(v)
        if n == "day":
            sc.world.color = (0.65, 0.72, 0.82)
            bsdf.inputs[0].default_value = (0.38, 0.48, 0.56, 1)
        shoot(n, hero)
    sc.world.color = (0.016, 0.028, 0.096) if "lane" in data else (0.007, 0.009, 0.025)
    bsdf.inputs[0].default_value = (0.008, 0.022, 0.061, 1) if "lane" in data else (0.021, 0.028, 0.055, 1)
    stage()
    cam = sc.camera = hero_camera
    view(views["hero"])
    if "lane" in data and options["review"]:
        shoot("residue", data["markers"]["Scar"] * 0.908)
        shoot("flash", data["hit"] + 0.032)
        shoot("ignite", data["markers"]["Charge"] + 0.11)
        shoot("palm", data["hit"] * 0.38)
        shoot("roll", data["markers"]["Wake"] + 0.11)
        for n in ["Telegraph", "Compress", "Wake", "Scar"]:
            shoot(n.lower(), data["markers"][n] + (0.23 if n == "Telegraph" else 0))
        shoot("charge", data["hit"] * 0.64)
    for name, offset in [("hit", 0.07), ("tail", 0.45)]:
        shoot(name, data["hit"] + offset)
if options["movie"]:
    sc.render.filepath = str(out / "frames") + "/"
    bpy.ops.render.render(animation=True)
