# BitPlane-DMA: Slotted Bit-Plane Memory Controller & Slice-Plane Scheduler RTL

Synthesizable Verilog-2001 RTL and cycle-accurate JEDEC HBM3E / systolic-array simulation suite for a slotted columnar bit-plane memory controller (`Plane 0/1/2` hole-free two's-complement/unsigned Radix-16 HBM bursts, dense slot-compacted SRAM SoA block directory, end-to-end RCU slab reclamation, and hardware 3-bucket wave scheduling).

## RTL Modules (`rtl/`)

- `bp_tau_threshold_unit.v`: Single-cycle 10-bit non-saturating integer `E5M3` precision-escalation and reclaim comparator implementing deterministic Theorem 1 $\tau_{\mathrm{det}}^*(K_r,\epsilon)$ with canonical minimum-scale normalization (`8'h01 -> key 240`), exact Radix-16 (`+64` / `+4` exponent) tier boundaries, exact zero guard (`8'h00 -> Tier 0`), out-of-domain guard, anti-thrash hysteresis, and memory-pressure clamping.
- `bp_soa_dir_ctrl.v`: 64-block L0 register-file SoA directory controller (`exp[]`, `tier[]`, `ptr1[]`, `ptr2[]`) with priority-encoded free-slot slab bitmaps and end-to-end RCU quiescence fence (`inflight_tx_cnt == 0`, `coal_empty`, `hbm_pending_zero`, `wave_inflight_zero`).
- `bp_soa_dir_sram_ctrl.v`: 4,096-block full-capacity 12-bit dense slot-compacted SRAM-macro-backed SoA directory controller interfacing with three single-port 6T SRAM banks (`17.0 KiB` total per `1 MiB` BF16 tile = `1.660%` SRAM capacity, supporting `100%` Tier-2/Tier-3 residency with `ptr_overflow_err` guard), streaming cold-load write-through bypass (`cmd_op=3'b111`, 1 entry/cycle without read-port contention), deadlock-free `3*W` credit-capped admission (`MAX_INFLIGHT=48` slices, `CREDIT_LIMIT=45` covering pure T1/T2/T3 in paired and per-plane modes), out-of-order dynamic escalation tracking (`dirty_dyn_esc`), post-fence admission blocking, and `O(1)` 1-cycle bulk zero-copy plane reclamation (`global_tier_cap` + race-free registered+live RCU drain fence).
- `bp_burst_coalescer.v`: 48-bit physical address (`256 TiB`) zero-adder 64B-to-256B open-row JEDEC JESD238B.01 HBM3E burst coalescer (`32 x 32-bit` pseudo-channels, `BL8` 32B bursts, 1 KiB page/PC) with cross-slice half-interleaved BG rotation (`bits [7:6]`), inverse-XOR PC-local invariance (`cfg_pc_local_en`, `cfg_tile_pc_id`), and folded XOR row-hash mapping (`hbm_pc_id[4:0]`, `coal_empty`).
- `bp_wave_bucket_sched.v`: Hardware 3-bucket (`Plane 0`, `Plane 1`, `Plane 2`) wave scheduler with paired and per-plane (`in_plane_mode`) dispatch feeding a homogeneous `INT4` systolic array with hole-free Radix-16 sign control (`sa_w_signed=1` for `Plane 0`, `0` for `Plane 1/2`), `sa_midpoint_tier`, and exact Radix-16 `slice_shift` (`0, 4, 8`).
- `bp_dma_engine_top.v`: Complete integrated L0 register-file `BitPlane-DMA` top-level controller.
- `bp_dma_engine_sram_top.v`: Complete integrated 4,096-block dense SRAM-backed `BitPlane-DMA` top-level controller with decoupled per-plane pass mode (`cfg_plane_pass_mode`) and `status_dirty_dyn_esc` telemetry.
- `bp_aos_baseline_ctrl.v`: Conventional 48-bit HBM3E interleaved AoS DMA controller baseline for apples-to-apples gate-level synthesis comparison.

## Verification & Synthesis

```bash
# 1. Simulator unit tests (6 suites)
python3 code/test_bitplane_dma.py

# 2. Gate-level RTL co-verification (Yosys gate netlist vs golden model, 0 mismatches)
python3 code/verify_rtl_gates.py

# 3. Dual-PDK Yosys + ABC synthesis (ASAP7 7nm FinFET + Sky130 130nm HD)
python3 code/synthesize_dual_pdk.py

# 4. Full experimental benchmark suite
python3 code/run_all_experiments.py
```
