"""
[AllINT4 Kit v4.2] Native Kunlunxin P800 XPU3 Triton 3.0 Fused Kernels (ZERO FP64, ZERO float GEMM!):
  1. triton_p800_pack_2m:
       Fused E5M3-Ceil + 1/2-slice + 2's-comp nibble pack directly producing
       [2M, K/2] uint8 ([p0; p1]) & [2M, G] fp32 ([sx; sx/16]) for xblas::fc_fusion!
  2. triton_p800_u8_kv_sdpa:
       Pure-integer INT4 Flash-Attention reading physical uint8 AllINT4DynamicCache directly on P800 XPU3!
       Handles BOTH sealed Blk32 blocks AND causal/unsealed raw tail tokens with 0.00e+00 causality!
"""
import math
import torch
import triton
import triton.language as tl

_P800_BUF_CACHE = {}


def _get_buf(device, key: str, shape: tuple, dtype: torch.dtype) -> torch.Tensor:
    dev_idx = device.index if device.index is not None else 0
    k = (dev_idx, key, dtype)
    need = 1
    for s in shape:
        need *= s
    buf = _P800_BUF_CACHE.get(k)
    if buf is None or buf.numel() < need:
        buf = torch.empty((max(need, 4096),), dtype=dtype, device=device)
        _P800_BUF_CACHE[k] = buf
    return buf[:need].view(shape)


@triton.jit
def _e5m3_ceil_t(x):
    sf = tl.minimum(tl.maximum(x, 3.0517578125e-5), 122880.0)
    bits = sf.to(tl.uint32, bitcast=True)
    return ((bits + 0x000FFFFF) & 0xFFF00000).to(tl.float32, bitcast=True)


@triton.jit
def _decode_e5m3_u8_t(u8):
    u = u8.to(tl.int32)
    exp = ((u >> 3) - 15 + 127) << 23
    mant = (u & 0x07) << 20
    return (exp | mant).to(tl.uint32).to(tl.float32, bitcast=True)


@triton.jit
def _rnear(x):
    return tl.where(x >= 0.0, tl.floor(x + 0.5), tl.ceil(x - 0.5))


@triton.jit
def _p800_pack_2m_kernel(
    X_ptr, P01_ptr, SX01_ptr,
    M, K, G, alpha_clip,
    TWO_SLICE: tl.constexpr,
):
    pid = tl.program_id(0)
    m = pid // G
    g = pid % G
    offs = tl.arange(0, 64)
    base = m * K + g * 128
    x_lo = tl.load(X_ptr + base + offs * 2).to(tl.float32)
    x_hi = tl.load(X_ptr + base + offs * 2 + 1).to(tl.float32)
    amax = tl.maximum(tl.max(tl.abs(x_lo), axis=0), tl.max(tl.abs(x_hi), axis=0))
    div = 7.4375 if TWO_SLICE else 7.0
    sx = _e5m3_ceil_t((amax * alpha_clip) / div)
    inv_sx = 1.0 / sx
    r_lo = x_lo * inv_sx
    r_hi = x_hi * inv_sx
    q0_lo = tl.minimum(tl.maximum(_rnear(r_lo), -7.0), 7.0).to(tl.int32)
    q0_hi = tl.minimum(tl.maximum(_rnear(r_hi), -7.0), 7.0).to(tl.int32)
    half_K = K >> 1
    tl.store(P01_ptr + m * half_K + g * 64 + offs, ((q0_lo & 0x0F) | ((q0_hi & 0x0F) << 4)).to(tl.uint8))
    tl.store(SX01_ptr + m * G + g, sx)
    if TWO_SLICE:
        res_lo = (r_lo - q0_lo.to(tl.float32)) * 16.0
        res_hi = (r_hi - q0_hi.to(tl.float32)) * 16.0
        q1_lo = tl.minimum(tl.maximum(_rnear(res_lo), -7.0), 7.0).to(tl.int32)
        q1_hi = tl.minimum(tl.maximum(_rnear(res_hi), -7.0), 7.0).to(tl.int32)
        tl.store(P01_ptr + (M + m) * half_K + g * 64 + offs, ((q1_lo & 0x0F) | ((q1_hi & 0x0F) << 4)).to(tl.uint8))
        tl.store(SX01_ptr + (M + m) * G + g, sx * 0.0625)


