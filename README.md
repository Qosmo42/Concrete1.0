# karaoke-captions

Burn **word-by-word karaoke captions** onto a video with one command. The
TikTok / Reels / Shorts style: a few big words at a time, a highlight that
sweeps across them as they are spoken, handwritten fonts, thick outline.

No editor, no timeline, no CapCut. `ffmpeg` does the work.

![demo](docs/demo.gif)

## Why

Burning captions by hand in an editor takes 20 minutes per video. This tool
turns an SRT (or a raw video with `--transcribe`) into burned-in captions in
seconds, and it is scriptable, so a batch of 50 clips is one `for` loop.

## Install

```bash
pipx install git+https://github.com/badu10m-code/karaoke-captions.git
```

Requires **ffmpeg** on your PATH (`sudo apt install ffmpeg`, `brew install ffmpeg`,
or `winget install Gyan.FFmpeg`).

Python 3.9+.

## Quickstart

```bash
# 1. karaoke fill captions from an existing SRT
karaoke-cap burn talk.mp4 -s talk.srt -o talk-captioned.mp4

# 2. one-word-at-a-time "pop" style, uppercase, extra thick outline
karaoke-cap burn clip.mp4 -s clip.srt -m pop --uppercase --outline 7 -o clip.mp4

# 3. no SRT? transcribe first (optional extra)
pipx inject karaoke-captions faster-whisper
karaoke-cap burn lecture.mp4 --transcribe --lang hi -m karaoke
```

## Modes

| mode       | what it looks like                                          |
| ---------- | ----------------------------------------------------------- |
| `karaoke`  | line shown, highlight sweeps word by word as it is spoken    |
| `pop`      | one word at a time, quick scale "pop" on each word           |
| `static`   | plain lines, no highlight (classic subtitles)                |

## Options

```
--font NAME           any font in your --fontsdir or the font cache
                      (default: Patrick Hand)
--size N              caption size in px on the 1080p canvas (default 64)
--color / --highlight base and karaoke fill colours (default white / #FFE14D)
--outline / --outline-color  thickness and colour of the stroke
--position            bottom (default), middle or top
--margin-v N          distance from that edge, px on the 1080p canvas
--words-per-line N    wrap captions (default 4)
--max-chars N         also cap characters per line (default 26)
--uppercase           force UPPERCASE
--export-srt FILE     also write the timed SRT that was burned
```

Fonts are not bundled. Grab the ready-made handwritten ones once:

```bash
karaoke-cap fonts                       # list known Google Fonts (OFL licensed)
karaoke-cap fonts --install "Patrick Hand" Caveat Kalam
```

## How the timing works

SRT files only time whole lines, so the tool spreads time across words
proportional to word length. That looks right in most cases. For true
word-level timing use `--transcribe` (faster-whisper), which reads real
per-word timestamps.

## Notes for non-Latin scripts

Devanagari and other complex scripts render through libass, so shaping
(connected letters, matras) works, but the bundled Google handwriting fonts
have limited Devanagari coverage. `Kalam` covers Devanagari and Latin.

## Roadmap

- [ ] per-word style emphasis (colour a single keyword)
- [ ] template presets (`--preset minimal`, `--preset viral`)
- [ ] batch mode (`karaoke-cap burn *.mp4 -s dir/`)
- [ ] vertical-video safe areas (avoid UI overlap on Shorts/Reels)

Contributions welcome, see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. Fonts are downloaded from Google Fonts and stay under their own
[OFL](https://scripts.sil.org/OFL) licenses; nothing font-licensed is
redistributed in this repo.
