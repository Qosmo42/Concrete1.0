# SHRINCS Explained · Desktop teaser

The film opens on the site's headline. The view widens to a laptop, follows a choice on the right of the homepage and returns to the same desk after verification. The forest, tower and cylinder use the site's visual language in three dimensions.

## Files

| Use | File | Size |
| --- | --- | --- |
| Twitter / X feed | [SHRINCS-Desktop-X.mp4](SHRINCS-Desktop-X.mp4) | 1440 × 1080, 4:3 |
| Wide player | [SHRINCS-Desktop-Wide.mp4](SHRINCS-Desktop-Wide.mp4) | 1920 × 1080, 16:9 |
| Feed cover | [SHRINCS-Desktop-X-Cover.jpg](SHRINCS-Desktop-X-Cover.jpg) | 1440 × 1080 |
| Wide cover | [SHRINCS-Desktop-Wide-Cover.jpg](SHRINCS-Desktop-Wide-Cover.jpg) | 1920 × 1080 |

Both movies run for 34 seconds at 60 fps. They use an H.264 High Profile picture and a 48 kHz stereo AAC soundtrack. The MP4 index sits before the video data for progressive playback.

## What comes from the site

A local Chrome session used the original desktop layout at 1280 × 832 CSS pixels. All 32 screen captures in the film have three device pixels per CSS pixel in each direction. The homepage, navigation menu, selected tree, popover, lesson diagrams, chain rounds, hash result and verification state come from the application. Each PNG has a JSON record of the viewport, route, text and element positions.

The film uses a continuous virtual camera. The laptop, lighting, cursor, transitions and elements that lift off the display are rendered in Metal. The film visits distinct examples, including stateless verification and the unbalanced tree's stateful leaf 3. The site uses the numbers 0–7 as leaf positions. Only the selected number follows the camera into the chains. The film's Newsreader and Inter type comes from the site's font packages.

The camera uses a different horizontal field of view and caption scale for each output. The page itself never changes breakpoints. The 4:3 version gives important details more height on a narrow screen.

## Timing

| Seconds | Image |
| --- | --- |
| 0–4 | The headline, full laptop and both signing choices |
| 4–10 | Ten FORS trees open into a ring, then settle into the lesson and its public key panel |
| 10–14 | The five hypertree layers lift away from the desktop and return to it |
| 14–19 | Building blocks, FXMSS, the unbalanced tree and the selected WOTS+C key |
| 19–25 | The camera passes through the 32 rows and the real grid resumes the hash rounds |
| 25–28 | The tips converge at the hash button and the output returns to the leaf |
| 28–34 | A separate verification example, the landing page and the closing wordmark |

## Reproduction

Run from `teaser-v5` on macOS with Metal, Xcode command line tools, Node 24, Python 3.12 with Pillow, NumPy and SciPy, woff2_decompress and FFmpeg with libx264. The app's dependencies supply the local fonts.

```sh
zsh production/export.sh
python3.12 production/review.py
python3.12 production/pair.py
```

Use `zsh production/export.sh X` or `zsh production/export.sh Wide` to render just one version. Use `zsh production/sample.sh 15.8 Wide` to make a single frame. The saved captures allow a rebuild offline. To refresh them, first run `npm run build` in the project root, then `node teaser-v5/capture/desktop.mjs` there with Chrome installed.

- `production/check-data.mjs` checks the rendered data against the site's implementation, including the 32 starting positions, 240 forward hashes, ordered FORS roots, five layer inputs and final stateless root.
- `production/plates.mjs` checks the captures and the number of chain tips available in each round.
- `production/motion.h`, `production/model.h`, `production/look.metal` and `production/main.mm` contain the animation, geometry, shaders and frame timing.
- `audio/score.py` synthesizes the music and trackpad contacts. Its clock follows the same timing curve as the camera.
- `production/review.py` decodes both movies, measures timing, frame changes, contrast and sound, then generates the muted 360 × 270 and 384 × 216 video proofs and contact sheets under `work/`.
- `production/pair.py` compares the timestamps, exported AAC packets and corresponding stills at phone sizes.
- `zsh production/phone-test.sh X` and `zsh production/phone-test.sh Wide` simulate constrained playback locally and save 320-pixel-wide views of key moments. These are stress tests. The delivered MP4s retain their full resolution.

## Review and credits

For the desktop edit, the **director** agent reviewed the phone-size pacing, laptop silhouette and visual link from the selected leaf to the chains. The **accuracy** agent compared the desktop data, captions and final verification example with the implementation.

The earlier concept work also carried forward. **Architecture** mapped the two signing paths and parameters. **Product** checked the leaf 3 example and the homepage geometry. **Story** reviewed the sequence on mute. **Visuals** prepared the WOTS+C storyboard. **Score** developed the initial synthesized music. I captured the desktop interface, built and animated the laptop and diagrams, adapted the score, and rendered and checked both versions.
