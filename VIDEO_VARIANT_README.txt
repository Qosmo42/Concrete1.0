VIDEO VARIANT GENERATOR
=======================

QUICK START

1. Install Python 3.
2. Install FFmpeg.

macOS with Homebrew:
    brew install ffmpeg

Windows with winget:
    winget install Gyan.FFmpeg

3. Put video_variant_generator.py in its own folder.

4. Create an INPUT folder next to the script.

Example:

    VideoAutomation/
        video_variant_generator.py
        INPUT/
            clip1.mp4
            clip2.mp4

5. From Terminal, go into that folder:

    cd /path/to/VideoAutomation

6. Run:

    python3 video_variant_generator.py

7. The script creates:

    OUTPUT/
        clip1_v01_full.mp4
        clip1_v02_alt_open.mp4
        clip1_v03_alt_ending.mp4


DEFAULT BEHAVIOR

For each video, the script:
- detects its duration
- adapts edit amounts to that duration
- keeps short clips from being over-trimmed
- creates up to 3 variations
- makes all outputs 1080x1920
- uses H.264 video + AAC audio
- adds small alternate crops on some variants


COMMON SETTINGS

Open the script and edit:

MAX_VARIANTS = 3

Change to:
    2
    4
    etc.

OUTPUT_FPS = 30

Set to None to preserve source frame rate.

CRF = 18

Lower = higher quality / larger files.
Useful range:
    17-23


IMPORTANT

The script is designed to create genuine alternate edits such as:
- different openings
- different endings
- alternate framing/crops

It is not intended to circumvent platform duplicate-content enforcement.
