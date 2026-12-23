# OCCI ASR Evaluation Dataset Guide (`data/asr_eval/`)

Every WAV file under `data/asr_eval/` is **git-ignored** (`data/asr_eval/**/*.wav`) so real speaker voices are never pushed to GitHub. Only lowercase reference transcripts (`.txt`), clip metadata (`.json`), and held-out checksum locks (`heldout.lock`) are committed.

---

## 1. Consent & Privacy Rules (Mandatory)

1. Record **only with explicit informed consent** of every person speaking (never record unwitting callers or real customer PII/OTPs/cards).
2. Read only the synthetic role-play scripts (`clip_01`–`clip_10`) or similarly scrubbed sample conversations.
3. Never share or commit `.wav` files under `data/asr_eval/` to git.

---

## 2. Folder Layout & Dev / Held-Out Split

```text
data/asr_eval/
├── heldout.lock                # SHA-256 hashes of all held-out (.txt) references
├── _noise/                     # Your recorded fan.wav, traffic.wav, office.wav (git-ignored)
├── english/                    # clips 01..10 (or <speaker_id>/clip_01..10.wav)
├── hindi/                      # clips 01..10
├── hinglish/                   # clips 01..10
├── call_other/                 # Same scripts played through Zoom/Meet/phone & captured via loopback
│   ├── english/
│   ├── hindi/
│   └── hinglish/
└── noisy/                      # Dev-only mixes at 20, 10, 5 dB SNR via tools/asr_make_noisy.py
```

- **Dev split:** `clip_01` through `clip_07` — use these to inspect errors, build the lexicon, and tune thresholds.
- **Held-out split:** `clip_08` through `clip_10` — locked by `data/asr_eval/heldout.lock`; **never inspect errors or tune dictionaries on these clips.**

For multi-speaker diversity (recommended: **at least 3 speakers**, mixed male/female and regional Indian accents totaling **60+ minutes** over time), pass `--speaker-id`:

```powershell
python tools\asr_eval.py --record --lang english --speaker-id spk01_male_north --gender male --accent-region north_india
python tools\asr_eval.py --record --lang hinglish --speaker-id spk02_female_west --gender female --accent-region west_india
```

---

## 3. Recording `call_other/` via Real Zoom / Meet Loopback

While a colleague reads the `clip_01`..`clip_10` scripts over Zoom, Google Meet, or a phone call on speakers/headset, capture using OCCI's own WASAPI loopback pipeline:

```powershell
python tools\asr_eval.py --record-loopback --lang english --speaker-id spk03_female_south --gender female --accent-region south_india
```

Each recording writes a `16 kHz` mono PCM16 WAV plus a `clip_XX.json` sidecar capturing `speaker_id`, `gender`, `accent_region`, `device`, `channel="loopback"`, `snr_db`, and `consent_recorded=true`.

---

## 4. Generating Dev-Only `noisy/` Clips

1. Record ~20–30 seconds of ambient room noise (`fan.wav`, `traffic.wav`, `office.wav`) into `data/asr_eval/_noise/`.
2. Run the NumPy mixer (touches `dev` `clip_01`–`clip_07` only):
   ```powershell
   python tools\asr_make_noisy.py
   ```
