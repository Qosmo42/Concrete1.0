<div align="center">

# AllINT4 Kit (`v3.0`)

**Full-Stack Pure-`INT4` Toolkit für LLM-Inferenz, Training, deterministische Ausführung, Hardware-RTL, Super-FP64-HPC & Virtual Reality**

[简体中文](../../README.md) | [English](README.en.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | [Español](README.es.md) | [Français](README.fr.md) | **Deutsch**

[![Live Demo](https://img.shields.io/badge/Live_Demo-Online-brightgreen)](https://z2512690268.github.io/allint4-live-demo/)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](../../LICENSE)
[![Python](https://img.shields.io/badge/Python-3.9%2B-blue.svg)](../../requirements.txt)
[![Monograph PDF](https://img.shields.io/badge/Monograph-30_Pages_PDF-red)](../paper/AllINT4_Grand_Unified_Monograph.pdf)

</div>

> **🌐 Interaktive Online-Demo:** https://z2512690268.github.io/allint4-live-demo/  
> **🧭 Experten-Leitfäden nach Fachbereich (10 CS-Domänen):** [Index aller 10 Domänen](../domains/README.de.md) ([LLM](../domains/01_llm_inference_and_training.md) · [HPC](../domains/02_hpc_super_fp64.md) · [Vector DB](../domains/03_vector_databases.md) · [OS/Storage](../domains/04_os_storage_and_determinism.md) · [Net](../domains/05_networking_and_collectives.md) · [RTL](../domains/06_hardware_rtl_and_asic.md) · [3DGS](../domains/07_3d_graphics_3dgs.md) · [VR](../domains/08_virtual_reality_xr.md) · [ZKML](../domains/09_cryptography_zkml_fhe.md) · [PL/Types](../domains/10_programming_languages_verification.md))  
> **🧠 Kernmechanismus im Detail (7 Sprachen · Von jeder Grunddefinition aus):** [Spalten-Radix-16-Bitebenen + $\tau^*(K)$ + Exakte `int64`-Akkumulation](../mechanism/README.de.md)  
> **📄 Vollständige Monographie (30 Seiten):** [docs/paper/AllINT4_Grand_Unified_Monograph.pdf](../paper/AllINT4_Grand_Unified_Monograph.pdf)  
> **📊 Ergebnisse in 13 Bereichen & Ehrliche Grenzen:** [RESULTS.md](../RESULTS.md) · [Portierungsleitfaden](../PORTING_GUIDE.md)

---

## ⚡ 30-Sekunden-Schnellstart (Ohne GPU auf jedem Laptop)

```bash
git clone https://github.com/z2512690268/allint4_kit.git
cd allint4_kit

./reproduce.sh list           # Alle Reproduktionsziele anzeigen
./reproduce.sh all-cpu-tests  # Alle 68 abhängigkeitsfreien CPU-Unit-Tests ausführen (ohne GPU!)
./reproduce.sh v22-tests      # Dynamisches INT4 + E8M0-Optimierer + UCMC-Ω v2 (PyTorch erforderlich)
./reproduce.sh cpu-sim        # Abhängigkeitsfreier CPU Pure-INT4-Raum-Zeit-Chipsimulator
./reproduce.sh web-demo       # 100% Offline-Web-Demo lokal starten
```

---

## 🧩 Vollständige Modulübersicht über 13 Domänen (`allint4/` & `hardware/`)

| Bereich | Modul | Datei | Kernfunktion | 1-Zeilen-Test |
| :--- | :--- | :--- | :--- | :--- |
| **Kern** | **Dynamisches Multi-Slice INT4** | [allint4/core/zero_magic_slicing.py](../../allint4/core/zero_magic_slicing.py) | Schwellwert $\tau^*(K)=\frac{\sqrt{2\ln K}}{127\sqrt{3}}$, $H_{128}$-Kollaps und `0`-Bit-Fehler-`int64`-GEMM. | `python3 allint4/core/zero_magic_slicing.py` |
| **Kern** | **Zero-Float-Optimierer** | [allint4/core/orthfisher_e8m0_adamw.py](../../allint4/core/orthfisher_e8m0_adamw.py) | `0` Gleitkommabits (`E8M0`, `3.94×` Kompression) + 2-Schritt-Newton-Schulz-Orthogonalisierung. | `python3 allint4/core/orthfisher_e8m0_adamw.py` |
| **Kern** | **Reine Integer-Architektur `UCMC-Ω v2`** | [allint4/core/ucmc_omega_v2.py](../../allint4/core/ucmc_omega_v2.py) | Strikt kausales Modell ohne `RMSNorm`/`RoPE`/`SwiGLU` (verifiziert auf `309M/1B/7B` Hardware). | `python3 allint4/core/ucmc_omega_v2.py` |
| **Kern** | **Radix-16 `Q32` Determinismus** | [allint4/core/q32_deterministic.py](../../allint4/core/q32_deterministic.py) | Bijective `int64`-Kontraktionen mit `0` Bit Drift über Batch-Größen und TP/DP hinweg. | `python3 allint4/core/q32_deterministic.py` |
| **OS/Speicher** | **`BitPlane-Store` & `Q32`** | [allint4/systems/bitplane_store.py](../../allint4/systems/bitplane_store.py) | `O_DIRECT` Kaltstart `5.91×–7.36×` schneller + CUDA VMM `49.6%–66.3%` Sofort-Freigabe. | `python3 tests/test_bitplane_and_q32.py` |
| **KV** | **Carry-Evict KV-Cache** | [allint4/systems/kv_carry_evict.py](../../allint4/systems/kv_carry_evict.py) | Bit-exaktes Downgrade (`458,760` Prüfungen `0` Fehler), `log2`-freies Pruning & `O(1)`-Freigabe. | `python3 allint4/systems/kv_carry_evict.py` |
| **DB** | **Vektorsuche `BitPlane-ANN`** | [allint4/systems/bitplane_ann.py](../../allint4/systems/bitplane_ann.py) | C++ SIMD-Kern (`30M` Prüfungen `0` Fehlabwürfe, `3.49×–7.34×` vs. FP32 Flat, `O(1)`-Downgrade). | `python3 tests/test_bitplane_ann.py` |
| **3D** | **Progressives 3DGS `BitPlane-3DGS`** | [allint4/systems/bitplane_3dgs.py](../../allint4/systems/bitplane_3dgs.py) | Crest-Gated `RHT-128` (H20 2,10M Primitive: `7.47×` weniger VRAM, `314.6M G/s` Dekodierung). | `python3 tests/test_bitplane_3dgs.py` |
| **VR** | **Virtual Reality `BitPlane-VR`** | [allint4/systems/bitplane_vr.py](../../allint4/systems/bitplane_vr.py) | Stereo-Foveated-Slicing (`4.59×` Bandbreite), `120 Hz` 0% Frame-Drops, Wi-Fi PET & `Q32`-Physik. | `python3 -m unittest tests/test_bitplane_vr.py -v` |
| **Netzwerk** | **`BitPlane-Comm` & `PET`** | [allint4/systems/bitplane_comm.py](../../allint4/systems/bitplane_comm.py) | Dequant-freie `INT8`-Kollektive (`1.68×`), progressives Streaming (`3.88×`) & `GF(256)` 35%. | `python3 allint4/systems/bitplane_comm.py` |
| **Sicherheit** | **`ZeroFloat-ZKML` & FHE** | [allint4/systems/zerofloat_zkml.py](../../allint4/systems/zerofloat_zkml.py) | BN254 R1CS/Plonkish- & FHE-Compiler (`0`-Bit-Approximationslücke, `6.35×–70.8×` weniger R1CS). | `python3 -m unittest tests/test_zerofloat_zkml.py -v` |
| **Sprachen** | **Präzisionstypen `BitPlane-Type`** | [allint4/systems/precision_type_checker.py](../../allint4/systems/precision_type_checker.py) | Abhängiger Typprüfer (`105,000` adversariale Tests `0` Verstöße, `1.8×–5.3×` weniger MACs). | `python3 -m unittest tests/test_precision_type_checker.py -v` |
| **HPC** | **Super-FP64/128 `AllINT4-HPC`** | [allint4/hpc/allint4_hpc.py](../../allint4/hpc/allint4_hpc.py) | P800/H20-Silizium: `0` Fehler FP64 (`1.753 TFLOPS`)/FP128 & herstellerübergreifend `SHA-256`-identisch. | `python3 allint4/hpc/allint4_hpc.py` |
| **RTL** | **Zero-FPU `UCMC-Ω` & `DMA` RTL** | [hardware/rtl_ucmc_npu/](../../hardware/rtl_ucmc_npu/) & [hardware/rtl_bitplane_dma/](../../hardware/rtl_bitplane_dma/) | 18 synthetisierbare Verilog-2001-Module (ASAP7 7nm: `13.27× TOPS/mm²` ohne FPU/SFU, `615 MHz`). | `python3 -m unittest tests/test_ucmc_silicon.py -v` |

Vollständige Dokumentation siehe [README.en.md (Englisch)](README.en.md), [docs/RESULTS.md](../RESULTS.md) und [docs/PORTING_GUIDE.md](../PORTING_GUIDE.md).
