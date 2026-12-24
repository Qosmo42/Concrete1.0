# Muse-Glimmer-1.5-30B (`IQ3_XXS`) Benchmark on Apple M4 MacBook Air (32 GB)

- **Date:** 2026-12-20
- **Hardware:** MacBook Air (`Mac16,12`), Apple M4 (10-core GPU, fanless), 32 GB unified RAM, macOS 27.2.1
- **Engine:** Splash 1.9.0 (`brew install incoai/tap/splash`)
- **Model:** `magnitudedev/Muse-Glimmer-1.5-30B-GGUF:IQ3_XXS` (11.29 GB weights + 1.66 GB INT4 vision `mmproj` + 1.71 GB loaded DFlash2 draft; ~18.5 GB on disk in `~/.cache/huggingface/hub`)
- **Config:** Default INT8 KV cache, BF16 activations, Apple Neural Engine FFN prefill split (97% ANE, calibrated 35.9 ms vs 320.2 ms GPU-only per 1024-row FFN layer), advertised context **1,048,576 tokens (1024K)**

## Measured Results (`reasoning_effort: "low"`, `temperature: 0.0`)

| Test | Prompt Tokens | Output Tokens | TTFT | Effective Prefill | Decode Speed | Total Time |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1. Python FASTA parser (code) | 194 | 500 | 3.56 s | 54.5 tok/s | **15.2 tok/s** | 36.4 s |
| 2. Molecular biology prose | 186 | 450 | 3.50 s | 53.1 tok/s | **10.2 tok/s** | 47.5 s |
| 3a. 4.8K table query (cold) | 4,770 | 250 | 33.92 s | **140.6 tok/s** | **13.1 tok/s** | 53.1 s |
| 3b. 4.8K follow-up (cache growth paused by memory pressure) | 4,781 | 150 | 40.27 s | 118.7 tok/s | **13.1 tok/s** | 51.8 s |

## Splash Internal Telemetry (`/status`)

- **Overall decode speed:** **12.3 tok/s** (1,350 output tokens)
- **Overall prefill speed:** **125.9 tok/s** (9,931 input tokens)
- **DFlash2 acceptance rate:** **42.7%** (974 accepted / 2,281 drafted)
- **Peak Metal memory:** **16.58 GB** (fixed runtime + vision + draft + KV)
- **System state after 3 min back-to-back run:** `thermal_state = fair`, `memory_pressure = warning` (other desktop apps open alongside Splash; passing `--language-only` saves ~1.67 GB RAM)
