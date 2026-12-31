---
name: astra-audio-video
description: Use GPT-6.3 Astra's native audio input and video_read tool to debug UI recordings, voice flows, or media pipelines.
---

# Astra Native Audio & Video Workflow

Use Astra's native multimodal inputs instead of lossy transcripts or manual screenshots:

1. **Audio (`input_audio`):** Upload via Files API with `purpose="user_data"`. Ask for exact timestamps of tone shifts, interruptions, background cues, or speaker transitions.
2. **Video (`video_read`):** Upload MP4 with `purpose="user_data"`, attach `tools=[{"type": "video_read", "execution": "server"}]`, and pass `input_video_reference`.
3. **Ask for timestamps + observable evidence.** Prompt Astra to cite exact timestamps (e.g., `0:04.2`) and frame/audio cues so findings are immediately reproducible.
4. **Clean up uploaded files** in a `finally` block unless retention is intentionally needed.
