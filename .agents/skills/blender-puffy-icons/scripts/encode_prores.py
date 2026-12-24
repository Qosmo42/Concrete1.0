"""PNG cycle -> ProRes 4444 alpha cycle.mov -> stream-copy concat xN (frame exact)."""
import json
import os
import subprocess


def encode(frames_dir, out_mov, fps=30, loops=3):
    frames_dir, out_mov = os.path.abspath(frames_dir), os.path.abspath(out_mov)
    os.makedirs(os.path.dirname(out_mov), exist_ok=True)
    cycle = os.path.join(frames_dir, "_cycle.mov")
    lst = os.path.join(frames_dir, "_list.txt")
    vf = "scale=out_color_matrix=bt709:out_range=tv,format=yuva444p10le"
    crop_file = os.path.join(frames_dir, "_crop.json")
    if os.path.exists(crop_file):
        c = json.load(open(crop_file, encoding="utf-8"))
        # Pad in RGBA first so transparent border is exact 0x00000000 before BT.709 YUVA conversion
        vf = f"pad={c['width']}:{c['height']}:{c['x']}:{c['y']}:color=0x00000000,{vf}"
    subprocess.run([
        "ffmpeg", "-v", "error", "-y", "-framerate", str(fps), "-start_number", "1",
        "-i", os.path.join(frames_dir, "frame_%04d.png"),
        "-vf", vf,
        "-c:v", "prores_ks", "-profile:v", "4", "-vendor", "apl0", "-alpha_bits", "16",
        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
        "-an", cycle], check=True)
    with open(lst, "w") as fh:
        fh.write(("file '%s'\n" % cycle.replace("\\", "/")) * loops)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst,
                    "-c", "copy", out_mov], check=True)
    os.remove(lst)
    os.remove(cycle)
    return out_mov


def review_mp4(mov, out_mp4, bg="0x34343c"):
    """Light H.264 720p over a neutral background, for human review only (not for upload)."""
    os.makedirs(os.path.dirname(os.path.abspath(out_mp4)), exist_ok=True)
    subprocess.run([
        "ffmpeg", "-v", "error", "-y", "-i", mov,
        "-filter_complex", f"color=c={bg}:s=1280x720:r=30[bg];[0:v]scale=1280:720[fg];"
                           "[bg][fg]overlay=shortest=1,format=yuv420p",
        "-c:v", "libx264", "-crf", "20", "-preset", "fast", "-an", out_mp4], check=True)
    return out_mp4
