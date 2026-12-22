# Bus I/O Arbitration Simulator

Repositori simulasi cycle-accurate berbasis Python untuk Project Akhir **Organisasi dan Arsitektur Komputer** (Informatika, Universitas Bengkulu) dengan tema **Bus / I/O**.

Repositori ini dirancang khusus untuk memenuhi deliverable **Simulation Engineer**:
1. Implementasi model fungsional **Desain Usulan** dengan kontribusi orisinal (`Dynamic Priority + Linear Aging + Anti-Monopoly Cooldown + Urgent Starvation Guard + Round-Robin Tie-Breaker`), lengkap dengan pembanding **Baseline** (`Fixed-Priority / Daisy-Chain`).
2. Generator input *workload* otomatis per siklus clock (`live_request_stream`) serta ekspor trace CSV deterministik (seeded).
3. Suite **8 skenario uji fungsional** (melebihi batas minimum 6) termasuk kasus batas (*bus idle*, tabrakan simultan 4 master, *starvation*, *anti-monopoly*, *non-preemptive release*, *queue overflow*, dan validasi input invalid).
4. Struktur arsip/repositori modular, konfigurasi terpusat (`config/simulation_config.json`), dan dokumentasi reprodusibilitas.

---

## Struktur Repositori

```text
bus-io-arbitration-sim/
├── .gitignore
├── README.md
├── requirements.txt
├── run_simulation.py                # Entry point: generate workload, uji fungsional, benchmark, ekspor hasil
├── config/
│   └── simulation_config.json       # Parameter master, bus, arbiter baseline/usulan, dan workload
├── src/
│   ├── models.py                    # Transaction, MasterRuntimeState, CycleSnapshot
│   ├── arbiters.py                  # FixedPriorityArbiter (Baseline) & DynamicPriorityAgingArbiter (Usulan)
│   ├── workload_generator.py        # Generator otomatis per siklus clock & reader/writer CSV
│   ├── simulator.py                 # Mesin simulasi FSM (IDLE -> ARBITRATE -> TRANSFER) + invariant checker
│   └── metrics.py                   # Hitung wait time, utilization, throughput, Jain's fairness, starvation, cost
├── tests/
│   └── test_scenarios.py            # 8 skenario uji fungsional otomatis (unittest)
├── workloads/                       # 3 dataset workload deterministik (dihasilkan otomatis)
│   ├── workload_1_light.csv
│   ├── workload_2_burst.csv
│   └── workload_3_skewed.csv
└── outputs/                         # Bukti pengujian & tabel metrik (dihasilkan otomatis)
    ├── test_report.txt
    ├── results_summary.csv
    ├── results_per_master.csv
    ├── comparison_metrics.json
    ├── trace_workload3_baseline_fixed_priority.csv
    ├── trace_workload3_proposed_v1_unpipelined.csv
    └── trace_workload3_proposed_v2_pipelined.csv
```

---

## Cara Menjalankan (Reproducibility)

Simulator hanya menggunakan **Python Standard Library (>= 3.10)** tanpa paket eksternal.

```bash
# 1. Jalankan seluruh alur (generate workload + 8 unit test + benchmark 3 workload)
python run_simulation.py

# 2. Atau jalankan hanya pengujian fungsional (unittest)
python -m unittest discover -s tests -v
```

Untuk mengubah parameter desain (misal `aging_interval_cycles`, `cooldown_penalty`, `urgent_wait_threshold`, atau `max_queue_depth`), cukup sunting `config/simulation_config.json` lalu jalankan ulang `python run_simulation.py`.

---

## Spesifikasi Antarmuka & Diagram Blok Konseptual

**Perangkat Master (4-Master Shared Bus):**
- `M0_CPU` (`base_priority = 3`, tertinggi)
- `M1_DMA` (`base_priority = 2`)
- `M2_DISK` (`base_priority = 1`)
- `M3_NET` (`base_priority = 0`, paling rentan *starvation*)

**Sinyal Bus per Siklus Clock:**
- `BREQ[3:0]`: active-high request bitvector (urutan bit `[M3 M2 M1 M0]`)
- `BGNT[3:0]`: one-hot grant bitvector (`sum(BGNT) <= 1` diverifikasi setiap siklus)
- `BBSY`: bus busy flag (`1` saat fase `ARBITRATE` atau `TRANSFER`)

