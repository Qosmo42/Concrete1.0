# AudioFlow v0.5 — Fast Cloud Transcription Setup & Activation Guide

AudioFlow v0.5 adds **Fast Cloud Transcription** alongside the default 100% offline `whisperx_sherpa` pipeline.

**Safety Defaults (Fail-Closed):**
- `cloud_transcription.enabled: false`
- `cloud_transcription.organization_authorized: false`
- `cloud_transcription.allow_paid_fallback: false` (schema-locked)
- `cloud_transcription.fallback_to_local: true`
- No audio leaves the machine until you explicitly obtain organizational authorization, provide a free-tier API key, and enable cloud transcription in `config/settings.yaml`.

---

## 1. Zero-Cost Provider Options & Subscription Notes

### Qualified Free-Tier API Providers
1. **Groq Whisper Large v3 Turbo** (`groq_whisper_v3_turbo`, `whisper-large-v3-turbo`) — **Primary Recommended**
   - **Free Tier Limits:** 10 RPM, 100 RPD, 1,800–7,200 audio-sec/hr, 7,200–28,800 audio-sec/day (10s minimum per request; 25 MB max per upload; no credit card required).
   - **AudioFlow Integration:** Official `groq` Python SDK (`groq==1.7.0`), 16 kHz mono FLAC compression, speech-aware chunking, word-level timestamps (`verbose_json`), and concurrent local `sherpa-onnx` speaker diarization.
2. **Groq Whisper Large v3** (`groq_whisper_v3`, `whisper-large-v3`) — **Max Accuracy Alternative**
   - **Free Tier Limits:** Shared Groq Free Tier account quotas; 25 MB max upload.
   - **AudioFlow Integration:** Official `groq` Python SDK, identical concurrent `sherpa-onnx` diarization and word alignment.
3. **Gemini Transcribe** (`gemini_transcribe`, `gemini-transcribe-1` with automatic `gemini-2.5-flash` fallback)
   - **Free Tier Limits:** Google AI Studio Free Tier (~30 RPM, 300 RPD, 100,000 TPM; up to 8 hr audio, 15 min native diarization).
   - **Privacy Warning:** On Google AI Studio Free Tier (outside EEA/UK/CH), Google states inputs may be used for product improvement. Use only on synthetic/public or explicitly approved non-confidential audio.

### Consumer / Seat Subscription Verification
- **ChatGPT Plus ($20/mo):** Includes **zero** OpenAI API credits (consumer billing and API platform billing are separate). *ChatGPT Pro* higher tiers require separate account-linking/eligibility rules.
- **Claude Pro ($20/mo):** Includes **zero** Anthropic API Console usage and Anthropic provides no standalone STT transcription API.
- **Google AI Pro / Workspace Team:** Seat/Workspace subscriptions do not automatically unlock standalone Google AI Studio BYOK keys on managed Workspace accounts; Google Cloud Vertex PAYG bills per token.

---

## 2. Obtaining Free API Credentials

1. **Groq Free Tier Key (`GROQ_API_KEY`):**
   - Sign in at `https://console.groq.com/` with an authorized account (no credit card required).
   - Create an API key (`gsk_...`) under **API Keys**.
2. **Gemini AI Studio Key (`GEMINI_API_KEY` — Optional):**
   - Sign in at `https://aistudio.google.com/` with an authorized account (no Cloud Billing link required).
   - Create an API key (`AIza...`) under **Get API Key**.

Set the environment variable in PowerShell (current session) or User Environment Variables:
```powershell
$env:GROQ_API_KEY = "gsk_your_key_here"
```
To persist for your Windows user profile:
```powershell
[Environment]::SetEnvironmentVariable("GROQ_API_KEY", "gsk_your_key_here", "User")
```

---

## 3. Activating Fast Cloud Transcription

Edit [`config/settings.yaml`](../config/settings.yaml) **after obtaining organizational authorization**:

```yaml
transcription:
  provider: "fast_cloud"   # Or keep "whisperx_sherpa" and select "Fast Cloud Transcription" in the GUI

cloud_transcription:
  enabled: true
  organization_authorized: true
  provider: "groq_whisper_v3_turbo"   # Options: "groq_whisper_v3_turbo", "groq_whisper_v3", "gemini_transcribe"
  api_key_env_var: "GROQ_API_KEY"
  encode_format: "flac"
  diarization_mode: "auto"            # Runs local sherpa-onnx concurrently with cloud ASR
  fallback_to_local: true
  allow_paid_fallback: false
```

---

## 4. Verification & Live Benchmarking

1. **Verify readiness (no uploads performed):**
   ```cmd
   Launch-AudioFlow.cmd --check
   ```
   Confirm `cloud_status.providers.groq_whisper_v3_turbo.ready` is `true`.

2. **Run authorized live benchmark on public benchmark audio (never confidential recordings):**
   ```cmd
   .venv\Scripts\python.exe scripts\benchmark_fast_cloud.py --live --authorized --provider groq_whisper_v3_turbo
   ```

3. **Transcribe a public audio file via CLI:**
   ```cmd
   Launch-AudioFlow.cmd --transcribe research\benchmark_data\bench_it_2spk_fleurs.wav --provider fast_cloud --cloud-provider groq_whisper_v3_turbo --language it
   ```

4. **GUI Usage:**
   - Launch `Launch-AudioFlow.cmd`.
   - Select **Fast Cloud Transcription** in **ASR Engine**, choose your provider in **Cloud Provider**, monitor quota/availability at the bottom of the ASR panel, and keep **Local Fallback** enabled for uninterrupted offline safety.
