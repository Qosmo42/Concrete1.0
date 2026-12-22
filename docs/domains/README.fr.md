# 🧭 Index Expert des 10 Domaines AllINT4

[简体中文](README.md) | [English](README.en.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | [Español](README.es.md) | **Français** | [Deutsch](README.de.md)

[← Retour au README Français](../i18n/README.fr.md) · [Résultats sur 13 Domaines](../RESULTS.md) · [Guide de Portage](../PORTING_GUIDE.md)

**Un seul changement fondamental** — remplacer les flottants IEEE-754 monolithiques par des **plans de bits `INT4` Radix-16 en colonnes + $\tau^*(K)$ sans paramètre magique + associativité `Q32 int64` + architectures natives sans FPU** — transforme **10 grands domaines de l'informatique**.

| # | Domaine Informatique | Guide Expert (2 min) | Code / RTL | Impact Vérifié |
| :-: | :--- | :--- | :--- | :--- |
| **01** | **Inférence, Entraînement LLM & `UCMC-Ω v2`** | [01_llm_inference_and_training.md](01_llm_inference_and_training.md) | [allint4/core/](../../allint4/core/) | `2.48 To` économisés sur 25 modèles ; 125B SFT `19/19` étapes à `-4.9%` perte et plus rapide ; `UCMC-Ω v2` domine à `309M/1B/7B` |
| **02** | **HPC & Calcul Super-FP64 / FP128** | [02_hpc_super_fp64.md](02_hpc_super_fp64.md) | [allint4/hpc/](../../allint4/hpc/) | P800 sans FP64 atteint **`1.753 TFLOPS` FP64 (`2.95×` H20 natif)**, `0`-ULP et identité `SHA-256` H20==P800 |
| **03** | **Bases Vectorielles (`BitPlane-ANN`)** | [03_vector_databases.md](03_vector_databases.md) | [bitplane_ann.py](../../allint4/systems/bitplane_ann.py) | **`0` faux rejet sur `30M`** (6/6 contre-exemples corrigés), **`3.49×–7.34×`** vs FP32 Flat, rétrogradation `O(1)` |
| **04** | **OS, Stockage & Mémoire CUDA VMM** | [04_os_storage_and_determinism.md](04_os_storage_and_determinism.md) | [bitplane_store.py](../../allint4/systems/bitplane_store.py) | Démarrage `O_DIRECT` **`5.91×–7.36×`**, CUDA VMM libère **`49.6%–66.3%`** HBM, `0`-bit de dérive & audit `GPU==CPU` |
| **05** | **Réseaux, Collectives & Streaming Résilient** | [05_networking_and_collectives.md](05_networking_and_collectives.md) | [bitplane_comm.py](../../allint4/systems/bitplane_comm.py) | `INT8` All-to-All **`1.68×`**, checkpoint progressif **`3.88×`**, `GF(256)` **`0` erreur à 35% de perte** |
| **06** | **Architecture Matérielle & RTL Zéro-FPU** | [06_hardware_rtl_and_asic.md](06_hardware_rtl_and_asic.md) | [rtl_ucmc_npu/](../../hardware/rtl_ucmc_npu/) | 18 modules Verilog : cœur sans FPU (**100% SFU supprimé, `13.27× TOPS/mm²`, `3.85×–4.28×` bout-en-bout**), `DMA` `615 MHz` |
| **07** | **Graphisme 3D (`BitPlane-3DGS`)** | [07_3d_graphics_3dgs.md](07_3d_graphics_3dgs.md) | [bitplane_3dgs.py](../../allint4/systems/bitplane_3dgs.py) | H20 GPU 2,10M primitives : **`7.47×` moins de VRAM**, `314.6M G/s`, `253 µs` `O(1)` LoD, `0`-ULP FP16 |
| **08** | **Réalité Virtuelle (`BitPlane-VR`)** | [08_virtual_reality_xr.md](08_virtual_reality_xr.md) | [bitplane_vr.py](../../allint4/systems/bitplane_vr.py) | Rendu fovéal **`6.48×` moins de bande passante**, `120 Hz` `0.00%` image ratée sur 2,10M, Wi-Fi 30% sans gel, physique `Q32` **`69.33×`** |
| **09** | **Cryptographie, ZKML & FHE (`ZeroFloat-ZKML`)** | [09_cryptography_zkml_fhe.md](09_cryptography_zkml_fhe.md) | [zerofloat_zkml.py](../../allint4/systems/zerofloat_zkml.py) | BN254 R1CS/Plonkish : **`0` écart d'approximation**, **`6.35×–70.8×`** moins de R1CS, LUT **`37.3×–683×`** plus petite |
| **10** | **Langages & Vérification (`BitPlane-Type`)** | [10_programming_languages_verification.md](10_programming_languages_verification.md) | [precision_type_checker.py](../../allint4/systems/precision_type_checker.py) | Types dépendants : **`0` violation sur `105,000` tests**, **`1.8×–5.3×`** moins de MACs, `99.0%` optimal |
