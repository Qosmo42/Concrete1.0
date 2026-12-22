<div align="center">

# AllINT4 Kit (`v3.0`)

**Kit Integral `INT4` Puro para Inferencia y Entrenamiento de LLMs, Ejecución Determinista, RTL de Hardware, Super-FP64 y Realidad Virtual**

[简体中文](../../README.md) | [English](README.en.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | **Español** | [Français](README.fr.md) | [Deutsch](README.de.md)

[![Live Demo](https://img.shields.io/badge/Live_Demo-Online-brightgreen)](https://z2512690268.github.io/allint4-live-demo/)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](../../LICENSE)
[![Python](https://img.shields.io/badge/Python-3.9%2B-blue.svg)](../../requirements.txt)
[![Monograph PDF](https://img.shields.io/badge/Monograph-30_Pages_PDF-red)](../paper/AllINT4_Grand_Unified_Monograph.pdf)

</div>

> **🌐 Demo Interactiva en Línea:** https://z2512690268.github.io/allint4-live-demo/  
> **🧭 Guías Expertas por Dominio (10 Campos CS):** [Índice de los 10 Dominios](../domains/README.es.md) ([LLM](../domains/01_llm_inference_and_training.md) · [HPC](../domains/02_hpc_super_fp64.md) · [Vector DB](../domains/03_vector_databases.md) · [OS/Storage](../domains/04_os_storage_and_determinism.md) · [Net](../domains/05_networking_and_collectives.md) · [RTL](../domains/06_hardware_rtl_and_asic.md) · [3DGS](../domains/07_3d_graphics_3dgs.md) · [VR](../domains/08_virtual_reality_xr.md) · [ZKML](../domains/09_cryptography_zkml_fhe.md) · [PL/Types](../domains/10_programming_languages_verification.md))  
> **🧠 Fundamentos del Mecanismo Central (7 idiomas · Desde cada definición):** [Planos Radix-16 Columnares + $\tau^*(K)$ + Acumulación Exacta `int64`](../mechanism/README.es.md)  
> **📄 Monografía Unificada (30 páginas):** [docs/paper/AllINT4_Grand_Unified_Monograph.pdf](../paper/AllINT4_Grand_Unified_Monograph.pdf)  
> **📊 Resultados en 13 Dominios y Límites Honestos:** [RESULTS.md](../RESULTS.md) · [Guía de Portabilidad](../PORTING_GUIDE.md)

---

## ⚡ Inicio Rápido en 30 Segundos (Funciona en Cualquier Portátil sin GPU)

```bash
git clone https://github.com/z2512690268/allint4_kit.git
cd allint4_kit

./reproduce.sh list           # Ver todos los objetivos de reproducción
./reproduce.sh all-cpu-tests  # Ejecutar las 68 pruebas unitarias en CPU sin dependencias (¡sin GPU!)
./reproduce.sh v22-tests      # INT4 dinámico + optimizador E8M0 + UCMC-Ω v2 (requiere PyTorch)
./reproduce.sh cpu-sim        # Simulador de chip espacio-temporal INT4 puro en CPU
./reproduce.sh web-demo       # Lanzar demo web 100% offline
```

---

## 🧩 Mapa Completo de los 13 Dominios (`allint4/` y `hardware/`)

| Dominio | Módulo | Archivo | Funcionalidad | Prueba en 1 línea |
| :--- | :--- | :--- | :--- | :--- |
| **Núcleo** | **INT4 Multi-Slice Dinámico** | [allint4/core/zero_magic_slicing.py](../../allint4/core/zero_magic_slicing.py) | Umbral $\tau^*(K)=\frac{\sqrt{2\ln K}}{127\sqrt{3}}$, colapso $H_{128}$ y GEMM `int64` con `0` bits de error FP64. | `python3 allint4/core/zero_magic_slicing.py` |
| **Núcleo** | **Optimizador Sin Flotantes** | [allint4/core/orthfisher_e8m0_adamw.py](../../allint4/core/orthfisher_e8m0_adamw.py) | `0` bits flotantes (`E8M0`, compresión `3.94×`) + ortogonalización Newton-Schulz en 2 pasos. | `python3 allint4/core/orthfisher_e8m0_adamw.py` |
| **Núcleo** | **Arquitectura `UCMC-Ω v2`** | [allint4/core/ucmc_omega_v2.py](../../allint4/core/ucmc_omega_v2.py) | Modelo estrictamente causal sin `RMSNorm`/`RoPE`/`SwiGLU` (verificado en silicio `309M/1B/7B`). | `python3 allint4/core/ucmc_omega_v2.py` |
| **Núcleo** | **Motor Determinista `Q32`** | [allint4/core/q32_deterministic.py](../../allint4/core/q32_deterministic.py) | Contracciones `int64` Radix-16 con `0` bits de deriva entre tamaños de lote y TP/DP. | `python3 allint4/core/q32_deterministic.py` |
| **SO/Almac.** | **`BitPlane-Store` y `Q32`** | [allint4/systems/bitplane_store.py](../../allint4/systems/bitplane_store.py) | Arranque en frío `O_DIRECT` `5.91×–7.36×` más rápido + recuperación CUDA VMM `49.6%–66.3%`. | `python3 tests/test_bitplane_and_q32.py` |
| **KV** | **Caché KV con Acarreo** | [allint4/systems/kv_carry_evict.py](../../allint4/systems/kv_carry_evict.py) | Degradación bit-exacta (`458,760` pruebas `0` error), poda sin `log2` y liberación `O(1)`. | `python3 allint4/systems/kv_carry_evict.py` |
| **BD** | **Búsqueda Vectorial `BitPlane-ANN`** | [allint4/systems/bitplane_ann.py](../../allint4/systems/bitplane_ann.py) | Núcleo C++ SIMD (`30M` pruebas `0` falsos descartes, `3.49×–7.34×` sobre FP32 Flat, `O(1)`). | `python3 tests/test_bitplane_ann.py` |
| **3D** | **3DGS Progresivo `BitPlane-3DGS`** | [allint4/systems/bitplane_3dgs.py](../../allint4/systems/bitplane_3dgs.py) | `RHT-128` con compuerta de cresta (H20 2.10M primitivas: `7.47×` menos VRAM, `314.6M G/s`). | `python3 tests/test_bitplane_3dgs.py` |
| **RV** | **Realidad Virtual `BitPlane-VR`** | [allint4/systems/bitplane_vr.py](../../allint4/systems/bitplane_vr.py) | Foveado estéreo (`4.59×` menos ancho de banda), `120 Hz` 0% fotogramas perdidos, Wi-Fi PET y física `Q32`. | `python3 -m unittest tests/test_bitplane_vr.py -v` |
| **Red** | **`BitPlane-Comm` y `PET`** | [allint4/systems/bitplane_comm.py](../../allint4/systems/bitplane_comm.py) | Colectivas `INT8` sin decuantización (`1.68×`), streaming progresivo (`3.88×`) y `GF(256)` 35% pérdida. | `python3 allint4/systems/bitplane_comm.py` |
| **Seguridad** | **`ZeroFloat-ZKML` y FHE** | [allint4/systems/zerofloat_zkml.py](../../allint4/systems/zerofloat_zkml.py) | Compilador BN254 R1CS/Plonkish y FHE (`0` brecha de aproximación, `6.35×–70.8×` menos R1CS). | `python3 -m unittest tests/test_zerofloat_zkml.py -v` |
| **Lenguajes** | **Tipos de Precisión `BitPlane-Type`** | [allint4/systems/precision_type_checker.py](../../allint4/systems/precision_type_checker.py) | Verificador dependiente (`105,000` pruebas adversarias `0` fallos, `1.8×–5.3×` menos MACs). | `python3 -m unittest tests/test_precision_type_checker.py -v` |
| **HPC** | **Super-FP64/128 `AllINT4-HPC`** | [allint4/hpc/allint4_hpc.py](../../allint4/hpc/allint4_hpc.py) | Silicio P800/H20: `0` errores FP64 (`1.753 TFLOPS`)/FP128 e identidad `SHA-256` entre fabricantes. | `python3 allint4/hpc/allint4_hpc.py` |
| **RTL** | **NPU Sin FPU `UCMC-Ω` y `DMA`** | [hardware/rtl_ucmc_npu/](../../hardware/rtl_ucmc_npu/) y [hardware/rtl_bitplane_dma/](../../hardware/rtl_bitplane_dma/) | 18 módulos Verilog-2001 sintetizables (ASAP7 7nm: `13.27× TOPS/mm²` sin FPU/SFU, `BitPlane-DMA` `615 MHz`). | `python3 -m unittest tests/test_ucmc_silicon.py -v` |

Consulta la documentación completa en [README.en.md (English)](README.en.md), [docs/RESULTS.md](../RESULTS.md) y [docs/PORTING_GUIDE.md](../PORTING_GUIDE.md).