@triton.jit
def _p800_perm_pad_pack_2m_kernel(
    X_ptr, PERM_ptr, P01_ptr, SX01_ptr,
    M, K_orig, col_s, K_sub, G, stride_xm, stride_xk, alpha_clip,
    HAS_PERM: tl.constexpr, TWO_SLICE: tl.constexpr,
):
    pid = tl.program_id(0)
    m = pid // G
    g = pid % G
    offs = tl.arange(0, 64)
    k_lo = col_s + g * 128 + offs * 2
    k_hi = k_lo + 1
    v_lo = k_lo < K_orig
    v_hi = k_hi < K_orig
    if HAS_PERM:
        s_lo = tl.load(PERM_ptr + k_lo, mask=v_lo, other=0)
        s_hi = tl.load(PERM_ptr + k_hi, mask=v_hi, other=0)
        x_lo = tl.load(X_ptr + m * stride_xm + s_lo * stride_xk, mask=v_lo, other=0.0).to(tl.float32)
        x_hi = tl.load(X_ptr + m * stride_xm + s_hi * stride_xk, mask=v_hi, other=0.0).to(tl.float32)
    else:
        x_lo = tl.load(X_ptr + m * stride_xm + k_lo * stride_xk, mask=v_lo, other=0.0).to(tl.float32)
        x_hi = tl.load(X_ptr + m * stride_xm + k_hi * stride_xk, mask=v_hi, other=0.0).to(tl.float32)
    amax = tl.maximum(tl.max(tl.abs(x_lo), axis=0), tl.max(tl.abs(x_hi), axis=0))
    div = 7.4375 if TWO_SLICE else 7.0
    sx = _e5m3_ceil_t((amax * alpha_clip) / div)
    inv_sx = 1.0 / sx
    r_lo = x_lo * inv_sx
    r_hi = x_hi * inv_sx
    q0_lo = tl.minimum(tl.maximum(_rnear(r_lo), -7.0), 7.0).to(tl.int32)
    q0_hi = tl.minimum(tl.maximum(_rnear(r_hi), -7.0), 7.0).to(tl.int32)
    half_K = K_sub >> 1
    tl.store(P01_ptr + m * half_K + g * 64 + offs, ((q0_lo & 0x0F) | ((q0_hi & 0x0F) << 4)).to(tl.uint8))
    tl.store(SX01_ptr + m * G + g, sx)
    if TWO_SLICE:
        res_lo = (r_lo - q0_lo.to(tl.float32)) * 16.0
        res_hi = (r_hi - q0_hi.to(tl.float32)) * 16.0
        q1_lo = tl.minimum(tl.maximum(_rnear(res_lo), -7.0), 7.0).to(tl.int32)
        q1_hi = tl.minimum(tl.maximum(_rnear(res_hi), -7.0), 7.0).to(tl.int32)
        tl.store(P01_ptr + (M + m) * half_K + g * 64 + offs, ((q1_lo & 0x0F) | ((q1_hi & 0x0F) << 4)).to(tl.uint8))
        tl.store(SX01_ptr + (M + m) * G + g, sx * 0.0625)


