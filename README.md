<div align="center">

# ZenTTS

### Studio-quality voiceovers straight from your terminal.

Paste your script. Pick a voice and mood. Export crisp MP3 or lossless WAV audio in seconds.  
Private by default. Runs offline on Apple Silicon. Zero subscriptions.

```bash
brew install SamSeenX/apps/zentts
```

</div>

---

## Why ZenTTS?

Turning scripts into natural speech should not require clunky web apps, monthly credits, or juggling browser tabs. **ZenTTS** gives you a calm, colorful terminal studio with guided choices, smart defaults, and full control over how your audio sounds.

| | What You Get |
|---|---|
| **Three Powerful Engines** | Start offline with lightweight **Kokoro-82M**, switch to **Qwen3-TTS** on Apple Silicon for expressive emotion control, or use online **edge-tts** with zero download. |
| **Emotion & Voice Blending** | Direct **Qwen3-TTS** with mood presets or custom style prompts, or blend two **Kokoro** voices into your own signature narrator. |
| **Studio Audio Polish** | Export lossless **WAV**, **MP3 High (320k)**, **Standard**, or **Compact**, with optional **Podcast Polish** loudness leveling and natural breath pauses between clips. |
| **Automatic Sinhala Support** | Paste Sinhala text and ZenTTS automatically switches to natural Sri Lankan voices (`Thilini` & `Sameera`) with no manual setup. |
| **Smart & Self-Contained** | Shows `[ready]` badges for downloaded models, warns before first-time downloads, checks free disk space, and lets you save your favorite settings as defaults. |
| **Built-In Storage Cleanup** | Reclaim disk space anytime right inside the **Maintenance** menu, and re-download any removed model on demand. |

---

## Get Started in Seconds

### Install with Homebrew (Recommended)

```bash
brew tap SamSeenX/apps
brew install zentts
```

Or in one line:

```bash
brew install SamSeenX/apps/zentts
```

Already installed? Upgrade to the latest release:

```bash
brew update && brew upgrade zentts
```

### Run It

```bash
zentts
```

*(You can also type `tts` as a quick shortcut.)*

Follow the guided menu to pick your engine, pacing, format, and voice. Paste single-line or multiline text, type `END` on a new line, and watch live progress, clip sizes, and ETA. At the end, choose whether to save your setup for next time.

---

## Pick Your Sound

- **Local Favorites (Kokoro-82M):** Alternating male and female US/UK narrators ready offline, plus custom voice blending.
- **Expressive AI (Qwen3-TTS):** Choose from four Apple Silicon MLX sizes (`0.6B` to `1.7B`) with presets like *Warm & Friendly*, *Calm & Soothing*, *Serious & Dramatic*, or your own direction.
- **Instant Cloud & Sinhala (edge-tts):** Zero-download neural voices including English and native Sri Lankan Sinhala.

---

## From Source

Prefer running directly from a local clone?

```bash
git clone https://github.com/SamSeenX/ZenTTS.git
cd ZenTTS
./tts
```

---

## Support

If ZenTTS saves you time, give it a star or [buy me a coffee](https://buymeacoffee.com/samseen).

<div align="center">

Created with ❤️ by [SamSeen](https://github.com/SamSeenX)

</div>
