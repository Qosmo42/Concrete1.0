"""Single entry point. Every command prints ONE JSON line; full logs go to <icon>/logs/.

  python pipeline.py doctor                                 # verify Blender, FFmpeg & Python deps
  python pipeline.py preview icons/01_security_padlock      # cheap loop (LLM reviews this)
  python pipeline.py motion  icons/01_security_padlock      # low-res MP4 of the motion, for the user
  python pipeline.py still   icons/01_security_padlock --engine cycles --frame 1
  python pipeline.py final   icons/01_security_padlock      # render -> encode -> QC -> CSV (no LLM)
  python pipeline.py encode|qc|csv icons/01_security_padlock  # single stages
"""
import argparse
import glob
import json
import os
import shutil
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.dirname(HERE)
sys.path.insert(0, HERE)


def find_blender():
    env = os.environ.get("BLENDER")
    if env and os.path.isfile(env):
        return env
    found = shutil.which("blender")
    if found:
        return found
    candidates = [
        r"C:\Program Files\Blender Foundation\Blender *\blender.exe",
        r"D:\App\Blender*\blender.exe",
        "/Applications/Blender.app/Contents/MacOS/Blender",
        "/usr/bin/blender",
        "/usr/local/bin/blender",
        "/snap/bin/blender",
    ]
    for pat in candidates:
        hits = sorted(glob.glob(pat), reverse=True)
        if hits:
            return hits[0]
    return env or "blender"


BLENDER = find_blender()


def project_root(icon_dir):
    return os.path.dirname(os.path.dirname(os.path.abspath(icon_dir)))


def load(icon_dir):
    spec = json.load(open(os.path.join(icon_dir, "spec.json"), encoding="utf-8"))
    preset = json.load(open(os.path.join(SKILL, "presets", "styles", spec.get("style", "puffy_soft_clay") + ".json"),
                            encoding="utf-8"))
    for k, v in spec.get("overrides", {}).items():  # same shallow merge as build.py
        if isinstance(v, dict) and isinstance(preset.get(k), dict):
            preset[k].update(v)
        else:
            preset[k] = v
    return spec, preset


def blender(icon_dir, mode, engine="eevee", frame=1):
    logs = os.path.join(icon_dir, "logs")
    os.makedirs(logs, exist_ok=True)
    cmd = [BLENDER, "-b", "--factory-startup", "-noaudio", "--python", os.path.join(HERE, "build.py"), "--",
           "--spec", os.path.join(icon_dir, "spec.json"), "--mode", mode, "--engine", engine, "--frame", str(frame)]
    p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    open(os.path.join(logs, f"blender_{mode}.log"), "w", encoding="utf-8").write(p.stdout + p.stderr)
    for line in reversed(p.stdout.splitlines()):
        if line.startswith("RESULT "):
            return json.loads(line[7:])
    return {"ok": False, "errors": ["no RESULT line; see logs/blender_%s.log" % mode]}


