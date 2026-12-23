# AudioFlow — Existing Software Benchmark Comparison

## 1. Italian Multi-Speaker Summary (Aggregate Across `bench_it_2spk_dialogue`, `bench_it_3spk_meeting_tech`, `bench_dual_track`)

| System | Avg IT WER | Avg IT WDR | Word Recall | Quiet-Spk Recall | Avg DER @0.25s | Avg DER @0.0s | Avg RTF | Peak RAM (MB) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `sherpa_onnx_turbo` | 37.12% | 24.67% | **75.33%** | **57.15%** | 7.45% | 9.44% | 1.231x | 1916.7 |
| `v03_parakeet_prog15` | 38.59% | 30.56% | **69.44%** | **56.30%** | 53.80% | 57.16% | 0.219x | 1193.1 |
| `v03_whisper_small` | 31.96% | 12.25% | **87.75%** | **69.10%** | 55.58% | 59.32% | 0.423x | 681.4 |
| `faster_whisper_xxl_turbo` | 19.66% | 9.33% | **90.67%** | **93.59%** | 9.02% | 10.96% | 1.954x | 2407.8 |
| `whisperx_turbo` | 19.51% | 9.00% | **91.00%** | **94.52%** | 43.58% | 45.90% | 1.988x | 2645.4 |
| `whisperx_plus_sherpa` | 19.51% | 9.00% | **91.00%** | **94.52%** | 7.45% | 9.44% | 2.308x | 3538.7 |
| `faster_whisper_xxl_turbo_pyvad` | 18.74% | 8.53% | **91.47%** | **95.52%** | 9.02% | 10.96% | 1.944x | 2482.8 |
| `whisperx_plus_sherpa_lowvad` | 20.12% | 9.83% | **90.17%** | **95.01%** | 7.45% | 9.44% | 2.389x | 3501.3 |

## 2. Per-Clip Detailed Breakdown

