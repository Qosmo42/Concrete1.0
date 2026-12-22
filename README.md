![DotForge](docs/banner.png)

# DotForge

Forge any video into dots or ASCII characters. DotForge runs locally, either as a web page in your browser or from the command line.

![Original frame, blue dots, pink dots and amber ASCII](docs/preview.png)

*Original frame, blue dots, pink dots and amber ASCII.*

## About

I originally made this for my Iron Man reel on Instagram ([@ojasgotbugs](https://www.instagram.com/ojasgotbugs)), but it works with any video: travel clips, gym edits, gaming, bikes, pets or anything else you have shot. Add your video, pick a style and create your own.

To get the look from my reel, use the `dots` style with `blue` and detail size `3`.

## Features

- Two styles: ordered dots and ASCII characters
- Browser interface with upload, progress, preview and download
- Output sizes for landscape, vertical and square video
- Five colour themes and adjustable detail size
- Automatic cut detection with a stable exposure for each shot
- Original audio is preserved
- Optional shot list for reordering clips and changing their speed
- Fully local: your videos are never uploaded anywhere

## Installation

Requires Python 3.10 or newer. FFmpeg is installed with the dependencies.

```bash
git clone https://github.com/ojassrivastava-tech/dotforge.git
cd dotforge
pip install -r requirements.txt
```

## Usage

### Web interface

```bash
python app.py
```

Open http://127.0.0.1:5000, select a video, choose your settings and click **Create**.

### Command line

```bash
python dotforge.py input.mp4 output.mp4 --style dots --size phone --color pink --dot 4
```

| Option | Values | Default |
|---|---|---|
| `--style` | `dots`, `ascii` | `dots` |
| `--size` | `laptop` (1920x1080), `phone` (1080x1920), `square` (1080x1080) | `laptop` |
| `--color` | `blue`, `pink`, `green`, `amber`, `white` | `blue` |
| `--dot` | `2` to `6` | `3` |
| `--shots` | Path to a JSON shot list | none |

### Shot lists

A shot list sets the order and speed of your clips. Each entry is `[first frame, last frame, speed]`:

```json
[[0, 45, 0.5], [120, 200, 1], [60, 90, 2]]
```

Videos rendered with a shot list have no audio.

## How it works

1. The video is scanned for cuts, and one exposure level is chosen for each shot.
2. Each frame is cropped, reduced to one brightness value per dot or character, and sharpened.
3. In the dots style, ordered dithering with a 4x4 Bayer matrix assigns each dot to the background, the theme colour or the highlight. In the ASCII style, brightness selects a character.
4. The frames are encoded as H.264.

## Project structure

```
app.py                 Local web server
dotforge.py            Rendering and command line
templates/index.html   Web interface
```

## Troubleshooting

| Problem | Solution |
|---|---|
| `python` or `pip` is not recognised on Windows | Use `py app.py` and `py -m pip install -r requirements.txt` |
| Wavy lines when filming a screen | Increase the dot size, or move the camera further away |

## Author

Ojas Srivastava · [Instagram](https://www.instagram.com/ojasgotbugs) · [GitHub](https://github.com/ojassrivastava-tech)

Sample videos are not included. Please use footage you own or have permission to use.
