// [AllINT4 Kit v4.0 Step 4] Fused CUDA __dp4a Flash-Attention Reading Physical uint8 Blk32 KV Directly!
//   - Zero BF16/FP32 KV materialization! Unpacks 4-bit nibbles & 1-byte E5M3 scales directly in registers/SMEM.
//   - Every QK^T (Bulk + RoPE 2-slice) and PV (2-slice P x 4-bit V) executes on hardware PTX __dp4a!
//   - Streaming Online Softmax (O(1) SMEM, supports arbitrary L = 1 .. 65,536+ with zero OOM!).
//   - Handles BOTH single-token Decode (Tq == 1, Split-KV optional) AND multi-token Causal Prefill (Tq > 1)!
//   - ZERO FP64!
#include <cuda.h>
#include <cuda_runtime.h>
#include <cuda_fp16.h>
#include <cuda_bf16.h>
#include <stdint.h>
#include <math.h>

__device__ __forceinline__ float decode_e5m3_u8_dev(uint8_t u8) {
    int exp = ((int)(u8 >> 3)) - 15;
    float mant = 1.0f + (float)(u8 & 0x07u) * 0.125f;
    return ldexpf(mant, exp);
}

__device__ __forceinline__ float quant_e5m3_ceil_dev(float s_raw) {
    float sf = fminf(fmaxf(s_raw, 3.0517578125e-5f), 122880.0f);
    int e = 0;
    float m = frexpf(sf, &e);
    float mant = ceilf((m * 2.0f - 1.0f) * 8.0f);
    if (mant >= 8.0f) { mant = 0.0f; } else { e -= 1; }
    return ldexpf(1.0f + mant * 0.125f, e);
}

__device__ __forceinline__ int32_t clamp_i4(float v) {
    int32_t q = (int32_t)rintf(v);
    return q < -7 ? -7 : (q > 7 ? 7 : q);
}

__device__ __forceinline__ int32_t pack4_s8(int32_t a, int32_t b, int32_t c, int32_t d) {
    return (a & 0xFF) | ((b & 0xFF) << 8) | ((c & 0xFF) << 16) | ((d & 0xFF) << 24);
}

