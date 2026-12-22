<div align="center">

# AllINT4 Kit (`v3.0`)

**フルスタック純粋 `INT4` 大規模モデル推論・学習・決定論実行・ハードウェア RTL・Super-FP64 科学計算・VR ツールキット**

[简体中文](../../README.md) | [English](README.en.md) | **日本語** | [한국어](README.ko.md) | [Español](README.es.md) | [Français](README.fr.md) | [Deutsch](README.de.md)

[![Live Demo](https://img.shields.io/badge/Live_Demo-Online-brightgreen)](https://z2512690268.github.io/allint4-live-demo/)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](../../LICENSE)
[![Python](https://img.shields.io/badge/Python-3.9%2B-blue.svg)](../../requirements.txt)
[![Monograph PDF](https://img.shields.io/badge/Monograph-30_Pages_PDF-red)](../paper/AllINT4_Grand_Unified_Monograph.pdf)

</div>

> **🌐 オンライン・ライブデモ:** https://z2512690268.github.io/allint4-live-demo/  
> **🧭 10 領域スペシャリスト索引（2 分で把握）:** [全 10 領域ハブ](../domains/README.ja.md) ([LLM](../domains/01_llm_inference_and_training.md) · [HPC](../domains/02_hpc_super_fp64.md) · [Vector DB](../domains/03_vector_databases.md) · [OS/Storage](../domains/04_os_storage_and_determinism.md) · [Net](../domains/05_networking_and_collectives.md) · [RTL](../domains/06_hardware_rtl_and_asic.md) · [3DGS](../domains/07_3d_graphics_3dgs.md) · [VR](../domains/08_virtual_reality_xr.md) · [ZKML](../domains/09_cryptography_zkml_fhe.md) · [PL/Types](../domains/10_programming_languages_verification.md))  
> **🧠 コア機構解説（7 言語 · 基礎定義から詳解）：** [カラム指向 Radix-16 ビットプレーン + ゼロマジック $\tau^*(K)$ + 厳密 `int64` 累算](../mechanism/README.ja.md)  
> **📄 統合モノグラフ PDF (30 ページ):** [docs/paper/AllINT4_Grand_Unified_Monograph.pdf](../paper/AllINT4_Grand_Unified_Monograph.pdf)  
> **📊 13 領域の実測結果と誠実な境界:** [RESULTS.md](../RESULTS.md) · [ハードウェア移植ガイド](../PORTING_GUIDE.md)

---

## ⚡ 30 秒ワンクリック再現（GPU 不要・ノート PC ですぐ動作）

```bash
git clone https://github.com/z2512690268/allint4_kit.git
cd allint4_kit

./reproduce.sh list           # 全再現ターゲット一覧
./reproduce.sh all-cpu-tests  # 依存ゼロ CPU で全 68 ユニットテストを一括実行（GPU 不要！）
./reproduce.sh v22-tests      # 動的マルチスライス INT4 + E8M0 最適化 + UCMC-Ω v2 (要 PyTorch)
./reproduce.sh cpu-sim        # 依存ゼロ CPU 純粋 INT4 時空チップシミュレータ
./reproduce.sh web-demo       # 100% オフライン対話型 Web デモを起動
```

---

## 🧩 全 13 領域モジュール一覧（`allint4/` & `hardware/`）

| 領域 | モジュール | ファイルパス | 概要 | 1 行テスト |
| :--- | :--- | :--- | :--- | :--- |
| **コア** | **動的マルチスライス INT4** | [allint4/core/zero_magic_slicing.py](../../allint4/core/zero_magic_slicing.py) | 閉形式閾値 $\tau^*(K)=\frac{\sqrt{2\ln K}}{127\sqrt{3}}$、$H_{128}$ 異常値収縮、列方向ビットプレーンと `0` ビット誤差 `int64` 行列積。 | `python3 allint4/core/zero_magic_slicing.py` |
| **コア** | **ゼロ浮動小数点最適化器** | [allint4/core/orthfisher_e8m0_adamw.py](../../allint4/core/orthfisher_e8m0_adamw.py) | 浮動小数点ビット `0` の `E8M0` 最適化器（`3.94×` 圧縮）+ 2 ステップ Newton-Schulz 直交更新。 | `python3 allint4/core/orthfisher_e8m0_adamw.py` |
| **コア** | **純粋整数 `UCMC-Ω v2`** | [allint4/core/ucmc_omega_v2.py](../../allint4/core/ucmc_omega_v2.py) | `RMSNorm`/`RoPE`/`SwiGLU` を完全排除した厳密因果モデル（`309M/1B/7B` 実機検証済み）。 | `python3 allint4/core/ucmc_omega_v2.py` |
| **コア** | **Radix-16 `Q32` 決定論** | [allint4/core/q32_deterministic.py](../../allint4/core/q32_deterministic.py) | バッチサイズや TP/DP を跨いで厳密 `0` ビットドリフトを保証する `int64` 決定論エンジン。 | `python3 allint4/core/q32_deterministic.py` |
| **OS/記憶** | **`BitPlane-Store` & `Q32`** | [allint4/systems/bitplane_store.py](../../allint4/systems/bitplane_store.py) | 8 スレッド `O_DIRECT` コールドスタート `5.91×–7.36×` 高速化 + CUDA VMM `49.6%–66.3%` 即時解放。 | `python3 tests/test_bitplane_and_q32.py` |
| **KV** | **進位ダウングレード KV** | [allint4/systems/kv_carry_evict.py](../../allint4/systems/kv_carry_evict.py) | `458,760` 経路 `0` 誤差のビット厳密 KV 降格 + ゼロ `log2` 枝刈り + `O(1)` ゼロコピー解放。 | `python3 allint4/systems/kv_carry_evict.py` |
| **DB** | **ベクトル検索 `BitPlane-ANN`** | [allint4/systems/bitplane_ann.py](../../allint4/systems/bitplane_ann.py) | C++ SIMD コア（`3,000 万` 検証 `0` 取りこぼし、FP32 Flat 比 `3.49×–7.34×` 高速、`O(1)` 降格）。 | `python3 tests/test_bitplane_ann.py` |
| **3D** | **漸進 3DGS `BitPlane-3DGS`** | [allint4/systems/bitplane_3dgs.py](../../allint4/systems/bitplane_3dgs.py) | Crest-Gated `RHT-128` + 2D 漸進 3DGS（H20 210 万ガウシアン `7.47×` VRAM 圧縮、`314.6M G/s` 復号）。 | `python3 tests/test_bitplane_3dgs.py` |
| **VR** | **中心窩 120Hz `BitPlane-VR`** | [allint4/systems/bitplane_vr.py](../../allint4/systems/bitplane_vr.py) | 視線追従ステレオ中心窩（帯域 `4.59×` 削減）、`120Hz` 0% 遅延超過、Wi-Fi 35% 欠損耐性、`Q32` 物理。 | `python3 -m unittest tests/test_bitplane_vr.py -v` |
| **通信** | **`BitPlane-Comm` / `PET`** | [allint4/systems/bitplane_comm.py](../../allint4/systems/bitplane_comm.py) | ゼロ逆量子化 `INT8` 集合通信（`1.68×`）、漸進チェックポイント（`3.88×`）、`GF(256)` 35% 欠損復元。 | `python3 allint4/systems/bitplane_comm.py` |
| **安全** | **ゼロ浮動 `ZeroFloat-ZKML`** | [allint4/systems/zerofloat_zkml.py](../../allint4/systems/zerofloat_zkml.py) | BN254 R1CS/Plonkish & FHE コンパイラ（`0` ビット近似誤差、R1CS `6.35×–70.8×` 削減、LUT `37.3×` 縮小）。 | `python3 -m unittest tests/test_zerofloat_zkml.py -v` |
| **言語** | **精度型システム `BitPlane-Type`** | [allint4/systems/precision_type_checker.py](../../allint4/systems/precision_type_checker.py) | 依存ビットプレーン型検査器（`105,000` 敵対検証 `0` 違反、MAC 演算 `1.8×–5.3×` 削減）。 | `python3 -m unittest tests/test_precision_type_checker.py -v` |
| **超算** | **Super-FP64/128 `AllINT4-HPC`** | [allint4/hpc/allint4_hpc.py](../../allint4/hpc/allint4_hpc.py) | P800/H20 実機 `0` ビット誤差 FP64（`1.753 TFLOPS`）/ FP128、H20==P800 跨機種 `SHA-256` 完全一致。 | `python3 allint4/hpc/allint4_hpc.py` |
| **RTL** | **ゼロ FPU `UCMC-Ω` & `DMA` RTL** | [hardware/rtl_ucmc_npu/](../../hardware/rtl_ucmc_npu/) & [hardware/rtl_bitplane_dma/](../../hardware/rtl_bitplane_dma/) | 18 個の合成可能 Verilog-2001 モジュール（ASAP7 7nm 零 FPU コア `13.27× TOPS/mm²`、`BitPlane-DMA` `615 MHz`）。 | `python3 -m unittest tests/test_ucmc_silicon.py -v` |

詳細は [README.en.md（英語版）](README.en.md)、[docs/RESULTS.md](../RESULTS.md)、および [docs/PORTING_GUIDE.md](../PORTING_GUIDE.md) をご覧ください。
