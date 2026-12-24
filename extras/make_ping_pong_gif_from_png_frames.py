import os
from PIL import Image
import matplotlib.pyplot as plt
from matplotlib.animation import FuncAnimation, PillowWriter

# === CONFIG ===
IMG_FRAME_DIR = "./snowflake_trans_frames"
OUTPUT_GIF = "./snowflake_grid_pingpong.gif"
GRID_ROWS = 3
GRID_COLS = 3
FPS = 15

# === Load image frames ===
img_paths = sorted([
    os.path.join(IMG_FRAME_DIR, f)
    for f in os.listdir(IMG_FRAME_DIR) if f.endswith(".png")
])
img_frames = [Image.open(p).convert("RGBA") for p in img_paths[:59]]

# Add reverse for "ping-pong" effect
img_frames += img_frames[-2::-1]  # Exclude duplicate center frame

# === Setup plot ===
fig, ax = plt.subplots(figsize=(6, 6))
ax.set_xlim(0, GRID_COLS)
ax.set_ylim(0, GRID_ROWS)
ax.axis("off")

positions = [(x, y) for y in range(GRID_ROWS) for x in range(GRID_COLS)]

def update(frame_idx):
    ax.clear()
    ax.set_xlim(0, GRID_COLS)
    ax.set_ylim(0, GRID_ROWS)
    ax.axis("off")

    frame = img_frames[frame_idx % len(img_frames)]
    for x, y in positions:
        ax.imshow(frame, extent=[x, x+1, y, y+1])
    return []

ani = FuncAnimation(fig, update, frames=len(img_frames), interval=1000/FPS, blit=False)
plt.close()

# === Save as GIF ===
ani.save(OUTPUT_GIF, writer=PillowWriter(fps=FPS))
print("✅ Saved ping-pong snowflake grid GIF:", OUTPUT_GIF)
