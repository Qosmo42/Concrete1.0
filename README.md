# Local Qwen4 Benchmark on a 32 GB Mac (Splash 1.9.0)

Setup and measured 4K vs. 250K context benchmarks for **`imprintlabs/Swift-Qwen4-35B-A3B-MLX-Imprint`** using [Splash](https://github.com/incoai/splash) on a fanless **32 GB Apple M4 MacBook Air**.

## Requirements

- Apple Silicon **M3 or newer** with **32 GB unified memory**
- **macOS 26.4 or later**
- **Homebrew** and **~28 GB free disk space** (weights cache once in `~/.cache/huggingface/hub`)
- Python 3 with `matplotlib` (for running the benchmark and plotting scripts)

## Setup

1. Install Splash:

```bash
brew install incoai/tap/splash
```

2. Start Splash (downloads the model and DFlash2 draft on first run):

```bash
bash run-qwen4.sh
```

## Measured Benchmarks (32 GB M4 MacBook Air)

Measured on a fanless **Apple M4 MacBook Air (10-core GPU, 32 GB RAM, macOS 27.2.1)** running `run-qwen4.sh` (`--language-only`, 512K context cap). Each prompt embeds three target records at 15%, 50%, and 85% depth of a synthetic genomics table to verify long-context recall.

![4K vs 250K benchmark results on Apple M4 MacBook Air](figures/swift_qwen4_250k_benchmark.png)

*Figure 1. Speed and peak Metal memory of `Swift-Qwen4-35B-A3B-MLX-Imprint` in Splash 1.9.0 on a 32 GB M4 MacBook Air across 4K and 250K prompts.*

| Context | Reasoning Effort | First-Token Wait | Decode Speed | Recall | Peak RAM |
| :--- | :--- | ---: | ---: | :---: | ---: |
| 4K (3,907 tok) | `low` | 8.2 s (cold) | **108 tok/s** | 3/3 | 19.6 GB |
| 4K (3,907 tok) | `medium` | 8.2 s (cold) | **98 tok/s** | 3/3 | 19.6 GB |
| 4K (3,907 tok) | `high` | **0.16 s** (cached) | **89 tok/s** | 3/3 | 19.6 GB |
| 250K (251,812 tok) | `low` | 11m 50s (cold) | **65 tok/s** | 3/3 | 22.2 GB |
| 250K (251,812 tok) | `medium` | 12m 57s (cold) | **64 tok/s** | 3/3 | 23.1 GB |
| 250K (251,812 tok) | `high` | **0.09 s** (cached) | **67 tok/s** | 3/3 | 23.1 GB |

Cold prefill ran at 478 tok/s at 4K and 324 to 355 tok/s at 250K. Every 250K run stayed in normal macOS memory pressure with zero SSD stalls during generation.

## Run the Benchmark

Once `bash run-qwen4.sh` prints `Ready`, run the benchmark and regenerate the figure in a second terminal:

```bash
python3 scripts/benchmark_context.py --output-json results/benchmark_250k.json
python3 scripts/plot_benchmarks.py
```

## Model Summary

- **Swift (`ukisai/Swift-Qwen4-35B-A3B`)**: cuts long thinking traces roughly in half while keeping or improving coding and agent accuracy.
- **Imprint (`imprintlabs/Swift-Qwen4-35B-A3B-MLX-Imprint`)**: mixed 3/4-bit quantization built for 32 GB Macs; sensitive layers stay at 4-bit or full precision while Splash streams the 8.5 GiB embedding table from SSD so all active experts stay in RAM.

## Files

- `run-qwen4.sh`: Splash launcher
- `scripts/benchmark_context.py`: 4K and 250K speed and recall benchmark
- `scripts/plot_benchmarks.py`: generates the SVG and 300 dpi PNG figures
- `figures/`: generated plots
- `results/`: raw JSON measurements and earlier model comparison notes