// Each block handles ONE query (b, hq, qi), 32 threads (1 warp) = 32 KV tokens per Blk32 block!
//   - D <= 128 (standard head_dim 64 or 128), D % 4 == 0, rd % 4 == 0.
//   - Grid: (Tq, B * Hq), Block: 32 threads (1 warp — zero __syncthreads overhead, pure warp shuffles!).
__global__ void flash_u8_kv_dp4a_kernel(
    const float* __restrict__ Q,          // [B, Hq, Tq, D] (already scaled by 1/sqrt(D) or passed scale)
    const uint8_t* __restrict__ kb_q0,    // [B, Hk, nb, 32, (D-rd)/2] uint8 unsigned [0..15] nibbles (or nullptr if rd==D)
    const uint8_t* __restrict__ kb_s,     // [B, Hk, nb, D-rd] uint8 E5M3
    const __half*  __restrict__ kb_min,   // [B, Hk, nb, D-rd] fp16
    const uint8_t* __restrict__ kr_q0,    // [B, Hk, nb, 32, rd/2] uint8 offset-8 nibbles (or nullptr if rd==0)
    const uint8_t* __restrict__ kr_q1,    // [B, Hk, nb, 32, rd/2] uint8 offset-8 nibbles
    const uint8_t* __restrict__ kr_s,     // [B, Hk, nb, 32] uint8 E5M3
    const uint8_t* __restrict__ v_q0,     // [B, Hk, nb, 32, D/2] uint8 unsigned [0..15] nibbles
    const uint8_t* __restrict__ v_s,      // [B, Hk, nb, 32] uint8 E5M3
    const __half*  __restrict__ v_min,    // [B, Hk, nb, 32] fp16
    const float*   __restrict__ k_raw,    // [B, Hk, T_raw, D] float32 (covers [raw_start .. raw_start+T_raw))
    const float*   __restrict__ v_raw,    // [B, Hk, T_raw, D] float32
    float* __restrict__ OUT,              // [B, Hq, Tq, D] float32
    int B, int Hq, int Hk, int Tq, int nb, int raw_start, int T_raw, int total_tk, int D, int rd,
    int past_offset, int is_causal, float attn_scale
) {
    const int qi = blockIdx.x;
    const int bhq = blockIdx.y;
    const int lane = threadIdx.x; // 0..31 (one lane per token inside each 32-token block!)
    if (qi >= Tq) return;

    const int b = bhq / Hq;
    const int hq = bhq % Hq;
    const int gqa_rep = Hq / Hk;
    const int hk = hq / gqa_rep;
    const int bhk = b * Hk + hk;
    const int D_bulk = D - rd;
    const int q_pos = past_offset + qi;
    const int max_k_pos = is_causal ? q_pos : (total_tk - 1);

    // Load Q[b, hq, qi, 0..D-1] into SMEM (scaled by attn_scale) — supports D <= 256!
    __shared__ float s_q[256];
    __shared__ int32_t s_qr0[64], s_qr1[64]; // up to rd=256 -> 64 int32
    __shared__ float s_sqr;
    __shared__ float s_qb_scaled[256];
    __shared__ int32_t s_qb0[64], s_qb1[64];
    __shared__ float s_sqb;
    __shared__ float s_kb_bias;
    __shared__ int32_t s_p0[8], s_p1[8];     // 32 tokens packed as 8 int32 (4x int8 each!)
    __shared__ float s_sp;
    __shared__ float s_vs[32], s_vmin[32];

    const float* q_ptr = Q + ((int64_t)bhq * Tq + qi) * D;
    for (int d = lane; d < D; d += 32) {
        s_q[d] = q_ptr[d] * attn_scale;
    }
    __syncwarp();

    // Pre-quantize Q_rope[0:rd] ONCE into 2-slice int4 (s_qr0, s_qr1, s_sqr)
    if (rd > 0) {
        float amax_r = 1e-12f;
        for (int d = lane; d < rd; d += 32) amax_r = fmaxf(amax_r, fabsf(s_q[d]));
        for (int off = 16; off > 0; off >>= 1) amax_r = fmaxf(amax_r, __shfl_xor_sync(0xFFFFFFFFu, amax_r, off));
        float sqr = quant_e5m3_ceil_dev(amax_r / 7.4375f);
        if (lane == 0) s_sqr = sqr;
        float inv_sqr = 1.0f / sqr;
        for (int j = lane; j < (rd >> 2); j += 32) {
            int d0 = j * 4;
            float r0 = s_q[d0]*inv_sqr, r1 = s_q[d0+1]*inv_sqr, r2 = s_q[d0+2]*inv_sqr, r3 = s_q[d0+3]*inv_sqr;
            int32_t a0 = clamp_i4(r0), a1 = clamp_i4(r1), a2 = clamp_i4(r2), a3 = clamp_i4(r3);
            int32_t b0 = clamp_i4((r0-a0)*16.f), b1 = clamp_i4((r1-a1)*16.f), b2 = clamp_i4((r2-a2)*16.f), b3 = clamp_i4((r3-a3)*16.f);
            s_qr0[j] = pack4_s8(a0, a1, a2, a3);
            s_qr1[j] = pack4_s8(b0, b1, b2, b3);
        }
    }
    __syncwarp();

    // Online softmax accumulators: each lane owns D/32 output dimensions (up to 8 dims for D=256!)
    float m_run = -1e30f;
    float l_run = 0.0f;
    float acc_o[8] = {0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f}; // d = lane + 32*c (c=0..7)

    const int cur_blk = max_k_pos / 32;
    const int use_raw_cur = (k_raw != nullptr) && (T_raw > 0) && (cur_blk * 32 >= raw_start);
    const int n_active_blks = use_raw_cur ? min(nb, cur_blk) : min(nb, (max_k_pos + 1 + 31) / 32);

    // 1. Loop over sealed Blk32 physical uint8 blocks
    for (int blk = 0; blk < n_active_blks; ++blk) {
        int k_tok = blk * 32 + lane;
        bool valid = (k_tok <= max_k_pos);
        float score = -1e30f;

        if (D_bulk > 0) {
            const uint8_t* kbs_ptr = kb_s + ((int64_t)bhk * nb + blk) * D_bulk;
            const __half* kbm_ptr = kb_min + ((int64_t)bhk * nb + blk) * D_bulk;
            float local_amax = 1e-12f;
            float local_bias = 0.0f;
            for (int d = lane; d < D_bulk; d += 32) {
                float qv = s_q[rd + d];
                float ks = decode_e5m3_u8_dev(kbs_ptr[d]);
                float km = __half2float(kbm_ptr[d]);
                float qs = qv * ks;
                s_qb_scaled[d] = qs;
                local_amax = fmaxf(local_amax, fabsf(qs));
                local_bias += qv * km + qs * 8.0f; // pre-folded offset +8 for u4 -> s4 = u4 - 8!
            }
            for (int off = 16; off > 0; off >>= 1) {
                local_amax = fmaxf(local_amax, __shfl_xor_sync(0xFFFFFFFFu, local_amax, off));
                local_bias += __shfl_xor_sync(0xFFFFFFFFu, local_bias, off);
            }
            float sqb = quant_e5m3_ceil_dev(local_amax / 7.4375f);
            if (lane == 0) { s_sqb = sqb; s_kb_bias = local_bias; }
            float inv_sqb = 1.0f / sqb;
            for (int j = lane; j < (D_bulk >> 2); j += 32) {
                int d0 = j * 4;
                float r0 = s_qb_scaled[d0]*inv_sqb, r1 = s_qb_scaled[d0+1]*inv_sqb, r2 = s_qb_scaled[d0+2]*inv_sqb, r3 = s_qb_scaled[d0+3]*inv_sqb;
                int32_t a0 = clamp_i4(r0), a1 = clamp_i4(r1), a2 = clamp_i4(r2), a3 = clamp_i4(r3);
                int32_t b0 = clamp_i4((r0-a0)*16.f), b1 = clamp_i4((r1-a1)*16.f), b2 = clamp_i4((r2-a2)*16.f), b3 = clamp_i4((r3-a3)*16.f);
                s_qb0[j] = pack4_s8(a0, a1, a2, a3);
                s_qb1[j] = pack4_s8(b0, b1, b2, b3);
            }
            __syncwarp();
        }

        if (valid) {
            float sc_total = 0.0f;
            if (D_bulk > 0) {
                const uint8_t* kbp = kb_q0 + (((int64_t)bhk * nb + blk) * 32 + lane) * (D_bulk >> 1);
                int32_t c0 = 0, c1 = 0;
                for (int j = 0; j < (D_bulk >> 2); ++j) {
                    uint8_t b0 = kbp[2 * j], b1 = kbp[2 * j + 1];
                    int32_t k4 = pack4_s8((int32_t)(b0 & 0xFu) - 8, (int32_t)(b0 >> 4) - 8,
                                          (int32_t)(b1 & 0xFu) - 8, (int32_t)(b1 >> 4) - 8);
                    c0 = __dp4a(s_qb0[j], k4, c0);
                    c1 = __dp4a(s_qb1[j], k4, c1);
                }
                sc_total += ((float)c0 + (float)c1 * 0.0625f) * s_sqb + s_kb_bias;
            }
            if (rd > 0) {
                const uint8_t* kr0p = kr_q0 + (((int64_t)bhk * nb + blk) * 32 + lane) * (rd >> 1);
                const uint8_t* kr1p = kr_q1 + (((int64_t)bhk * nb + blk) * 32 + lane) * (rd >> 1);
                float krs = decode_e5m3_u8_dev(kr_s[((int64_t)bhk * nb + blk) * 32 + lane]);
                int32_t r00 = 0, r01 = 0, r10 = 0, r11 = 0;
                for (int j = 0; j < (rd >> 2); ++j) {
                    uint8_t a0 = kr0p[2*j], a1 = kr0p[2*j+1];
                    uint8_t b0 = kr1p[2*j], b1 = kr1p[2*j+1];
                    int32_t k0_4 = pack4_s8((int32_t)(a0 & 0xFu)-8, (int32_t)(a0 >> 4)-8, (int32_t)(a1 & 0xFu)-8, (int32_t)(a1 >> 4)-8);
                    int32_t k1_4 = pack4_s8((int32_t)(b0 & 0xFu)-8, (int32_t)(b0 >> 4)-8, (int32_t)(b1 & 0xFu)-8, (int32_t)(b1 >> 4)-8);
                    r00 = __dp4a(s_qr0[j], k0_4, r00);
                    r01 = __dp4a(s_qr0[j], k1_4, r01);
                    r10 = __dp4a(s_qr1[j], k0_4, r10);
                    r11 = __dp4a(s_qr1[j], k1_4, r11);
                }
                sc_total += ((float)r00 + (float)(r01 + r10) * 0.0625f + (float)r11 * 0.00390625f) * (s_sqr * krs);
            }
            score = sc_total;
        }

        // Online softmax over 32 scores in warp
        float m_blk = score;
        for (int off = 16; off > 0; off >>= 1) m_blk = fmaxf(m_blk, __shfl_xor_sync(0xFFFFFFFFu, m_blk, off));
        float m_new = fmaxf(m_run, m_blk);
        float alpha = (m_run > -1e29f) ? expf(m_run - m_new) : 0.0f;
        float p_val = valid ? expf(score - m_new) : 0.0f;
        float l_blk = p_val;
        for (int off = 16; off > 0; off >>= 1) l_blk += __shfl_xor_sync(0xFFFFFFFFu, l_blk, off);

        // Load V scales/mins for block & compute weighted p_v_scaled = p_val * v_s[t]
        float vs_t = decode_e5m3_u8_dev(v_s[((int64_t)bhk * nb + blk) * 32 + lane]);
        float vm_t = __half2float(v_min[((int64_t)bhk * nb + blk) * 32 + lane]);
        s_vs[lane] = vs_t;
        s_vmin[lane] = vm_t;
        float pv_sc = p_val * vs_t;

        // Quantize pv_sc[0..31] into 2-slice int4 (s_p0[0..7], s_p1[0..7], s_sp)
        float p_amax = fabsf(pv_sc);
        for (int off = 16; off > 0; off >>= 1) p_amax = fmaxf(p_amax, __shfl_xor_sync(0xFFFFFFFFu, p_amax, off));
        float sp = quant_e5m3_ceil_dev(fmaxf(p_amax, 1e-12f) / 7.4375f);
        if (lane == 0) s_sp = sp;
        float r_p = pv_sc / sp;
        int32_t qp0 = clamp_i4(r_p);
        int32_t qp1 = clamp_i4((r_p - (float)qp0) * 16.0f);
        // Pack 4 lanes into 1 int32 via shuffles!
        int32_t p0_a = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 0);
        int32_t p0_b = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 1);
        int32_t p0_c = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 2);
        int32_t p0_d = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 3);
        int32_t p1_a = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 0);
        int32_t p1_b = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 1);
        int32_t p1_c = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 2);
        int32_t p1_d = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 3);
        if ((lane & 3) == 0) {
            s_p0[lane >> 2] = pack4_s8(p0_a, p0_b, p0_c, p0_d);
            s_p1[lane >> 2] = pack4_s8(p1_a, p1_b, p1_c, p1_d);
        }
        // Compute constant per-block V bias: sum_t p_val[t] * (vm_t + 8 * vs_t)
        float v_bias = p_val * (vm_t + 8.0f * vs_t);
        for (int off = 16; off > 0; off >>= 1) v_bias += __shfl_xor_sync(0xFFFFFFFFu, v_bias, off);
        __syncwarp();

        // Hardware __dp4a PV accumulation for each of this lane's D/32 output dimensions!
        const uint8_t* v_blk = v_q0 + ((int64_t)bhk * nb + blk) * 32 * (D >> 1);
        const int half_D = D >> 1;
        const int n_chunks = D >> 5; // 8 for D=256, 4 for D=128, 2 for D=64
        #pragma unroll
        for (int c = 0; c < 8; ++c) {
            if (c < n_chunks) {
                int d = c * 32 + lane;
                int byte_d = d >> 1;
                int shift_d = (d & 1) << 2;
                int32_t pv0 = 0, pv1 = 0;
                #pragma unroll 4
                for (int t4 = 0; t4 < 8; ++t4) {
                    int t0 = t4 * 4;
                    int32_t v0 = (int32_t)((v_blk[(t0 + 0) * half_D + byte_d] >> shift_d) & 0xFu) - 8;
                    int32_t v1 = (int32_t)((v_blk[(t0 + 1) * half_D + byte_d] >> shift_d) & 0xFu) - 8;
                    int32_t v2 = (int32_t)((v_blk[(t0 + 2) * half_D + byte_d] >> shift_d) & 0xFu) - 8;
                    int32_t v3 = (int32_t)((v_blk[(t0 + 3) * half_D + byte_d] >> shift_d) & 0xFu) - 8;
                    int32_t v4 = pack4_s8(v0, v1, v2, v3);
                    pv0 = __dp4a(s_p0[t4], v4, pv0);
                    pv1 = __dp4a(s_p1[t4], v4, pv1);
                }
                float blk_o = ((float)pv0 + (float)pv1 * 0.0625f) * s_sp + v_bias;
                acc_o[c] = acc_o[c] * alpha + blk_o;
            }
        }
        l_run = l_run * alpha + l_blk;
        m_run = m_new;
    }

    // 2. Process unsealed/raw blocks [n_active_blks*32 .. max_k_pos] in 32-token tiles using exact 2-slice __dp4a!
    const int rem_start_init = n_active_blks * 32;
    if (max_k_pos >= rem_start_init && k_raw != nullptr && T_raw > 0 && rem_start_init >= raw_start) {
        // Hoist full Q[0..D-1] 2-slice quantization ONCE across all raw tiles!
        float amax_q = 1e-12f;
        for (int d = lane; d < D; d += 32) amax_q = fmaxf(amax_q, fabsf(s_q[d]));
        for (int off = 16; off > 0; off >>= 1) amax_q = fmaxf(amax_q, __shfl_xor_sync(0xFFFFFFFFu, amax_q, off));
        float sq_all = quant_e5m3_ceil_dev(amax_q / 7.4375f);
        float inv_sq = 1.0f / sq_all;
        for (int j = lane; j < (D >> 2); j += 32) {
            int d0 = j * 4;
            float r0 = s_q[d0]*inv_sq, r1 = s_q[d0+1]*inv_sq, r2 = s_q[d0+2]*inv_sq, r3 = s_q[d0+3]*inv_sq;
            int32_t a0 = clamp_i4(r0), a1 = clamp_i4(r1), a2 = clamp_i4(r2), a3 = clamp_i4(r3);
            int32_t b0 = clamp_i4((r0-a0)*16.f), b1 = clamp_i4((r1-a1)*16.f), b2 = clamp_i4((r2-a2)*16.f), b3 = clamp_i4((r3-a3)*16.f);
            s_qb0[j] = pack4_s8(a0, a1, a2, a3);
            s_qb1[j] = pack4_s8(b0, b1, b2, b3);
        }
        __syncwarp();
        for (int rem_start = rem_start_init; rem_start <= max_k_pos; rem_start += 32) {
        const int rem_len = min(32, max_k_pos - rem_start + 1);
        int k_tok = rem_start + lane;
        int raw_idx = k_tok - raw_start;
        bool valid = (lane < rem_len) && (raw_idx >= 0) && (raw_idx < T_raw);
        float score = -1e30f;

        if (valid) {
            const float* kp = k_raw + ((int64_t)bhk * T_raw + raw_idx) * D;
            float kamax = 1e-12f;
            for (int d = 0; d < D; ++d) kamax = fmaxf(kamax, fabsf(kp[d]));
            float sk = quant_e5m3_ceil_dev(kamax / 7.4375f);
            float inv_sk = 1.0f / sk;
            int32_t c00 = 0, c01 = 0, c10 = 0, c11 = 0;
            for (int j = 0; j < (D >> 2); ++j) {
                int d0 = j * 4;
                float r0 = kp[d0]*inv_sk, r1 = kp[d0+1]*inv_sk, r2 = kp[d0+2]*inv_sk, r3 = kp[d0+3]*inv_sk;
                int32_t a0 = clamp_i4(r0), a1 = clamp_i4(r1), a2 = clamp_i4(r2), a3 = clamp_i4(r3);
                int32_t b0 = clamp_i4((r0-a0)*16.f), b1 = clamp_i4((r1-a1)*16.f), b2 = clamp_i4((r2-a2)*16.f), b3 = clamp_i4((r3-a3)*16.f);
                int32_t k0_4 = pack4_s8(a0, a1, a2, a3), k1_4 = pack4_s8(b0, b1, b2, b3);
                c00 = __dp4a(s_qb0[j], k0_4, c00);
                c01 = __dp4a(s_qb0[j], k1_4, c01);
                c10 = __dp4a(s_qb1[j], k0_4, c10);
                c11 = __dp4a(s_qb1[j], k1_4, c11);
            }
            score = ((float)c00 + (float)(c01 + c10) * 0.0625f + (float)c11 * 0.00390625f) * (sq_all * sk);
        }

        float m_blk = score;
        for (int off = 16; off > 0; off >>= 1) m_blk = fmaxf(m_blk, __shfl_xor_sync(0xFFFFFFFFu, m_blk, off));
        float m_new = fmaxf(m_run, m_blk);
        float alpha = (m_run > -1e29f) ? expf(m_run - m_new) : 0.0f;
        float p_val = valid ? expf(score - m_new) : 0.0f;
        float l_blk = p_val;
        for (int off = 16; off > 0; off >>= 1) l_blk += __shfl_xor_sync(0xFFFFFFFFu, l_blk, off);

        // Quantize tail V per-token (4-bit asym) & p_val * vs into 2-slice int4 -> __dp4a PV!
        float vmin_t = 0.0f, vs_t = 1.0f;
        if (valid) {
            const float* vp = v_raw + ((int64_t)bhk * T_raw + raw_idx) * D;
            float mn = vp[0], mx = vp[0];
            for (int d = 1; d < D; ++d) { mn = fminf(mn, vp[d]); mx = fmaxf(mx, vp[d]); }
            vmin_t = mn;
            vs_t = quant_e5m3_ceil_dev(fmaxf((mx - mn) / 15.0f, 1e-8f));
        }
        s_vs[lane] = vs_t;
        s_vmin[lane] = vmin_t;
        float pv_sc = valid ? (p_val * vs_t) : 0.0f;
        float p_amax = fabsf(pv_sc);
        for (int off = 16; off > 0; off >>= 1) p_amax = fmaxf(p_amax, __shfl_xor_sync(0xFFFFFFFFu, p_amax, off));
        float sp = quant_e5m3_ceil_dev(fmaxf(p_amax, 1e-12f) / 7.4375f);
        if (lane == 0) s_sp = sp;
        float r_p = pv_sc / sp;
        int32_t qp0 = clamp_i4(r_p), qp1 = clamp_i4((r_p - (float)qp0) * 16.0f);
        int32_t p0_a = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 0);
        int32_t p0_b = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 1);
        int32_t p0_c = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 2);
        int32_t p0_d = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 3);
        int32_t p1_a = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 0);
        int32_t p1_b = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 1);
        int32_t p1_c = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 2);
        int32_t p1_d = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 3);
        if ((lane & 3) == 0) {
            s_p0[lane >> 2] = pack4_s8(p0_a, p0_b, p0_c, p0_d);
            s_p1[lane >> 2] = pack4_s8(p1_a, p1_b, p1_c, p1_d);
        }
        float v_bias = valid ? (p_val * (vmin_t + 8.0f * vs_t)) : 0.0f;
        for (int off = 16; off > 0; off >>= 1) v_bias += __shfl_xor_sync(0xFFFFFFFFu, v_bias, off);
        __syncwarp();

        const float* v_base = v_raw + (int64_t)bhk * T_raw * D;
        const int n_chunks = D >> 5;
        #pragma unroll
        for (int c = 0; c < 8; ++c) {
            if (c < n_chunks) {
                int d = c * 32 + lane;
                int32_t pv0 = 0, pv1 = 0;
                for (int t4 = 0; t4 < ((rem_len + 3) >> 2); ++t4) {
                    int t0 = t4 * 4;
                    int32_t vv[4] = {0, 0, 0, 0};
                    for (int u = 0; u < 4; ++u) {
                        int tt = t0 + u;
                        int r_i = (rem_start + tt) - raw_start;
                        if (tt < rem_len && r_i >= 0 && r_i < T_raw) {
                            float vf = v_base[(int64_t)r_i * D + d];
                            int32_t qv = (int32_t)rintf((vf - s_vmin[tt]) / s_vs[tt]);
                            qv = qv < 0 ? 0 : (qv > 15 ? 15 : qv);
                            vv[u] = qv - 8;
                        }
                    }
                    int32_t v4 = pack4_s8(vv[0], vv[1], vv[2], vv[3]);
                    pv0 = __dp4a(s_p0[t4], v4, pv0);
                    pv1 = __dp4a(s_p1[t4], v4, pv1);
                }
                float blk_o = ((float)pv0 + (float)pv1 * 0.0625f) * s_sp + v_bias;
                acc_o[c] = acc_o[c] * alpha + blk_o;
            }
        }
        l_run = l_run * alpha + l_blk;
        m_run = m_new;
        } // end for rem_start
    }

    float inv_l = (l_run > 0.0f) ? (1.0f / l_run) : 0.0f;
    float* o_ptr = OUT + ((int64_t)bhq * Tq + qi) * D;
    const int n_chunks = D >> 5;
    #pragma unroll
    for (int c = 0; c < 8; ++c) {
        if (c < n_chunks) o_ptr[c * 32 + lane] = acc_o[c] * inv_l;
    }
}


