# 🧭 Experten-Index für alle 10 AllINT4-Domänen

[简体中文](README.md) | [English](README.en.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | [Español](README.es.md) | [Français](README.fr.md) | **Deutsch**

[← Zurück zum Deutschen README](../i18n/README.de.md) · [Ergebnisse in 13 Bereichen](../RESULTS.md) · [Portierungsleitfaden](../PORTING_GUIDE.md)

**Ein einziger Fundamentwechsel** — monolithische IEEE-754-Gleitkommazahlen ersetzt durch **spaltenweise Radix-16 `INT4`-Bitplanes + parameterfreies $\tau^*(K)$ + assoziatives `Q32 int64` + Zero-FPU-Architekturen** — transformiert **10 Kernbereiche der Informatik**.

| # | Informatik-Fachbereich | Experten-Leitfaden (2 Min.) | Code / RTL | Verifizierter Nutzen |
| :-: | :--- | :--- | :--- | :--- |
| **01** | **LLM-Inferenz, Training & `UCMC-Ω v2`** | [01_llm_inference_and_training.md](01_llm_inference_and_training.md) | [allint4/core/](../../allint4/core/) | `2.48 TB` auf 25 Modellen gespart; 125B SFT `19/19` Schritte `-4.9%` Verlust & schneller; `UCMC-Ω v2` führt bei `309M/1B/7B` |
| **02** | **HPC & Super-FP64 / FP128** | [02_hpc_super_fp64.md](02_hpc_super_fp64.md) | [allint4/hpc/](../../allint4/hpc/) | Zero-FP64 P800 liefert **`1.753 TFLOPS` FP64 (`2.95×` H20 nativ)**, `0`-ULP & H20==P800 `SHA-256`-Identität |
| **03** | **Vektordatenbanken (`BitPlane-ANN`)** | [03_vector_databases.md](03_vector_databases.md) | [bitplane_ann.py](../../allint4/systems/bitplane_ann.py) | **`0` Fehlabwürfe bei `30M`** (6/6 Gegenbeispiele gehärtet), **`3.49×–7.34×`** vs. FP32 Flat, `O(1)`-Downgrade |
| **04** | **OS, Speicher & CUDA VMM Audit** | [04_os_storage_and_determinism.md](04_os_storage_and_determinism.md) | [bitplane_store.py](../../allint4/systems/bitplane_store.py) | `O_DIRECT`-Kaltstart **`5.91×–7.36×`**, CUDA VMM gibt **`49.6%–66.3%`** HBM frei, `0`-Bit-Drift & `GPU==CPU`-Audit |
| **05** | **Netzwerke, Kollektive & Streaming** | [05_networking_and_collectives.md](05_networking_and_collectives.md) | [bitplane_comm.py](../../allint4/systems/bitplane_comm.py) | Dequant-freies `INT8` All-to-All **`1.68×`**, progressiver Checkpoint **`3.88×`**, `GF(256)` **`0` Fehler bei 35% Verlust** |
| **06** | **Rechnerarchitektur & Zero-FPU-RTL** | [06_hardware_rtl_and_asic.md](06_hardware_rtl_and_asic.md) | [rtl_ucmc_npu/](../../hardware/rtl_ucmc_npu/) | 18 Verilog-Module: Zero-FPU-Kern (**100% SFU entfernt, `13.27× TOPS/mm²`, `3.85×–4.28×` Ende-zu-Ende**), `DMA` `615 MHz` |
| **07** | **3D-Computergrafik (`BitPlane-3DGS`)** | [07_3d_graphics_3dgs.md](07_3d_graphics_3dgs.md) | [bitplane_3dgs.py](../../allint4/systems/bitplane_3dgs.py) | H20 GPU 2,10M Primitive: **`7.47×` weniger VRAM**, `314.6M G/s`, `253 µs` `O(1)`-LoD, `0`-ULP FP16 |
| **08** | **Virtual Reality (`BitPlane-VR`)** | [08_virtual_reality_xr.md](08_virtual_reality_xr.md) | [bitplane_vr.py](../../allint4/systems/bitplane_vr.py) | Stereo-Foveation **`6.48×` weniger Bandbreite**, `120 Hz` `0.00%` Drops bei 2,10M, Wi-Fi 30% ohne Freeze, `Q32`-Sync **`69.33×`** |
| **09** | **Kryptographie, ZKML & FHE (`ZeroFloat-ZKML`)** | [09_cryptography_zkml_fhe.md](09_cryptography_zkml_fhe.md) | [zerofloat_zkml.py](../../allint4/systems/zerofloat_zkml.py) | BN254 R1CS/Plonkish: **`0` Approximationslücke**, **`6.35×–70.8×`** weniger R1CS, LUT **`37.3×–683×`** kleiner |
| **10** | **Sprachen & Verifikation (`BitPlane-Type`)** | [10_programming_languages_verification.md](10_programming_languages_verification.md) | [precision_type_checker.py](../../allint4/systems/precision_type_checker.py) | Abhängige Typen: **`0` Verstöße in `105,000` Tests**, **`1.8×–5.3×`** weniger MACs, `99.0%` global optimal |
