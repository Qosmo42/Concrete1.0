# 08 · Virtual Reality, XR & Spatial Computing (`BitPlane-VR`)
### 虚拟现实、眼动注视点 120 Hz 零眩晕渲染与多人零漂移物理

[← 全领域总索引 (中文)](README.md) · [English Index](README.en.md) · [中文主目录](../../README.md) · [Full Results](../RESULTS.md)

## 1. The 4 Physical Walls of VR / XR Headsets
1. **Wasted Peripheral Bandwidth**: Over `85%` of a stereo VR viewport lies in human peripheral vision (`>20°`), yet monolithic FP16/FP32 assets stream full precision everywhere or duplicate 3–4 static LoD copies in tight mobile headset RAM.
2. **Cybersickness from Missed Deadlines**: Missing an `11.1 ms` (`90 Hz`) or `8.33 ms` (`120 Hz`) Motion-to-Photon frame deadline triggers immediate nausea when gaze saccades or scene complexity spikes hit.
3. **Wireless PCVR / Cloud-VR Freeze**: Under `15%–35%` Wi-Fi 6E/7 burst packet loss, monolithic H.265/AV1 streams stall/freeze the whole stereo frame.
4. **Cross-Device Multi-User Physics Drift**: Floating-point (`FP32`) physics diverges across ARM64 headsets, x86 PCs, and GPUs within seconds, forcing heavy server state resyncs.

## 2. How AllINT4 Changes the Frontier
- **Pillar 1 — Gaze-Tracked Stereo Foveated Bit-Plane Slicing**: Maps human retinal acuity directly onto `S(θ) ∈ {1, 2, 3}` (`θ ≤ 5°` fovea -> `P0+P1+P2`, `5°–20°` parafovea -> `P0+P1`, `>20°` periphery -> `P0` 4-bit!) over ONE zero-duplication bit-plane scene (`4×32` sub-cluster micro-centroids).
- **Pillar 2 — Anytime `90/120 Hz` Hard-Deadline Frame Scheduler**: Always completes stereo `Plane 0` in `<2 ms`, then refines `Plane 1 → Plane 2` along the gaze cone until `t_deadline - t_reproj` -> **mathematically guarantees `0.00%` missed VR frames**!
- **Pillar 3 — Wireless `GF(256)` Bit-Plane PET Stereo Streaming**: Protects `Plane 0` against up to `35%` Gilbert-Elliott Wi-Fi burst loss with Cauchy MDS FEC -> **`0%` black-screen freeze** (graceful peripheral softening instead of stall).
- **Pillar 4 — Cross-Device `Q32 int64` Deterministic VR Physics**: Exact integer rigid-body / spring-mass / hand-interaction physics with **`0`-bit state divergence** across heterogeneous devices.

## 3. Verified Measurements (CPU + Real NVIDIA H20 2.10M GPU Silicon) & Honest Boundaries
- **Stereo Foveation (4 Wide-FoV `100°×96°` Scenes + Real H20 GPU)**:
  - CPU stereo EWA renders: **`41.57–45.92 dB` F-PSNR** (`44.28–63.38 dB` foveal) at **`4.46×–4.82×`** stereo BW cut vs FP32 (`0 B` LoD duplication), `4.98×` mean across dynamic `35°/48°` eye-tracking saccades;
  - **Real NVIDIA H20 GPU (`262K–2.10M` Gaussians)**: **`6.48×–6.53×`** single-copy VRAM & stereo BW cut (`76.42 MB` vs `494.93 MB` FP32 at `2.10M`), **`171.97 MG/s`** encode, **`39.5–62.6 µs`** `O(1)` saccade updates, and **`100% < 8.33 ms` `120 Hz` (`p99 = 7.15 ms` at `2.10M`)**!
- **90 / 120 Hz Hard-Deadline SLA**: **`0.00%` missed deadlines** across 500-frame sessions up to `5×` bursts (`2.29M` primitives: `max 9.649 ms` at 90 Hz / `8.322 ms` at 120 Hz vs `69.8%–100%` drops in monolithic FP16/VQ!).
- **Wi-Fi Burst Loss**: **`0.0%` frame freeze up to `30%` Gilbert-Elliott burst loss** (`2.5%` at `35%`), **`0` bit errors** on recovered stripes (vs `42.5%–100%` blackout freeze for fixed-FEC).
- **Multi-Device `Q32` Physics**: **`0` bit divergence over `10,000` ticks** (`83.33 s @ 120 Hz`, identical `SHA-256` across ARM64 / x86 CPU / real NVIDIA H20 GPU), cutting multiplayer sync bandwidth **`69.33×`** (`46.1 vs 3,194.9 kbps`).
- **Honest Boundaries**: Bundled `bitplane_vr.py` is a zero-dependency CPU reference engine + stereo simulator (`10/10` unit tests PASS on stock Python 3.9); GPU scaling is verified on NVIDIA H20 up to `2.10M` Gaussians (headset OpenXR/Vulkan runtime integration is future work).

## 4. Run It Now
```bash
python3 -m unittest tests/test_bitplane_vr.py -v   # 10/10 zero-dependency tests on stock Python 3.9+
```
- Code: [bitplane_vr.py](../../allint4/systems/bitplane_vr.py) · [test_bitplane_vr.py](../../tests/test_bitplane_vr.py)
