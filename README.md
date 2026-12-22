# Cue Direct

**[Download the real dialogue demo](https://github.com/justinzyc271828-sys/cue-direct/archive/refs/heads/main.zip)** · Extract the whole folder and double-click **`demo.html`**. No account, Python or API key needed for the demo.

Cue Direct turns a recording into editable Chinese subtitles in one model pass. Give GPT-6.3 Astra audio and optional snapshots. Review timing, names and numbers in a local browser, then export SRT or WebVTT. There is no separate speech recognizer, intermediate transcript or word aligner.

[User guide](docs/guide.md) · [What's new](CHANGELOG.md) · [Development](CONTRIBUTING.md) · [Privacy](SECURITY.md) · [MIT](LICENSE)

## Try it with real dialogue

A man insists he isn't scared of a robotic hand. He stops talking. Then he changes his mind. A perfectly good translation could spoil the joke by giving him away too early.

![The offline editor comparing two timed Chinese translations of a live-action conversation](docs/review.png)

The development branch includes the two real recordings. The earlier 0.4.0 release has a different practice project. To build your own copy of the new demo with Python 3.11 or later, run

```sh
python -m cue_direct demo --english --portable
```

Open **`cue-direct-demo/subtitles/review.html`**. Keep the folder together. Press **Sound on** to listen. Switch the controls between English and Chinese without changing the subtitles. The optional `--portable` flag also writes **`cue-direct-demo/standalone.html`**, a single offline file with both recordings embedded. If your browser stalls on inline media, open the folder version instead.

- **The argument** runs for 9.25 seconds. A and B are two independent GPT-6.3 Astra answers to the same prompt and audio. B also received 19 sampled frames. Use **Compare** to watch the two sets of timestamps on one player. Notice the 1.54-second gap between cues 3 and 4 in B.
- **Apollo 13** uses eight seconds of mission audio. Choose **Hide text**, play from the start and listen for the two words following “Houston.” Reveal the English line and its Chinese translation. In cue 2, set the end to 5.600 to trigger the overlap check, then 5.200 to save a new subtitle file.

These are recorded examples with precomputed captions. The demo does not need a key, network, FFmpeg or Python packages. Omit `--english` for Chinese controls. To repeat the command, use a fresh folder such as `python -m cue_direct demo second-try`.

The film excerpt is from [Tears of Steel](https://mango.blender.org/sharing/), (CC) Blender Foundation | mango.blender.org, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The other recording is from [NASA Historical Sounds](https://www.nasa.gov/historical-sounds/). See [sample credits and changes](cue_direct/samples/CREDITS.md). Neither source endorses the project.

## Use your own clip

Install [FFmpeg](https://ffmpeg.org/download.html) on PATH. In a virtual environment you can install the checkout with `python -m pip install .`. This adds the `cue-direct` command. Without installation, replace `cue-direct` with `python -m cue_direct` from the project folder.

```sh
cue-direct doctor
cue-direct prepare panel.mp4 ../take --duration 45 --language English --frames --readable
```

1. **Inspect the inputs.** This step writes a mono WAV, prompt, job metadata and numbered picture sheets locally. Open them before sharing. Leave off `--frames` for audio only. Use `--start` in seconds to choose a different beginning.
2. **Get a model answer.** In an authorized GPT-6.3 Astra session, attach `blind.wav` and any sheets in order, then paste `prompt.txt` in the same message. Save just the returned JSON as `../take/answer.json`. Sharing inputs with a model sends that content to its provider. Real translation needs model access. The [optional paid API route](docs/guide.md#optional-api) is separate.
3. **Finish and review locally.** Run the following commands, then open `../take/subtitles/review.html` and `../take/checks/index.html`.

```sh
cue-direct finish ../take
cue-direct checks ../take
```

| File in `subtitles/` | Use |
| --- | --- |
| `zh-cn.srt`, `zh-cn.vtt` | A cut clip starting at zero |
| `zh-cn.source.srt`, `zh-cn.source.vtt` | The full source when the start offset is nonzero |
| `review.html` | Edit text and timing, preview a local file and download a separate copy |
| `cues.json`, `qc.json` | Original accepted structure, model uncertainty and timing flags |

**What to check.** Reading guidance can reduce very short cues. The model can still drop an overlapping voice, confuse names or give a wrong year without flagging it. Screen text can help with spelling and can disagree with speech. Use `checks` to hear suspect passages before revealing the candidate. The tool never approves or publishes a subtitle track.

## Scope

The output language is Simplified Chinese. The editor has English and Chinese controls. Audio jobs accept up to 600 seconds. Picture jobs accept up to 90 seconds and use two frames per second. Each frame sheet is a grid, so motion between samples is unavailable. Use trusted local files you have permission to process.

Only the explicit `send` command contacts an API. It requires an environment key and a digest of the exact request. The paid HTTP path has mock coverage only. The manual model workflow and the local imports have been exercised on real clips. Only the credited examples are bundled. Keep personal recordings, job files and credentials private.
