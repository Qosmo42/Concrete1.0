"""Per-token energy cost model for the archlab 34M LM on hypothetical dedicated hardware (see HWSIM.md).

Energies are 7nm pJ from Jouppi et al., ISCA 2021, Table 2 (verified from the paper PDF); anything else is an
ASSUME and is varied in the sensitivity runs. Output is energy per token, split into compute / weight memory /
activation memory, and the ratio to a bf16 design at equal model quality.
Run: python3 hwsim/costmodel.py
"""
import math

# ---- 7nm energy per op, pJ (Jouppi et al. 2021, Table 2) ------------------------------------
E = dict(add_i8=0.007, add_i32=0.030, add_bf16=0.110, add_fp16=0.160, add_fp32=0.380,
         mul_i8=0.070, mul_i32=1.480, mul_bf16=0.210, mul_fp16=0.340, mul_fp32=1.310)
# ASSUME: shifting an int8 activation by up to 15 places into an int32 accumulator needs a 32-bit shifter:
# 45nm 32-bit shift 0.13 pJ (ShiftAddNet Table 1) scaled by the int8-add 45->7nm ratio (4.3x)
E["shift_i32"] = 0.13 / 4.3
# memory, pJ per bit. Table 2 gives pJ per 64-bit access: 1MB SRAM 14.0 (single bank), HBM2 I/O 250-450.
SRAM_1MB = 14.0 / 64
HBM2 = (250 / 64, 450 / 64)            # I/O energy only (Table 2 footnote); core DRAM energy comes on top
DDR = 1300 / 64

# ---- model: archlab final baseline (d=512, 8 layers, SwiGLU, tied 16k vocab) ------------------
def shapes(k=1.0, d0=512, L=8, V=16384, mult=4):
    """k = parameter multiplier needed for equal quality. Width is solved (continuous, no rounding) so that total
    params = k x baseline exactly; depth fixed. (v1 rounded d to 64 and under-shot k; fixed after Gemini review.)"""
    f = lambda d: L * (4 * d * d + 3 * d * (d * mult * 2 / 3)) + V * d
    target, lo, hi = k * f(d0), 1.0, 8 * d0
    for _ in range(100):
        mid = (lo + hi) / 2; lo, hi = (mid, hi) if f(mid) < target else (lo, mid)
    d = lo; hid = d * mult * 2 / 3
    lin = L * (4 * d * d + 3 * d * hid)
    return dict(d=d, L=L, V=V, hid=hid, lin=lin, head=V * d, params=lin + V * d)

# ---- one weight multiply-accumulate, pJ --------------------------------------------------------
MAC = {
    "bf16":    E["mul_bf16"] + E["add_fp32"],   # bf16 x bf16, fp32 accumulate (what the 4090 runs)
    "int8":    E["mul_i8"] + E["add_i32"],      # int8 x int8, int32 accumulate
    "shift":   E["shift_i32"] + E["add_i32"],   # power-of-two weight: shift int8 activation, add to int32
    "ternary": (2 / 3) * E["add_i32"],          # {-1,0,+1}: add/sub int8 activation; ASSUME 1/3 zeros gated off
}
# design -> (linear-layer MAC type, linear weight bits, head/embedding MAC type, head bits, backward MAC type)
# BitNet b1.58 / shift QAT keep the embedding + output head in high precision and run backward in bf16 (STE).
D = {
    "bf16":       ("bf16", 16, "bf16", 16, "bf16"),
    "int8":       ("int8", 8, "int8", 8, "bf16"),     # int8 forward only (inference-style PTQ/QAT)
    "int8_full":  ("int8", 8, "int8", 8, "int8"),     # int8 forward AND both backward GEMMs (measured: diverges)
    "int8_sr":    ("int8", 8, "int8", 8, "sb"),       # SwitchBack + stochastic rounding: input-grad GEMM int8, weight-grad bf16
    "shift":      ("shift", 5, "bf16", 16, "bf16"),   # 5-bit weight = sign + 4-bit exponent (ASSUME)
    "ternary":    ("ternary", 2, "bf16", 16, "bf16"), # stored as 2 bits (1.58 is the entropy, not the storage)
    "monarch":    ("bf16", 16, "bf16", 16, "bf16"),   # fewer linear-layer MACs/params (MONARCH below)
}
# Monarch-GPT-2-Small: same ppl (20.7 vs 20.6), 51G vs 106G FLOPs, 72M vs 124M params (Dao et al. 2022, Table 2).
# That ratio includes GPT-2's unchanged embedding, so the linear-layer-only factor is smaller; ASSUME a range for our
# 34M and apply it to linear layers only (not the head): (lo-cost, mid, hi-cost) fraction of dense linear MACs.
MONARCH = (0.4, 0.5, 0.75)
KV_BITS = 16           # same KV-cache precision for every design (KV quantisation is independent of the weight format)