def contact_sheet(icon_dir, res):
    """1024x512 sheet: row1 = 4 hero frames (motion), row2 = front, side, framing, on-white."""
    from PIL import Image, ImageDraw
    T = 256
    sheet = Image.new("RGB", (4 * T, 2 * T), (52, 52, 60))
    d = ImageDraw.Draw(sheet)
    ims = [Image.open(p).convert("RGBA") for p in res["tiles"]]
    hero, views = ims[:4], ims[4:]
    box = None  # shared crop for hero frames so motion is visible
    for im in hero:
        b = im.getbbox()
        box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))

    def square(b, im, pad=0.08):
        cx, cy = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
        s = max(b[2] - b[0], b[3] - b[1]) * (1 + pad)
        return im.crop((int(cx - s / 2), int(cy - s / 2), int(cx + s / 2), int(cy + s / 2))).resize((T, T), Image.LANCZOS)

    labels = ["f%d" % f for f in res["preview_frames"]]
    for i, im in enumerate(hero):
        tile = Image.new("RGBA", (T, T), (52, 52, 60, 255))
        tile.alpha_composite(square(box, im))
        sheet.paste(tile.convert("RGB"), (i * T, 0))
        d.text((i * T + 6, 4), labels[i], fill=(200, 200, 210))
    for i, im in enumerate(views):
        tile = Image.new("RGBA", (T, T), (52, 52, 60, 255))
        tile.alpha_composite(square(im.getbbox(), im))
        sheet.paste(tile.convert("RGB"), (i * T, T))
        d.text((i * T + 6, T + 4), ["front", "side"][i], fill=(200, 200, 210))
    # framing tile: full 16:9 frame with safe-margin box on checker
    fw, fh = T, int(T * 9 / 16)
    fr = Image.new("RGBA", hero[0].size, (90, 90, 100, 255))
    fr.alpha_composite(hero[0])
    fr = fr.resize((fw, fh), Image.LANCZOS)
    fd = ImageDraw.Draw(fr)
    m = res["safe_margin"]
    fd.rectangle([fw * m, fh * m, fw * (1 - m), fh * (1 - m)], outline=(255, 80, 80))
    sheet.paste(fr.convert("RGB"), (2 * T, T + (T - fh) // 2))
    d.text((2 * T + 6, T + 4), "framing", fill=(200, 200, 210))
    white = Image.new("RGBA", (T, T), (255, 255, 255, 255))
    white.alpha_composite(square(box, hero[0]))
    sheet.paste(white.convert("RGB"), (3 * T, T))
    d.text((3 * T + 6, T + 4), "on white", fill=(120, 120, 130))
    out = os.path.join(icon_dir, "preview", "contact_sheet.png")
    sheet.save(out)
    for p in res["tiles"]:
        os.remove(p)
    return out


def cmd_preview(icon_dir, _a):
    t0 = time.time()
    res = blender(icon_dir, "preview")
    if not res.get("ok"):
        return res
    res["sheet"] = contact_sheet(icon_dir, res)
    res.pop("tiles", None)
    json.dump(res, open(os.path.join(icon_dir, "preview", "metrics.json"), "w"), indent=2)
    res["seconds"] = round(time.time() - t0, 1)
    return res


def cmd_motion(icon_dir, _a):
    """Low-res full-cycle MP4 (looped like the final) for the user to judge timing. ~1 min."""
    import shutil
    r = blender(icon_dir, "motion")
    if not r.get("ok"):
        return r
    _, preset = load(icon_dir)
    t = preset["timing"]
    out = os.path.join(icon_dir, "preview", "motion.mp4")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-stream_loop", str(t["loops"] - 1), "-framerate", str(t["fps"]),
                    "-i", os.path.join(r["motion_dir"], "m_%04d.png"), "-filter_complex",
                    "color=c=0x34343c:s=960x540:r=%d[bg];[bg][0:v]overlay=shortest=1,format=yuv420p" % t["fps"],
                    "-c:v", "libx264", "-crf", "20", "-an", out], check=True)
    shutil.rmtree(r["motion_dir"])
    return {"ok": True, "motion": out, "seconds": r["seconds"]}


def cmd_still(icon_dir, a):
    return blender(icon_dir, "still", a.engine, a.frame)


def _mov(icon_dir, spec):
    return os.path.join(project_root(icon_dir), "exports", f"{spec['id']}_4k_alpha.mov")


def cmd_encode(icon_dir, _a):
    import encode_prores
    spec, preset = load(icon_dir)
    t = preset["timing"]
    mov = encode_prores.encode(os.path.join(icon_dir, "frames"), _mov(icon_dir, spec), t["fps"], t["loops"])
    mp4 = encode_prores.review_mp4(mov, os.path.join(icon_dir, "qc", "review.mp4"))
    return {"ok": True, "mov": mov, "review": mp4}


