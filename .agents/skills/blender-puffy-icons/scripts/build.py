"""spec.json -> Blender scene -> preview tiles / final frames / calibration still.

Run inside Blender (pipeline.py does this for you):
  blender -b --factory-startup -noaudio --python build.py -- \
      --spec icons/01_x/spec.json --mode preview|final|still [--engine eevee|cycles] [--frame N]
Prints exactly one line starting with 'RESULT ' (JSON). Everything else is noise.
"""
import argparse
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import motion_lib  # noqa: E402
import puffy_lib  # noqa: E402

SKILL = os.path.dirname(HERE)
SENSOR = 36.0


# ---------------------------------------------------------------- setup

def load(spec_path):
    spec = json.load(open(spec_path, encoding="utf-8"))
    preset = json.load(open(os.path.join(SKILL, "presets", "styles", spec.get("style", "puffy_soft_clay") + ".json"),
                            encoding="utf-8"))
    # spec may override preset sections shallowly: "overrides": {"material": {...}, ...}
    for k, v in spec.get("overrides", {}).items():
        if isinstance(v, dict) and isinstance(preset.get(k), dict):
            preset[k].update(v)
        else:
            preset[k] = v
    return spec, preset


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def setup_render(sc, preset, mode, engine):
    out = preset["output"]
    r = sc.render
    r.resolution_x, r.resolution_y = out["width"], out["height"]
    r.resolution_percentage = 25 if mode in ("preview", "motion") else 100
    r.fps = preset["timing"]["fps"]
    r.film_transparent = True
    im = r.image_settings
    im.file_format = "PNG"
    im.color_mode = "RGBA"
    im.color_depth = "8" if mode in ("preview", "motion") else "16"
    im.compression = 15
    cm = preset["color_management"]
    sc.view_settings.view_transform = cm["view"]
    try:
        sc.view_settings.look = cm["look"]
    except TypeError:
        pass
    sc.view_settings.exposure = cm["exposure"]
    sc.view_settings.gamma = cm["gamma"]
    if engine == "cycles":
        r.engine = "CYCLES"
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "OPTIX"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == "OPTIX"
        c, cp = sc.cycles, preset["cycles"]
        c.device = "GPU"
        c.samples = cp["samples"] if mode != "preview" else 16
        c.use_adaptive_sampling = True
        c.adaptive_threshold = cp["adaptive_threshold"]
        c.use_denoising = True
        c.denoiser = "OPENIMAGEDENOISE"
        c.denoising_use_gpu = True
        for k in ("max_bounces", "diffuse_bounces", "glossy_bounces", "transmission_bounces"):
            setattr(c, k, cp[k])
        c.volume_bounces = 0
        c.caustics_reflective = c.caustics_refractive = False
        r.use_persistent_data = True
    else:
        r.engine = "BLENDER_EEVEE"
        e = sc.eevee
        for k, v in preset["eevee"]["final" if mode in ("final", "still") else "preview"].items():
            if hasattr(e, k):
                setattr(e, k, v)
    w = bpy.data.worlds.new("world")
    sc.world = w
    if hasattr(w, "use_nodes"):
        w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (*preset["world"]["color"], 1.0)
    bg.inputs[1].default_value = preset["world"]["strength"]