def per_token(kind, m, ctx=512, batch=1, wmem="hbm", amem="hbm", hbm=sum(HBM2) / 2, sram_mult=2.0, train=False,
              mon=MONARCH[1], kv_bits=KV_BITS):
    """Energy per token (pJ), decode-style inference or training. wmem/amem: 'sram' or 'hbm'."""
    pj = lambda where: SRAM_1MB * sram_mult if where == "sram" else hbm
    lin_t, lin_b, head_t, head_b, bwd_t = D[kind]
    ls = mon if kind == "monarch" else 1.0
    lin, head = m["lin"] * ls, m["head"]
    macs_a = 2 * m["L"] * ctx * m["d"]                          # QK^T and AV (activation x activation)
    act_mac = MAC["int8"] if kv_bits <= 8 else MAC["bf16"]
    comp = lin * MAC[lin_t] + head * MAC[head_t] + macs_a * act_mac
    wbits = lin * lin_b + head * head_b
    wm = wbits / batch * pj(wmem)                               # each weight fetched once per batch of tokens
    am = 2 * m["L"] * ctx * m["d"] * kv_bits * pj(amem)         # KV-cache read per generated token
    if train:
        if bwd_t == "sb":   # input-gradient GEMM int8, weight-gradient GEMM bf16 (attention backward bf16)
            comp += (lin + head) * (MAC["int8"] + MAC["bf16"]) + 2 * macs_a * MAC["bf16"]
        else:
            comp += 2 * (lin + head + macs_a) * MAC[bwd_t]      # backward = 2x forward MACs
        # AdamW: fp32 master weight, m, v read+write (6) + grad write+read (2) = 8 x 32 bits per param per step,
        # plus re-reading the forward weights in backward
        wm += (8 * 32 * (lin + head) + wbits) / batch * pj(wmem)
        # saved activations (x, qkv, attn-out, up(2*hid), silu(hid) per layer) write + read, bf16 (or int8 if int8_full),
        # plus fp32 logits write + read for the 16k-vocab cross-entropy; flash attention keeps scores on chip
        ab = 8 if kind in ("int8_full", "int8_sr") else 16
        am = (m["L"] * (5 * m["d"] + 3 * m["hid"]) * ab * 2 + m["V"] * 32 * 2) * pj(amem)
    return dict(comp=comp, wmem=wm, amem=am, total=comp + wm + am, params=lin + head, wbytes=wbits / 8)

