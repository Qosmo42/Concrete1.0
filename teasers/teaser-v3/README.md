# SHRINCS · Two ways to sign

This 26-second shot starts on the two signing paths, opens a WOTS+C leaf, climbs the other path from FORS to the stateless root and pulls back into SHRINCS Explained. The short captions are part of the image so they stay visible on mute.

| File | Use |
| --- | --- |
| `SHRINCS-Paths-X.mp4` | 1080 × 1080, 60 fps, H.264 with stereo AAC |
| `SHRINCS-Paths-Master.mp4` | Higher-bitrate 1620 × 1620 version |
| `SHRINCS-Paths-Cover.jpg` | Both paths at 1.25 seconds |

## Timing and sources

| Seconds | What to look for |
| --- | --- |
| 0–2.5 | The public key and the two paths. The underline marks the next camera move. |
| 2.5–5 | Eight WOTS+C keys in the site's unbalanced FXMSS example. The moving rings identify leaf 3. |
| 5–10 | Row 9 starts at position 0. The camera widens to show all 32 chains. Striped cells are the supplied values. The chain tips feed a single hash whose output is the public key for leaf 3. |
| 10–13 | The route from leaf 3 goes up four edges. The camera returns to the shared view. |
| 13–17 | Each FORS tree contributes a root. All ten roots converge at the FORS public key. |
| 17–22 | The dashed WOTS-TW links and solid Merkle edges trace the selected route through five XMSS layers. |
| 22–26 | Both paths reunite in the frame. The 3D example folds away to show the site's actual homepage and its path selection. |

The film uses separate examples from the site as a visual guide. The homepage uses balanced FXMSS. Leaf 3 and its 32 starting positions come from the unbalanced FXMSS lesson. The hash-chain animation follows the lesson’s public-key recovery sequence. The stateless route uses the bundled stateless sample. The lower levels of the large trees are drawn as groups, as in the site's diagrams.

## Production

Run `zsh teaser-v3/production/export.sh` from the project root to regenerate both videos and the cover. This requires macOS with Metal, Xcode command line tools, Python 3.12 with Pillow, woff2_decompress, FFmpeg with libx264 and the project's installed Fontsource packages.

* `production/motion.h` contains the single camera path, the geometry and example values.
* `production/look.metal` defines the materials, camera effects and captions. `production/type.py` sets the wording and uses Newsreader and Inter from the project.
* `audio/score.wav` is the original score. Regenerate it with `python3.12 teaser-v3/audio/score.py` using NumPy and SciPy.
* The render uses the two included homepage captures. To refresh them after rebuilding the app, run `node teaser-v3/capture/capture.mjs` with Node 24 and Chrome.
* `reference/u3-round7.png` shows the same example inside the site. `design/leaf.jpg` is a preliminary storyboard.
* After export, run `python3.12 teaser-v3/production/review.py` with NumPy installed to decode both movies at 360 × 360, check timing and frame changes, and create `work/phone.jpg` for a muted visual review.