__global__ void flash_u8_kv_dp4a_splitk_kernel(
    const float* __restrict__ Q,
    const uint8_t* __restrict__ kb_q0,
    const uint8_t* __restrict__ kb_s,
    const __half*  __restrict__ kb_min,
    const uint8_t* __restrict__ kr_q0,
    const uint8_t* __restrict__ kr_q1,
    const uint8_t* __restrict__ kr_s,
    const uint8_t* __restrict__ v_q0,
    const uint8_t* __restrict__ v_s,
    const __half*  __restrict__ v_min,
    const float*   __restrict__ k_raw,
    const float*   __restrict__ v_raw,
    float* __restrict__ part_m,
    float* __restrict__ part_l,
    float* __restrict__ part_o,
    int B, int Hq, int Hk, int nb, int raw_start, int T_raw, int total_tk, int D, int rd,
    int past_offset, int is_causal, float attn_scale, int num_splits
) {
    const int sid = blockIdx.x;
    const int bhq = blockIdx.y;
    const int lane = threadIdx.x;
    if (sid >= num_splits) return;

    const int b = bhq / Hq;
    const int hq = bhq % Hq;
    const int hk = hq / (Hq / Hk);
    const int bhk = b * Hk + hk;
    const int D_bulk = D - rd;
    const int max_k_pos = is_causal ? past_offset : (total_tk - 1);

    const int cur_blk = max_k_pos / 32;
    const int use_raw_cur = (k_raw != nullptr) && (T_raw > 0) && (cur_blk * 32 >= raw_start);
    const int n_active_blks = use_raw_cur ? min(nb, cur_blk) : min(nb, (max_k_pos + 1 + 31) / 32);

    const int blks_per_split = (n_active_blks + num_splits - 1) / num_splits;
    const int blk_s = sid * blks_per_split;
    const int blk_e = min(n_active_blks, blk_s + blks_per_split);
    const bool do_tail = (sid == num_splits - 1) && (max_k_pos >= n_active_blks * 32) && (k_raw != nullptr) && (T_raw > 0) && (n_active_blks * 32 >= raw_start);

    if (blk_s >= blk_e && !do_tail) {
        if (lane == 0) {
            part_m[(int64_t)bhq * num_splits + sid] = -1e30f;
            part_l[(int64_t)bhq * num_splits + sid] = 0.0f;
        }
        return;
    }

    __shared__ float s_q[256];
    __shared__ int32_t s_qr0[64], s_qr1[64];
    __shared__ float s_sqr;
    __shared__ float s_qb_scaled[256];
    __shared__ int32_t s_qb0[64], s_qb1[64];
    __shared__ float s_sqb;
    __shared__ float s_kb_bias;
    __shared__ int32_t s_p0[8], s_p1[8];
    __shared__ float s_sp;
    __shared__ float s_vs[32], s_vmin[32];

    const float* q_ptr = Q + (int64_t)bhq * D;
    for (int d = lane; d < D; d += 32) s_q[d] = q_ptr[d] * attn_scale;
    __syncwarp();

    if (rd > 0 && blk_s < blk_e) {
        float amax_r = 1e-12f;
        for (int d = lane; d < rd; d += 32) amax_r = fmaxf(amax_r, fabsf(s_q[d]));
        for (int off = 16; off > 0; off >>= 1) amax_r = fmaxf(amax_r, __shfl_xor_sync(0xFFFFFFFFu, amax_r, off));
        float sqr = quant_e5m3_ceil_dev(amax_r / 7.4375f);
        if (lane == 0) s_sqr = sqr;
        float inv_sqr = 1.0f / sqr;
        for (int j = lane; j < (rd >> 2); j += 32) {
            int d0 = j * 4;
            float r0 = s_q[d0]*inv_sqr, r1 = s_q[d0+1]*inv_sqr, r2 = s_q[d0+2]*inv_sqr, r3 = s_q[d0+3]*inv_sqr;
            int32_t a0 = clamp_i4(r0), a1 = clamp_i4(r1), a2 = clamp_i4(r2), a3 = clamp_i4(r3);
            int32_t b0 = clamp_i4((r0-a0)*16.f), b1 = clamp_i4((r1-a1)*16.f), b2 = clamp_i4((r2-a2)*16.f), b3 = clamp_i4((r3-a3)*16.f);
            s_qr0[j] = pack4_s8(a0, a1, a2, a3);
            s_qr1[j] = pack4_s8(b0, b1, b2, b3);
        }
    }
    __syncwarp();

    float m_run = -1e30f;
    float l_run = 0.0f;
    float acc_o[8] = {0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f};
    const int half_D = D >> 1;
    const int n_chunks = D >> 5;

    for (int blk = blk_s; blk < blk_e; ++blk) {
        int k_tok = blk * 32 + lane;
        bool valid = (k_tok <= max_k_pos);
        float score = -1e30f;
        if (D_bulk > 0) {
            const uint8_t* kbs_ptr = kb_s + ((int64_t)bhk * nb + blk) * D_bulk;
            const __half* kbm_ptr = kb_min + ((int64_t)bhk * nb + blk) * D_bulk;
            float local_amax = 1e-12f, local_bias = 0.0f;
            for (int d = lane; d < D_bulk; d += 32) {
                float qv = s_q[rd + d];
                float ks = decode_e5m3_u8_dev(kbs_ptr[d]);
                float km = __half2float(kbm_ptr[d]);
                float qs = qv * ks;
                s_qb_scaled[d] = qs;
                local_amax = fmaxf(local_amax, fabsf(qs));
                local_bias += qv * km + qs * 8.0f;
            }
            for (int off = 16; off > 0; off >>= 1) {
                local_amax = fmaxf(local_amax, __shfl_xor_sync(0xFFFFFFFFu, local_amax, off));
                local_bias += __shfl_xor_sync(0xFFFFFFFFu, local_bias, off);
            }
            float sqb = quant_e5m3_ceil_dev(local_amax / 7.4375f);
            if (lane == 0) { s_sqb = sqb; s_kb_bias = local_bias; }
            float inv_sqb = 1.0f / sqb;
            for (int j = lane; j < (D_bulk >> 2); j += 32) {
                int d0 = j * 4;
                float r0 = s_qb_scaled[d0]*inv_sqb, r1 = s_qb_scaled[d0+1]*inv_sqb, r2 = s_qb_scaled[d0+2]*inv_sqb, r3 = s_qb_scaled[d0+3]*inv_sqb;
                int32_t a0 = clamp_i4(r0), a1 = clamp_i4(r1), a2 = clamp_i4(r2), a3 = clamp_i4(r3);
                int32_t b0 = clamp_i4((r0-a0)*16.f), b1 = clamp_i4((r1-a1)*16.f), b2 = clamp_i4((r2-a2)*16.f), b3 = clamp_i4((r3-a3)*16.f);
                s_qb0[j] = pack4_s8(a0, a1, a2, a3);
                s_qb1[j] = pack4_s8(b0, b1, b2, b3);
            }
            __syncwarp();
        }
        if (valid) {
            float sc_total = 0.0f;
            if (D_bulk > 0) {
                const uint8_t* kbp = kb_q0 + (((int64_t)bhk * nb + blk) * 32 + lane) * (D_bulk >> 1);
                int32_t c0 = 0, c1 = 0;
                for (int j = 0; j < (D_bulk >> 2); ++j) {
                    uint8_t b0 = kbp[2*j], b1 = kbp[2*j+1];
                    int32_t k4 = pack4_s8((int32_t)(b0&0xFu)-8, (int32_t)(b0>>4)-8, (int32_t)(b1&0xFu)-8, (int32_t)(b1>>4)-8);
                    c0 = __dp4a(s_qb0[j], k4, c0);
                    c1 = __dp4a(s_qb1[j], k4, c1);
                }
                sc_total += ((float)c0 + (float)c1 * 0.0625f) * s_sqb + s_kb_bias;
            }
            if (rd > 0) {
                const uint8_t* kr0p = kr_q0 + (((int64_t)bhk * nb + blk) * 32 + lane) * (rd >> 1);
                const uint8_t* kr1p = kr_q1 + (((int64_t)bhk * nb + blk) * 32 + lane) * (rd >> 1);
                float krs = decode_e5m3_u8_dev(kr_s[((int64_t)bhk * nb + blk) * 32 + lane]);
                int32_t r00 = 0, r01 = 0, r10 = 0, r11 = 0;
                for (int j = 0; j < (rd >> 2); ++j) {
                    uint8_t a0 = kr0p[2*j], a1 = kr0p[2*j+1], b0 = kr1p[2*j], b1 = kr1p[2*j+1];
                    int32_t k0_4 = pack4_s8((int32_t)(a0&0xFu)-8, (int32_t)(a0>>4)-8, (int32_t)(a1&0xFu)-8, (int32_t)(a1>>4)-8);
                    int32_t k1_4 = pack4_s8((int32_t)(b0&0xFu)-8, (int32_t)(b0>>4)-8, (int32_t)(b1&0xFu)-8, (int32_t)(b1>>4)-8);
                    r00 = __dp4a(s_qr0[j], k0_4, r00);
                    r01 = __dp4a(s_qr0[j], k1_4, r01);
                    r10 = __dp4a(s_qr1[j], k0_4, r10);
                    r11 = __dp4a(s_qr1[j], k1_4, r11);
                }
                sc_total += ((float)r00 + (float)(r01 + r10) * 0.0625f + (float)r11 * 0.00390625f) * (s_sqr * krs);
            }
            score = sc_total;
        }
        float m_blk = score;
        for (int off = 16; off > 0; off >>= 1) m_blk = fmaxf(m_blk, __shfl_xor_sync(0xFFFFFFFFu, m_blk, off));
        float m_new = fmaxf(m_run, m_blk);
        float alpha = (m_run > -1e29f) ? expf(m_run - m_new) : 0.0f;
        float p_val = valid ? expf(score - m_new) : 0.0f;
        float l_blk = p_val;
        for (int off = 16; off > 0; off >>= 1) l_blk += __shfl_xor_sync(0xFFFFFFFFu, l_blk, off);

        float vs_t = decode_e5m3_u8_dev(v_s[((int64_t)bhk * nb + blk) * 32 + lane]);
        float vm_t = __half2float(v_min[((int64_t)bhk * nb + blk) * 32 + lane]);
        float pv_sc = p_val * vs_t;
        float p_amax = fabsf(pv_sc);
        for (int off = 16; off > 0; off >>= 1) p_amax = fmaxf(p_amax, __shfl_xor_sync(0xFFFFFFFFu, p_amax, off));
        float sp = quant_e5m3_ceil_dev(fmaxf(p_amax, 1e-12f) / 7.4375f);
        if (lane == 0) s_sp = sp;
        float r_p = pv_sc / sp;
        int32_t qp0 = clamp_i4(r_p), qp1 = clamp_i4((r_p - (float)qp0) * 16.0f);
        int32_t p0_a = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 0);
        int32_t p0_b = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 1);
        int32_t p0_c = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 2);
        int32_t p0_d = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 3);
        int32_t p1_a = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 0);
        int32_t p1_b = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 1);
        int32_t p1_c = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 2);
        int32_t p1_d = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 3);
        if ((lane & 3) == 0) {
            s_p0[lane >> 2] = pack4_s8(p0_a, p0_b, p0_c, p0_d);
            s_p1[lane >> 2] = pack4_s8(p1_a, p1_b, p1_c, p1_d);
        }
        float v_bias = p_val * (vm_t + 8.0f * vs_t);
        for (int off = 16; off > 0; off >>= 1) v_bias += __shfl_xor_sync(0xFFFFFFFFu, v_bias, off);
        __syncwarp();

        const uint8_t* v_blk = v_q0 + ((int64_t)bhk * nb + blk) * 32 * half_D;
        #pragma unroll
        for (int c = 0; c < 8; ++c) {
            if (c < n_chunks) {
                int d = c * 32 + lane;
                int byte_d = d >> 1, shift_d = (d & 1) << 2;
                int32_t pv0 = 0, pv1 = 0;
                #pragma unroll 4
                for (int t4 = 0; t4 < 8; ++t4) {
                    int t0 = t4 * 4;
                    int32_t v0 = (int32_t)((v_blk[(t0 + 0) * half_D + byte_d] >> shift_d) & 0xFu) - 8;
                    int32_t v1 = (int32_t)((v_blk[(t0 + 1) * half_D + byte_d] >> shift_d) & 0xFu) - 8;
                    int32_t v2 = (int32_t)((v_blk[(t0 + 2) * half_D + byte_d] >> shift_d) & 0xFu) - 8;
                    int32_t v3 = (int32_t)((v_blk[(t0 + 3) * half_D + byte_d] >> shift_d) & 0xFu) - 8;
                    int32_t v4 = pack4_s8(v0, v1, v2, v3);
                    pv0 = __dp4a(s_p0[t4], v4, pv0);
                    pv1 = __dp4a(s_p1[t4], v4, pv1);
                }
                float blk_o = ((float)pv0 + (float)pv1 * 0.0625f) * s_sp + v_bias;
                acc_o[c] = acc_o[c] * alpha + blk_o;
            }
        }
        l_run = l_run * alpha + l_blk;
        m_run = m_new;
    }

    if (do_tail) {
        const int rem_start_init = n_active_blks * 32;
        float amax_q = 1e-12f;
        for (int d = lane; d < D; d += 32) amax_q = fmaxf(amax_q, fabsf(s_q[d]));
        for (int off = 16; off > 0; off >>= 1) amax_q = fmaxf(amax_q, __shfl_xor_sync(0xFFFFFFFFu, amax_q, off));
        float sq_all = quant_e5m3_ceil_dev(amax_q / 7.4375f);
        float inv_sq = 1.0f / sq_all;
        for (int j = lane; j < (D >> 2); j += 32) {
            int d0 = j * 4;
            float r0 = s_q[d0]*inv_sq, r1 = s_q[d0+1]*inv_sq, r2 = s_q[d0+2]*inv_sq, r3 = s_q[d0+3]*inv_sq;
            int32_t a0 = clamp_i4(r0), a1 = clamp_i4(r1), a2 = clamp_i4(r2), a3 = clamp_i4(r3);
            int32_t b0 = clamp_i4((r0-a0)*16.f), b1 = clamp_i4((r1-a1)*16.f), b2 = clamp_i4((r2-a2)*16.f), b3 = clamp_i4((r3-a3)*16.f);
            s_qb0[j] = pack4_s8(a0, a1, a2, a3);
            s_qb1[j] = pack4_s8(b0, b1, b2, b3);
        }
        __syncwarp();
        for (int rem_start = rem_start_init; rem_start <= max_k_pos; rem_start += 32) {
            const int rem_len = min(32, max_k_pos - rem_start + 1);
            int k_tok = rem_start + lane;
            int raw_idx = k_tok - raw_start;
            bool valid = (lane < rem_len) && (raw_idx >= 0) && (raw_idx < T_raw);
            float score = -1e30f;
            if (valid) {
                const float* kp = k_raw + ((int64_t)bhk * T_raw + raw_idx) * D;
                float kamax = 1e-12f;
                for (int d = 0; d < D; ++d) kamax = fmaxf(kamax, fabsf(kp[d]));
                float sk = quant_e5m3_ceil_dev(kamax / 7.4375f);
                float inv_sk = 1.0f / sk;
                int32_t c00 = 0, c01 = 0, c10 = 0, c11 = 0;
                for (int j = 0; j < (D >> 2); ++j) {
                    int d0 = j * 4;
                    float r0 = kp[d0]*inv_sk, r1 = kp[d0+1]*inv_sk, r2 = kp[d0+2]*inv_sk, r3 = kp[d0+3]*inv_sk;
                    int32_t a0 = clamp_i4(r0), a1 = clamp_i4(r1), a2 = clamp_i4(r2), a3 = clamp_i4(r3);
                    int32_t b0 = clamp_i4((r0-a0)*16.f), b1 = clamp_i4((r1-a1)*16.f), b2 = clamp_i4((r2-a2)*16.f), b3 = clamp_i4((r3-a3)*16.f);
                    int32_t k0_4 = pack4_s8(a0, a1, a2, a3), k1_4 = pack4_s8(b0, b1, b2, b3);
                    c00 = __dp4a(s_qb0[j], k0_4, c00);
                    c01 = __dp4a(s_qb0[j], k1_4, c01);
                    c10 = __dp4a(s_qb1[j], k0_4, c10);
                    c11 = __dp4a(s_qb1[j], k1_4, c11);
                }
                score = ((float)c00 + (float)(c01 + c10) * 0.0625f + (float)c11 * 0.00390625f) * (sq_all * sk);
            }
            float m_blk = score;
            for (int off = 16; off > 0; off >>= 1) m_blk = fmaxf(m_blk, __shfl_xor_sync(0xFFFFFFFFu, m_blk, off));
            float m_new = fmaxf(m_run, m_blk);
            float alpha = (m_run > -1e29f) ? expf(m_run - m_new) : 0.0f;
            float p_val = valid ? expf(score - m_new) : 0.0f;
            float l_blk = p_val;
            for (int off = 16; off > 0; off >>= 1) l_blk += __shfl_xor_sync(0xFFFFFFFFu, l_blk, off);

            float vmin_t = 0.0f, vs_t = 1.0f;
            if (valid) {
                const float* vp = v_raw + ((int64_t)bhk * T_raw + raw_idx) * D;
                float mn = vp[0], mx = vp[0];
                for (int d = 1; d < D; ++d) { mn = fminf(mn, vp[d]); mx = fmaxf(mx, vp[d]); }
                vmin_t = mn;
                vs_t = quant_e5m3_ceil_dev(fmaxf((mx - mn) / 15.0f, 1e-8f));
            }
            s_vs[lane] = vs_t;
            s_vmin[lane] = vmin_t;
            float pv_sc = valid ? (p_val * vs_t) : 0.0f;
            float p_amax = fabsf(pv_sc);
            for (int off = 16; off > 0; off >>= 1) p_amax = fmaxf(p_amax, __shfl_xor_sync(0xFFFFFFFFu, p_amax, off));
            float sp = quant_e5m3_ceil_dev(fmaxf(p_amax, 1e-12f) / 7.4375f);
            if (lane == 0) s_sp = sp;
            float r_p = pv_sc / sp;
            int32_t qp0 = clamp_i4(r_p), qp1 = clamp_i4((r_p - (float)qp0) * 16.0f);
            int32_t p0_a = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 0);
            int32_t p0_b = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 1);
            int32_t p0_c = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 2);
            int32_t p0_d = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 3);
            int32_t p1_a = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 0);
            int32_t p1_b = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 1);
            int32_t p1_c = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 2);
            int32_t p1_d = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 3);
            if ((lane & 3) == 0) {
                s_p0[lane >> 2] = pack4_s8(p0_a, p0_b, p0_c, p0_d);
                s_p1[lane >> 2] = pack4_s8(p1_a, p1_b, p1_c, p1_d);
            }
            float v_bias = valid ? (p_val * (vmin_t + 8.0f * vs_t)) : 0.0f;
            for (int off = 16; off > 0; off >>= 1) v_bias += __shfl_xor_sync(0xFFFFFFFFu, v_bias, off);
            __syncwarp();

            const float* v_base = v_raw + (int64_t)bhk * T_raw * D;
            #pragma unroll
            for (int c = 0; c < 8; ++c) {
                if (c < n_chunks) {
                    int d = c * 32 + lane;
                    int32_t pv0 = 0, pv1 = 0;
                    for (int t4 = 0; t4 < ((rem_len + 3) >> 2); ++t4) {
                        int t0 = t4 * 4;
                        int32_t vv[4] = {0, 0, 0, 0};
                        for (int u = 0; u < 4; ++u) {
                            int tt = t0 + u;
                            int r_i = (rem_start + tt) - raw_start;
                            if (tt < rem_len && r_i >= 0 && r_i < T_raw) {
                                float vf = v_base[(int64_t)r_i * D + d];
                                int32_t qv = (int32_t)rintf((vf - s_vmin[tt]) / s_vs[tt]);
                                qv = qv < 0 ? 0 : (qv > 15 ? 15 : qv);
                                vv[u] = qv - 8;
                            }
                        }
                        int32_t v4 = pack4_s8(vv[0], vv[1], vv[2], vv[3]);
                        pv0 = __dp4a(s_p0[t4], v4, pv0);
                        pv1 = __dp4a(s_p1[t4], v4, pv1);
                    }
                    float blk_o = ((float)pv0 + (float)pv1 * 0.0625f) * s_sp + v_bias;
                    acc_o[c] = acc_o[c] * alpha + blk_o;
                }
            }
            l_run = l_run * alpha + l_blk;
            m_run = m_new;
        }
    }

    if (lane == 0) {
        part_m[(int64_t)bhq * num_splits + sid] = m_run;
        part_l[(int64_t)bhq * num_splits + sid] = l_run;
    }
    float* po = part_o + ((int64_t)bhq * num_splits + sid) * D;
    #pragma unroll
    for (int c = 0; c < 8; ++c) {
        if (c < n_chunks) po[c * 32 + lane] = acc_o[c];
    }
}