SCEN = [
    ("A. 추론(디코드), 배치 1, 가중치·KV 모두 HBM", dict(batch=1), False),
    ("B. 추론(디코드), 배치 1, 가중치·KV 모두 온칩 SRAM", dict(batch=1, wmem="sram", amem="sram"), False),
    ("C. 추론(디코드), 배치 64, 가중치·KV 모두 HBM", dict(batch=64), False),
    ("D. 학습, 16x1024 토큰/스텝, HBM", dict(batch=16384, train=True), True),
]
# iso-quality parameter multipliers k (lo-cost, mid, hi-cost); evidence in HWSIM.md section 3
# MEASURED on a 4090 (pod K, 2026-12-15, same tokens, bf16 size ladder fit E=1.066 A=0.549 alpha=0.47; range = +-1 seed SD):
#   ternary k=2.63 (2.59-2.68), int8 forward-only k=1.01 (0.98-1.04), int8_full diverged (2.65 bpb),
#   int8_sb (round-to-nearest grads) failed (1.90 bpb), int8_sr (stochastic rounding) k=1.01 (0.99-1.04).
# shift is still an assumption (not measured).
K = {"bf16": (1, 1, 1), "monarch": (1, 1, 1), "int8": (0.98, 1.01, 1.04), "int8_full": (1.0, 1.2, 1.5),
     "int8_sr": (0.99, 1.01, 1.04), "shift": (1.1, 1.5, 3.0), "ternary": (2.59, 2.63, 2.68)}

def run(kd, kw, q):
    i = {"lo": 0, "mid": 1, "hi": 2}[q]
    extra = dict(mon=MONARCH[i]) if kd == "monarch" else {}
    return per_token(kd, shapes(K[kd][i]), **kw, **extra)

if __name__ == "__main__":
    m = shapes(); print("model:", {k: round(v) for k, v in m.items()})
    print("MAC pJ:", {k: round(v, 4) for k, v in MAC.items()})
    for title, kw, train in SCEN:
        print("\n##", title); base = per_token("bf16", shapes(), **kw)["total"]
        for kd in D:
            if kd in ("int8_full", "int8_sr") and not train: continue
            r = {q: run(kd, kw, q) for q in ("lo", "mid", "hi")}; t = r["mid"]
            print(f"{kd:9s} {t['total']/1e6:8.3f} uJ/tok (comp {t['comp']/1e6:6.3f}, w {t['wmem']/1e6:7.3f}, act {t['amem']/1e6:6.3f})"
                  f"  weights {t['wbytes']/1e6:5.1f} MB  bf16 대비 x{base/t['total']:.2f} (x{base/r['hi']['total']:.2f}~x{base/r['lo']['total']:.2f})")
    print("\n## E. bf16은 HBM(A), 저비트는 온칩(B) — 칩에 들어가는 쪽만 온칩")
    b = per_token("bf16", shapes(), batch=1)["total"]; bs = per_token("bf16", shapes(), batch=1, wmem="sram", amem="sram")["total"]
    print(f"bf16 자체의 HBM->온칩 효과 x{b/bs:.1f}")
    for kd in ("int8", "ternary"):
        r = {q: run(kd, dict(batch=1, wmem="sram", amem="sram"), q) for q in ("lo", "mid", "hi")}
        print(f"{kd:9s} weights {r['mid']['wbytes']/1e6:5.1f} MB  x{b/r['mid']['total']:.1f} (x{b/r['hi']['total']:.1f}~x{b/r['lo']['total']:.1f})")
    print("\n## 민감도 (ternary 중간 k, bf16 대비)")
    for name, kw in [("A, HBM 3.9 pJ/bit", dict(batch=1, hbm=HBM2[0])), ("A, HBM 7.0 pJ/bit", dict(batch=1, hbm=HBM2[1])),
                     ("A, KV 8bit 모두", dict(batch=1, kv_bits=8)), ("B, SRAM x1", dict(batch=1, wmem="sram", amem="sram", sram_mult=1)),
                     ("B, SRAM x4", dict(batch=1, wmem="sram", amem="sram", sram_mult=4)), ("D, HBM 7.0", dict(batch=16384, train=True, hbm=HBM2[1]))]:
        bb = per_token("bf16", shapes(), **kw)["total"]; t = per_token("ternary", shapes(2.63), **kw)["total"]
        print(f"{name:20s} x{bb/t:.2f}")
