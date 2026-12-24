# Head-to-Head Benchmark on Apple M4 MacBook Air (32 GB, Fanless)

- **Date:** 2026-12-20
- **Hardware:** MacBook Air (`Mac16,12`), Apple M4 (10-core GPU, fanless), 32 GB unified RAM, macOS 27.2.1
- **Engine:** Splash 1.9.0 (default INT8 KV cache, BF16 activations, vision enabled, 1024K advertised context)

## Head-to-Head Results

| Test (`temperature: 0.0`) | **Swift-Qwen4-35B-A3B-MLX-Imprint** | **Muse-Glimmer-1.5 (`IQ3_XXS`)** | Speedup |
| :--- | ---: | ---: | ---: |
| 1a. Python FASTA code (`reasoning=low`) | **111.5 tok/s** (TTFT 0.28 s, 4.76 s) | 15.2 tok/s (TTFT 3.56 s, 36.37 s) | **7.3×** |
| 1b. Python FASTA code (`reasoning=none`) | **95.7 tok/s** (TTFT 0.25 s, 5.47 s) | — | — |
| 2. Molecular biology prose (`reasoning=low`) | **56.9 tok/s** (TTFT 0.21 s, 8.13 s) | 10.2 tok/s (TTFT 3.50 s, 47.51 s) | **5.6×** |
| 3a. ~5K table prompt (cold prefill) | **461.5 tok/s** prefill (12.1 s TTFT) / **121.5 tok/s** decode | 140.6 tok/s prefill (33.9 s TTFT) / 13.1 tok/s decode | **3.3× prefill / 9.3× decode** |
| 3b. ~5K table follow-up (cached replay) | **0.15 s TTFT** / **124.6 tok/s** decode | 40.3 s TTFT (cache paused) / 13.1 tok/s decode | **268× TTFT / 9.5× decode** |
| **Overall Splash mean decode** | **89.3 tok/s** (48.2% DFlash2 accept) | 12.3 tok/s (42.7% DFlash2 accept) | **7.3×** |
| **Overall Splash mean prefill** | **450.0 tok/s** | 125.9 tok/s | **3.6×** |
| **Peak Metal RAM (with vision)** | **20.73 GB** | **16.58 GB** | +4.15 GB |
| **Thermal state after suite** | **`nominal`** (34 s total) | **`fair`** (3m 9s total) | Cooler |
| **Disk footprint (model + draft)** | **~27.8 GB** | **~18.5 GB** | +9.3 GB |
