# Flip One Bit

**SHRINCS-Explained-X.mp4** is the social export. **SHRINCS-Explained-Master.mp4** is the higher-resolution copy. Both are 20 seconds at 60 fps, with the original stereo score. **SHRINCS-Cover.jpg** is an opening still.

## What the camera follows

The drum carries the 580-byte signature from the site's default stateful example. Its final bit flips from 0 to 1. Of the 128 tiles in the dial above it, exactly 65 turn over. Each red tile marks a bit that differs between the two rebuilt roots in this example.

The dial settles into the root of the FXMSS diagram. The shot then replays the same change using two captures of the app's Verification lesson. The pointer and camera movement are animated. The site's six-node mark rises out of the header at the end.

## Rebuild

Run these from the project root with the app's dependencies installed. The renderer uses macOS, Metal, the Apple command line tools, Python 3.12 with Pillow, woff2_decompress, and FFmpeg with libx264. Captures and a 48 kHz WAV are already included.

```sh
node teaser/production/verify.mjs
zsh teaser/production/export.sh
```

The first command checks the signature, changed bits, roots, and verdicts against the lesson with Node 24. The second rebuilds the type plates, compiles the renderer, and replaces both MP4s and the cover. Intermediate files go in `teaser/work/`.

The camera and motion are in `production/motion.h`. The Metal shaders live in `production/look.metal`. Edit `production/type.py` to change the copy.

To regenerate the score, run `python3.12 teaser/audio/score.py` with NumPy and SciPy. To refresh the screen textures from a local production build in `dist/`, run `node teaser/capture/capture.mjs --4x` with Chrome installed. If the layout changes, check the camera and click coordinates before exporting.