def cmd_qc(icon_dir, _a):
    import qc_check
    spec, preset = load(icon_dir)
    cfg = dict(preset["timing"], **preset["output"])
    rep = qc_check.run(_mov(icon_dir, spec), os.path.join(icon_dir, "qc"), cfg)
    return {"ok": rep["qc"] == "PASS", "qc": rep["qc"], "fail": rep["fail"]}


def cmd_csv(icon_dir, _a):
    import export_csv
    spec, _ = load(icon_dir)
    csv_path = os.path.join(project_root(icon_dir), "exports", "adobe_stock_metadata.csv")
    errs = export_csv.upsert(csv_path, os.path.basename(_mov(icon_dir, spec)), spec.get("meta", {}))
    return {"ok": not errs, "csv": csv_path, "warnings": errs}


def cmd_final(icon_dir, a):
    t0 = time.time()
    out = {"id": os.path.basename(os.path.abspath(icon_dir))}
    r = blender(icon_dir, "final", a.engine)
    if not r.get("ok"):
        return dict(out, ok=False, stage="render", errors=r.get("errors"))
    _, preset = load(icon_dir)
    if r["frames"] != preset["timing"]["cycle_frames"]:
        return dict(out, ok=False, stage="render", errors=[f"{r['frames']} frames rendered"])
    out["render_s"] = r["seconds"]
    cmd_encode(icon_dir, a)
    q = cmd_qc(icon_dir, a)
    c = cmd_csv(icon_dir, a)
    out.update(ok=q["ok"], qc=q["qc"], fail=q["fail"], csv_warnings=c["warnings"],
               total_s=round(time.time() - t0, 1))
    return out


def cmd_doctor(_icon_dir, _a):
    """Check Blender, FFmpeg/ffprobe (prores_ks), and Python packages."""
    checks = {"blender": None, "ffmpeg": None, "ffprobe": None, "prores_ks": False, "python_pkgs": {}}
    errs = []
    if shutil.which(BLENDER) or os.path.isfile(BLENDER):
        try:
            ver = subprocess.run([BLENDER, "--version"], capture_output=True, text=True, check=True).stdout.splitlines()[0]
            checks["blender"] = {"path": BLENDER, "version": ver.strip()}
        except Exception as ex:
            errs.append(f"blender failed: {ex}")
    else:
        errs.append("blender not found (install Blender 5.1+ or set BLENDER env var)")
    for tool in ("ffmpeg", "ffprobe"):
        p = shutil.which(tool)
        checks[tool] = p
        if not p:
            errs.append(f"{tool} not found on PATH")
    if checks["ffmpeg"]:
        enc = subprocess.run(["ffmpeg", "-hide_banner", "-encoders"], capture_output=True, text=True).stdout
        checks["prores_ks"] = "prores_ks" in enc
        if not checks["prores_ks"]:
            errs.append("ffmpeg build missing prores_ks encoder")
    for pkg in ("PIL", "cv2", "numpy"):
        try:
            __import__(pkg)
            checks["python_pkgs"][pkg] = True
        except ImportError:
            checks["python_pkgs"][pkg] = False
            errs.append(f"missing python package: {pkg} (pip install -r requirements.txt)")
    return {"ok": not errs, "checks": checks, "errors": errs}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["doctor", "preview", "motion", "still", "final", "encode", "qc", "csv"])
    ap.add_argument("icon_dir", nargs="?", default=None)
    ap.add_argument("--engine", choices=["eevee", "cycles"], default="eevee")
    ap.add_argument("--frame", type=int, default=1)
    a = ap.parse_args()
    if a.cmd != "doctor" and not a.icon_dir:
        print(json.dumps({"ok": False, "errors": [f"'{a.cmd}' requires icon_dir"]}))
        return
    fn = globals()["cmd_" + a.cmd]
    try:
        res = fn(a.icon_dir, a)
    except subprocess.CalledProcessError as ex:
        res = {"ok": False, "errors": [f"{ex.cmd[0]} failed ({ex.returncode})"]}
    print(json.dumps(res))


if __name__ == "__main__":
    main()
