# SHRINCS Explained · Orbit

A 30-second continuous camera move through the two signing paths, composed for a square feed. Newsreader and Inter come from the site. The short labels are part of the image, so the story works with the sound off.

| File | Purpose |
| --- | --- |
| [SHRINCS-Orbit-X.mp4](SHRINCS-Orbit-X.mp4) | Upload copy, 1080 × 1080 at 60 fps, H.264 with stereo AAC |
| [SHRINCS-Orbit-Master.mp4](SHRINCS-Orbit-Master.mp4) | Higher resolution version, 1620 × 1620 at 60 fps |
| [SHRINCS-Orbit-Cover.jpg](SHRINCS-Orbit-Cover.jpg) | The two paths and the title at 1.25 seconds |
| [360 px muted preview](work/phone-muted.mp4) | A small review copy of the upload file with the sound removed |
| [Twelve frames at phone scale](work/phone.jpg) | Selected moments from the upload copy |

## The shot

| Time | What to watch |
| --- | --- |
| 0–2.4 s | Both paths hang from one public key. An underline picks out the stateless side. |
| 2.4–7.2 s | The forest fans open into a wheel. One path in each tree lights up. Ten roots feed a single hash in order to form the FORS public key. |
| 7.2–12.2 s | The wheel tilts under the hypertree. The lowest XMSS layer signs that key. Each upper layer signs the root immediately below it. Dashed lines mark the signature links. |
| 12.2–15.7 s | The camera crosses the public key and follows the other branch. The triangle on one of eight leaves identifies the one-time key that opens. |
| 15.7–20.4 s | The camera moves through the 32 chains. They unroll into rows. Each striped position marks a value supplied in the signature. |
| 20.4–25.5 s | The rows advance to their tips. The 32 tips feed a single hash in row order. Its output lights the same leaf that opened. |
| 25.5–30 s | The leaf becomes the masthead logo. A pullback reveals the homepage and its path selector changes from Stateful to Stateless. |

## What the diagrams represent

The site supplies two worked examples. The stateless route follows the bundled stateless signature. The stateful close-up uses the unbalanced FXMSS lesson. The homepage shows the site's default balanced example. The camera links the examples through the common public key structure.

* The site labels eight key slots 0 through 7 in order of use. The labels could look like numbered steps in a short film, so the selected leaf carries a distinctive mark instead. Slot 3 is at depth 4 with address index 1.
* The WOTS+C view depicts public key recovery. Each row has 16 possible positions. Values to the left of the stripe are skipped. Two rows supply their tips directly. The remaining steps total 240 hashes. The site hashes the ordered tips with the padded seed and address, keeping the first 16 bytes as the public key at this leaf.
* Each FORS tree has 13 levels. The two upper forks end in four groups of 2,048 leaves each. A selected branch retains its position inside the group.
* Each XMSS layer shows the relevant tree with four groups of 128 leaves. The five WOTS-TW keys are at positions 414, 187, 259, 186 and 2, in ascending layer order.

The shoot uses the site's actual landing page and two states of its toggle. A capture-only stylesheet reflows it into a square, increases the type and stroke sizes, moves the action below the trees and hides peripheral detail. The subheading is shortened for this view. The app itself is unchanged.

## Reproducing the film

Use macOS with Metal, the Xcode command line tools, Node 24, Python 3.12 with Pillow, NumPy and SciPy, woff2_decompress, FFmpeg with libx264 and the project's installed Fontsource packages. From the project root, run the following commands.

```sh
node teaser-v4/production/check-data.mjs
python3.12 teaser-v4/audio/score.py
zsh teaser-v4/production/export.sh
python3.12 teaser-v4/production/review.py
```

The WAV and the two homepage images are included. The export runs the data check and builds the renderer. To update the images after rebuilding the site, run `node teaser-v4/capture/capture.mjs` with Chrome installed.

* `production/motion.h` defines the camera, timing, geometry and example data. `production/look.metal` handles the materials, lighting, depth of field and typography. `production/type.py` sets the words.
* `production/check-data.mjs` compares the film's arrays with the locally computed WOTS+C, FORS and hypertree examples. It checks the resulting keys and what each layer signs.
* `audio/score.py` generates the score from oscillators and noise. Paired notes follow the ten tree selections, five rising accents follow the layers, and 32 short resonances follow the tips.
* `production/review.py` decodes both movies with sound off, checks timing and frame changes, and generates the phone review files.