__global__ void flash_u8_kv_splitk_combine_kernel(
    const float* __restrict__ part_m,
    const float* __restrict__ part_l,
    const float* __restrict__ part_o,
    float* __restrict__ OUT,
    int BHq, int num_splits, int D
) {
    const int bhq = blockIdx.x;
    const int lane = threadIdx.x;
    if (bhq >= BHq) return;

    const float* pm = part_m + (int64_t)bhq * num_splits;
    const float* pl = part_l + (int64_t)bhq * num_splits;

    float m_tot = -1e30f;
    for (int s = 0; s < num_splits; ++s) {
        float ms = pm[s];
        if (pl[s] > 0.0f && ms > m_tot) m_tot = ms;
    }
    float l_tot = 0.0f;
    float acc[8] = {0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f};
    const int n_chunks = D >> 5;
    for (int s = 0; s < num_splits; ++s) {
        float ls = pl[s];
        if (ls > 0.0f) {
            float w = expf(pm[s] - m_tot);
            l_tot += ls * w;
            const float* po = part_o + ((int64_t)bhq * num_splits + s) * D;
            #pragma unroll
            for (int c = 0; c < 8; ++c) {
                if (c < n_chunks) acc[c] += po[c * 32 + lane] * w;
            }
        }
    }
    float inv_l = (l_tot > 0.0f) ? (1.0f / l_tot) : 0.0f;
    float* out_ptr = OUT + (int64_t)bhq * D;
    #pragma unroll
    for (int c = 0; c < 8; ++c) {
        if (c < n_chunks) out_ptr[c * 32 + lane] = acc[c] * inv_l;
    }
}

