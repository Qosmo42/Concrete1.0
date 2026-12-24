"""Review-only stage and animated size guide. Neither enters the effect or GLB."""

import bpy
from math import radians


def set_stage(sc, mat, bsdf, light, fps, markers):
    sc.world.use_nodes = True
    nt = sc.world.node_tree
    link = nt.links.new

    def node(k, x, y):
        n = nt.nodes.new("ShaderNode" + k)
        n.location = (x, y)
        return n

    bg = nt.nodes.get("Background")
    xyz = node("TexCoord", -1210, 25)
    sep = node("SeparateXYZ", -990, 210)
    link(xyz.outputs["Normal"], sep.inputs[0])

    def mathnode(k, a, b, x, y):
        n = node("Math", x, y)
        n.operation = k
        link(a, n.inputs[0])
        if isinstance(b, float):
            n.inputs[1].default_value = b
        else:
            link(b, n.inputs[1])
        return n.outputs[0]

    z = mathnode("MULTIPLY", sep.outputs[2], -3.1, -745, 210)
    ramp = node("ValToRGB", -471, 280)
    link(z, ramp.inputs[0])
    ramp.color_ramp.elements[0].color = (0.09, 0.162, 0.68, 1)
    ramp.color_ramp.elements[1].color = (0.004, 0.056, 0.56, 1)
    ramp.color_ramp.elements.new(0.32).color = (0.073, 0.205, 0.856, 1)
    cloud = node("TexNoise", -891, -120)
    cloud.inputs["Scale"].default_value = 7.6
    cloud.inputs["Detail"].default_value = 4.6
    link(xyz.outputs["Normal"], cloud.inputs["Vector"])
    fac = mathnode("MULTIPLY", mathnode("SUBTRACT", cloud.outputs[0], 0.578, -630, -92), 8.0, -412, -102)
    mix = node("MixRGB", -88, 11)
    link(fac, mix.inputs[0])
    link(ramp.outputs[0], mix.inputs[1])
    mix.inputs[2].default_value = (0.72, 0.8, 0.94, 1)
    link(mix.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 1.19
    sc.cycles.max_bounces = 1
    sc.cycles.diffuse_bounces = 0
    sc.cycles.glossy_bounces = 1
    sc.cycles.sample_clamp_indirect = 1.5
    light.energy = 2100
    light.size = 26
    bpy.data.objects["Softbox"].location = (2, 36, 38)
    bsdf.inputs[0].default_value = (0.008, 0.022, 0.061, 1)
    bsdf.inputs["Roughness"].default_value = 0.255
    bsdf.inputs["Metallic"].default_value = 0.72
    bsdf.inputs["Emission Color"].default_value = (0.018, 0.031, 0.063, 1)
    bsdf.inputs["Emission Strength"].default_value = 0.7
    nt = mat.node_tree
    link = nt.links.new
    coord = node("TexCoord", -1200, 0)
    sep = node("SeparateXYZ", -1010, 0)
    link(coord.outputs["Object"], sep.inputs[0])
    stripes = []
    for i in range(2):
        a = mathnode("MULTIPLY", sep.outputs[i], 0.19635, -840, i * 230)
        b = mathnode("SINE", a, 0.0, -654, i * 230)
        stripes.append(mathnode("ABSOLUTE", b, 0.0, -472, i * 230))
    line = mathnode("MINIMUM", *stripes, -298, 0)
    rim = mathnode("LESS_THAN", line, 0.009, -92, 0)
    mult = mathnode("MULTIPLY", rim, 3.2, 93, 0)
    link(mathnode("ADD", mult, 1.0, 272, 0), bsdf.inputs["Emission Strength"])

    # Anonymous hinged mannequin. Lean at onset, brace through the wake.
    def group(name, p, parent=None):
        ob = bpy.data.objects.new(name, None)
        sc.collection.objects.link(ob)
        ob.parent = parent
        ob.location = p
        ob.empty_display_size = 0.17
        return ob

    def block(name, pos, dim, col, parent):
        bpy.ops.mesh.primitive_cube_add(size=1)
        ob = bpy.context.object
        ob.name = name
        ob.dimensions = dim
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        ob.parent = parent
        ob.location = pos
        be = ob.modifiers.new("Chamfer", "BEVEL")
        be.width = 0.056
        be.segments = 2
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        sh = m.node_tree.nodes.get("Principled BSDF")
        sh.inputs[0].default_value = (*col, 1)
        sh.inputs["Emission Color"].default_value = (*col, 1)
        sh.inputs["Emission Strength"].default_value = 0.42
        ob.data.materials.append(m)

    root = group("Practice rig", (0, 0, 0))
    waist = group("Spine", (0, 0, 2.12), root)
    block("Jacket", (0, 0, 1.03), (1.97, 1.03, 2.05), (0.78, 0.02, 0.032), waist)
    block("Head", (0, 0, 2.7), (1.19, 1.17, 1.19), (0.65, 0.78, 0.89), waist)
    for side in (-1, 1):
        shoulder = group("Shoulder", (1.43 * side, 0, 1.87), waist)
        hip = group("Hip", (0.5 * side, 0, 2.11), root)
        block(
            "Sleeve",
            (0, 0, -0.88),
            (0.87, 0.98, 2.09),
            (0.03, 0.42, 0.17) if side < 0 else (0.83, 0.037, 0.023),
            shoulder,
        )
        block(
            "Boot",
            (0, 0, -1.03),
            (0.92, 1, 2.07),
            (0.027, 0.27, 0.46) if side < 0 else (0.02, 0.5, 0.28),
            hip,
        )
        for t, lean, drop in [
            (0, 0, 0),
            (0.39, 0, 0),
            (0.58, 27, 0.32),
            (1.75, 32, 0.43),
            (2.21, 38, 0.49),
            (2.31, 16, 0.26),
            (2.55, 48, 0.69),
            (4.99, 46, 0.64),
        ]:
            beat = t
            t *= markers["Impact"] / 2.28
            f = round(t * fps) + 1
            root.location.z = -drop
            root.keyframe_insert(data_path="location", frame=f)
            for obj, angle in [
                (waist, -lean),
                (
                    shoulder,
                    lean + {0.58: 96, 1.75: 108, 2.21: 119, 2.31: 83, 2.55: 115}.get(beat, 0)
                    if side == 1
                    else 1.21 * lean,
                ),
                (hip, side * lean * 0.99),
            ]:
                obj.rotation_euler.x = radians(angle)
                obj.keyframe_insert(data_path="rotation_euler", frame=f)
