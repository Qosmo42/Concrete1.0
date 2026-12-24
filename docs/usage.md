# Run Glimmer locally

Complete the [build and verification steps](build.md) first. Run commands from the checkout root. The examples use relative paths under `models/glimmer` and `drafts/assistant`. You can point at any local directory without copying it. The model directories are excluded from Git.

See [Hugging Face checkpoints and download examples](models.md) for stock and OpenUncensored models. Substitute the directory you downloaded for the example target below.

## Model checklist

- A Muse Glimmer 1.5 30B EXL3 target directory, including tokenizer, chat template, generation configuration and all safetensor shards. Keep the vision tower and processor metadata for media input.
- A matching Glimmer DFlash2 EXL3 assistant for speculative decoding. Pass `--draft 0` to run the target alone.
- The original 3.0 bpw target with 6-bit head and vision and a 4-bit mixed assistant was tested on a 16 GiB SM120 GPU. Check [measurements](results.md) for limits. Neither a successful build nor `--check` guarantees enough GPU memory.

## Windows – PowerShell

```powershell
$env:GLIMMER_MODEL = (Resolve-Path .\models\glimmer).Path
$env:GLIMMER_DRAFT = (Resolve-Path .\drafts\assistant).Path
.\glimmer-exl3-cpp.exe --profile compact --check
.\glimmer-exl3-cpp.exe --profile compact
```

In a second PowerShell window, from the same directory:

```powershell
$py = '.\.venv\Scripts\python.exe'
& $py -B tests\smoke.py
& $py -B scripts\ask_video.py .\clip.mp4 "What changed first?" --fps 2
```

## Linux – Bash

```bash
source .venv/bin/activate
export GLIMMER_MODEL="$PWD/models/glimmer"
export GLIMMER_DRAFT="$PWD/drafts/assistant"
./glimmer-exl3-cpp --profile compact --check
./glimmer-exl3-cpp --profile compact
```

In a second terminal, from the same directory:

```bash
source .venv/bin/activate
python -B tests/smoke.py
python -B scripts/ask_video.py ./clip.mp4 "What changed first?" --fps 2
```

Wait for the server to announce its listener before sending requests. Ctrl+C stops the foreground server. Each checkout uses its own lock and local configuration. Run one instance per checkout.

## Options

| Option | Meaning |
|---|---|
| `-m DIR`, `--draft-model DIR` | Override the environment variables with local model directories |
| `--profile 16gb` | Default. 262,144 tokens, 512-token prefill chunks, 15 DFlash2 proposals |
| `--profile compact` | 32,768 tokens, 256-token chunks, 7 proposals |
| `--draft 0` | Skip loading the assistant and disable speculative decoding |
| `--ctx 65536 --kv Q6` | Override context and target KV. Draft KV stays Q8 when drafting |
| `--vision ram` | Keep vision weights in system RAM between uses. `off` enables text-only mode |
| `--ram 4096` | Total RAM prompt cache in MiB. Media caching has its own 1 GiB allocation |
| `--effort low --reasoning-budget 4096` | Default reasoning settings. Other efforts are medium, high and xhigh |
| `--port 8099` | Local API port. Pass the same port to the client and smoke test |
| `--engine reference` | Skip the native round and target hooks for comparisons |
| `--check` | Validate local model metadata and build files before allocating GPU memory |

If memory is tight, first try `--profile compact --draft 0`. Omit the assistant environment variable if it is absent. If needed, add `--vision off` for text-only use. A lower-bitrate target may be needed for smaller cards. The 16gb profile name identifies a configuration, not a memory cap.

## API and data handling

Use `http://127.0.0.1:8099/v1` and the generated `api_key` from `.work/tabby/api_tokens.yml`. Keep the admin key private. Query `GET /v1/models` for the target identifier. A frontend must forward an inline `video_url` part for video requests. The bundled client reads the local key automatically and streams only final assistant content to stdout. Use `-` for the question to read it from stdin.

Start with a short constant-rate H.264 MP4. Audio is ignored. See [limits and normalization](architecture.md) for source pixel, duration, frame and upload limits. The decoder uses a temporary video file. Protect local files, logs, tokens and the prepared workspace. Do not expose this trusted loopback service directly to the internet.

The end-to-end smoke test generates two short videos, checks both orders and repeats one clip. On a fresh server, two media misses followed by one hit indicate that the distinct clips and replay were handled correctly. Thermals, driver memory use, shape and active desktop workloads can all affect capacity.
