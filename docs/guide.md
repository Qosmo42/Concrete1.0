# Cue Direct user guide

[Quick start](../README.md) · [Local review](#local-review) · [Optional API](#optional-api) · [Recovery](#recovery)

Cue Direct takes one short excerpt at a time. The CLI runs locally. A real caption answer comes from a separate model session or the explicit API request. There is no automatic media upload or built-in speech recognizer.

## Install

Use Python 3.11 or later. On systems where `python` is not the Python 3 interpreter, use `python3` or the appropriate Python launcher. No third-party Python runtime modules are required.

| Distribution | First run |
| --- | --- |
| Source folder | Run `python -m cue_direct demo` in that folder. The old `python cue_direct.py` entry point also works. |
| Local wheel | Install the wheel from your matching build in a virtual environment, then run `cue-direct demo`. |
| Python zip application | Run `python path/to/cue-direct.pyz demo` with the filename of your build. Use this prefix in place of `cue-direct` below. |

Real file preparation needs a trusted [FFmpeg](https://ffmpeg.org/download.html) executable on PATH. Run `cue-direct doctor` to check the active interpreter and FFmpeg version. It makes no model call. The executable's codec support still depends on its build.

## Compare the real examples

Use `cue-direct demo --english` for English controls or omit the flag for Chinese. Choose a new output directory on each run. Open `subtitles/review.html` inside that folder. The initial `blind.wav` and exported subtitle files belong to the film. The other recording is `apollo.wav`. Edits leave these files unchanged.

Add `--portable` to also generate `standalone.html`. Only that file embeds both recordings. Keep the credits with it when sharing. The portable copy works in the tested desktop Chrome and Firefox builds. On Windows the Playwright WebKit port can stall on inline media. Use the folder copy for that environment.

The film has two Chinese tracks with their original, independent time boundaries. Only the second pass saw pictures. The radio example pairs an English reference and Chinese subtitles on the same clock. All recordings start paused and muted. Use **Sound on** to hear the demo. **Play from start** restarts the recording. **Replay key line** jumps to the relevant passage. **Compare**, **A only**, **B only** and **Hide text** change the view without moving the playhead. Blind mode also hides the picture, cue list and editor. Visible words in a video can give away the answer.

Edit track B, then **Export B**. Edits survive switching examples in that tab. Download each track you want before closing it. A browser without H.264 playback can use the embedded recording instead. These recordings have separate [credits and terms](../cue_direct/samples/CREDITS.md).

## Prepare

```sh
cue-direct prepare source.mp4 ../interview --start 30 --duration 45 --language German --readable
cue-direct prepare game.mkv ../match --duration 60 --language English --frames --cast "Ari, Noor"
```

Use a fresh job folder for each trial. Times are in seconds. The input is the first audio stream converted to 16 kHz, 16-bit mono PCM. A late audio start is padded with silence. An excerpt reaching the end of the recording can be shorter than requested. Check `duration_ms` in the output. Every answer must use times relative to the excerpt, regardless of the start offset.

| Flag | Purpose |
| --- | --- |
| `--language English` | Optional source language name. Omit it to ask the model to infer the spoken language. |
| `--frames` | Use the first regular video stream. Sample at 0, 0.5, 1.0 seconds and so on. Each sheet holds nine 480 × 270 cells in reading order. Leading or trailing gaps and empty cells appear black. |
| `--cast "Ari, Noor"` | Include up to 30 short public names as spelling hints. This does not assign speakers. |
| `--dialogue` | Emphasize overlapping replies on separate lines. |
| `--readable` | Group related fragments, condense filler and ask for a final speed check. Listen for lost replies and early punch lines. |

The sound-only limit is 600 s. The visual limit is 90 s with at most 16 MB of JPEGs. Separate subtitle streams are ignored. Burned-in text, usernames and incidental chat can remain in images. Only include pictures that you have permission to share.

## Import an answer

```sh
cue-direct inspect ../match
cue-direct finish ../match my-answer.json
```

Inspect the exact list of inputs. In an authorized session that accepts all of them, provide the audio and numbered sheets together with the prompt. Save the plain JSON reply as UTF-8. A single fenced JSON block is also accepted. If you leave off the filename, the CLI reads `answer.json` inside the job. Never put the following sample in a real job unless it is the actual answer.

```json
{"cues":[{"start_ms":500,"end_ms":2100,"text":"还有五分钟。","uncertain":false}]}
```

Every cue needs all four fields. Times are nonnegative integers in milliseconds. Use real line breaks encoded as `\n` inside JSON strings. Gaps and touching endpoints are allowed. Invalid ranges, overlaps, out-of-order cues, unknown fields and formatting codes are rejected. An empty array means the model reported no dialogue. Check this against the source.

## Local review

Keep the job folder intact. Open `subtitles/review.html` directly in a current desktop browser. For your own jobs, track A keeps the imported answer and track B holds your edits. The page starts on B. Choose Compare to review them side by side in time. Both tracks follow their own timestamps. Only B is exported. The page reads `../blind.wav` and contains your subtitle text. It starts paused and muted. No server is required.

| Control | Function |
| --- | --- |
| 载入原片 | Select the complete original file. The player adds the source offset. Use the same edit, starting from the original beginning. |
| 回到原声 | Return to clip-relative audio. If the file is unsupported, try another codec or browser. |
| 待复核 / 存疑 | Filter all flagged cues or only the model/editor uncertainty flag. |
| 听本条 | Play the selected cue once. Unmute using the speaker button if you want sound. |
| 开始 / 结束 | Edit clip-relative times in seconds. Invalid changes block export. |
| 还原本条 | Restore the selected cue's original text, times and uncertainty. |
| 下载 B 轨 | Save a new SRT, VTT or JSON file. Choose 片段时间 for the clip or 原片时间 for the full recording. JSON always stays clip-relative. |

When focus is outside a form control, use Space to play or pause, `[` and `]` to step between cues and R to play one. Browser edits live in the open tab. Download them before closing it. The CLI keeps the original files and the original checks. To review an edited JSON again, use a fresh job prepared with the same options.

Desktop Chromium and Firefox have been tested for local video selection. On the Windows Playwright WebKit build, selecting a local video can fall back to the WAV. This does not establish Safari behavior. Browser codec availability varies.

## Blind checks

```sh
cue-direct checks ../match
cue-direct compare prior.srt ../match/subtitles/zh-cn.srt
```

Open `checks/index.html`. Listen to each passage before expanding its answer. Each small WAV includes up to 600 ms of context on either side. The files can overlap. The folder also contains a text-only index and `prompt.txt`. For an independent model check, use only that prompt and the authorized WAVs in a fresh context. The HTML contains the candidate answers. No request runs automatically.

Selection covers digits, common Chinese number-and-unit patterns, runs of Latin letters and uncertain cues. Treat these as reminders. Missing words may never be selected. Check the original speaker's tone, dates, identities and scene transitions yourself.

The plain SRT comparison reports cues over nine visible characters per second, under one second, over 18 characters on a line or over two lines. Punctuation counts. Speed ignores whitespace. Flag IDs use one-based file order. SRT has no uncertainty field. A low flag count cannot establish accuracy or synchronization.

## Optional API

This experimental path is billable. It uses the OpenAI [Responses API](https://developers.openai.com/api/docs/guides/audio-understanding) with inline audio, the exact prompt, any [picture sheets](https://developers.openai.com/api/docs/guides/images-vision), [structured output](https://developers.openai.com/api/docs/guides/structured-outputs) and `store=false`. It uses the configured model `gpt-6.3-astra`. HTTP behavior has been tested with mocks. Live access, prices and the combined input format need independent verification for your account.

Set `OPENAI_API_KEY` in your environment or a secret manager. Keep it out of command arguments and job files. Review [API pricing](https://developers.openai.com/api/docs/pricing), inspect the exact files, and only then substitute the printed 64-character `request_sha256` in the command.

```sh
cue-direct inspect ../match
cue-direct send ../match --confirm-request-sha256 REPLACE_WITH_REQUEST_SHA256
```

The digest covers the complete serialized request body, including the model, prompt, schema, WAV and ordered sheets. No source path, video container or prior response is sent. The key is in the authorization header. Older audio-only or visual confirmation flags no longer authorize a request. Run `inspect` on any existing job before an upgrade or send.

## Recovery

- If preparation fails, check the input, requested interval, audio track and FFmpeg version. Omit `--frames` for sound-only sources.
- If a manual answer is invalid, correct its structure in a new file and rerun `finish`. Existing output directories are protected.
- If an API request times out, a charge may already have occurred. Review `attempt.json`, `http.json`, `response.json` where available, and account usage. The CLI follows no redirects, never retries automatically and refuses to send again from that job.
- If an intact completed response was saved before an export failure, fix the local problem and run `cue-direct recover ../match`. It uses no network or key. An incomplete response or a refusal cannot be recovered as captions. If a legacy job has partial output, preserve a copy before moving the partial `subtitles` folder out of the job.

Keep jobs private. See [data handling](../SECURITY.md) for publication and issue-reporting guidance.