```text
+---------+     BREQ[3:0]     +------------------------------------+
| M0_CPU  |------------------>|                                    |
| M1_DMA  |------------------>|    BUS ARBITER (FSM)               |
| M2_DISK |------------------>|    - IDLE / ARBITRATE / TRANSFER   |
| M3_NET  |------------------>|    - Aging Counters + Cooldown     |
+---------+                   |    - Urgent Guard + RR Pointer     |
     ^                        +------------------------------------+
     |     BGNT[3:0] & BBSY                     |
     +------------------------------------------+
```

---

## Kontribusi Orisinal Desain Usulan

Pada `DynamicPriorityAgingArbiter`:
1. **Linear Aging Counter:** Setiap siklus menunggu di antrean (`wait_cycles_head`), prioritas efektif naik bertahap:
   `EffPrio(i) = BasePrio(i) + min(max_aging_bonus, floor(wait_cycles / aging_interval) * aging_step) - cooldown_penalty`
2. **Anti-Monopoly Cooldown:** Master yang baru menyelesaikan transfer sementara ada pesaing aktif (`other_waiting=True`) menerima penalti sementara agar tidak memonopoli slot berurutan.
3. **Urgent Starvation Guard:** Jika master menunggu `>= urgent_wait_threshold` (default 12 siklus), master tersebut diprioritaskan pada slot arbitrasi berikutnya (tetap *non-preemptive* terhadap transfer aktif).
4. **Round-Robin Tie-Breaker:** Memutus nilai seri berdasarkan jarak siklik dari `rr_pointer` setelah pemenang terakhir.

**Varian Eksperimen yang Disediakan:**
- `baseline_fixed_priority`: *Fixed-Priority / Daisy-Chain* (`arb_overhead_cycles = 0`).
- `proposed_v1_unpipelined`: Desain usulan dengan siklus arbitrasi terpisah (`arb_overhead_cycles = 1`) — menunjukkan trade-off nyata antara keadilan dan overhead handover.
- `proposed_v2_pipelined`: Kandidat revisi (lookahead arbitration paralel pada akhir transfer, `arb_overhead_cycles = 0`, tambahan register latch 2-bit) untuk perbandingan pasca *peer review*.

---

## Daftar 8 Skenario Uji Fungsional

| ID | Kasus Uji | Yang Diverifikasi |
| :--- | :--- | :--- |
| `TC01` | `bus_idle` | Tanpa `BREQ`, `BGNT=0000`, `BBSY=0`, state tetap `IDLE` selama 20 siklus |
| `TC02` | `single_master_request` | `M2` burst 3 siklus tepat 1 `ARBITRATE` + 3 `TRANSFER` lalu kembali `IDLE` |
| `TC03` | `simultaneous_collision_all_masters` | Tabrakan 4 master di siklus 0 tetap memenuhi *mutual exclusion* (`sum(BGNT)<=1`) |
| `TC04` | `starvation_prevention_aging` | `M0` membanjiri bus: `M3` *starved* di Baseline, wajib terlayani di Usulan |
| `TC05` | `back_to_back_anti_monopoly` | `M0` & `M1` antre penuh terus-menerus: `M0` tidak memonopoli dua slot awal berurutan |
| `TC06` | `non_preemptive_release` | `M0` datang saat `M3` aktif: `M3` menyelesaikan burst penuh sebelum handover |
| `TC07` | `queue_overflow_backpressure` | Antrean penuh membuang transaksi berlebih (`QUEUE_OVERFLOW`) tanpa *crash* |
| `TC08` | `invalid_input_guard` | `burst_len=0`, `master_id=-1`, atau `master_id=9` ditolak dengan `ValueError` |

---

## Asumsi Model & Batas Simulasi

- Waktu diukur dalam **siklus clock logis abstrak**, bukan nanodetik/waktu fisik perangkat keras.
- `relative_hardware_cost_units` adalah **estimasi konseptual kompleksitas logika** (gerbang kombinasional, komparator, dan flip-flop) untuk analisis trade-off arsitektural, bukan hasil sintesis FPGA/ASIC.
- Transfer bersifat *non-preemptive* satu transaksi per grant.

---

## Panduan Kolaborasi Kelompok

- **Untuk Architecture Designer:** Gunakan `src/arbiters.py` (`BaseArbiter`) dan diagram blok/FSM untuk mencocokkan dokumentasi desain Baseline dan Usulan pada proposal & laporan.
- **Untuk Performance Analyst:** Semua data siap olah tersedia di `outputs/results_summary.csv`, `outputs/results_per_master.csv`, `outputs/comparison_metrics.json`, dan file trace siklus per siklus (`outputs/trace_workload3_*.csv`).