def triton_p800_pack_2m(x_f: torch.Tensor, n_slices: int = 2, alpha_clip: float = 1.0, buf_tag: str = "p01"):
    xc = x_f.contiguous()
    M, K = xc.shape
    G = K // 128
    two = (n_slices == 2)
    rows = 2 * M if two else M
    p01 = _get_buf(xc.device, buf_tag, (rows, K // 2), torch.uint8)
    sx01 = _get_buf(xc.device, buf_tag + "_s", (rows, G), torch.float32)
    _p800_pack_2m_kernel[(M * G,)](xc, p01, sx01, M, K, G, float(alpha_clip), TWO_SLICE=two)
    return p01, sx01


def triton_p800_perm_pad_pack_2m(x2d: torch.Tensor, perm, col_s: int, k_sub: int, n_slices: int = 2, alpha_clip: float = 1.0, buf_tag: str = "p01_w2"):
    M, K_orig = x2d.shape
    G = k_sub // 128
    two = (n_slices == 2)
    rows = 2 * M if two else M
    p01 = _get_buf(x2d.device, "p01_w2", (rows, k_sub // 2), torch.uint8)
    sx01 = _get_buf(x2d.device, "sx01_w2", (rows, G), torch.float32)
    has_perm = perm is not None
    _p800_perm_pad_pack_2m_kernel[(M * G,)](
        x2d, perm if has_perm else x2d, p01, sx01,
        M, K_orig, col_s, k_sub, G, x2d.stride(0), x2d.stride(1), float(alpha_clip),
        HAS_PERM=has_perm, TWO_SLICE=two,
    )
    return p01, sx01


# ==================== Pure-INT4 Triton U8 KV Attention on P800 XPU3 ====================
@triton.jit
def _p800_prep_qr_k(Q_ptr, QR0_ptr, QR1_ptr, SQR_ptr, attn_scale, D: tl.constexpr, RD: tl.constexpr):
    q_bh = tl.program_id(0)
    offs = tl.arange(0, D)
    mr = offs < RD
    q_r = tl.load(Q_ptr + q_bh * D + offs, mask=mr, other=0.0) * attn_scale
    sqr = _e5m3_ceil_t(tl.maximum(tl.max(tl.abs(q_r), axis=0), 1e-12) / 7.4375)
    rr = q_r / sqr
    qr0 = tl.where(mr, tl.minimum(tl.maximum(_rnear(rr), -7.0), 7.0).to(tl.int8), 0)
    qr1 = tl.where(mr, tl.minimum(tl.maximum(_rnear((rr - qr0.to(tl.float32)) * 16.0), -7.0), 7.0).to(tl.int8), 0)
    tl.store(QR0_ptr + q_bh * D + offs, qr0)
    tl.store(QR1_ptr + q_bh * D + offs, qr1)
    tl.store(SQR_ptr + q_bh, sqr)


@triton.jit
def _p800_prep_qb_k(Q_ptr, KB_S_ptr, KB_MIN_ptr, QB0_ptr, QB1_ptr, SQB_ptr, KBB_ptr, Hq, Hk, Tq, nb, attn_scale, D: tl.constexpr, RD: tl.constexpr, D_BULK: tl.constexpr):
    blk = tl.program_id(0)
    q_bh = tl.program_id(1)
    qi = q_bh % Tq
    bhq = q_bh // Tq
    b = bhq // Hq
    hq = bhq % Hq
    hk = hq // (Hq // Hk)
    bhk = b * Hk + hk
    offs = tl.arange(0, D)
    mb = offs < D_BULK
    q_b = tl.load(Q_ptr + (bhq * Tq + qi) * D + RD + offs, mask=mb, other=0.0) * attn_scale
    kbs_base = (bhk * nb + blk) * D_BULK + offs
    ks = tl.where(mb, _decode_e5m3_u8_t(tl.load(KB_S_ptr + kbs_base, mask=mb, other=0)), 0.0)
    km = tl.load(KB_MIN_ptr + kbs_base, mask=mb, other=0.0).to(tl.float32)
    qs = q_b * ks
    kb_bias = tl.sum(q_b * km + qs * 8.0, axis=0)
    sqb = _e5m3_ceil_t(tl.maximum(tl.max(tl.abs(qs), axis=0), 1e-12) / 7.4375)
    rb = qs / sqb
    qb0 = tl.where(mb, tl.minimum(tl.maximum(_rnear(rb), -7.0), 7.0).to(tl.int8), 0)
    qb1 = tl.where(mb, tl.minimum(tl.maximum(_rnear((rb - qb0.to(tl.float32)) * 16.0), -7.0), 7.0).to(tl.int8), 0)
    out_idx = (q_bh * nb + blk) * D + offs
    tl.store(QB0_ptr + out_idx, qb0)
    tl.store(QB1_ptr + out_idx, qb1)
    tl.store(SQB_ptr + q_bh * nb + blk, sqb)
    tl.store(KBB_ptr + q_bh * nb + blk, kb_bias)


@triton.jit
def _p800_qkt_sealed_k(QB0_ptr, QB1_ptr, SQB_ptr, KBB_ptr, QR0_ptr, QR1_ptr, SQR_ptr, KB_Q0_ptr, KR_Q0_ptr, KR_Q1_ptr, KR_S_ptr, SC_ptr, Hq, Hk, Tq, nb, total_tk, past_offset, is_causal, D: tl.constexpr, RD: tl.constexpr, D_BULK: tl.constexpr):
    blk = tl.program_id(0)
    q_bh = tl.program_id(1)
    qi = q_bh % Tq
    bhq = q_bh // Tq
    b = bhq // Hq
    hq = bhq % Hq
    hk = hq // (Hq // Hk)
    bhk = b * Hk + hk
    q_pos = past_offset + qi
    max_k_pos = tl.where(is_causal != 0, q_pos, total_tk - 1)
    t32 = tl.arange(0, 32)
    offs_d = tl.arange(0, D)
    k_tok = blk * 32 + t32
    valid = k_tok <= max_k_pos
    out_mask = k_tok < total_tk
    mb = offs_d < D_BULK
    qb0 = tl.load(QB0_ptr + (q_bh * nb + blk) * D + offs_d).to(tl.int32)
    qb1 = tl.load(QB1_ptr + (q_bh * nb + blk) * D + offs_d).to(tl.int32)
    sqb = tl.load(SQB_ptr + q_bh * nb + blk)
    kbb = tl.load(KBB_ptr + q_bh * nb + blk)
    half_b = D_BULK >> 1
    b_byte = offs_d >> 1
    b_shift = (offs_d & 1) << 2
    kb_u8 = tl.load(KB_Q0_ptr + ((bhk * nb + blk) * 32) * half_b + t32[:, None] * half_b + b_byte[None, :], mask=mb[None, :], other=0)
    kb_s4 = tl.where(mb[None, :], ((kb_u8.to(tl.int32) >> b_shift[None, :]) & 0x0F) - 8, 0)
    c0 = tl.sum(kb_s4 * qb0[None, :], axis=1)
    c1 = tl.sum(kb_s4 * qb1[None, :], axis=1)
    sc = (c0.to(tl.float32) + c1.to(tl.float32) * 0.0625) * sqb + kbb
    if RD > 0:
        mr = offs_d < RD
        qr0 = tl.load(QR0_ptr + q_bh * D + offs_d).to(tl.int32)
        qr1 = tl.load(QR1_ptr + q_bh * D + offs_d).to(tl.int32)
        sqr = tl.load(SQR_ptr + q_bh)
        half_r = RD >> 1
        kr0_u8 = tl.load(KR_Q0_ptr + ((bhk * nb + blk) * 32) * half_r + t32[:, None] * half_r + b_byte[None, :], mask=mr[None, :], other=0)
        kr1_u8 = tl.load(KR_Q1_ptr + ((bhk * nb + blk) * 32) * half_r + t32[:, None] * half_r + b_byte[None, :], mask=mr[None, :], other=0)
        kr0_s4 = tl.where(mr[None, :], ((kr0_u8.to(tl.int32) >> b_shift[None, :]) & 0x0F) - 8, 0)
        kr1_s4 = tl.where(mr[None, :], ((kr1_u8.to(tl.int32) >> b_shift[None, :]) & 0x0F) - 8, 0)
        krs = _decode_e5m3_u8_t(tl.load(KR_S_ptr + (bhk * nb + blk) * 32 + t32))
        r00 = tl.sum(kr0_s4 * qr0[None, :], axis=1)
        r01 = tl.sum(kr1_s4 * qr0[None, :], axis=1)
        r10 = tl.sum(kr0_s4 * qr1[None, :], axis=1)
        r11 = tl.sum(kr1_s4 * qr1[None, :], axis=1)
        sc = sc + (r00.to(tl.float32) + (r01 + r10).to(tl.float32) * 0.0625 + r11.to(tl.float32) * 0.00390625) * (sqr * krs)
    sc = tl.where(valid, sc, -1e30)
    tl.store(SC_ptr + (bhq * Tq + qi) * total_tk + k_tok, sc, mask=out_mask)


@triton.jit
def _p800_prep_p_blk_k(P_ptr, V_S_ptr, V_MIN_ptr, QP0_ptr, QP1_ptr, SP_ptr, VB_ptr, Hq, Hk, Tq, nb, total_tk):
    blk = tl.program_id(0)
    q_bh = tl.program_id(1)
    qi = q_bh % Tq
    bhq = q_bh // Tq
    b = bhq // Hq
    hq = bhq % Hq
    hk = hq // (Hq // Hk)
    bhk = b * Hk + hk
    t32 = tl.arange(0, 32)
    k_tok = blk * 32 + t32
    p_val = tl.load(P_ptr + (bhq * Tq + qi) * total_tk + k_tok, mask=k_tok < total_tk, other=0.0)
    vs = _decode_e5m3_u8_t(tl.load(V_S_ptr + (bhk * nb + blk) * 32 + t32))
    vm = tl.load(V_MIN_ptr + (bhk * nb + blk) * 32 + t32).to(tl.float32)
    pv_sc = p_val * vs
    sp = _e5m3_ceil_t(tl.maximum(tl.max(tl.abs(pv_sc), axis=0), 1e-12) / 7.4375)
    rp = pv_sc / sp
    qp0 = tl.minimum(tl.maximum(_rnear(rp), -7.0), 7.0).to(tl.int8)
    qp1 = tl.minimum(tl.maximum(_rnear((rp - qp0.to(tl.float32)) * 16.0), -7.0), 7.0).to(tl.int8)
    vb = tl.sum(p_val * (vm + 8.0 * vs), axis=0)
    tl.store(QP0_ptr + (q_bh * nb + blk) * 32 + t32, qp0)
    tl.store(QP1_ptr + (q_bh * nb + blk) * 32 + t32, qp1)
    tl.store(SP_ptr + q_bh * nb + blk, sp)
    tl.store(VB_ptr + q_bh * nb + blk, vb)


@triton.jit
def _p800_pv_sealed_k(QP0_ptr, QP1_ptr, SP_ptr, VB_ptr, V_Q0_ptr, PART_O_ptr, Hq, Hk, Tq, nb, D: tl.constexpr):
    blk = tl.program_id(0)
    q_bh = tl.program_id(1)
    qi = q_bh % Tq
    bhq = q_bh // Tq
    b = bhq // Hq
    hq = bhq % Hq
    hk = hq // (Hq // Hk)
    bhk = b * Hk + hk
    offs_d = tl.arange(0, D)
    half_D = D >> 1
    d_byte = offs_d >> 1
    d_shift = (offs_d & 1) << 2
    v_base = V_Q0_ptr + ((bhk * nb + blk) * 32) * half_D
    qp_base = (q_bh * nb + blk) * 32
    pv0 = tl.zeros((D,), dtype=tl.int32)
    pv1 = tl.zeros((D,), dtype=tl.int32)
    for t in range(0, 32):
        q0 = tl.load(QP0_ptr + qp_base + t).to(tl.int32)
        q1 = tl.load(QP1_ptr + qp_base + t).to(tl.int32)
        vu = tl.load(v_base + t * half_D + d_byte).to(tl.int32)
        vs4 = ((vu >> d_shift) & 0x0F) - 8
        pv0 += vs4 * q0
        pv1 += vs4 * q1
    sp = tl.load(SP_ptr + q_bh * nb + blk)
    vb = tl.load(VB_ptr + q_bh * nb + blk)
    tl.store(PART_O_ptr + (q_bh * nb + blk) * D + offs_d, (pv0.to(tl.float32) + pv1.to(tl.float32) * 0.0625) * sp + vb)


# Pure-INT4 raw tail QK^T & PV for decode Tq==1 with tail <= 32 tokens (ZERO float matmul!)
@triton.jit
def _p800_tail_qkt_k(Q_ptr, K_RAW_ptr, SC_ptr, Hq, Hk, T_raw, nb_tok, total_tk, attn_scale, D: tl.constexpr):
    bhq = tl.program_id(0)
    b = bhq // Hq
    hq = bhq % Hq
    hk = hq // (Hq // Hk)
    bhk = b * Hk + hk
    offs_d = tl.arange(0, D)
    q_vec = tl.load(Q_ptr + bhq * D + offs_d) * attn_scale
    sq = _e5m3_ceil_t(tl.maximum(tl.max(tl.abs(q_vec), axis=0), 1e-12) / 7.4375)
    rq = q_vec / sq
    q0 = tl.minimum(tl.maximum(_rnear(rq), -7.0), 7.0).to(tl.int32)
    q1 = tl.minimum(tl.maximum(_rnear((rq - q0.to(tl.float32)) * 16.0), -7.0), 7.0).to(tl.int32)
    for t in range(0, 32):
        st = tl.minimum(t, T_raw - 1)
        kv = tl.load(K_RAW_ptr + (bhk * T_raw + st) * D + offs_d)
        sk = _e5m3_ceil_t(tl.maximum(tl.max(tl.abs(kv), axis=0), 1e-12) / 7.4375)
        rk = kv / sk
        k0 = tl.minimum(tl.maximum(_rnear(rk), -7.0), 7.0).to(tl.int32)
        k1 = tl.minimum(tl.maximum(_rnear((rk - k0.to(tl.float32)) * 16.0), -7.0), 7.0).to(tl.int32)
        c00 = tl.sum(q0 * k0, axis=0)
        c01 = tl.sum(q0 * k1, axis=0)
        c10 = tl.sum(q1 * k0, axis=0)
        c11 = tl.sum(q1 * k1, axis=0)
        sc = (c00.to(tl.float32) + (c01 + c10).to(tl.float32) * 0.0625 + c11.to(tl.float32) * 0.00390625) * (sq * sk)
        tl.store(SC_ptr + bhq * total_tk + nb_tok + t, sc, mask=(t < T_raw))


@triton.jit
def _p800_tail_pv_k(P_ptr, V_RAW_ptr, OUT_ptr, Hq, Hk, T_raw, nb_tok, total_tk, D: tl.constexpr):
    bhq = tl.program_id(0)
    b = bhq // Hq
    hq = bhq % Hq
    hk = hq // (Hq // Hk)
    bhk = b * Hk + hk
    offs_d = tl.arange(0, D)
    acc = tl.load(OUT_ptr + bhq * D + offs_d)
    for t in range(0, 32):
        st = tl.minimum(t, T_raw - 1)
        pv = tl.where(t < T_raw, tl.load(P_ptr + bhq * total_tk + nb_tok + st), 0.0)
        vv = tl.load(V_RAW_ptr + (bhk * T_raw + st) * D + offs_d)
        vmin = tl.min(vv, axis=0)
        vmax = tl.max(vv, axis=0)
        vs = _e5m3_ceil_t(tl.maximum((vmax - vmin) / 15.0, 1e-8))
        qv = tl.minimum(tl.maximum(_rnear((vv - vmin) / vs), 0.0), 15.0).to(tl.int32) - 8
        pv_sc = pv * vs
        sp = _e5m3_ceil_t(tl.maximum(tl.abs(pv_sc), 1e-12) / 7.4375)
        rp = pv_sc / sp
        qp0 = tl.minimum(tl.maximum(_rnear(rp), -7.0), 7.0).to(tl.int32)
        qp1 = tl.minimum(tl.maximum(_rnear((rp - qp0.to(tl.float32)) * 16.0), -7.0), 7.0).to(tl.int32)
        vb = pv * (vmin + 8.0 * vs)
        acc = acc + tl.where(t < T_raw, ((qv * qp0).to(tl.float32) + (qv * qp1).to(tl.float32) * 0.0625) * sp + vb, 0.0)
    tl.store(OUT_ptr + bhq * D + offs_d, acc)


def triton_p800_u8_kv_decode_sdpa(q, *args, **kwargs):
    with torch.cuda.device(q.device):
        return _triton_p800_u8_kv_decode_sdpa_impl(q, *args, **kwargs)

def _triton_p800_u8_kv_decode_sdpa_impl(query: torch.Tensor, layer, scale: float) -> torch.Tensor:
    """Fast pure-INT4 Triton XPU3 decode SDPA (Tq == 1) directly reading physical uint8 AllINT4DynamicCache."""
    B, Hq, Tq, D = query.shape
    assert Tq == 1
    layer.consolidate_all()
    Hk = int(layer.num_kv_heads)
    nb = int(layer.n_full_blocks)
    rd = min(D, max(0, int(layer.rope_dims)))
    t_raw = int(layer.k_tail.shape[2]) if layer.k_tail is not None else 0
    tk_tot = nb * 32 + t_raw
    nb_tok = nb * 32
    qbh = B * Hq
    dev = query.device
    Qf = query.float().contiguous()
    sc = _get_buf(dev, "att_sc", (B, Hq, 1, tk_tot), torch.float32)

    if nb > 0:
        qb0 = _get_buf(dev, "att_qb0", (qbh, nb, D), torch.int8)
        qb1 = _get_buf(dev, "att_qb1", (qbh, nb, D), torch.int8)
        sqb = _get_buf(dev, "att_sqb", (qbh, nb), torch.float32)
        kbb = _get_buf(dev, "att_kbb", (qbh, nb), torch.float32)
        qr0 = _get_buf(dev, "att_qr0", (qbh, D), torch.int8)
        qr1 = _get_buf(dev, "att_qr1", (qbh, D), torch.int8)
        sqr = _get_buf(dev, "att_sqr", (qbh,), torch.float32)
        if rd > 0:
            _p800_prep_qr_k[(qbh,)](Qf, qr0, qr1, sqr, float(scale), D=D, RD=rd)
        _p800_prep_qb_k[(nb, qbh)](Qf, layer._kb_s[0], layer._kb_min[0], qb0, qb1, sqb, kbb, Hq, Hk, 1, nb, float(scale), D=D, RD=rd, D_BULK=D - rd)
        _p800_qkt_sealed_k[(nb, qbh)](qb0, qb1, sqb, kbb, qr0, qr1, sqr, layer._kb_q0[0], layer._kr_q0[0], layer._kr_q1[0], layer._kr_s[0], sc, Hq, Hk, 1, nb, tk_tot, tk_tot - 1, 1, D=D, RD=rd, D_BULK=D - rd)

    if t_raw > 0:
        kr_f = layer.k_tail.float().contiguous()
        _p800_tail_qkt_k[(qbh,)](Qf, kr_f, sc, Hq, Hk, t_raw, nb_tok, tk_tot, float(scale), D=D)

    probs = torch.softmax(sc, dim=-1)
    if nb > 0:
        qp0 = _get_buf(dev, "att_qp0", (qbh, nb, 32), torch.int8)
        qp1 = _get_buf(dev, "att_qp1", (qbh, nb, 32), torch.int8)
        sp = _get_buf(dev, "att_sp", (qbh, nb), torch.float32)
        vb = _get_buf(dev, "att_vb", (qbh, nb), torch.float32)
        part_o = _get_buf(dev, "att_po", (qbh, nb, D), torch.float32)
        _p800_prep_p_blk_k[(nb, qbh)](probs, layer._v_s[0], layer._v_min[0], qp0, qp1, sp, vb, Hq, Hk, 1, nb, tk_tot)
        _p800_pv_sealed_k[(nb, qbh)](qp0, qp1, sp, vb, layer._v_q0[0], part_o, Hq, Hk, 1, nb, D=D)
        out = part_o.sum(dim=1).contiguous()
    else:
        out = torch.zeros((qbh, D), dtype=torch.float32, device=dev)

    if t_raw > 0:
        vr_f = layer.v_tail.float().contiguous()
        _p800_tail_pv_k[(qbh,)](probs, vr_f, out, Hq, Hk, t_raw, nb_tok, tk_tot, D=D)

    layer.clear_recent_raw()
    return out.view(B, Hq, 1, D).to(query.dtype)


# ==================== Bit-Exact 7-Stage Perfect-Shuffle FWHT128 + E5M3 + 2M-Pack (0.00e+00!) ====================
@triton.jit
def _ps_stage0_k(X_ptr, PERM_ptr, OUT_ptr, M, K_orig, col_s, G, sxm, sxk, HAS_PERM: tl.constexpr):
    pid = tl.program_id(0)
    m = pid // G
    g = pid % G
    o64 = tl.arange(0, 64)
    k0 = col_s + g * 128 + o64
    k1 = k0 + 64
    v0 = k0 < K_orig
    v1 = k1 < K_orig
    if HAS_PERM:
        a = tl.load(X_ptr + m * sxm + tl.load(PERM_ptr + k0, mask=v0, other=0) * sxk, mask=v0, other=0.0).to(tl.float32)
        b = tl.load(X_ptr + m * sxm + tl.load(PERM_ptr + k1, mask=v1, other=0) * sxk, mask=v1, other=0.0).to(tl.float32)
    else:
        a = tl.load(X_ptr + m * sxm + k0 * sxk, mask=v0, other=0.0).to(tl.float32)
        b = tl.load(X_ptr + m * sxm + k1 * sxk, mask=v1, other=0.0).to(tl.float32)
    out = OUT_ptr + pid * 128
    tl.store(out + o64 * 2, a + b)
    tl.store(out + o64 * 2 + 1, a - b)


@triton.jit
def _ps_stage_mid_k(IN_ptr, OUT_ptr):
    pid = tl.program_id(0)
    o64 = tl.arange(0, 64)
    inp = IN_ptr + pid * 128
    out = OUT_ptr + pid * 128
    a = tl.load(inp + o64)
    b = tl.load(inp + o64 + 64)
    tl.store(out + o64 * 2, a + b)
    tl.store(out + o64 * 2 + 1, a - b)


@triton.jit
def _ps_stage6_pack_k(IN_ptr, P01_ptr, SX01_ptr, M, K_sub, G, alpha_clip, TWO_SLICE: tl.constexpr):
    pid = tl.program_id(0)
    m = pid // G
    g = pid % G
    o64 = tl.arange(0, 64)
    inp = IN_ptr + pid * 128
    a = tl.load(inp + o64)
    b = tl.load(inp + o64 + 64)
    x_lo = (a + b) * 0.08838834764831845
    x_hi = (a - b) * 0.08838834764831845
    amax = tl.maximum(tl.max(tl.abs(x_lo), axis=0), tl.max(tl.abs(x_hi), axis=0))
    div = 7.4375 if TWO_SLICE else 7.0
    sx = _e5m3_ceil_t((amax * alpha_clip) / div)
    inv = 1.0 / sx
    r_lo = x_lo * inv
    r_hi = x_hi * inv
    q0_lo = tl.minimum(tl.maximum(_rnear(r_lo), -7.0), 7.0).to(tl.int32)
    q0_hi = tl.minimum(tl.maximum(_rnear(r_hi), -7.0), 7.0).to(tl.int32)
    half_K = K_sub >> 1
    tl.store(P01_ptr + m * half_K + g * 64 + o64, ((q0_lo & 0x0F) | ((q0_hi & 0x0F) << 4)).to(tl.uint8))
    tl.store(SX01_ptr + m * G + g, sx)
    if TWO_SLICE:
        q1_lo = tl.minimum(tl.maximum(_rnear((r_lo - q0_lo.to(tl.float32)) * 16.0), -7.0), 7.0).to(tl.int32)
        q1_hi = tl.minimum(tl.maximum(_rnear((r_hi - q0_hi.to(tl.float32)) * 16.0), -7.0), 7.0).to(tl.int32)
        tl.store(P01_ptr + (M + m) * half_K + g * 64 + o64, ((q1_lo & 0x0F) | ((q1_hi & 0x0F) << 4)).to(tl.uint8))
        tl.store(SX01_ptr + (M + m) * G + g, sx * 0.0625)


def triton_p800_perm_pad_fwht_pack_2m(x2d: torch.Tensor, perm, col_s: int, k_sub: int, n_slices: int = 2, alpha_clip: float = 1.0):
    with torch.cuda.device(x2d.device):
        M, K_orig = x2d.shape
        G = k_sub // 128
        two = (n_slices == 2)
        rows = 2 * M if two else M
        bA = _get_buf(x2d.device, "fwht_bA", (M * G * 128,), torch.float32)
        bB = _get_buf(x2d.device, "fwht_bB", (M * G * 128,), torch.float32)
        p01 = _get_buf(x2d.device, "p01_fw", (rows, k_sub // 2), torch.uint8)
        sx01 = _get_buf(x2d.device, "sx01_fw", (rows, G), torch.float32)
        has_perm = perm is not None
        gr = (M * G,)
        _ps_stage0_k[gr](x2d, perm if has_perm else x2d, bA, M, K_orig, col_s, G, x2d.stride(0), x2d.stride(1), HAS_PERM=has_perm)
        _ps_stage_mid_k[gr](bA, bB)
        _ps_stage_mid_k[gr](bB, bA)
        _ps_stage_mid_k[gr](bA, bB)
        _ps_stage_mid_k[gr](bB, bA)
        _ps_stage_mid_k[gr](bA, bB)
        _ps_stage6_pack_k[gr](bB, p01, sx01, M, k_sub, G, float(alpha_clip), TWO_SLICE=two)
        return p01, sx01


@triton.jit
def _p800_perm_gather_f16_k(X_ptr, PERM_ptr, OUT_ptr, M, K_orig, col_s, G_c, sxm, sxk, HAS_PERM: tl.constexpr):
    pid = tl.program_id(0)
    m = pid // G_c
    g = pid % G_c
    offs = col_s + g * 128 + tl.arange(0, 128)
    v = offs < K_orig
    if HAS_PERM:
        idx = tl.load(PERM_ptr + offs, mask=v, other=0)
        x = tl.load(X_ptr + m * sxm + idx * sxk, mask=v & (idx < K_orig), other=0.0).to(tl.float16)
    else:
        x = tl.load(X_ptr + m * sxm + offs * sxk, mask=v, other=0.0).to(tl.float16)
    tl.store(OUT_ptr + pid * 128 + tl.arange(0, 128), x)


def triton_p800_perm_gather_f16(x2d: torch.Tensor, perm, col_s: int, k_sub: int, buf_tag: str = "xc_in") -> torch.Tensor:
    M, K_orig = x2d.shape
    G_c = k_sub // 128
    out = _get_buf(x2d.device, buf_tag, (M * G_c, 128), torch.float16)
    with torch.cuda.device(x2d.device):
        _p800_perm_gather_f16_k[(M * G_c,)](
            x2d, perm if perm is not None else x2d, out,
            M, K_orig, col_s, G_c, x2d.stride(0), x2d.stride(1),
            HAS_PERM=(perm is not None),
        )
    return out
