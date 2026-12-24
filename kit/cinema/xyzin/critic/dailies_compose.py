"""Ratings-board composite per clip: 3/4 | side | in-game back (640x640 each) -> loops x3 at normal speed, one-shots normal then
half speed, then the graph vs the reference as a 4 s still. Labels burned in.
    python dailies_compose.py <renders_dir> <graphs_dir> <out_dir> <meta.json> <version> [clip ...]
renders: <clip>_<Cam34|CamSide|CamBack>_*.mp4 (gs_job_render.py); graphs: <clip>_graph.png; meta: gs_set.export()'s meta.
A clip with a <clip>_CamMenu_*.mp4 render (played in front of the camera, like the guide fairy's book menu) shows that
in-game view instead of the back view."""
import json
import os
import subprocess
import sys

FONT = os.environ.get('DAILIES_FONT', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')   # Windows: C\:/Windows/Fonts/arial.ttf
FFMPEG = os.environ.get('FFMPEG', 'ffmpeg')                                               # Windows: imageio_ffmpeg.get_ffmpeg_exe()
CAMS = [('Cam34', '3/4 view'), ('CamSide', 'side view'), ('CamBack', 'back view (in game)')]
MENU = ('CamMenu', 'menu view (in game)')


def cams(rd, clip):
    return CAMS[:2] + [MENU] if any(f.startswith(f'{clip}_CamMenu_') for f in os.listdir(rd)) else CAMS


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode: raise RuntimeError(r.stderr[-2000:])


def find(rd, clip, cam):
    for f in os.listdir(rd):
        if f.startswith(f'{clip}_{cam}_') and f.endswith('.mp4'): return os.path.join(rd, f)
    raise FileNotFoundError(clip + cam)


def compose(rd, gd, od, clip, loop, title):
    os.makedirs(od, exist_ok=True)
    tmp = os.path.join(od, f'_{clip}')
    os.makedirs(tmp, exist_ok=True)
    ins, cs = [], cams(rd, clip)
    for cam, _ in cs: ins += ['-i', find(rd, clip, cam)]
    lab = ''.join(f"[{i}:v]drawtext=fontfile={FONT}:text='{name}':x=12:y=10:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.45:boxborderw=6[v{i}];"
                  for i, (_, name) in enumerate(cs))
    stack = os.path.join(tmp, 'stack.mp4')
    run([FFMPEG, '-y', *ins, '-filter_complex', lab + "[v0][v1][v2]hstack=inputs=3,drawtext=fontfile=" + FONT +
         f":text='{title}':x=w-tw-14:y=h-th-12:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.45:boxborderw=6,fps=60[o]",
         '-map', '[o]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', stack])
    parts = []
    if loop:
        loop3 = os.path.join(tmp, 'loop3.mp4')
        run([FFMPEG, '-y', '-stream_loop', '2', '-i', stack, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', loop3]); parts.append(loop3)
    else:
        half = os.path.join(tmp, 'half.mp4')
        run([FFMPEG, '-y', '-i', stack, '-vf', "setpts=2.0*PTS,drawtext=fontfile=" + FONT +
             ":text='half speed':x=(w-tw)/2:y=10:fontsize=24:fontcolor=yellow:box=1:boxcolor=black@0.5:boxborderw=6,fps=60",
             '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', half]); parts += [stack, half]
    g = os.path.join(gd, f'{clip}_graph.png')
    if os.path.exists(g):
        gv = os.path.join(tmp, 'graph.mp4')
        run([FFMPEG, '-y', '-loop', '1', '-t', '4', '-i', g, '-vf',
             'scale=1920:640:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=1920:640:(ow-iw)/2:(oh-ih)/2:white,fps=60,format=yuv420p',
             '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', gv]); parts.append(gv)
    lst = os.path.join(tmp, 'list.txt')   # absolute paths: concat resolves relative ones against the list's folder
    open(lst, 'w').write(''.join(f"file '{os.path.abspath(p)}'\n" for p in parts))
    out = os.path.join(od, f'{clip}_dailies.mp4')
    run([FFMPEG, '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '21', '-movflags', '+faststart', out])
    return out


if __name__ == '__main__':
    rd, gd, od, meta_path, ver = sys.argv[1:6]
    meta = json.load(open(meta_path))
    for c in sys.argv[6:] or list(meta):
        m = meta[c]   # no ':' in drawtext text (it ends the option)
        print(compose(rd, gd, od, c, m['loop'], f"{c} {ver}   {m['frames']} f at 60 fps   ref = {m['ref']}"), flush=True)
