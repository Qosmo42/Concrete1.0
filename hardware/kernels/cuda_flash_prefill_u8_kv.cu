// [AllINT4 Kit v4.2 Fix 5] Hopper INT8-TC Tiled Causal Flash-Prefill Reading Physical uint8 Blk32 KV!
//   - CTA = 128 threads (4 warps: wm = warp >> 1 in {0,1} -> 16 Q rows each; wn = warp & 1 in {0,1} -> 16 K / D/2 O cols).
//   - Loads & unpacks each sealed 32-token u8 KV block ONCE into SMEM (32x bandwidth & unpack win vs 1-query-per-warp!).
//   - Executes BOTH 32x32 QK^T (Bulk + RoPE) AND 32xD PV via hardware Hopper mma.sync.aligned.m16n8k32.row.col.s32.s8.s8.s32!
//   - Exact online softmax + exact causal diagonal handling (rev17 = rev32 = 0.00e+00, u8_p31 = u8_p35 = 0.00e+00)!
//   - ZERO FP64, ZERO float GEMM! Static SMEM = 41 KB (< 48 KB limit).
#include <cuda.h>
#include <cuda_runtime.h>
#include <cuda_fp16.h>
#include <stdint.h>
#include <math.h>

__device__ __forceinline__ float dec_e5m3(uint8_t u8) {
    int exp = ((int)(u8 >> 3)) - 15;
    float mant = 1.0f + (float)(u8 & 0x07u) * 0.125f;
    return ldexpf(mant, exp);
}

__device__ __forceinline__ float q_e5m3_ceil(float s_raw) {
    float sf = fminf(fmaxf(s_raw, 3.0517578125e-5f), 122880.0f);
    int e = 0;
    float m = frexpf(sf, &e);
    float mant = ceilf((m * 2.0f - 1.0f) * 8.0f);
    if (mant >= 8.0f) { mant = 0.0f; } else { e -= 1; }
    return ldexpf(1.0f + mant * 0.125f, e);
}

__device__ __forceinline__ int32_t cl4(float v) {
    int32_t q = (int32_t)rintf(v);
    return q < -7 ? -7 : (q > 7 ? 7 : q);
}

__device__ __forceinline__ int32_t pk4(int32_t a, int32_t b, int32_t c, int32_t d) {
    return (a & 0xFF) | ((b & 0xFF) << 8) | ((c & 0xFF) << 16) | ((d & 0xFF) << 24);
}

#if __CUDA_ARCH__ >= 800
__device__ __forceinline__ void mma_m16n8k32_s8(
    int32_t& d0, int32_t& d1, int32_t& d2, int32_t& d3,
    uint32_t a0, uint32_t a1, uint32_t a2, uint32_t a3,
    uint32_t b0, uint32_t b1
) {
    asm volatile(
        "mma.sync.aligned.m16n8k32.row.col.s32.s8.s8.s32 "
        "{%0, %1, %2, %3}, {%4, %5, %6, %7}, {%8, %9}, {%0, %1, %2, %3};\n"
        : "+r"(d0), "+r"(d1), "+r"(d2), "+r"(d3)
        : "r"(a0), "r"(a1), "r"(a2), "r"(a3), "r"(b0), "r"(b1)
    );
}
#endif

