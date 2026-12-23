# SHRINCS Explained · Two Ways to Sign

The film runs for 20 seconds at 60 fps in a single animated camera move. The trees, paths, lettering, homepage and original chamber score are rendered locally.

| File | Use |
| --- | --- |
| `SHRINCS-Trees-X.mp4` | 1080 × 1080 upload copy with stereo AAC |
| `SHRINCS-Trees-Master.mp4` | 1620 × 1620 high bitrate copy |
| `SHRINCS-Trees-Cover.jpg` | Frame at 15.75 seconds showing both paths |

## How the shot works

Ten FORS tree roots converge into the FORS public key. The highlighted route climbs through five XMSS layers to the stateless root. The camera follows the shared public key across to the stateful root and descends seven forks of the unbalanced FXMSS tree. Pulling back shows the two independent paths under the same public key.

The animation groups the lower branches of the large trees to keep the paths readable at phone size. The ten FORS roots, five hypertree layers and eight FXMSS leaves are shown individually. The unbalanced tree folds away as the camera approaches the real homepage, which uses the balanced view for its stateful example.

## Rebuild

From the project root on a Mac with Metal, run `zsh teaser-v2/production/export.sh`. It compiles the renderer, generates both movies from the same stream of frames, and extracts the cover. It uses the Xcode command line tools, FFmpeg with libx264, Python 3.12 with Pillow, woff2_decompress and the project's installed Fontsource packages. The audio and homepage captures are included.

* `production/motion.h` defines the trees, selected paths and camera timing.
* `production/look.metal` handles shading, focal depth and typography. Edit the wording in `production/type.py`.
* `audio/score.py` synthesizes the stereo score with NumPy and SciPy. Run `python3.12 teaser-v2/audio/score.py` to regenerate it.
* To refresh the product views, build the app and run `node teaser-v2/capture/capture.mjs` with Node 24 and Chrome. The capture script opens the local build in a temporary browser profile.
