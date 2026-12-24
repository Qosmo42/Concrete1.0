# Inference path

The Windows host in `native/host.cpp` loads CPython 3.12 from the selected environment. The Linux host in `native/host_linux.cpp` embeds the Python ABI selected at build time. `scripts/serve.py` sets up a single-GPU Glimmer instance in `.work/tabby`. The target and DFlash2 assistant are loaded from separate local EXL3 directories. The host, target loop, verifier, HTTP bridge and CUDA kernels all execute in one process.

## Decoding

1. TabbyAPI renders the model's native chat template. The Glimmer parser handles reasoning, final messages and tools. Turn terminators include 200001 and 200008. Token 200007 may end an intermediate message and must not be treated as a universal turn terminator.
2. The pinned ExLlama generator handles prefill, caches, sampling, special cases and requests with constraints. `scripts/native_loop.py` patches the linear draft loop in memory. It expects one of the pinned source or wheel revisions. The backend smoke test exercises the hook installation. A future upstream change needs another review of staging, sampler state and page rollback.
3. `native/round.cpp` schedules eligible single-job verification rounds. It compares proposed tokens to target draws and rewinds unused cache positions. Grammar filters retain the original guided sampling path.
4. `scripts/target.py` checks shape, attention and cache preconditions. `native/loop.cpp` drives the 52-layer target section for eligible rounds. It calls back into EXL3 objects. `pair.cu` fuses normalization after a numerical self-check. `qkv.cu` constructs projection pointer tables on the CUDA stream and the wrapper checks early outputs against the EXL3 reference.
5. `native/http.cpp` handles local HTTP and stream backpressure via cpp-httplib. `scripts/native_http.py` bridges the requests to Tabby's ASGI app. The default listener implements GET /health, GET /v1/models, POST /v1/chat/completions and POST /v1/completions. It binds only to 127.0.0.1.

## Temporal video

The request contains a text part and an inline `video_url` part. Its URL must start with `data:video/mp4;base64,`. The per-part `fps` defaults to 2. The optional `max_frames` limits that part. The server limits a request to three clips and 120 sampled frames total. Native HTTP caps the entire request at 64 MiB including base64 overhead.

The decoder uses a temporary seekable MP4 for FFprobe and FFmpeg. It requires constant-rate, square-pixel, upright H.264. Limits include 32 MiB per clip, 61 seconds, 60 source fps, 1920 pixels on the long edge, 2,073,600 pixels per frame, 900 million source pixels and 192 MiB of sampled RGB. These independent limits mean that a one-minute 1080p clip can fail. To convert a local clip before sending it, use a trusted FFmpeg installation.

```powershell
ffmpeg -i input.mp4 -map 0:v:0 -an -vf "fps=8,scale=960:540:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1" -c:v libx264 -crf 18 -pix_fmt yuv420p -movflags +faststart normalized.mp4
```

Sampling selects an even number of positions across the clip, including the endpoints. One-frame inputs are duplicated. Each pair goes through the temporal patch embedding in order. The higher spatial compression for video is applied before channel rearrangement. Each pair gets a timestamp from its first frame and at most 256 visual tokens. Only one pair passes through the tower at a time. Audio is ignored.

Only uncached video work takes the exclusive video workspace. An overlapping cold clip can receive HTTP 429. The media key covers the bytes, vision instance, processor settings and sample settings. Multiple appearances use separate placeholders. The 1 GiB media cache and 4 GiB prompt cache are separate. The latter divides memory equally between attention and recurrent state. Reuse requires a live server.

## Boundaries

The development server is for a trusted local client. Keep the generated API key and admin key in `.work/tabby/api_tokens.yml` private. The client can read a question on stdin with `-`. Normal video service uses a temporary file during decoding and may emit timing, shape and request metadata. The process keeps cache entries in memory. Avoid exposing the HTTP listener through a proxy or sharing your working directory.

Edit `overlay/` and the patches in the source tree. Running the preparer again replaces materialized source files in `.work/`. Recompile after C++ or CUDA changes. Do not change an upstream revision without checking its licenses, patch context, new modules, content hashes, kernel layout, sampling and video behavior.
