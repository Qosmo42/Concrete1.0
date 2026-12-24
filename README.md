# ✂️ SayClip · 张嘴就剪

**You say it. AI clips it.**

[简体中文](README.zh-CN.md) · [Skill instructions](SKILL.md)

Turn an English interview into a clip with **Chinese and English subtitles**. Give Codex, Claude Code or Google Antigravity (Gemini) a YouTube link, a local file, or a few excerpts in playback order. You get an MP4 with the original audio and an editable SRT.

**Use your existing subscription.** The assistant in your current session translates the captions. Whisper transcribes locally and FFmpeg edits the video. The default workflow needs no separate translation API key.

## Send this to Codex, Claude Code or Google Antigravity (Gemini)

Copy the whole line into a local session that can run commands and access the internet.

```text
Install https://github.com/CyberCat-X/SayClip for the assistant I'm using now. Follow the README, set up dependencies, run the checks, and use this session to translate without an API key.
```

Then try a 12-second clip from the McGovern Institute.

```text
Use bilingual-video to clip https://www.youtube.com/watch?v=G7MF3xXwti8 from 29:04.35 to 29:16.55. Check the English, translate it into Simplified Chinese, and deliver the subtitled MP4 and SRT.
```

You can also ask for a topic, for example “Find the part where the speaker explains why some AI results are easy to verify.” For a post on X, ask the assistant to check the post and quoted post, find the original interviews, and combine the excerpts. This needs access to the relevant pages. If you already know the times, provide them for a more predictable cut.

## Installation instructions for the assistant

1. When asked to install, clone the public repository into a fresh working directory. Read `install.py`, `requirements.txt` and [SKILL.md](SKILL.md) before running the installer. Use the client that received the request.
2. From the checkout, run **one** of the commands below. On Windows use `py -3` in place of `python3`. With only [uv](https://docs.astral.sh/uv/getting-started/installation/) available, use `uv run --no-project --python 3.12 install.py codex` or substitute `claude` or `gemini`. If both Python and uv are missing, install uv using the platform's package manager with the user's permission.
3. Confirm the installer reports a working renderer, a JavaScript runtime and the installed Python path. Run that interpreter with `-B -m unittest discover -s tests -v` from the installed directory. Resolve any failures before reporting success.
4. For a video request in the same session, read the installed `SKILL.md` directly and continue. If the client has not discovered the new skill yet, open a fresh session for subsequent requests.

| Client | Run in the checkout | Default personal location |
| --- | --- | --- |
| [Codex](https://developers.openai.com/codex/skills/) | `python3 install.py codex` | `~/.agents/skills/bilingual-video` |
| [Claude Code](https://code.claude.com/docs/en/skills) | `python3 install.py claude` | `~/.claude/skills/bilingual-video` |
| [Google Antigravity (Gemini)](https://antigravity.google/docs/skills/) | `python3 install.py gemini` | `~/.gemini/config/skills/bilingual-video` |

Sign in to a local [Google Antigravity](https://antigravity.google/docs/install/) client with your Google account and select Gemini. Free or Google AI Pro / Ultra quotas apply. After sending the installation prompt above, check for `bilingual-video` with `/skills` in the CLI. Session translation requires no `GEMINI_API_KEY`. Gemini web chat cannot run the local scripts directly. An end-to-end run with a Google account remains unverified.

The installer uses Python 3.11 or 3.12. Starting with Python 3.9+ and pip, it can fetch Python 3.12 via uv when necessary. It creates a private `.venv` and installs the dependencies listed in [requirements.txt](requirements.txt). A previous Codex installation under `~/.codex/skills` is reused when the standard location is empty. A custom skills parent can be set with `--skills-dir`.

For YouTube, the installer checks for [Deno 2.3+ or Node.js 22+](https://github.com/yt-dlp/yt-dlp/wiki/EJS). If needed it installs [nodejs-wheel](https://pypi.org/project/nodejs-wheel/) inside the virtual environment. A test frame checks Chinese glyphs. When they are missing, the installer downloads a checksum-verified [Noto Sans CJK SC](https://github.com/notofonts/noto-cjk) font for this skill. The first transcription downloads and caches the Whisper model.

Sign in through your [ChatGPT plan in Codex](https://developers.openai.com/codex/auth/) or [Claude subscription in Claude Code](https://code.claude.com/docs/en/authentication). Your plan's usage limits apply. The assistant may need approval to download files or write to its skills directory. The installer leaves login settings to the client.

## Using the skill

- **Codex** — mention `$bilingual-video`. **Claude Code** — use `/bilingual-video`. Natural language also works when the client selects the skill.
- **Video** — 720p by default, optional 1080p, 30 fps, 16:9 with padding to preserve framing. Each clip is normalized for loudness.
- **Output** — `bilingual.mp4` and `bilingual.srt`. Chinese appears above English. Keep `cues.json` and `.work/` locally for revisions.
- **Reference edits** — the assistant can compare original-speed speech using `scripts/match.py`. Check the edges of each match by ear, especially after cuts, music or speed changes.

### Run the steps manually

From the installed skill folder, use `.venv/bin/python` on macOS/Linux or `.venv\Scripts\python.exe` on Windows. Choose an output directory outside the skill. Repeat `--clip` to concatenate excerpts.

```sh
.venv/bin/python scripts/clip.py --clip "/path/interview.mp4" 1:20 1:50 --clip "/path/talk.mp4" 2:05 2:40 --out "/path/project"
```

The CLI pauses after transcription. Ask your assistant to review the English and fill each `zh` in `cues.json`. Then render with the same interpreter.

```sh
.venv/bin/python scripts/clip.py --out "/path/project" --render
```

Use seconds, `MM:SS` or `HH:MM:SS`, including decimal seconds. An end time of `end` downloads the full online source. Use `--height 1080` for a larger canvas or `--whisper base` for a faster first pass. The default speech model is `small`.

### Optional translation backends

Only choose a backend if you want the script to translate independently. Add `--provider NAME --model MODEL_ID` to the preparation command. This sends numbered subtitle text to the selected endpoint. Cloud API usage may incur separate charges. Keep credentials in environment variables.

| Provider | Setting |
| --- | --- |
| `ollama` | Local server at `http://127.0.0.1:11434/v1` |
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `gemini` | `GEMINI_API_KEY` |
| `deepseek` | `DEEPSEEK_API_KEY` |
| `compatible` | `VIDEO_BASE_URL` and optional `VIDEO_API_KEY` for Qwen or another Chat Completions service. The script appends `/chat/completions`. |

### Retry, update and verify

- Rerun the same command to reuse finished clips, transcripts and translation batches. Use `--render` for manual corrections. Changing the translation backend replaces the translations. Use a new output folder when changing inputs, ranges, resolution or speech model.
- For YouTube format errors, upgrade `yt-dlp[default]` with the installed Python and run `scripts/clip.py --check`. For missing glyphs, set `VIDEO_FONT` to an installed Chinese font family. A local file also works when a site restricts downloads.
- To update, get the latest checkout, review local edits, and rerun the installer with `--update`. It replaces the skill's listed files. Keep media and work directories elsewhere.
- The renderer checks cue timing, missing translations, audio/video duration and decoding. Review names, numbers and cut points before sharing. Local tests used macOS on Apple Silicon. Provider tests use simulated responses. Other platforms and live API accounts need separate verification.
