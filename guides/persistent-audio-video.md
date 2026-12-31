# Mastering GPT-6.3 Astra: 24h Persistent Mode, Audio & Video

GPT-6.3 Astra ships three capabilities no previous Astra release had. Here is the exact, verified syntax for each.

---

## 1. 24-Hour Persistent Reasoning

Persistent mode lets GPT-6.3 Astra work toward a goal for **up to 24 hours**, questioning its own assumptions and iterating across tool calls longer than even `max` reasoning effort.

### In Codex CLI (v0.178+)
Use `/goal` to define a verifiable stopping condition, and `/persistent` to let Astra keep iterating until the check passes:

```text
/goal Migrate src/auth from Express middleware to Fastify hooks. Done when npm test passes with 0 skipped tests and npm run typecheck exits 0.
/persistent
```

### In the Responses API (Beta)
Three requirements from OpenAI's official docs:
1. Set `background=True` (long-running requests run asynchronously — poll by response ID).
2. Set `reasoning={"experimental": {"persistent": {"deadline": "24h"}}}` (`"24h"` is the only supported deadline value) and **omit** fixed `reasoning.effort`.
3. Include the hosted `clock` tool: `tools=[{"type": "clock"}]`.

See the complete runnable script in [`examples/persistent_24h.py`](../examples/persistent_24h.py).

---

## 2. Native Audio Understanding

GPT-6.3 Astra processes audio directly as tokens — no Whisper transcription step required. It hears **tone changes, pauses, overlapping speakers, music, and background sounds** that transcripts miss.

### Workflow
1. Upload the audio file with the Files API using `purpose="user_data"`.
2. Pass `{"type": "input_audio", "file_id": audio_file_id}` inside `input[0].content` in `client.responses.create(model="gpt-6.3-astra", ...)`.

See the runnable script in [`examples/audio_understanding.py`](../examples/audio_understanding.py).

---

## 3. Native Video Understanding (`video_read`)

Only **GPT-6.3 Astra** currently supports OpenAI's native `video_read` tool. Instead of dumping every frame into context, Astra works **agentically** — inspecting specific timestamp ranges at adaptive frame rates (1 fps, 2 fps, 4 fps) alongside the audio track to keep token usage low.

### Workflow
1. Upload an MP4 via the Files API with `purpose="user_data"`.
2. Enable the server-executed tool: `tools=[{"type": "video_read", "execution": "server"}]`.
3. Reference the file in `input`:
   ```json
   {"type": "input_video_reference", "execution": "server", "file_id": "file-..."}
   ```

### High-Value Developer Use Cases
- Record a 15-second screen capture of a flaky UI bug or animation jank and ask Astra to pinpoint the exact frame and root cause.
- Verify WebGL / CSS / 3D motion physics frame-by-frame after a fix.
- Review user-testing recordings where spoken frustration lines up with a specific UI state.

See the runnable script in [`examples/video_understanding.py`](../examples/video_understanding.py).