| Clip | System | WER | WDR | Recall | Quiet Recall | DER @0.25s | Spk (Pred/True) | Wall (s) | RTF | Avg CPU% | Peak RAM (MB) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `bench_en_2spk_fleurs` | `sherpa_onnx_turbo` | 30.00% | 20.00% | 80.00% | 68.09% | 62.89% | 6/2 | 36.00 | 1.057x | 506.4% | 1599.2 |
| `bench_en_2spk_fleurs` | `v03_parakeet_prog15` | 23.75% | 20.00% | 80.00% | 68.09% | 43.70% | 1/2 | 19.72 | 0.579x | 262.5% | 1024.8 |
| `bench_en_2spk_fleurs` | `v03_whisper_small` | 7.50% | 1.25% | 98.75% | 97.87% | 45.58% | 1/2 | 13.36 | 0.392x | 410.5% | 614.5 |
| `bench_en_2spk_fleurs` | `faster_whisper_xxl_turbo` | 33.75% | 32.50% | 67.50% | 65.96% | 54.42% | 5/2 | 69.79 | 2.048x | 461.8% | 2233.0 |
| `bench_en_2spk_fleurs` | `whisperx_turbo` | 52.50% | 51.25% | 48.75% | 65.96% | 82.51% | 1/2 | 80.04 | 2.349x | 329.8% | 2555.8 |
| `bench_en_2spk_fleurs` | `whisperx_plus_sherpa` | 52.50% | 51.25% | 48.75% | 65.96% | 62.89% | 6/2 | 81.39 | 2.389x | 346.4% | 3369.6 |
| `bench_it_2spk_dialogue` | `v03_parakeet_prog15` | 54.34% | 44.29% | 55.71% | 79.74% | 41.27% | 1/2 | 14.37 | 0.186x | 395.8% | 1186.6 |
| `bench_it_2spk_dialogue` | `v03_whisper_small` | 32.88% | 9.59% | 90.41% | 89.54% | 30.10% | 1/2 | 31.11 | 0.402x | 512.3% | 681.4 |
| `bench_it_2spk_dialogue` | `faster_whisper_xxl_turbo` | 27.40% | 11.87% | 88.13% | 92.16% | 1.20% | 2/2 | 136.80 | 1.769x | 487.6% | 2313.9 |
| `bench_it_2spk_dialogue` | `whisperx_turbo` | 31.96% | 12.33% | 87.67% | 90.20% | 30.30% | 1/2 | 111.57 | 1.443x | 350.6% | 2541.3 |
| `bench_it_2spk_dialogue` | `sherpa_onnx_turbo` | 53.88% | 33.33% | 66.67% | 60.78% | 0.77% | 2/2 | 88.36 | 1.143x | 521.1% | 1916.7 |
| `bench_it_2spk_dialogue` | `whisperx_plus_sherpa` | 31.96% | 12.33% | 87.67% | 90.20% | 0.77% | 2/2 | 128.72 | 1.665x | 357.8% | 3538.7 |
| `bench_it_3spk_meeting_tech` | `v03_parakeet_prog15` | 54.25% | 50.00% | 50.00% | 45.45% | 75.94% | 1/3 | 16.19 | 0.229x | 323.9% | 1182.8 |
| `bench_it_3spk_meeting_tech` | `v03_whisper_small` | 33.96% | 13.68% | 86.32% | 86.87% | 56.36% | 1/3 | 30.51 | 0.431x | 507.4% | 654.5 |
| `bench_it_3spk_meeting_tech` | `faster_whisper_xxl_turbo` | 23.11% | 14.62% | 85.38% | 87.88% | 3.99% | 3/3 | 134.99 | 1.908x | 430.7% | 2343.9 |
| `bench_it_3spk_meeting_tech` | `whisperx_turbo` | 19.81% | 15.57% | 84.43% | 87.88% | 56.25% | 1/3 | 142.06 | 2.008x | 330.4% | 2450.5 |
| `bench_it_3spk_meeting_tech` | `sherpa_onnx_turbo` | 43.87% | 36.32% | 63.68% | 69.70% | 2.69% | 3/3 | 89.17 | 1.260x | 530.7% | 1824.2 |
| `bench_it_3spk_meeting_tech` | `whisperx_plus_sherpa` | 19.81% | 15.57% | 84.43% | 87.88% | 2.69% | 3/3 | 134.56 | 1.902x | 384.3% | 3441.1 |
| `bench_it_2spk_fleurs` | `v03_parakeet_prog15` | 4.59% | 0.00% | 100.00% | 100.00% | 50.58% | 1/2 | 11.74 | 0.228x | 335.7% | 1193.1 |
| `bench_it_2spk_fleurs` | `v03_whisper_small` | 7.34% | 0.00% | 100.00% | 100.00% | 50.29% | 1/2 | 20.00 | 0.388x | 462.2% | 670.2 |
| `bench_it_2spk_fleurs` | `faster_whisper_xxl_turbo` | 4.59% | 2.75% | 97.25% | 94.34% | 27.59% | 3/2 | 87.56 | 1.700x | 460.6% | 2328.3 |
| `bench_it_2spk_fleurs` | `faster_whisper_xxl_turbo_pyvad` | 0.92% | 0.00% | 100.00% | 100.00% | 27.59% | 3/2 | 83.50 | 1.621x | 479.9% | 2174.6 |
| `bench_it_2spk_fleurs` | `whisperx_turbo` | 2.75% | 0.00% | 100.00% | 100.00% | 54.99% | 1/2 | 84.69 | 1.644x | 335.9% | 2645.4 |
| `bench_it_2spk_fleurs` | `sherpa_onnx_turbo` | 3.67% | 1.83% | 98.17% | 98.11% | 26.34% | 3/2 | 58.43 | 1.134x | 515.6% | 1598.1 |
| `bench_it_2spk_fleurs` | `whisperx_plus_sherpa` | 2.75% | 0.00% | 100.00% | 100.00% | 26.34% | 3/2 | 95.93 | 1.862x | 344.9% | 3423.8 |
| `bench_it_2spk_fleurs` | `whisperx_plus_sherpa_lowvad` | 0.92% | 0.00% | 100.00% | 100.00% | 26.34% | 3/2 | 94.93 | 1.843x | 342.8% | 3429.1 |
| `bench_dual_track` | `v03_parakeet_prog15` | 41.18% | 27.94% | 72.06% | 0.00% | 47.41% | 2/4 | 12.95 | 0.232x | 370.8% | 1092.2 |
| `bench_dual_track` | `v03_whisper_small` | 53.68% | 25.74% | 74.26% | 0.00% | 85.57% | 2/4 | 26.26 | 0.471x | 495.2% | 602.0 |
| `bench_dual_track` | `faster_whisper_xxl_turbo` | 23.53% | 8.09% | 91.91% | 100.00% | 3.31% | 5/4 | 135.94 | 2.438x | 447.2% | 2407.8 |
| `bench_dual_track` | `faster_whisper_xxl_turbo_pyvad` | 23.53% | 8.09% | 91.91% | 100.00% | 3.31% | 5/4 | 136.33 | 2.445x | 457.6% | 2482.8 |
| `bench_dual_track` | `whisperx_turbo` | 23.53% | 8.09% | 91.91% | 100.00% | 32.79% | 2/4 | 159.24 | 2.856x | 344.7% | 2327.3 |
| `bench_dual_track` | `sherpa_onnx_turbo` | 47.06% | 27.21% | 72.79% | 0.00% | 0.00% | 4/4 | 77.41 | 1.388x | 493.7% | 1564.6 |
| `bench_dual_track` | `whisperx_plus_sherpa` | 23.53% | 8.09% | 91.91% | 100.00% | 0.00% | 4/4 | 212.05 | 3.803x | 309.5% | 3224.2 |
| `bench_dual_track` | `whisperx_plus_sherpa_lowvad` | 23.53% | 8.09% | 91.91% | 100.00% | 0.00% | 4/4 | 177.71 | 3.187x | 346.2% | 3223.5 |
| `bench_en_real_voxconverse` | `v03_parakeet_prog15` | N/A | N/A | N/A | N/A | 43.70% | 1/2 | 10.72 | 0.241x | 295.0% | 1029.6 |
| `bench_en_real_voxconverse` | `v03_whisper_small` | N/A | N/A | N/A | N/A | 66.74% | 1/2 | 16.37 | 0.368x | 446.3% | 616.1 |
| `bench_en_real_voxconverse` | `faster_whisper_xxl_turbo` | N/A | N/A | N/A | N/A | 0.82% | 3/2 | 81.88 | 1.839x | 411.3% | 2218.9 |
| `bench_en_real_voxconverse` | `faster_whisper_xxl_turbo_pyvad` | N/A | N/A | N/A | N/A | 0.82% | 3/2 | 83.38 | 1.873x | 430.9% | 2299.9 |
| `bench_en_real_voxconverse` | `whisperx_turbo` | N/A | N/A | N/A | N/A | 42.31% | 1/2 | 86.29 | 1.938x | 323.5% | 2368.4 |
| `bench_en_real_voxconverse` | `sherpa_onnx_turbo` | N/A | N/A | N/A | N/A | 0.82% | 2/2 | 49.16 | 1.104x | 511.5% | 1564.1 |
| `bench_en_real_voxconverse` | `whisperx_plus_sherpa` | N/A | N/A | N/A | N/A | 0.82% | 2/2 | 99.69 | 2.240x | 295.4% | 3182.2 |
| `bench_en_real_voxconverse` | `whisperx_plus_sherpa_lowvad` | N/A | N/A | N/A | N/A | 0.82% | 2/2 | 110.25 | 2.477x | 278.0% | 3230.9 |
| `bench_it_2spk_dialogue` | `faster_whisper_xxl_turbo_pyvad` | 27.85% | 11.87% | 88.13% | 92.16% | 1.20% | 2/2 | 152.81 | 1.976x | 444.7% | 2429.8 |
| `bench_it_2spk_dialogue` | `whisperx_plus_sherpa_lowvad` | 31.05% | 10.96% | 89.04% | 92.16% | 0.77% | 2/2 | 185.50 | 2.399x | 278.7% | 3501.3 |
| `bench_en_2spk_fleurs` | `faster_whisper_xxl_turbo_pyvad` | 33.75% | 32.50% | 67.50% | 65.96% | 54.42% | 5/2 | 88.50 | 2.598x | 449.7% | 2484.9 |
| `bench_en_2spk_fleurs` | `whisperx_plus_sherpa_lowvad` | 12.50% | 2.50% | 97.50% | 97.87% | 62.89% | 6/2 | 99.51 | 2.921x | 293.1% | 3373.2 |
| `bench_it_3spk_meeting_tech` | `faster_whisper_xxl_turbo_pyvad` | 22.64% | 14.15% | 85.85% | 89.90% | 3.99% | 3/3 | 122.62 | 1.733x | 456.2% | 2194.3 |
| `bench_it_3spk_meeting_tech` | `whisperx_plus_sherpa_lowvad` | 25.00% | 20.28% | 79.72% | 87.88% | 2.69% | 3/3 | 150.53 | 2.128x | 338.2% | 3364.1 |
