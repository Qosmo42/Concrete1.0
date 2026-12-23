# Alternate soundtracks

Both soundtracks use the same 34-second animation. The desktop interface and camera moves are unchanged.

| Mix | X feed | Widescreen |
| --- | --- | --- |
| Soft keys, mouse clicks and quiet movement | [1440 × 1080](SHRINCS-Minimal-X.mp4) | [1920 × 1080](SHRINCS-Minimal-Wide.mp4) |
| Mouse clicks and quiet movement, without music | [1440 × 1080](SHRINCS-Interface-X.mp4) | [1920 × 1080](SHRINCS-Interface-Wide.mp4) |

[Compare the original and the two new mixes](Compare.mp4) using the same six seconds of the menu and leaf animation. This listening copy has three labels. All four complete files have the original picture.

I synthesized each button-down and release separately, with the press anchored to the first animation frame of its interaction. The soft key melody returns on the verification result. Both mixes include subtle movement sounds on the larger camera moves. The clicks, music and sound effects are original.

The two versions retain the desktop film's 60 fps H.264 video. The audio is 48 kHz stereo AAC. The music mix measures −16.9 LUFS integrated and −3.3 dBTP. The version without music has several quiet stretches between clicks. Its peak is −3.0 dBTP.

## Local build

Run the following from the parent directory, `teaser-v5`, with the original films present.

```sh
python3.12 -B production/remix.py
zsh production/compare.sh
```

`audio/minimal.py` reads the pointer events in `production/motion.h` and their timing in `production/main.mm`. It saves the individual stereo click, key and motion tracks as `work/mouse.wav`, `work/keys.wav` and `work/air.wav`. The [checks](checks.json) verify stream hashes, timestamps, peak levels, mono compatibility and all 11 mouse press timings after AAC encoding. The original files and soundtrack remain available in the parent directory.
