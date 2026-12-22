<div align="center">

# AllINT4 Kit (`v3.0`)

**Boîte à Outils Complète `INT4` Pur : Inférence & Entraînement LLM, Exécution Déterministe, RTL Matériel, Calcul Super-FP64 & Réalité Virtuelle**

[简体中文](../../README.md) | [English](README.en.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | [Español](README.es.md) | **Français** | [Deutsch](README.de.md)

[![Live Demo](https://img.shields.io/badge/Live_Demo-Online-brightgreen)](https://z2512690268.github.io/allint4-live-demo/)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](../../LICENSE)
[![Python](https://img.shields.io/badge/Python-3.9%2B-blue.svg)](../../requirements.txt)
[![Monograph PDF](https://img.shields.io/badge/Monograph-30_Pages_PDF-red)](../paper/AllINT4_Grand_Unified_Monograph.pdf)

</div>

> **🌐 Démo Interactive en Ligne :** https://z2512690268.github.io/allint4-live-demo/  
> **🧭 Guides Experts par Domaine (10 Domaines CS) :** [Index des 10 Domaines](../domains/README.fr.md) ([LLM](../domains/01_llm_inference_and_training.md) · [HPC](../domains/02_hpc_super_fp64.md) · [Vector DB](../domains/03_vector_databases.md) · [OS/Storage](../domains/04_os_storage_and_determinism.md) · [Net](../domains/05_networking_and_collectives.md) · [RTL](../domains/06_hardware_rtl_and_asic.md) · [3DGS](../domains/07_3d_graphics_3dgs.md) · [VR](../domains/08_virtual_reality_xr.md) · [ZKML](../domains/09_cryptography_zkml_fhe.md) · [PL/Types](../domains/10_programming_languages_verification.md))  
> **🧠 Fondements du Mécanisme Central (7 langues · À partir de chaque définition) :** [Plans Radix-16 Colonnaires + $\tau^*(K)$ + Accumulation Exacte `int64`](../mechanism/README.fr.md)  
> **📄 Monographie Unifiée (30 pages) :** [docs/paper/AllINT4_Grand_Unified_Monograph.pdf](../paper/AllINT4_Grand_Unified_Monograph.pdf)  
> **📊 Résultats sur 13 Domaines et Limites Honnêtes :** [RESULTS.md](../RESULTS.md) · [Guide de Portage](../PORTING_GUIDE.md)

---

## ⚡ Démarrage en 30 Secondes (Sans GPU, sur Tout Ordinateur Portable)

```bash
git clone https://github.com/z2512690268/allint4_kit.git
cd allint4_kit

./reproduce.sh list           # Afficher toutes les cibles de reproduction
./reproduce.sh all-cpu-tests  # Lancer les 68 tests unitaires CPU sans dépendance (sans GPU !)
./reproduce.sh v22-tests      # INT4 dynamique + optimiseur E8M0 + UCMC-Ω v2 (PyTorch requis)
./reproduce.sh cpu-sim        # Simulateur de puce espace-temps INT4 pur sur CPU
./reproduce.sh web-demo       # Lancer la démo web 100% hors ligne
```

---

## 🧩 Carte Complète des 13 Domaines (`allint4/` et `hardware/`)

| Domaine | Module | Fichier | Fonctionnalité | Auto-test 1 ligne |
| :--- | :--- | :--- | :--- | :--- |
| **Cœur** | **INT4 Multi-Tranches Dynamique** | [allint4/core/zero_magic_slicing.py](../../allint4/core/zero_magic_slicing.py) | Seuil $\tau^*(K)=\frac{\sqrt{2\ln K}}{127\sqrt{3}}$, réduction $H_{128}$ et GEMM `int64` à `0` bit d'erreur FP64. | `python3 allint4/core/zero_magic_slicing.py` |
| **Cœur** | **Optimiseur Zéro-Flottant** | [allint4/core/orthfisher_e8m0_adamw.py](../../allint4/core/orthfisher_e8m0_adamw.py) | `0` bit flottant (`E8M0`, compression `3.94×`) + orthogonalisation Newton-Schulz en 2 étapes. | `python3 allint4/core/orthfisher_e8m0_adamw.py` |
| **Cœur** | **Architecture `UCMC-Ω v2`** | [allint4/core/ucmc_omega_v2.py](../../allint4/core/ucmc_omega_v2.py) | Modèle strictement causal sans `RMSNorm`/`RoPE`/`SwiGLU` (vérifié sur silicium `309M/1B/7B`). | `python3 allint4/core/ucmc_omega_v2.py` |
| **Cœur** | **Moteur Déterministe `Q32`** | [allint4/core/q32_deterministic.py](../../allint4/core/q32_deterministic.py) | Contractions `int64` Radix-16 garantissant `0` bit de dérive entre batchs et TP/DP. | `python3 allint4/core/q32_deterministic.py` |
| **OS/Stock.** | **`BitPlane-Store` & `Q32`** | [allint4/systems/bitplane_store.py](../../allint4/systems/bitplane_store.py) | Démarrage à froid `O_DIRECT` `5.91×–7.36×` plus rapide + libération CUDA VMM `49.6%–66.3%`. | `python3 tests/test_bitplane_and_q32.py` |
| **KV** | **Cache KV par Retenue** | [allint4/systems/kv_carry_evict.py](../../allint4/systems/kv_carry_evict.py) | Dégradation exacte (`458,760` vérifications `0` erreur), élagage sans `log2` et libération `O(1)`. | `python3 allint4/systems/kv_carry_evict.py` |
| **BDD** | **Recherche Vectorielle `BitPlane-ANN`** | [allint4/systems/bitplane_ann.py](../../allint4/systems/bitplane_ann.py) | Noyau C++ SIMD (`30M` tests `0` faux rejet, `3.49×–7.34×` vs FP32 Flat, rétrogradation `O(1)`). | `python3 tests/test_bitplane_ann.py` |
| **3D** | **3DGS Progressif `BitPlane-3DGS`** | [allint4/systems/bitplane_3dgs.py](../../allint4/systems/bitplane_3dgs.py) | `RHT-128` sélectif (H20 2,10M primitives : VRAM `7.47×` réduite, décodage `314.6M G/s`). | `python3 tests/test_bitplane_3dgs.py` |
| **RV** | **Réalité Virtuelle `BitPlane-VR`** | [allint4/systems/bitplane_vr.py](../../allint4/systems/bitplane_vr.py) | Rendu fovéal stéréo (`4.59×` moins de bande passante), `120 Hz` 0% images manquées, Wi-Fi PET & `Q32`. | `python3 -m unittest tests/test_bitplane_vr.py -v` |
| **Réseau** | **`BitPlane-Comm` & `PET`** | [allint4/systems/bitplane_comm.py](../../allint4/systems/bitplane_comm.py) | Collectives `INT8` sans déquantification (`1.68×`), streaming progressif (`3.88×`) et `GF(256)` 35%. | `python3 allint4/systems/bitplane_comm.py` |
| **Sécurité** | **`ZeroFloat-ZKML` & FHE** | [allint4/systems/zerofloat_zkml.py](../../allint4/systems/zerofloat_zkml.py) | Compilateur BN254 R1CS/Plonkish & FHE (`0` écart d'approximation, `6.35×–70.8×` moins de R1CS). | `python3 -m unittest tests/test_zerofloat_zkml.py -v` |
| **Langages** | **Typage de Précision `BitPlane-Type`** | [allint4/systems/precision_type_checker.py](../../allint4/systems/precision_type_checker.py) | Vérificateur dépendant (`105,000` essais adversaires `0` violation, `1.8×–5.3×` moins de MACs). | `python3 -m unittest tests/test_precision_type_checker.py -v` |
| **HPC** | **Super-FP64/128 `AllINT4-HPC`** | [allint4/hpc/allint4_hpc.py](../../allint4/hpc/allint4_hpc.py) | Silicium P800/H20 : `0` erreur FP64 (`1.753 TFLOPS`)/FP128 et identité `SHA-256` inter-vendeurs. | `python3 allint4/hpc/allint4_hpc.py` |
| **RTL** | **NPU Zéro-FPU `UCMC-Ω` & `DMA`** | [hardware/rtl_ucmc_npu/](../../hardware/rtl_ucmc_npu/) & [hardware/rtl_bitplane_dma/](../../hardware/rtl_bitplane_dma/) | 18 modules Verilog-2001 synthétisables (ASAP7 7nm : `13.27× TOPS/mm²` sans FPU/SFU, `BitPlane-DMA` `615 MHz`). | `python3 -m unittest tests/test_ucmc_silicon.py -v` |

Voir la documentation complète dans [README.en.md (English)](README.en.md), [docs/RESULTS.md](../RESULTS.md) et [docs/PORTING_GUIDE.md](../PORTING_GUIDE.md).
