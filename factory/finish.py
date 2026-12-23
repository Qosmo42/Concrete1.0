"""Finishing pass for generated cutscene clips: the look and layout of the viral PS2 cutscene memes.

9:16 canvas, black bars, 4:3 picture in the middle, optional top text in the upper bar, plain white subtitle
inside the picture, early-2000s grade (lower detail, fewer colours, soft glow, grain), slight slow-down,
a held last frame for the punchline, and a quiet ambient pad.
"""
import pathlib, subprocess, tempfile
from PIL import Image, ImageDraw, ImageFont

W, H = 1080, 1920
PW, PH = 1080, 810
PY = (H - PH) // 2
FONT = str(pathlib.Path(__file__).parent / "cutscene" / "Inter.ttf")


def _font(size, weight):
    f = ImageFont.truetype(FONT, size)
    try:
        f.set_variation_by_axes([size if size < 32 else 32, weight])   # Inter axes: opsz, wght
    except Exception:
        pass
    return f


def _wrap(d, text, font, width):
    lines, cur = [], ""
    for w in text.split():
        t = f"{cur} {w}".strip()
        if d.textlength(t, font=font) <= width or not cur:
            cur = t
        else:
            lines.append(cur)
            cur = w
    return lines + ([cur] if cur else [])


def overlay(top, line, path):
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if top:
        f = _font(56, 800)
        ls = _wrap(d, top, f, W - 140)
        y = PY - 50 - 68 * len(ls)
        for ln in ls:
            d.text(((W - d.textlength(ln, font=f)) / 2, y), ln, font=f, fill="white")
            y += 68
    if line:
        f = _font(44, 600)
        ls = _wrap(d, line, f, PW - 120)
        y = PY + PH - 40 - 54 * len(ls)
        for ln in ls:
            x = (W - d.textlength(ln, font=f)) / 2
            d.text((x + 3, y + 3), ln, font=f, fill=(0, 0, 0, 190))
            d.text((x, y), ln, font=f, fill="white")
            y += 54
    img.save(path)


def finish(clip, out, top="", line="", line_at=1.6, slow=1.25, hold=3.0):
    """clip: raw generated video. line appears at line_at seconds and stays to the end."""
    with tempfile.TemporaryDirectory() as td:
        ov = pathlib.Path(td) / "ov.png"
        ovt = pathlib.Path(td) / "ovtop.png"
        overlay(top, line, ov)
        overlay(top, "", ovt)
        dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(clip)],
                                   capture_output=True, text=True).stdout) * slow + hold
        grade = (f"setpts={slow}*PTS,fps=30,tpad=stop_mode=clone:stop_duration={hold},"
                 f"scale={PW}:{PH}:force_original_aspect_ratio=increase,crop={PW}:{PH},"
                 "scale=480:360:flags=bilinear,scale=1080:810:flags=bicubic,"           # softer, early-2000s detail level
                 "eq=contrast=1.06:saturation=1.12:gamma=1.04,"
                 "format=rgb24,lutrgb=r='bitand(val,248)':g='bitand(val,248)':b='bitand(val,248)',"
                 "split[a][b];[b]gblur=sigma=18,eq=brightness=0.02[g];[a][g]blend=all_mode=screen:all_opacity=0.28,"
                 "noise=alls=5:allf=t")
        pad = ("0.06*sin(2*PI*110*t)+0.045*sin(2*PI*164.8*t)*(0.6+0.4*sin(2*PI*0.13*t))"
               "+0.04*sin(2*PI*220*t)+0.03*sin(2*PI*261.6*t)*(0.5+0.5*sin(2*PI*0.21*t))")
        fc = (f"[0:v]{grade}[p];color=black:s={W}x{H}:r=30:d={dur:.2f}[bg];[bg][p]overlay=0:{PY}[v0];"
              f"[v0][1:v]overlay=0:0:enable='lt(t,{line_at})'[v1];[v1][2:v]overlay=0:0:enable='gte(t,{line_at})',format=yuv420p[v];"
              f"[3:a]lowpass=f=1300,aecho=0.8:0.6:420|780:0.35|0.25,afade=t=in:d=1,afade=t=out:st={dur - 1.5:.2f}:d=1.5,volume=1.5[a]")
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(clip), "-loop", "1", "-i", str(ovt), "-loop", "1", "-i", str(ov),
                        "-f", "lavfi", "-i", f"aevalsrc='{pad}':s=44100:d={dur:.2f}",
                        "-filter_complex", fc, "-map", "[v]", "-map", "[a]", "-t", f"{dur:.2f}",
                        "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-c:a", "aac", "-b:a", "96k",
                        "-movflags", "+faststart", str(out)], check=True)
    return round(dur, 1)
