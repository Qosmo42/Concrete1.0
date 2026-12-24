"""Auto-QC for a final .mov -> qc_report.json + qc_alpha_sheet.png."""
import json
import os
import subprocess

import cv2
import numpy as np


def _probe(mov):
    out = subprocess.run(["ffprobe", "-v", "error", "-count_packets", "-show_entries",
                          "stream=codec_type,codec_name,profile,pix_fmt,width,height,r_frame_rate,nb_read_packets"
                          ":format=duration,size", "-of", "json", mov],
                         capture_output=True, text=True, check=True).stdout
    return json.loads(out)


def _frames(mov, w, h):
    """Stream decoded RGBA frames at reduced size."""
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", mov, "-vf", f"scale={w}:{h}:flags=area",
                          "-f", "rawvideo", "-pix_fmt", "rgba", "-"],
                         stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    n = w * h * 4
    try:
        while True:
            buf = p.stdout.read(n)
            if len(buf) < n:
                break
            yield np.frombuffer(buf, np.uint8).reshape(h, w, 4)
    finally:  # caller may stop early (one cycle is enough)
        p.kill()
        p.wait()


def _grab(mov, idx, fps):
    out = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{idx / fps:.4f}", "-i", mov, "-frames:v", "1",
                          "-f", "rawvideo", "-pix_fmt", "rgba", "-"], capture_output=True, check=True).stdout
    return out


