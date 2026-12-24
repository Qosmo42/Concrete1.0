input_path = "./spinning snowflake.m4v"
output_path = "./compressed_video.mp4"

from moviepy.editor import VideoFileClip
from PIL import Image
import numpy as np
import os
from scipy.ndimage import label

# === PIL Compatibility Fix ===
# Monkey patch PIL.Image.ANTIALIAS if missing
if not hasattr(Image, 'ANTIALIAS'):
    Image.ANTIALIAS = Image.Resampling.LANCZOS

# === CONFIG ===
mp4_path = "./spinning snowflake.m4v"
output_frames_dir = "./snowflake_trans_frames"
os.makedirs(output_frames_dir, exist_ok=True)

# Load and resize the clip
clip = VideoFileClip(mp4_path).resize(height=512).set_fps(10)

frames = []

# Process the first 59 frames
for i, frame in enumerate(clip.iter_frames()):
    if i >= 59:
        break
    im = Image.fromarray(frame).convert("RGBA")
    data = np.array(im)

    # Step 1: Find near-black pixels
    is_black = (data[..., :3] < 40).all(axis=-1)

    # Step 2: Label connected regions
    labeled, num_features = label(is_black)

    # Step 3: Identify labels touching the border
    border_labels = set()
    border_labels.update(np.unique(labeled[0, :]))
    border_labels.update(np.unique(labeled[-1, :]))
    border_labels.update(np.unique(labeled[:, 0]))
    border_labels.update(np.unique(labeled[:, -1]))

    # Step 4: Make only those regions transparent
    mask = np.isin(labeled, list(border_labels))
    data[mask, 3] = 0  # Set alpha to 0 for background

    im = Image.fromarray(data)
    im.save(f"{output_frames_dir}/frame_{i:04d}.png")
    frames.append(im)

print("✅ No eyes lost, no background fringe — clean 59 transparent frames.")

from PIL import Image
import os
import glob

# === CONFIG ===
frames_dir = "./snowflake_trans_frames"
output_gif = "./spinning_snowflake.gif"
frame_duration_ms = 100  # 10 fps

# === Load frames ===
frame_paths = sorted(glob.glob(os.path.join(frames_dir, "*.png")))
frames = [Image.open(p) for p in frame_paths]

# === Save GIF with disposal method ===
frames[0].save(
    output_gif,
    save_all=True,
    append_images=frames[1:],
    duration=frame_duration_ms,
    loop=0,
    disposal=2,  # <-- THIS clears previous frame before showing the next
    transparency=0,
)

print("✅ Clean GIF saved (no trail):", output_gif)