def build_icon(spec, preset):
    g = preset["geometry"]
    levels = {"preview": g["subsurf_preview"], "render": g["subsurf_render"]}
    mats = {k: puffy_lib.make_clay_material(k, v, preset["material"]) for k, v in spec["palette"].items()}
    rigs, meshes = {}, []
    for ps in spec["parts"]:
        objs = puffy_lib.build_part(ps, levels, g["bevel_segments"])
        at = Vector(ps.get("at", (0, 0, 0)))
        pivot = Vector(ps.get("pivot", at))
        rig = bpy.data.objects.new("rig_" + ps["name"], None)
        bpy.context.scene.collection.objects.link(rig)
        rig.location = pivot
        if ps.get("rest_rot"):  # rest pose rotation around the pivot; motion is added on top
            rig.rotation_euler = [math.radians(v) for v in ps["rest_rot"]]
        main = objs[0]
        main.location = at - pivot
        main.parent = rig
        key = ps.get("color", "primary")
        if ps.get("finish"):  # per-part material tweak, e.g. dark matte holes: {"sheen_weight": 0}
            fk = key + "|" + json.dumps(ps["finish"], sort_keys=True)
            if fk not in mats:
                mats[fk] = puffy_lib.make_clay_material(fk, spec["palette"][key], dict(preset["material"], **ps["finish"]))
            key = fk
        for o in objs:
            o.data.materials.append(mats[key])
            meshes.append(o)  # every object counts for framing / safe margin
        if ps.get("inner_color"):  # lathe faces flagged as inner (material slot 1)
            objs[0].data.materials.append(mats[ps["inner_color"]])
        rigs[ps["name"]] = rig
    # hierarchy after all rigs exist. Offsets come from the DESIGN-space pivots (upright model),
    # never from already-reparented objects (multi-level chains: stem -> clapper -> bell).
    pivots = {ps["name"]: Vector(ps.get("pivot", ps.get("at", (0, 0, 0)))) for ps in spec["parts"]}
    for ps in spec["parts"]:
        if ps.get("parent"):
            child = rigs[ps["name"]]
            child.parent = rigs[ps["parent"]]
            child.location = pivots[ps["name"]] - pivots[ps["parent"]]
    return rigs, meshes


# ---------------------------------------------------------------- geometry sampling

def world_points(meshes, frames, stride=1):
    sc = bpy.context.scene
    pts = {}
    for f in frames:
        sc.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        chunks = []
        for o in meshes:
            ev = o.evaluated_get(dg)
            me = ev.to_mesh()
            n = len(me.vertices)
            if n:
                co = np.empty(n * 3, dtype=np.float32)
                me.vertices.foreach_get("co", co)
                co = co.reshape(-1, 3)[::stride]
                M = np.array(ev.matrix_world, dtype=np.float32)
                chunks.append(co @ M[:3, :3].T + M[:3, 3])
            ev.to_mesh_clear()
        pts[f] = np.concatenate(chunks)
    return pts


class Cam:
    def __init__(self, yaw, pitch, lens, aspect):
        y, p = math.radians(yaw), math.radians(pitch)
        self.dir = np.array([math.cos(p) * math.sin(y), -math.cos(p) * math.cos(y), math.sin(p)])
        self.lens, self.aspect = lens, aspect
        self.dist, self.target = 10.0, np.zeros(3)
        self.shift = np.zeros(2)

    def basis(self):
        fwd = -self.dir
        right = np.cross(fwd, [0, 0, 1.0]); right /= np.linalg.norm(right)
        up = np.cross(right, fwd)
        return right, up, fwd

    def project(self, P):
        pos = self.target + self.dir * self.dist
        r, u, f = self.basis()
        d = P - pos
        x, y, z = d @ r, d @ u, d @ f
        k = self.lens / SENSOR
        nx = k * x / z + 0.5 - self.shift[0]
        ny = k * y / z * self.aspect + 0.5 - self.shift[1] * self.aspect
        return nx, ny

    def fit(self, P, margin):
        self.target = (P.min(0) + P.max(0)) / 2
        R = np.linalg.norm(P - self.target, axis=1).max()
        self.dist = R * 6
        self.shift[:] = 0
        allow = 1 - 2 * margin
        for _ in range(8):
            nx, ny = self.project(P)
            need = max((nx.max() - nx.min()) / allow, (ny.max() - ny.min()) / allow)
            self.dist *= need
            self.shift[:] = 0
            nx, ny = self.project(P)
            self.shift[0] = (nx.max() + nx.min()) / 2 - 0.5
            self.shift[1] = ((ny.max() + ny.min()) / 2 - 0.5) / self.aspect
        return R

    def apply(self, cam_obj):
        pos = self.target + self.dir * self.dist
        cam_obj.location = pos.tolist()
        cam_obj.rotation_euler = Vector((-self.dir).tolist()).to_track_quat("-Z", "Y").to_euler()
        c = cam_obj.data
        c.lens, c.sensor_width, c.sensor_fit = self.lens, SENSOR, "HORIZONTAL"
        c.shift_x, c.shift_y = float(self.shift[0]), float(self.shift[1])
        c.clip_start, c.clip_end = self.dist * 0.05, self.dist * 10