def _checker(h, w, s=64):
    y, x = np.mgrid[0:h, 0:w]
    c = (((x // s) + (y // s)) % 2).astype(np.float32)
    return np.dstack([0.6 + 0.25 * c] * 3)


def _fringe_ratio(rgba):
    """Share of edge pixels whose colour differs strongly from nearby solid pixels (halo)."""
    a = rgba[..., 3].astype(np.float32) / 255
    rgb = rgba[..., :3].astype(np.float32)
    solid = (a > 0.98).astype(np.float32)
    k = (9, 9)
    num = cv2.blur(rgb * solid[..., None], k)
    den = cv2.blur(solid, k)[..., None]
    ref = num / np.maximum(den, 1e-4)
    edge = (a > 0.08) & (a < 0.9) & (den[..., 0] > 0.05)
    if edge.sum() == 0:
        return 0.0
    lum = lambda c: c @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    d = np.abs(lum(rgb) - lum(ref))[edge]
    return float((d > 70).mean())


def run(mov, qc_dir, cfg):
    os.makedirs(qc_dir, exist_ok=True)
    fail, info = [], {}
    pr = _probe(mov)
    vs = [s for s in pr["streams"] if s["codec_type"] == "video"]
    aus = [s for s in pr["streams"] if s["codec_type"] == "audio"]
    v = vs[0]
    dur, size = float(pr["format"]["duration"]), int(pr["format"]["size"])
    fps_num, fps_den = map(int, v["r_frame_rate"].split("/"))
    fps = fps_num / fps_den
    cycle = cfg["cycle_frames"]
    exp_dur = cycle * cfg["loops"] / cfg["fps"]
    info.update(codec=v["codec_name"], profile=v.get("profile"), pix_fmt=v["pix_fmt"], size=[v["width"], v["height"]],
                fps=v["r_frame_rate"], duration=dur, mb=round(size / 2**20, 1), frames=int(v.get("nb_read_packets", 0)))
    if v["codec_name"] != "prores" or v.get("profile") != "4444":
        fail.append("codec/profile not prores 4444")
    if v["pix_fmt"] not in ("yuva444p10le", "yuva444p12le"):
        fail.append(f"pix_fmt {v['pix_fmt']} has no alpha")
    if [v["width"], v["height"]] != [cfg["width"], cfg["height"]]:
        fail.append("resolution")
    if abs(fps - cfg["fps"]) > 1e-3:
        fail.append("fps")
    if abs(dur - exp_dur) > 0.05 or not (5.0 <= dur <= 60.0):
        fail.append(f"duration {dur}")
    if size >= 3.9 * 2**30:
        fail.append("file > 3.9GB")
    if aus:
        fail.append("audio track present")

    # streaming checks at 1/8 resolution: safe margin, motion continuity at the seam
    w, h = cfg["width"] // 8, cfg["height"] // 8
    m = cfg["safe_margin"]
    worst = {"left": 1.0, "right": 1.0, "top": 1.0, "bottom": 1.0}
    diffs, prev, empty = [], None, 0
    for i, fr in enumerate(_frames(mov, w, h)):
        if i > cycle:  # one cycle + seam frame is enough (others are byte copies)
            break
        al = fr[..., 3] > 5
        if not al.any():
            empty += 1
        else:
            ys, xs = np.where(al)
            worst["left"] = min(worst["left"], xs.min() / w)
            worst["right"] = min(worst["right"], 1 - (xs.max() + 1) / w)
            worst["top"] = min(worst["top"], ys.min() / h)
            worst["bottom"] = min(worst["bottom"], 1 - (ys.max() + 1) / h)
        if prev is not None:
            diffs.append(float(np.abs(fr.astype(np.int16) - prev).mean()))
        prev = fr.astype(np.int16)
    info["margins"] = {k: round(v, 4) for k, v in worst.items()}
    if empty:
        fail.append(f"{empty} empty frames")
    if min(worst.values()) < m - 0.015:
        fail.append(f"safe margin < {m}")
    if len(diffs) >= cycle:
        seam = diffs[cycle - 1]  # frame cycle -> cycle+1 (= frame 1)
        body = np.array(diffs[:cycle - 1])
        med = float(np.median(body)) if len(body) else 0.0
        info["seam_diff"], info["median_diff"] = round(seam, 4), round(med, 4)
        if med > 0.02 and seam > 3.0 * max(body.max(), 1e-6):
            fail.append("loop seam jump")
        # a still seam is only a hitch if the frames around it are moving (story holds are fine)
        before = diffs[cycle - 2]
        after = diffs[cycle] if len(diffs) > cycle else diffs[0]
        if seam < 1e-3 and min(before, after) > 0.02:
            fail.append("duplicate frame at seam (motion hitch)")
        if (body < 1e-3).sum() > 0 and med > 0.02:
            info["static_frames"] = int((body < 1e-3).sum())

    # alpha sheet: 4 key frames over white / black / checker + fringe metric (full res)
    W, H = cfg["width"], cfg["height"]
    rows, fr_ratio = [], 0.0
    for idx in (0, cycle // 4, cycle // 2, 3 * cycle // 4):
        raw = _grab(mov, idx, cfg["fps"])
        rgba = np.frombuffer(raw, np.uint8).reshape(H, W, 4)
        fr_ratio = max(fr_ratio, _fringe_ratio(rgba))
        ys, xs = np.where(rgba[..., 3] > 5)
        if len(xs) == 0:
            continue
        pad = 40
        crop = rgba[max(ys.min() - pad, 0):ys.max() + pad, max(xs.min() - pad, 0):xs.max() + pad]
        a = crop[..., 3:4].astype(np.float32) / 255
        c = crop[..., :3].astype(np.float32) / 255
        tiles = []
        for bg in (np.ones_like(c), np.zeros_like(c), _checker(*c.shape[:2])):
            comp = c * a + bg * (1 - a)
            t = cv2.resize((comp * 255).astype(np.uint8), (320, int(320 * c.shape[0] / c.shape[1])))
            tiles.append(t)
        hh = min(t.shape[0] for t in tiles)
        rows.append(np.hstack([t[:hh] for t in tiles]))
    if rows:
        hh = min(r.shape[0] for r in rows)
        sheet = np.vstack([r[:hh] for r in rows])
        cv2.imwrite(os.path.join(qc_dir, "qc_alpha_sheet.png"), cv2.cvtColor(sheet, cv2.COLOR_RGB2BGR))
    info["fringe_ratio"] = round(fr_ratio, 4)
    if fr_ratio > 0.03:
        fail.append(f"alpha fringe {fr_ratio:.3f}")

    report = {"qc": "FAIL" if fail else "PASS", "fail": fail, "info": info}
    json.dump(report, open(os.path.join(qc_dir, "qc_report.json"), "w"), indent=2)
    return report