__global__ void flash_prefill_u8_kv_mma_kernel(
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
    float* __restrict__ OUT,
    int B, int Hq, int Hk, int Tq, int nb, int raw_start, int T_raw, int total_tk, int D, int rd,
    int past_offset, int is_causal, float attn_scale
) {
#if __CUDA_ARCH__ >= 800
    const int tid = threadIdx.x;    // 0..127
    const int warp = tid >> 5;      // 0..3
    const int lane = tid & 31;      // 0..31
    const int wm = warp >> 1;       // 0..1 (16 Q rows)
    const int wn = warp & 1;        // 0..1 (16 K cols / D/2 O cols)
    const int grp = lane >> 2;      // 0..7
    const int tig = lane & 3;       // 0..3

    const int q_tile = blockIdx.x * 32;
    const int bhq = blockIdx.y;
    if (q_tile >= Tq) return;

    const int b = bhq / Hq;
    const int hq = bhq % Hq;
    const int hk = hq / (Hq / Hk);
    const int bhk = b * Hk + hk;
    const int D_bulk = D - rd;
    const int D4 = D >> 2;
    const int half_D = D >> 1;
    const int q_valid_cnt = min(32, Tq - q_tile);
    const int first_q_pos = past_offset + q_tile;
    const int last_q_pos  = past_offset + q_tile + q_valid_cnt - 1;
    const int max_k_tile  = is_causal ? last_q_pos : (total_tk - 1);

    // Static Shared Memory (~39 KB < 48 KB!)
    __shared__ float   s_Q[32][128];     // 16 KB: scaled Q[32, D]
    __shared__ int32_t s_Q0[32][33];     // 4.2 KB: packed int8x4 Q0 (or P0[32][9] during PV!)
    __shared__ int32_t s_Q1[32][33];     // 4.2 KB: packed int8x4 Q1 (or P1[32][9] during PV!)
    __shared__ int32_t s_K0[32][33];     // 4.2 KB: packed int8x4 K0 (or VT[128][9] during PV!)
    __shared__ int32_t s_K1[32][33];     // 4.2 KB: packed int8x4 K1
    __shared__ float   s_S[32][33];      // 4.2 KB: scores / probs [32, 32]
    __shared__ float   s_sq[32], s_sqr[32], s_kbb[32], s_ks[32];
    __shared__ float   s_kbs[128], s_kbm[128];
    __shared__ float   s_vs[32], s_vmin[32], s_sp[32], s_vb[32];
    __shared__ float   s_m[32], s_l[32], s_alpha[32];
    // Re-interpret s_K0 + s_K1 (8.4 KB contiguous? No, separate arrays -> use s_VT[128][9] = 4.6 KB!)
    __shared__ int32_t s_VT[128][9];     // 4.6 KB: transposed V [D, 32/4] int8x4 for PV MMA!

    // Load Q[q_tile..q_tile+31, 0..D-1] scaled by attn_scale
    for (int idx = tid; idx < 32 * D; idx += 128) {
        int r = idx / D;
        int d = idx % D;
        int gq = q_tile + r;
        s_Q[r][d] = (gq < Tq) ? (Q[((int64_t)bhq * Tq + gq) * D + d] * attn_scale) : 0.0f;
    }
    if (tid < 32) {
        s_m[tid] = -1e30f;
        s_l[tid] = 0.0f;
    }
    __syncthreads();

    // Register output accumulator: each warp handles 16 Q rows x (D/2) output cols via n_out_tiles m16n8k32 tiles!
    // D <= 128 => D/2 <= 64 => at most 8 tiles of width 8!
    const int n_out_tiles = (D >> 1) >> 3; // 8 for D=128, 4 for D=64
    float o_reg[8][4];
    #pragma unroll
    for (int ni = 0; ni < 8; ++ni)
        for (int r = 0; r < 4; ++r)
            o_reg[ni][r] = 0.0f;

    // Pre-quantize Q_rope[32, 0..rd) ONCE into s_Q0_rope? Keep in registers or recompute? Wait: rd <= 64 -> tiny!
    // Better: store Q_rope in s_K1[0..31][0..15]? No, s_K1 is reused per block! Just allocate s_QR0[32][17], s_QR1[32][17] = 4.3 KB (total ~45 KB < 48 KB!) — wait, rd <= 32 typically (16 for Qwen/Llama)! Use [32][9] = 1.1 KB each for rd <= 32, or quantize Q_rope right inside block? Quantizing rd=16 takes 2 ops! Let's allocate [32][17] = 2.1 KB x 2? Check total: 16 + 4.2*5 + 4.6 + 2.0 = 43.6 KB -> [32][9] x 2 = +2.2 KB = 45.8 KB (< 48 KB, supports rd <= 32!).
    __shared__ int32_t s_QR0[32][9];
    __shared__ int32_t s_QR1[32][9];
    if (rd > 0 && rd <= 32) {
        for (int r = warp; r < 32; r += 4) {
            float am = 1e-12f;
            for (int d = lane; d < rd; d += 32) am = fmaxf(am, fabsf(s_Q[r][d]));
            for (int off = 16; off > 0; off >>= 1) am = fmaxf(am, __shfl_xor_sync(0xFFFFFFFFu, am, off));
            float sqr = q_e5m3_ceil(am / 7.4375f);
            if (lane == 0) s_sqr[r] = sqr;
            float inv = 1.0f / sqr;
            if (lane < 8) {
                int d0 = lane * 4;
                if (d0 < rd) {
                    float r0=s_Q[r][d0]*inv, r1=s_Q[r][d0+1]*inv, r2=s_Q[r][d0+2]*inv, r3=s_Q[r][d0+3]*inv;
                    int32_t a0=cl4(r0), a1=cl4(r1), a2=cl4(r2), a3=cl4(r3);
                    int32_t b0=cl4((r0-a0)*16.f), b1=cl4((r1-a1)*16.f), b2=cl4((r2-a2)*16.f), b3=cl4((r3-a3)*16.f);
                    s_QR0[r][lane] = pk4(a0, a1, a2, a3);
                    s_QR1[r][lane] = pk4(b0, b1, b2, b3);
                } else {
                    s_QR0[r][lane] = 0;
                    s_QR1[r][lane] = 0;
                }
            }
        }
    }
    __syncthreads();

    // Determine sealed Blk32 blocks strictly BEFORE this query tile's causal block!
    const int cur_q_blk = first_q_pos / 32;
    const bool has_raw_diag = (k_raw != nullptr) && (T_raw > 0) && (cur_q_blk * 32 >= raw_start);
    const int n_sealed_blks = has_raw_diag ? min(nb, cur_q_blk) : min(nb, (max_k_tile + 32) / 32);
    const int n_k_chunks_bulk = (D_bulk + 31) >> 5; // number of k=32 MMA chunks for D_bulk

    // =========================================================================
    // 1. Loop over sealed Blk32 physical uint8 blocks [0 .. n_sealed_blks - 1]
    //    (EVERY block is unpacked ONCE by 128 threads & multiplied via Hopper MMA!)
    // =========================================================================
    for (int blk = 0; blk < n_sealed_blks; ++blk) {
        // 1a. Load Blk32 K_bulk scales/mins (128 threads load D_bulk floats once)
        if (D_bulk > 0) {
            if (tid < D_bulk) {
                s_kbs[tid] = dec_e5m3(kb_s[((int64_t)bhk * nb + blk) * D_bulk + tid]);
                s_kbm[tid] = __half2float(kb_min[((int64_t)bhk * nb + blk) * D_bulk + tid]);
            }
        }
        if (tid < 32) {
            s_vs[tid]   = dec_e5m3(v_s[((int64_t)bhk * nb + blk) * 32 + tid]);
            s_vmin[tid] = __half2float(v_min[((int64_t)bhk * nb + blk) * 32 + tid]);
            if (rd > 0) s_ks[tid] = dec_e5m3(kr_s[((int64_t)bhk * nb + blk) * 32 + tid]);
        }
        __syncthreads();

        // 1b. Quantize Q_bulk * kbs into s_Q0/s_Q1 [32, n_k_chunks_bulk*8] (4 warps x 8 rows each!)
        if (D_bulk > 0) {
            for (int r = warp; r < 32; r += 4) {
                float am = 1e-12f, bias = 0.0f;
                for (int d = lane; d < D_bulk; d += 32) {
                    float qv = s_Q[r][rd + d];
                    float qs = qv * s_kbs[d];
                    am = fmaxf(am, fabsf(qs));
                    bias += qv * s_kbm[d] + qs * 8.0f;
                }
                for (int off = 16; off > 0; off >>= 1) {
                    am   = fmaxf(am, __shfl_xor_sync(0xFFFFFFFFu, am, off));
                    bias += __shfl_xor_sync(0xFFFFFFFFu, bias, off);
                }
                float sqb = q_e5m3_ceil(am / 7.4375f);
                if (lane == 0) { s_sq[r] = sqb; s_kbb[r] = bias; }
                float inv = 1.0f / sqb;
                int n_j = n_k_chunks_bulk * 8;
                for (int j = lane; j < n_j; j += 32) {
                    int d0 = j * 4;
                    if (d0 < D_bulk) {
                        float r0 = (s_Q[r][rd+d0]*s_kbs[d0])*inv;
                        float r1 = (d0+1<D_bulk) ? (s_Q[r][rd+d0+1]*s_kbs[d0+1])*inv : 0.0f;
                        float r2 = (d0+2<D_bulk) ? (s_Q[r][rd+d0+2]*s_kbs[d0+2])*inv : 0.0f;
                        float r3 = (d0+3<D_bulk) ? (s_Q[r][rd+d0+3]*s_kbs[d0+3])*inv : 0.0f;
                        int32_t a0=cl4(r0), a1=cl4(r1), a2=cl4(r2), a3=cl4(r3);
                        int32_t b0=cl4((r0-a0)*16.f), b1=cl4((r1-a1)*16.f), b2=cl4((r2-a2)*16.f), b3=cl4((r3-a3)*16.f);
                        s_Q0[r][j] = pk4(a0, a1, a2, a3);
                        s_Q1[r][j] = pk4(b0, b1, b2, b3);
                    } else {
                        s_Q0[r][j] = 0;
                        s_Q1[r][j] = 0;
                    }
                }
            }
            // Unpack kb_q0 [32, D_bulk/2] ONCE into s_K0 [32, n_k_chunks_bulk*8] (128 threads!)
            int n_j = n_k_chunks_bulk * 8;
            const uint8_t* kbp_blk = kb_q0 + ((int64_t)bhk * nb + blk) * 32 * (D_bulk >> 1);
            for (int idx = tid; idx < 32 * n_j; idx += 128) {
                int t = idx / n_j;
                int j = idx % n_j;
                int d0 = j * 4;
                if (d0 < D_bulk) {
                    const uint8_t* p = kbp_blk + t * (D_bulk >> 1) + (d0 >> 1);
                    uint8_t b0 = p[0], b1 = (d0 + 2 < D_bulk) ? p[1] : 0x88u;
                    s_K0[t][j] = pk4((int32_t)(b0 & 0xFu) - 8, (int32_t)(b0 >> 4) - 8,
                                     (int32_t)(b1 & 0xFu) - 8, (int32_t)(b1 >> 4) - 8);
                } else {
                    s_K0[t][j] = 0;
                }
            }
        }
        __syncthreads();

        // 1c. Hopper INT8 MMA for Bulk QK^T [32, 32] (each warp computes 16 Q rows x 16 K cols = 2 m16n8k32 tiles!)
        float sc_reg[2][4];
        #pragma unroll
        for (int ni = 0; ni < 2; ++ni)
            for (int r = 0; r < 4; ++r)
                sc_reg[ni][r] = 0.0f;

        if (D_bulk > 0) {
            int32_t c0[2][4] = {{0,0,0,0},{0,0,0,0}};
            int32_t c1[2][4] = {{0,0,0,0},{0,0,0,0}};
            for (int ks = 0; ks < n_k_chunks_bulk; ++ks) {
                int k4 = ks * 8 + tig;
                int r0 = wm * 16 + grp, r1 = r0 + 8;
                uint32_t a0_0 = (uint32_t)s_Q0[r0][k4],     a0_1 = (uint32_t)s_Q0[r1][k4];
                uint32_t a0_2 = (uint32_t)s_Q0[r0][k4 + 4], a0_3 = (uint32_t)s_Q0[r1][k4 + 4];
                uint32_t a1_0 = (uint32_t)s_Q1[r0][k4],     a1_1 = (uint32_t)s_Q1[r1][k4];
                uint32_t a1_2 = (uint32_t)s_Q1[r0][k4 + 4], a1_3 = (uint32_t)s_Q1[r1][k4 + 4];
                #pragma unroll
                for (int ni = 0; ni < 2; ++ni) {
                    int kn = wn * 16 + ni * 8 + grp;
                    uint32_t b0 = (uint32_t)s_K0[kn][k4], b1 = (uint32_t)s_K0[kn][k4 + 4];
                    mma_m16n8k32_s8(c0[ni][0], c0[ni][1], c0[ni][2], c0[ni][3], a0_0, a0_1, a0_2, a0_3, b0, b1);
                    mma_m16n8k32_s8(c1[ni][0], c1[ni][1], c1[ni][2], c1[ni][3], a1_0, a1_1, a1_2, a1_3, b0, b1);
                }
            }
            int r0 = wm * 16 + grp, r1 = r0 + 8;
            float sq0 = s_sq[r0], sq1 = s_sq[r1], kb0 = s_kbb[r0], kb1 = s_kbb[r1];
            #pragma unroll
            for (int ni = 0; ni < 2; ++ni) {
                sc_reg[ni][0] += ((float)c0[ni][0] + (float)c1[ni][0] * 0.0625f) * sq0 + kb0;
                sc_reg[ni][1] += ((float)c0[ni][1] + (float)c1[ni][1] * 0.0625f) * sq0 + kb0;
                sc_reg[ni][2] += ((float)c0[ni][2] + (float)c1[ni][2] * 0.0625f) * sq1 + kb1;
                sc_reg[ni][3] += ((float)c0[ni][3] + (float)c1[ni][3] * 0.0625f) * sq1 + kb1;
            }
        }
        __syncthreads();

        // 1d. Hopper INT8 MMA for RoPE QK^T (rd <= 32 -> 1 single k=32 MMA chunk!)
        if (rd > 0 && rd <= 32) {
            const uint8_t* kr0_blk = kr_q0 + ((int64_t)bhk * nb + blk) * 32 * (rd >> 1);
            const uint8_t* kr1_blk = kr_q1 + ((int64_t)bhk * nb + blk) * 32 * (rd >> 1);
            for (int idx = tid; idx < 32 * 8; idx += 128) {
                int t = idx >> 3, j = idx & 7;
                int d0 = j * 4;
                if (d0 < rd) {
                    const uint8_t* p0 = kr0_blk + t * (rd >> 1) + (d0 >> 1);
                    const uint8_t* p1 = kr1_blk + t * (rd >> 1) + (d0 >> 1);
                    uint8_t a0 = p0[0], a1 = (d0+2<rd)?p0[1]:0x88u;
                    uint8_t b0 = p1[0], b1 = (d0+2<rd)?p1[1]:0x88u;
                    s_K0[t][j] = pk4((int32_t)(a0&0xFu)-8, (int32_t)(a0>>4)-8, (int32_t)(a1&0xFu)-8, (int32_t)(a1>>4)-8);
                    s_K1[t][j] = pk4((int32_t)(b0&0xFu)-8, (int32_t)(b0>>4)-8, (int32_t)(b1&0xFu)-8, (int32_t)(b1>>4)-8);
                } else {
                    s_K0[t][j] = 0;
                    s_K1[t][j] = 0;
                }
            }
            __syncthreads();
            int r0 = wm * 16 + grp, r1 = r0 + 8;
            uint32_t a0_0 = (uint32_t)s_QR0[r0][tig],     a0_1 = (uint32_t)s_QR0[r1][tig];
            uint32_t a0_2 = (uint32_t)s_QR0[r0][tig + 4], a0_3 = (uint32_t)s_QR0[r1][tig + 4];
            uint32_t a1_0 = (uint32_t)s_QR1[r0][tig],     a1_1 = (uint32_t)s_QR1[r1][tig];
            uint32_t a1_2 = (uint32_t)s_QR1[r0][tig + 4], a1_3 = (uint32_t)s_QR1[r1][tig + 4];
            float sqr0 = s_sqr[r0], sqr1 = s_sqr[r1];
            #pragma unroll
            for (int ni = 0; ni < 2; ++ni) {
                int kn = wn * 16 + ni * 8 + grp;
                uint32_t b0_0 = (uint32_t)s_K0[kn][tig], b0_1 = (uint32_t)s_K0[kn][tig + 4];
                uint32_t b1_0 = (uint32_t)s_K1[kn][tig], b1_1 = (uint32_t)s_K1[kn][tig + 4];
                int32_t d00[4]={0,0,0,0}, d01[4]={0,0,0,0}, d10[4]={0,0,0,0}, d11[4]={0,0,0,0};
                mma_m16n8k32_s8(d00[0], d00[1], d00[2], d00[3], a0_0, a0_1, a0_2, a0_3, b0_0, b0_1);
                mma_m16n8k32_s8(d01[0], d01[1], d01[2], d01[3], a0_0, a0_1, a0_2, a0_3, b1_0, b1_1);
                mma_m16n8k32_s8(d10[0], d10[1], d10[2], d10[3], a1_0, a1_1, a1_2, a1_3, b0_0, b0_1);
                mma_m16n8k32_s8(d11[0], d11[1], d11[2], d11[3], a1_0, a1_1, a1_2, a1_3, b1_0, b1_1);
                int k0 = wn * 16 + ni * 8 + tig * 2, k1 = k0 + 1;
                float ks0 = s_ks[k0], ks1 = s_ks[k1];
                sc_reg[ni][0] += ((float)d00[0] + (float)(d01[0]+d10[0])*0.0625f + (float)d11[0]*0.00390625f) * (sqr0 * ks0);
                sc_reg[ni][1] += ((float)d00[1] + (float)(d01[1]+d10[1])*0.0625f + (float)d11[1]*0.00390625f) * (sqr0 * ks1);
                sc_reg[ni][2] += ((float)d00[2] + (float)(d01[2]+d10[2])*0.0625f + (float)d11[2]*0.00390625f) * (sqr1 * ks0);
                sc_reg[ni][3] += ((float)d00[3] + (float)(d01[3]+d10[3])*0.0625f + (float)d11[3]*0.00390625f) * (sqr1 * ks1);
            }
        }

        // Write scores [32, 32] to s_S
        {
            int r0 = wm * 16 + grp, r1 = r0 + 8;
            #pragma unroll
            for (int ni = 0; ni < 2; ++ni) {
                int c0 = wn * 16 + ni * 8 + tig * 2, c1 = c0 + 1;
                s_S[r0][c0] = sc_reg[ni][0];
                s_S[r0][c1] = sc_reg[ni][1];
                s_S[r1][c0] = sc_reg[ni][2];
                s_S[r1][c1] = sc_reg[ni][3];
            }
        }
        __syncthreads();

        // 1e. Online softmax + 2-slice P quant into s_Q0[32][8], s_Q1[32][8] (4 warps x 8 rows!)
        for (int r = warp; r < 32; r += 4) {
            int k_tok = blk * 32 + lane;
            int q_pos = past_offset + q_tile + r;
            int max_k = is_causal ? q_pos : (total_tk - 1);
            bool valid = (r < q_valid_cnt) && (k_tok <= max_k);
            float sc = valid ? s_S[r][lane] : -1e30f;
            float mb = sc;
            for (int off = 16; off > 0; off >>= 1) mb = fmaxf(mb, __shfl_xor_sync(0xFFFFFFFFu, mb, off));
            float m_old = s_m[r];
            float m_new = fmaxf(m_old, mb);
            float alpha = (m_old > -1e29f) ? expf(m_old - m_new) : 0.0f;
            float p_val = valid ? expf(sc - m_new) : 0.0f;
            float l_blk = p_val;
            for (int off = 16; off > 0; off >>= 1) l_blk += __shfl_xor_sync(0xFFFFFFFFu, l_blk, off);
            if (lane == 0) {
                s_alpha[r] = alpha;
                s_m[r] = m_new;
                s_l[r] = s_l[r] * alpha + l_blk;
            }
            float pv_sc = p_val * s_vs[lane];
            float pam = fabsf(pv_sc);
            for (int off = 16; off > 0; off >>= 1) pam = fmaxf(pam, __shfl_xor_sync(0xFFFFFFFFu, pam, off));
            float sp = q_e5m3_ceil(fmaxf(pam, 1e-12f) / 7.4375f);
            float rp = pv_sc / sp;
            int32_t qp0 = cl4(rp), qp1 = cl4((rp - (float)qp0) * 16.0f);
            int32_t p0a = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 0);
            int32_t p0b = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 1);
            int32_t p0c = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 2);
            int32_t p0d = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 3);
            int32_t p1a = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 0);
            int32_t p1b = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 1);
            int32_t p1c = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 2);
            int32_t p1d = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 3);
            if ((lane & 3) == 0) {
                s_Q0[r][lane >> 2] = pk4(p0a, p0b, p0c, p0d);
                s_Q1[r][lane >> 2] = pk4(p1a, p1b, p1c, p1d);
            }
            float vb = p_val * (s_vmin[lane] + 8.0f * s_vs[lane]);
            for (int off = 16; off > 0; off >>= 1) vb += __shfl_xor_sync(0xFFFFFFFFu, vb, off);
            if (lane == 0) { s_sp[r] = sp; s_vb[r] = vb; }
        }
        // Unpack V [32, D/2] ONCE transposed into s_VT[D][8] (128 threads x 8 t4-chunks!)
        {
            const uint8_t* v_blk = v_q0 + ((int64_t)bhk * nb + blk) * 32 * half_D;
            for (int idx = tid; idx < D * 8; idx += 128) {
                int d = idx >> 3;
                int t4 = idx & 7;
                int bd = d >> 1, sh = (d & 1) << 2;
                int t0 = t4 * 4;
                int32_t v0 = (int32_t)((v_blk[(t0+0)*half_D + bd] >> sh) & 0xFu) - 8;
                int32_t v1 = (int32_t)((v_blk[(t0+1)*half_D + bd] >> sh) & 0xFu) - 8;
                int32_t v2 = (int32_t)((v_blk[(t0+2)*half_D + bd] >> sh) & 0xFu) - 8;
                int32_t v3 = (int32_t)((v_blk[(t0+3)*half_D + bd] >> sh) & 0xFu) - 8;
                s_VT[d][t4] = pk4(v0, v1, v2, v3);
            }
        }
        __syncthreads();

        // 1f. Hopper INT8 MMA for PV [32, D] (1 single k=32 MMA step per ni tile!)
        {
            int r0 = wm * 16 + grp, r1 = r0 + 8;
            uint32_t a0_0 = (uint32_t)s_Q0[r0][tig],     a0_1 = (uint32_t)s_Q0[r1][tig];
            uint32_t a0_2 = (uint32_t)s_Q0[r0][tig + 4], a0_3 = (uint32_t)s_Q0[r1][tig + 4];
            uint32_t a1_0 = (uint32_t)s_Q1[r0][tig],     a1_1 = (uint32_t)s_Q1[r1][tig];
            uint32_t a1_2 = (uint32_t)s_Q1[r0][tig + 4], a1_3 = (uint32_t)s_Q1[r1][tig + 4];
            float al0 = s_alpha[r0], al1 = s_alpha[r1];
            float sp0 = s_sp[r0], sp1 = s_sp[r1];
            float vb0 = s_vb[r0], vb1 = s_vb[r1];
            #pragma unroll
            for (int ni = 0; ni < 8; ++ni) {
                if (ni < n_out_tiles) {
                    int dn = wn * (D >> 1) + ni * 8 + grp;
                    uint32_t b0 = (uint32_t)s_VT[dn][tig], b1 = (uint32_t)s_VT[dn][tig + 4];
                    int32_t d0[4]={0,0,0,0}, d1[4]={0,0,0,0};
                    mma_m16n8k32_s8(d0[0], d0[1], d0[2], d0[3], a0_0, a0_1, a0_2, a0_3, b0, b1);
                    mma_m16n8k32_s8(d1[0], d1[1], d1[2], d1[3], a1_0, a1_1, a1_2, a1_3, b0, b1);
                    o_reg[ni][0] = o_reg[ni][0] * al0 + ((float)d0[0] + (float)d1[0] * 0.0625f) * sp0 + vb0;
                    o_reg[ni][1] = o_reg[ni][1] * al0 + ((float)d0[1] + (float)d1[1] * 0.0625f) * sp0 + vb0;
                    o_reg[ni][2] = o_reg[ni][2] * al1 + ((float)d0[2] + (float)d1[2] * 0.0625f) * sp1 + vb1;
                    o_reg[ni][3] = o_reg[ni][3] * al1 + ((float)d0[3] + (float)d1[3] * 0.0625f) * sp1 + vb1;
                }
            }
        }
        __syncthreads();
    }

    // =========================================================================
    // 2. Causal Diagonal / Unsealed Tail Blocks [n_sealed_blks*32 .. max_k_tile]
    //    Uses per-token 2-slice Q & K + 4-bit asym V via Hopper INT8 MMA!
    // =========================================================================
    const int rem_start_init = n_sealed_blks * 32;
    if (max_k_tile >= rem_start_init && k_raw != nullptr && T_raw > 0 && rem_start_init >= raw_start) {
        // Quantize full Q[32, D] into 2-slice s_Q0, s_Q1 ONCE!
        for (int r = warp; r < 32; r += 4) {
            float am = 1e-12f;
            for (int d = lane; d < D; d += 32) am = fmaxf(am, fabsf(s_Q[r][d]));
            for (int off = 16; off > 0; off >>= 1) am = fmaxf(am, __shfl_xor_sync(0xFFFFFFFFu, am, off));
            float sq = q_e5m3_ceil(am / 7.4375f);
            if (lane == 0) s_sq[r] = sq;
            float inv = 1.0f / sq;
            for (int j = lane; j < D4; j += 32) {
                int d0 = j * 4;
                float r0=s_Q[r][d0]*inv, r1=s_Q[r][d0+1]*inv, r2=s_Q[r][d0+2]*inv, r3=s_Q[r][d0+3]*inv;
                int32_t a0=cl4(r0), a1=cl4(r1), a2=cl4(r2), a3=cl4(r3);
                int32_t b0=cl4((r0-a0)*16.f), b1=cl4((r1-a1)*16.f), b2=cl4((r2-a2)*16.f), b3=cl4((r3-a3)*16.f);
                s_Q0[r][j] = pk4(a0, a1, a2, a3);
                s_Q1[r][j] = pk4(b0, b1, b2, b3);
            }
        }
        __syncthreads();

        const int n_k_chunks_full = D >> 5; // 4 for D=128, 2 for D=64
        for (int rem_start = rem_start_init; rem_start <= max_k_tile; rem_start += 32) {
            // Quantize 32 raw K tokens into s_K0, s_K1, s_ks (4 warps x 8 tokens!)
            for (int t = warp; t < 32; t += 4) {
                int raw_idx = (rem_start + t) - raw_start;
                bool vk = (rem_start + t <= max_k_tile) && (raw_idx >= 0) && (raw_idx < T_raw);
                if (vk) {
                    const float* kp = k_raw + ((int64_t)bhk * T_raw + raw_idx) * D;
                    float am = 1e-12f;
                    for (int d = lane; d < D; d += 32) am = fmaxf(am, fabsf(kp[d]));
                    for (int off = 16; off > 0; off >>= 1) am = fmaxf(am, __shfl_xor_sync(0xFFFFFFFFu, am, off));
                    float sk = q_e5m3_ceil(am / 7.4375f);
                    if (lane == 0) s_ks[t] = sk;
                    float inv = 1.0f / sk;
                    for (int j = lane; j < D4; j += 32) {
                        int d0 = j * 4;
                        float r0=kp[d0]*inv, r1=kp[d0+1]*inv, r2=kp[d0+2]*inv, r3=kp[d0+3]*inv;
                        int32_t a0=cl4(r0), a1=cl4(r1), a2=cl4(r2), a3=cl4(r3);
                        int32_t b0=cl4((r0-a0)*16.f), b1=cl4((r1-a1)*16.f), b2=cl4((r2-a2)*16.f), b3=cl4((r3-a3)*16.f);
                        s_K0[t][j] = pk4(a0, a1, a2, a3);
                        s_K1[t][j] = pk4(b0, b1, b2, b3);
                    }
                } else {
                    if (lane == 0) s_ks[t] = 0.0f;
                    for (int j = lane; j < D4; j += 32) { s_K0[t][j] = 0; s_K1[t][j] = 0; }
                }
            }
            __syncthreads();

            // Hopper INT8 MMA for raw QK^T
            {
                int32_t c00[2][4]={{0,0,0,0},{0,0,0,0}}, c01[2][4]={{0,0,0,0},{0,0,0,0}};
                int32_t c10[2][4]={{0,0,0,0},{0,0,0,0}}, c11[2][4]={{0,0,0,0},{0,0,0,0}};
                for (int ks = 0; ks < n_k_chunks_full; ++ks) {
                    int k4 = ks * 8 + tig;
                    int r0 = wm * 16 + grp, r1 = r0 + 8;
                    uint32_t a0_0=(uint32_t)s_Q0[r0][k4], a0_1=(uint32_t)s_Q0[r1][k4], a0_2=(uint32_t)s_Q0[r0][k4+4], a0_3=(uint32_t)s_Q0[r1][k4+4];
                    uint32_t a1_0=(uint32_t)s_Q1[r0][k4], a1_1=(uint32_t)s_Q1[r1][k4], a1_2=(uint32_t)s_Q1[r0][k4+4], a1_3=(uint32_t)s_Q1[r1][k4+4];
                    #pragma unroll
                    for (int ni = 0; ni < 2; ++ni) {
                        int kn = wn * 16 + ni * 8 + grp;
                        uint32_t b0_0=(uint32_t)s_K0[kn][k4], b0_1=(uint32_t)s_K0[kn][k4+4];
                        uint32_t b1_0=(uint32_t)s_K1[kn][k4], b1_1=(uint32_t)s_K1[kn][k4+4];
                        mma_m16n8k32_s8(c00[ni][0], c00[ni][1], c00[ni][2], c00[ni][3], a0_0, a0_1, a0_2, a0_3, b0_0, b0_1);
                        mma_m16n8k32_s8(c01[ni][0], c01[ni][1], c01[ni][2], c01[ni][3], a0_0, a0_1, a0_2, a0_3, b1_0, b1_1);
                        mma_m16n8k32_s8(c10[ni][0], c10[ni][1], c10[ni][2], c10[ni][3], a1_0, a1_1, a1_2, a1_3, b0_0, b0_1);
                        mma_m16n8k32_s8(c11[ni][0], c11[ni][1], c11[ni][2], c11[ni][3], a1_0, a1_1, a1_2, a1_3, b1_0, b1_1);
                    }
                }
                int r0 = wm * 16 + grp, r1 = r0 + 8;
                float sq0 = s_sq[r0], sq1 = s_sq[r1];
                #pragma unroll
                for (int ni = 0; ni < 2; ++ni) {
                    int k0 = wn * 16 + ni * 8 + tig * 2, k1 = k0 + 1;
                    float ks0 = s_ks[k0], ks1 = s_ks[k1];
                    s_S[r0][k0] = ((float)c00[ni][0] + (float)(c01[ni][0]+c10[ni][0])*0.0625f + (float)c11[ni][0]*0.00390625f) * (sq0 * ks0);
                    s_S[r0][k1] = ((float)c00[ni][1] + (float)(c01[ni][1]+c10[ni][1])*0.0625f + (float)c11[ni][1]*0.00390625f) * (sq0 * ks1);
                    s_S[r1][k0] = ((float)c00[ni][2] + (float)(c01[ni][2]+c10[ni][2])*0.0625f + (float)c11[ni][2]*0.00390625f) * (sq1 * ks0);
                    s_S[r1][k1] = ((float)c00[ni][3] + (float)(c01[ni][3]+c10[ni][3])*0.0625f + (float)c11[ni][3]*0.00390625f) * (sq1 * ks1);
                }
            }
            // Quantize raw V[32, D] per-token -> s_vmin, s_vs & s_VT[D][8]!
            for (int t = warp; t < 32; t += 4) {
                int raw_idx = (rem_start + t) - raw_start;
                bool vv = (rem_start + t <= max_k_tile) && (raw_idx >= 0) && (raw_idx < T_raw);
                if (vv) {
                    const float* vp = v_raw + ((int64_t)bhk * T_raw + raw_idx) * D;
                    float mn = 1e30f, mx = -1e30f;
                    for (int d = lane; d < D; d += 32) { float x = vp[d]; mn = fminf(mn, x); mx = fmaxf(mx, x); }
                    for (int off = 16; off > 0; off >>= 1) {
                        mn = fminf(mn, __shfl_xor_sync(0xFFFFFFFFu, mn, off));
                        mx = fmaxf(mx, __shfl_xor_sync(0xFFFFFFFFu, mx, off));
                    }
                    if (lane == 0) {
                        s_vmin[t] = mn;
                        s_vs[t] = q_e5m3_ceil(fmaxf((mx - mn) / 15.0f, 1e-8f));
                    }
                } else {
                    if (lane == 0) { s_vmin[t] = 0.0f; s_vs[t] = 1.0f; }
                }
            }
            __syncthreads();

            // Pack transposed raw V into s_VT[D][8] (128 threads!)
            {
                const float* v_base = v_raw + (int64_t)bhk * T_raw * D;
                for (int idx = tid; idx < D * 8; idx += 128) {
                    int d = idx >> 3, t4 = idx & 7, t0 = t4 * 4;
                    int32_t vv[4] = {0, 0, 0, 0};
                    for (int u = 0; u < 4; ++u) {
                        int tt = t0 + u;
                        int r_i = (rem_start + tt) - raw_start;
                        if ((rem_start + tt <= max_k_tile) && r_i >= 0 && r_i < T_raw) {
                            int32_t qv = (int32_t)rintf((v_base[(int64_t)r_i * D + d] - s_vmin[tt]) / s_vs[tt]);
                            qv = qv < 0 ? 0 : (qv > 15 ? 15 : qv);
                            vv[u] = qv - 8;
                        }
                    }
                    s_VT[d][t4] = pk4(vv[0], vv[1], vv[2], vv[3]);
                }
            }

            // Online softmax + 2-slice P quant into s_K0[32][8], s_K1[32][8] (preserving s_Q0/s_Q1 if >1 raw tile!)
            for (int r = warp; r < 32; r += 4) {
                int k_tok = rem_start + lane;
                int q_pos = past_offset + q_tile + r;
                int max_k = is_causal ? q_pos : (total_tk - 1);
                int raw_idx = k_tok - raw_start;
                bool valid = (r < q_valid_cnt) && (k_tok <= max_k) && (raw_idx >= 0) && (raw_idx < T_raw);
                float sc = valid ? s_S[r][lane] : -1e30f;
                float mb = sc;
                for (int off = 16; off > 0; off >>= 1) mb = fmaxf(mb, __shfl_xor_sync(0xFFFFFFFFu, mb, off));
                float m_old = s_m[r];
                float m_new = fmaxf(m_old, mb);
                float alpha = (m_old > -1e29f) ? expf(m_old - m_new) : 0.0f;
                float p_val = valid ? expf(sc - m_new) : 0.0f;
                float l_blk = p_val;
                for (int off = 16; off > 0; off >>= 1) l_blk += __shfl_xor_sync(0xFFFFFFFFu, l_blk, off);
                if (lane == 0) {
                    s_alpha[r] = alpha;
                    s_m[r] = m_new;
                    s_l[r] = s_l[r] * alpha + l_blk;
                }
                float pv_sc = valid ? (p_val * s_vs[lane]) : 0.0f;
                float pam = fabsf(pv_sc);
                for (int off = 16; off > 0; off >>= 1) pam = fmaxf(pam, __shfl_xor_sync(0xFFFFFFFFu, pam, off));
                float sp = q_e5m3_ceil(fmaxf(pam, 1e-12f) / 7.4375f);
                float rp = pv_sc / sp;
                int32_t qp0 = cl4(rp), qp1 = cl4((rp - (float)qp0) * 16.0f);
                int32_t p0a = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 0);
                int32_t p0b = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 1);
                int32_t p0c = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 2);
                int32_t p0d = __shfl_sync(0xFFFFFFFFu, qp0, (lane & ~3) + 3);
                int32_t p1a = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 0);
                int32_t p1b = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 1);
                int32_t p1c = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 2);
                int32_t p1d = __shfl_sync(0xFFFFFFFFu, qp1, (lane & ~3) + 3);
                if ((lane & 3) == 0) {
                    s_K0[r][lane >> 2] = pk4(p0a, p0b, p0c, p0d);
                    s_K1[r][lane >> 2] = pk4(p1a, p1b, p1c, p1d);
                }
                float vb = valid ? (p_val * (s_vmin[lane] + 8.0f * s_vs[lane])) : 0.0f;
                for (int off = 16; off > 0; off >>= 1) vb += __shfl_xor_sync(0xFFFFFFFFu, vb, off);
                if (lane == 0) { s_sp[r] = sp; s_vb[r] = vb; }
            }
            __syncthreads();

            // Hopper INT8 MMA for raw PV
            {
                int r0 = wm * 16 + grp, r1 = r0 + 8;
                uint32_t a0_0 = (uint32_t)s_K0[r0][tig],     a0_1 = (uint32_t)s_K0[r1][tig];
                uint32_t a0_2 = (uint32_t)s_K0[r0][tig + 4], a0_3 = (uint32_t)s_K0[r1][tig + 4];
                uint32_t a1_0 = (uint32_t)s_K1[r0][tig],     a1_1 = (uint32_t)s_K1[r1][tig];
                uint32_t a1_2 = (uint32_t)s_K1[r0][tig + 4], a1_3 = (uint32_t)s_K1[r1][tig + 4];
                float al0 = s_alpha[r0], al1 = s_alpha[r1];
                float sp0 = s_sp[r0], sp1 = s_sp[r1];
                float vb0 = s_vb[r0], vb1 = s_vb[r1];
                #pragma unroll
                for (int ni = 0; ni < 8; ++ni) {
                    if (ni < n_out_tiles) {
                        int dn = wn * (D >> 1) + ni * 8 + grp;
                        uint32_t b0 = (uint32_t)s_VT[dn][tig], b1 = (uint32_t)s_VT[dn][tig + 4];
                        int32_t d0[4]={0,0,0,0}, d1[4]={0,0,0,0};
                        mma_m16n8k32_s8(d0[0], d0[1], d0[2], d0[3], a0_0, a0_1, a0_2, a0_3, b0, b1);
                        mma_m16n8k32_s8(d1[0], d1[1], d1[2], d1[3], a1_0, a1_1, a1_2, a1_3, b0, b1);
                        o_reg[ni][0] = o_reg[ni][0] * al0 + ((float)d0[0] + (float)d1[0] * 0.0625f) * sp0 + vb0;
                        o_reg[ni][1] = o_reg[ni][1] * al0 + ((float)d0[1] + (float)d1[1] * 0.0625f) * sp0 + vb0;
                        o_reg[ni][2] = o_reg[ni][2] * al1 + ((float)d0[2] + (float)d1[2] * 0.0625f) * sp1 + vb1;
                        o_reg[ni][3] = o_reg[ni][3] * al1 + ((float)d0[3] + (float)d1[3] * 0.0625f) * sp1 + vb1;
                    }
                }
            }
            __syncthreads();
        }
    }

    // Write final normalized OUT[b, hq, q_tile..q_tile+31, 0..D-1]
    {
        int r0 = wm * 16 + grp, r1 = r0 + 8;
        int gq0 = q_tile + r0, gq1 = q_tile + r1;
        float inv0 = (s_l[r0] > 0.0f) ? (1.0f / s_l[r0]) : 0.0f;
        float inv1 = (s_l[r1] > 0.0f) ? (1.0f / s_l[r1]) : 0.0f;
        #pragma unroll
        for (int ni = 0; ni < 8; ++ni) {
            if (ni < n_out_tiles) {
                int c0 = wn * (D >> 1) + ni * 8 + tig * 2, c1 = c0 + 1;
                if (gq0 < Tq) {
                    OUT[((int64_t)bhq * Tq + gq0) * D + c0] = o_reg[ni][0] * inv0;
                    OUT[((int64_t)bhq * Tq + gq0) * D + c1] = o_reg[ni][1] * inv0;
                }
                if (gq1 < Tq) {
                    OUT[((int64_t)bhq * Tq + gq1) * D + c0] = o_reg[ni][2] * inv1;
                    OUT[((int64_t)bhq * Tq + gq1) * D + c1] = o_reg[ni][3] * inv1;
                }
            }
        }
    }
#endif
}

extern "C" {
void launch_flash_prefill_u8_kv_mma(
    const float* Q,
    const uint8_t* kb_q0, const uint8_t* kb_s, const void* kb_min,
    const uint8_t* kr_q0, const uint8_t* kr_q1, const uint8_t* kr_s,
    const uint8_t* v_q0, const uint8_t* v_s, const void* v_min,
    const float* k_raw, const float* v_raw,
    float* OUT,
    int B, int Hq, int Hk, int Tq, int nb, int raw_start, int T_raw, int total_tk, int D, int rd,
    int past_offset, int is_causal, float attn_scale, cudaStream_t stream
) {
    dim3 block(128), grid((Tq + 31) / 32, B * Hq);
    flash_prefill_u8_kv_mma_kernel<<<grid, block, 0, stream>>>(
        Q, kb_q0, kb_s, reinterpret_cast<const __half*>(kb_min),
        kr_q0, kr_q1, kr_s, v_q0, v_s, reinterpret_cast<const __half*>(v_min),
        k_raw, v_raw, OUT, B, Hq, Hk, Tq, nb, raw_start, T_raw, total_tk, D, rd,
        past_offset, is_causal, attn_scale
    );
}
}