struct SplitKScratch { float* buf = nullptr; size_t cap_floats = 0; };
static SplitKScratch g_splitk_scratch[16];
static float* get_splitk_scratch(int dev_id, size_t need_floats) {
    int idx = (dev_id >= 0 && dev_id < 16) ? dev_id : 0;
    SplitKScratch& sc = g_splitk_scratch[idx];
    if (sc.cap_floats < need_floats) {
        if (sc.buf != nullptr) cudaFree(sc.buf);
        size_t alloc_f = (need_floats * 3) / 2 + 4096;
        cudaMalloc(&sc.buf, alloc_f * sizeof(float));
        sc.cap_floats = alloc_f;
    }
    return sc.buf;
}

extern "C" {
void launch_flash_u8_kv_dp4a(
    const float* Q,
    const uint8_t* kb_q0, const uint8_t* kb_s, const void* kb_min,
    const uint8_t* kr_q0, const uint8_t* kr_q1, const uint8_t* kr_s,
    const uint8_t* v_q0, const uint8_t* v_s, const void* v_min,
    const float* k_raw, const float* v_raw,
    float* OUT,
    int B, int Hq, int Hk, int Tq, int nb, int raw_start, int T_raw, int total_tk, int D, int rd,
    int past_offset, int is_causal, float attn_scale, cudaStream_t stream
) {
    const int BHq = B * Hq;
    if (Tq == 1 && nb >= 16 && BHq <= 512) {
        int num_splits = nb / 4;
        if (num_splits > 64) num_splits = 64;
        if (num_splits < 4) num_splits = 4;
        while (num_splits > 4 && (BHq * num_splits) > 4096) num_splits >>= 1;
        int dev_id = 0;
        cudaGetDevice(&dev_id);
        size_t sz_ml = (size_t)BHq * num_splits;
        size_t sz_o  = sz_ml * (size_t)D;
        float* base = get_splitk_scratch(dev_id, sz_ml * 2 + sz_o);
        float* pm = base;
        float* pl = base + sz_ml;
        float* po = base + sz_ml * 2;
        dim3 block(32), grid(num_splits, BHq);
        flash_u8_kv_dp4a_splitk_kernel<<<grid, block, 0, stream>>>(
            Q, kb_q0, kb_s, reinterpret_cast<const __half*>(kb_min),
            kr_q0, kr_q1, kr_s, v_q0, v_s, reinterpret_cast<const __half*>(v_min),
            k_raw, v_raw, pm, pl, po, B, Hq, Hk, nb, raw_start, T_raw, total_tk, D, rd,
            past_offset, is_causal, attn_scale, num_splits
        );
        flash_u8_kv_splitk_combine_kernel<<<dim3(BHq), dim3(32), 0, stream>>>(
            pm, pl, po, OUT, BHq, num_splits, D
        );
        return;
    }
    dim3 block(32), grid(Tq, BHq);
    flash_u8_kv_dp4a_kernel<<<grid, block, 0, stream>>>(
        Q, kb_q0, kb_s, reinterpret_cast<const __half*>(kb_min),
        kr_q0, kr_q1, kr_s, v_q0, v_s, reinterpret_cast<const __half*>(v_min),
        k_raw, v_raw, OUT, B, Hq, Hk, Tq, nb, raw_start, T_raw, total_tk, D, rd,
        past_offset, is_causal, attn_scale
    );
}
}