def setup_lights(preset, cam, R):
    cam_yaw = math.degrees(math.atan2(cam.dir[0], -cam.dir[1]))
    for L in preset["lights"]:
        az, el = math.radians(cam_yaw + L["azimuth"]), math.radians(L["elevation"])
        d = np.array([math.cos(el) * math.sin(az), -math.cos(el) * math.cos(az), math.sin(el)])
        dist = L["distance"] * R
        ld = bpy.data.lights.new(L["name"], "AREA")
        ld.shape = "DISK"
        ld.size = L["size"] * R
        ld.energy = L["power"] * dist * dist
        ld.color = L["color"]
        o = bpy.data.objects.new(L["name"], ld)
        bpy.context.scene.collection.objects.link(o)
        o.location = (cam.target + d * dist).tolist()
        o.rotation_euler = Vector((-d).tolist()).to_track_quat("-Z", "Y").to_euler()


def add_camera(name="cam"):
    cd = bpy.data.cameras.new(name)
    o = bpy.data.objects.new(name, cd)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.scene.camera = o
    return o


# ---------------------------------------------------------------- main

def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", required=True)
    ap.add_argument("--mode", choices=["preview", "motion", "final", "still"], default="preview")
    ap.add_argument("--engine", choices=["eevee", "cycles"], default="eevee")
    ap.add_argument("--frame", type=int, default=1)
    a = ap.parse_args(argv)

    t0 = time.time()
    spec, preset = load(a.spec)
    icon_dir = os.path.dirname(os.path.abspath(a.spec))
    cycle = preset["timing"]["cycle_frames"]
    out_cfg = preset["output"]
    aspect = out_cfg["width"] / out_cfg["height"]
    motions = motion_lib.expand(spec.get("motion", []), cycle)
    errs = motion_lib.validate(motions, cycle)
    if errs:
        print("RESULT " + json.dumps({"ok": False, "errors": errs}))
        return

    sc = reset_scene()
    sc.frame_start, sc.frame_end = 1, cycle
    setup_render(sc, preset, a.mode, a.engine)
    rigs, meshes = build_icon(spec, preset)
    loop_err = motion_lib.bake(rigs, motions, cycle)
    counted = {o.parent.name[4:] for o in meshes if o.parent and o.parent.name.startswith("rig_")}
    missing = [ps["name"] for ps in spec["parts"] if ps["name"] not in counted]
    if missing:  # framing would ignore these parts -> margins would lie
        raise RuntimeError(f"parts not counted for framing: {missing}")

    # framing: fit hero camera to the union of ALL motion frames
    sample = list(range(1, cycle + 1, 2))
    pts = world_points(meshes, sample, stride=2)
    allP = np.concatenate(list(pts.values()))
    cam_p = preset["camera"][spec.get("camera", {}).get("preset", "iso34")]
    cam = Cam(cam_p["yaw"], cam_p["pitch"], cam_p["lens"], aspect)
    R = cam.fit(allP, out_cfg["safe_margin"] + 0.005)
    cam_obj = add_camera()
    cam.apply(cam_obj)
    setup_lights(preset, cam, R)

    # metrics over every sampled frame
    m = {"left": 1, "right": 1, "bottom": 1, "top": 1}
    ux0 = uy0 = 1.0; ux1 = uy1 = 0.0
    for f, P in pts.items():
        nx, ny = cam.project(P)
        m["left"] = min(m["left"], nx.min()); m["right"] = min(m["right"], 1 - nx.max())
        m["bottom"] = min(m["bottom"], ny.min()); m["top"] = min(m["top"], 1 - ny.max())
        ux0, ux1 = min(ux0, nx.min()), max(ux1, nx.max())
        uy0, uy1 = min(uy0, ny.min()), max(uy1, ny.max())
    margins = {k: round(float(v), 4) for k, v in m.items()}
    warnings = []
    if min(margins.values()) < out_cfg["safe_margin"] - 0.01:
        warnings.append("safe margin violated")
    if loop_err > 1e-4:
        warnings.append(f"loop mismatch {loop_err:.5f}")
    result = {"ok": True, "id": spec["id"], "mode": a.mode, "engine": a.engine,
              "parts": len(spec["parts"]), "margins": margins, "loop_err": round(loop_err, 6),
              "icon_box_ndc": [round(float(v), 4) for v in (ux0, uy0, ux1, uy1)],
              "warnings": warnings}

    if a.mode == "preview":
        pdir = os.path.join(icon_dir, "preview")
        os.makedirs(pdir, exist_ok=True)
        tiles = []
        pf = spec.get("preview_frames") or [1, 1 + cycle // 4, 1 + cycle // 2, 1 + 3 * cycle // 4]
        result["preview_frames"] = pf
        for f in pf[:4]:
            sc.frame_set(f)
            sc.render.filepath = os.path.join(pdir, f"hero_{f:03d}.png")
            bpy.ops.render.render(write_still=True)
            tiles.append(sc.render.filepath)
        sc.frame_set(1)
        p1 = pts[1]
        for view in ("front", "side"):
            vp = preset["camera"][view]
            vc = Cam(vp["yaw"], vp["pitch"], vp["lens"], aspect)
            vc.fit(p1, 0.2)
            vc.apply(cam_obj)
            sc.render.filepath = os.path.join(pdir, f"{view}.png")
            bpy.ops.render.render(write_still=True)
            tiles.append(sc.render.filepath)
        cam.apply(cam_obj)
        result["tiles"] = tiles
        result["safe_margin"] = out_cfg["safe_margin"]
        result["cycle"] = cycle
    elif a.mode == "motion":  # whole cycle, low res, for the HUMAN to judge timing (LLM never opens it)
        mdir = os.path.join(icon_dir, "preview", "motion")
        os.makedirs(mdir, exist_ok=True)
        for old in os.listdir(mdir):
            os.remove(os.path.join(mdir, old))
        sc.eevee.taa_render_samples = 4
        sc.render.filepath = os.path.join(mdir, "m_")
        bpy.ops.render.render(animation=True)
        result["motion_dir"] = mdir
    else:
        pad = out_cfg["region_pad"]
        W, H = out_cfg["width"], out_cfg["height"]
        x0 = max(0, int(math.floor((ux0 - pad) * W)) & ~1)
        x1 = min(W, int(math.ceil((ux1 + pad) * W + 1)) & ~1)
        y0 = max(0, int(math.floor((uy0 - pad) * H)) & ~1)
        y1 = min(H, int(math.ceil((uy1 + pad) * H + 1)) & ~1)
        r = sc.render
        r.use_border = True
        r.use_crop_to_border = (a.mode == "final")
        r.border_min_x, r.border_max_x = x0 / W, x1 / W
        r.border_min_y, r.border_max_y = y0 / H, y1 / H
        result["region"] = [round(v, 4) for v in (r.border_min_x, r.border_min_y, r.border_max_x, r.border_max_y)]
        if a.mode == "still":
            sc.frame_set(a.frame)
            r.filepath = os.path.join(icon_dir, "preview", f"still_{a.engine}_{a.frame:03d}.png")
            os.makedirs(os.path.dirname(r.filepath), exist_ok=True)
            bpy.ops.render.render(write_still=True)
            result["still"] = r.filepath
        else:
            fdir = os.path.join(icon_dir, "frames")
            os.makedirs(fdir, exist_ok=True)
            for old in os.listdir(fdir):
                if old.endswith(".png") or old == "_crop.json":
                    os.remove(os.path.join(fdir, old))
            crop_meta = {"width": W, "height": H, "x": x0, "y": H - y1, "crop_w": x1 - x0, "crop_h": y1 - y0}
            json.dump(crop_meta, open(os.path.join(fdir, "_crop.json"), "w"), indent=2)
            bpy.ops.wm.save_as_mainfile(filepath=os.path.join(icon_dir, "scene.blend"), compress=True)
            r.filepath = os.path.join(fdir, "frame_")
            r.use_file_extension = True
            bpy.ops.render.render(animation=True)
            result["frames_dir"] = fdir
            result["frames"] = len([x for x in os.listdir(fdir) if x.endswith(".png")])
            result["crop"] = crop_meta
    result["seconds"] = round(time.time() - t0, 1)
    print("RESULT " + json.dumps(result))


if __name__ == "__main__":
    try:
        main()
    except Exception as ex:  # one-line error for the orchestrator
        import traceback
        tb = traceback.format_exc().strip().splitlines()[-3:]
        print("RESULT " + json.dumps({"ok": False, "errors": [str(ex)], "trace": tb}))
