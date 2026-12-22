// [AllINT4 Kit v3.1] Native Kunlunxin P800 Hardware INT4 Tensor Core Backend (xblas::fc_fusion<int4_t>)
//   - Strictly single-card compute (ZERO XCCL / communication touched, ZERO FP64!)
//   - Executes Group-128 INT4 x INT4 GEMM directly on P800 hardware INT4 Tensor Cores (sblk={1, 128})
//   - Supports 2M-Batched-Slice Single-Weight-Fetch ([A0; A1] x W0 in ONE hardware xblas call!)
//   - Supports Batched INT4 x INT4 MatMul for Softmax Attention QK^T, PV, and Gated DeltaNet!
#include <array>
#include <cstdint>
#include <cstdio>
#include <mutex>
#include <unordered_map>
#include <vector>
#include "xpu/runtime.h"
#include "xpu/xdnn.h"
#include "xblas_legacy_api.h"

namespace xblas = baidu::xpu::xblas;
namespace xdnn  = baidu::xpu::api;

static std::mutex g_ctx_mu;
static std::unordered_map<int, xdnn::Context*> g_ctxs;

static xdnn::Context* get_ctx(int dev_id, void* stream_ptr) {
    xpu_set_device(dev_id);
    std::lock_guard<std::mutex> lk(g_ctx_mu);
    auto it = g_ctxs.find(dev_id);
    xdnn::Context* ctx = nullptr;
    if (it == g_ctxs.end()) {
        xpu_set_device(dev_id);
        ctx = xdnn::create_context();
        g_ctxs[dev_id] = ctx;
    } else {
        ctx = it->second;
    }
    if (stream_ptr != nullptr) {
        ctx->xpu_stream = reinterpret_cast<XPUStream>(stream_ptr);
    }
    return ctx;
}

extern "C" {

// Single-slice Group-blk INT4 x INT4 GEMM:
//   A_u4: [M, K/2] uint8 (2's-complement signed int4 nibbles: lo=even, hi=odd)
//   SA:   [M, K/blk] float32 group scales (E5M3 decoded)
//   B_u4: [N, K/2] uint8 (2's-complement signed int4 nibbles)
//   SB:   [N, K/blk] float32 group scales (E5M3 decoded)
//   D_f16:[M, N] float16 output (alpha * sum_g SA[m,g]*SB[n,g]*dot(A,B) + beta * D_f16)
//   Note: xblas divides scales by 7*7=49 internally, so pass alpha_mult=49.0f * extra_factor!
int launch_p800_fc_int4_grp(
    const void* A_u4, const void* SA,
    const void* B_u4, const void* SB,
    void* D_f16,
    int M, int N, int K, int blk,
    float alpha, float beta,
    int dev_id, void* stream_ptr
) {
    xdnn::Context* ctx = get_ctx(dev_id, stream_ptr);
    int G = K / blk;
    std::array<int64_t, 2> a_sh{M, K}, a_st{K, 1}, a_sb{1, blk}, a_ss{M, G}, a_sst{G, 1};
    std::array<int64_t, 2> b_sh{N, K}, b_st{K, 1}, b_sb{1, blk}, b_ss{N, G}, b_sst{G, 1};
    xblas::NdScaleTensor<2, const ::int4_t, const float> tA{
        reinterpret_cast<const ::int4_t*>(A_u4), nullptr, a_sh, a_st,
        reinterpret_cast<const float*>(SA), a_sb, a_ss, a_sst};
    xblas::NdScaleTensor<2, const ::int4_t, const float> tB{
        reinterpret_cast<const ::int4_t*>(B_u4), nullptr, b_sh, b_st,
        reinterpret_cast<const float*>(SB), b_sb, b_ss, b_sst};
    xblas::FcFusionTensor<const float16> tC{
        reinterpret_cast<const float16*>(D_f16), nullptr, M, N, N, false};
    xblas::FcFusionTensor<float16> tD{
        reinterpret_cast<float16*>(D_f16), nullptr, M, N, N, false};
    xblas::FcFusionDescV2<::int4_t, float, float> desc{false, true, alpha, beta, nullptr};
    xblas::FcFusionEpilogueV3<float> epi{xdnn::Activation_t::LINEAR, nullptr, nullptr, nullptr};
    return xblas::fc_fusion<2, ::int4_t, float, 2, ::int4_t, float, float16, float16, ::int4_t, float, float, float>(
        ctx, tA, tB, tC, tD, desc, epi);
}

// Batched INT4 x INT4 MatMul (for Attention QK^T, PV, DeltaNet):
//   A_u4: [Batch, M, K/2] uint8 (2's-complement int4 nibbles, K % 32 == 0)
//   B_u4: [Batch, N, K/2] uint8 (2's-complement int4 nibbles)
//   onesA:[M] float32 (all 1.0f), onesB:[N] float32 (all 1.0f)
//   D_f16:[Batch, M, N] float16
int launch_p800_batched_int4_mm(
    const void* A_u4, const void* B_u4,
    const void* onesA, const void* onesB,
    void* D_f16,
    int Batch, int M, int N, int K,
    float alpha,
    int dev_id, void* stream_ptr
) {
    xdnn::Context* ctx = get_ctx(dev_id, stream_ptr);
    const uint8_t* pA = reinterpret_cast<const uint8_t*>(A_u4);
    const uint8_t* pB = reinterpret_cast<const uint8_t*>(B_u4);
    uint16_t* pD = reinterpret_cast<uint16_t*>(D_f16);
    size_t strideA = (size_t)M * (K / 2);
    size_t strideB = (size_t)N * (K / 2);
    size_t strideD = (size_t)M * N;
    std::array<int64_t, 2> a_sh{M, K}, a_st{K, 1}, a_sb{1, K}, a_ss{M, 1}, a_sst{1, 1};
    std::array<int64_t, 2> b_sh{N, K}, b_st{K, 1}, b_sb{1, K}, b_ss{N, 1}, b_sst{1, 1};
    xblas::FcFusionDescV2<::int4_t, float, float> desc{false, true, alpha, 0.0f, nullptr};
    xblas::FcFusionEpilogueV3<float> epi{xdnn::Activation_t::LINEAR, nullptr, nullptr, nullptr};
    for (int b = 0; b < Batch; ++b) {
        xblas::NdScaleTensor<2, const ::int4_t, const float> tA{
            reinterpret_cast<const ::int4_t*>(pA + (size_t)b * strideA), nullptr, a_sh, a_st,
            reinterpret_cast<const float*>(onesA), a_sb, a_ss, a_sst};
        xblas::NdScaleTensor<2, const ::int4_t, const float> tB{
            reinterpret_cast<const ::int4_t*>(pB + (size_t)b * strideB), nullptr, b_sh, b_st,
            reinterpret_cast<const float*>(onesB), b_sb, b_ss, b_sst};
        xblas::FcFusionTensor<const float16> tC{
            reinterpret_cast<const float16*>(pD + (size_t)b * strideD), nullptr, M, N, N, false};
        xblas::FcFusionTensor<float16> tD{
            reinterpret_cast<float16*>(pD + (size_t)b * strideD), nullptr, M, N, N, false};
        int rc = xblas::fc_fusion<2, ::int4_t, float, 2, ::int4_t, float, float16, float16, ::int4_t, float, float, float>(
            ctx, tA, tB, tC, tD, desc, epi);
        if (rc != 0) return rc;
    }
    return 0;
}


static inline int _run_fc_i4_blk128(
    xdnn::Context* ctx,
    const void* A_u4, const void* SA,
    const void* B_u4, const void* SB,
    void* D_f16, int m_eff, int N, int K,
    float alpha
) {
    int G = K / 128;
    std::array<int64_t, 2> a_sh{m_eff, K}, a_st{K, 1}, a_sb{1, 128}, a_ss{m_eff, G}, a_sst{G, 1};
    std::array<int64_t, 2> b_sh{N, K}, b_st{K, 1}, b_sb{1, 128}, b_ss{N, G}, b_sst{G, 1};
    xblas::NdScaleTensor<2, const ::int4_t, const float> tA{
        reinterpret_cast<const ::int4_t*>(A_u4), nullptr, a_sh, a_st,
        reinterpret_cast<const float*>(SA), a_sb, a_ss, a_sst};
    xblas::NdScaleTensor<2, const ::int4_t, const float> tB{
        reinterpret_cast<const ::int4_t*>(B_u4), nullptr, b_sh, b_st,
        reinterpret_cast<const float*>(SB), b_sb, b_ss, b_sst};
    xblas::FcFusionTensor<const float16> tC{
        reinterpret_cast<const float16*>(D_f16), nullptr, m_eff, N, N, false};
    xblas::FcFusionTensor<float16> tD{
        reinterpret_cast<float16*>(D_f16), nullptr, m_eff, N, N, false};
    xblas::FcFusionDescV2<::int4_t, float, float> desc{false, true, alpha, 0.0f, nullptr};
    xblas::FcFusionEpilogueV3<float> epi{xdnn::Activation_t::LINEAR, nullptr, nullptr, nullptr};
    return xblas::fc_fusion<2, ::int4_t, float, 2, ::int4_t, float, float16, float16, ::int4_t, float, float, float>(
        ctx, tA, tB, tC, tD, desc, epi);
}

// [v4.3] Exact orthogonal Walsh-Hadamard transform (H_128 in {+1,-1}/sqrt(128)) in 1 C++ xdnn::fc call
int launch_p800_fwht128_xdnn(
    const void* x_f16, const void* h128_f16, void* y_f16,
    int MG, int dev_id, void* stream_ptr
) {
    xdnn::Context* ctx = get_ctx(dev_id, stream_ptr);
    return xdnn::fc<float16, float16, float16, float>(
        ctx,
        reinterpret_cast<const float16*>(x_f16),
        reinterpret_cast<const float16*>(h128_f16),
        reinterpret_cast<float16*>(y_f16),
        MG, 128, 128,
        false, false,
        nullptr, nullptr, nullptr
    );
}

// [v4.3] Single-entry C++ fused TriPhase GEMM + epilogue (eliminates ~18 Python->XPU dispatches/linear!)
// ws_f16: reusable [4*M, N] fp16 scratch buffer (slot0=[0..2MN), slot1=[2MN..4MN))
int launch_p800_triphase_fused(
    const void* p01_w2, const void* sx01_w2,
    const void* w2_w0, const void* w2_w1, const void* w2_sw, int n_w2,
    const void* p01_c2, const void* sx01_c2,
    const void* c2_w0, const void* c2_sw, int n_c2,
    const void* p0_c1, const void* sx0_c1,
    const void* c1_w0, const void* c1_sw, int n_c1,
    const void* bias_out_dtype,
    void* ws_f16,
    void* out_buf,
    int out_is_bf16,
    int M, int N,
    int dev_id, void* stream_ptr
) {
    xdnn::Context* ctx = get_ctx(dev_id, stream_ptr);
    const float down = 4.0f;
    const float a_base = 49.0f / down;
    float16* s0 = reinterpret_cast<float16*>(ws_f16);
    int64_t MN = (int64_t)M * (int64_t)N;
    float16* s1 = s0 + 2 * MN;
    bool has_acc = false;
    int rc = 0;

    if (n_w2 > 0) {
        rc = _run_fc_i4_blk128(ctx, p01_w2, sx01_w2, w2_w0, w2_sw, s0, 2 * M, N, n_w2, a_base);
        if (rc != 0) return rc;
        has_acc = true;
        rc = _run_fc_i4_blk128(ctx, p01_w2, sx01_w2, w2_w1, w2_sw, s1, 2 * M, N, n_w2, a_base / 16.0f);
        if (rc != 0) return rc;
        rc = xdnn::add<float16>(ctx, s0, s1, s0, 2 * MN);
        if (rc != 0) return rc;
    }
    if (n_c2 > 0) {
        float16* dst = has_acc ? s1 : s0;
        rc = _run_fc_i4_blk128(ctx, p01_c2, sx01_c2, c2_w0, c2_sw, dst, 2 * M, N, n_c2, a_base);
        if (rc != 0) return rc;
        if (has_acc) {
            rc = xdnn::add<float16>(ctx, s0, s1, s0, 2 * MN);
            if (rc != 0) return rc;
        }
        has_acc = true;
    }
    if (has_acc) {
        rc = xdnn::add<float16>(ctx, s0, s0 + MN, s0, MN);
        if (rc != 0) return rc;
    }
    if (n_c1 > 0) {
        float16* dst = has_acc ? s1 : s0;
        rc = _run_fc_i4_blk128(ctx, p0_c1, sx0_c1, c1_w0, c1_sw, dst, M, N, n_c1, a_base);
        if (rc != 0) return rc;
        if (has_acc) {
            rc = xdnn::add<float16>(ctx, s0, s1, s0, MN);
            if (rc != 0) return rc;
        }
    }
    rc = xdnn::scale<float16>(ctx, s0, s0, MN, false, down, 0.0f);
    if (rc != 0) return rc;

    if (out_is_bf16) {
        bfloat16* y = reinterpret_cast<bfloat16*>(out_buf);
        rc = xdnn::cast<float16, bfloat16>(ctx, s0, y, MN);
        if (rc != 0) return rc;
        if (bias_out_dtype != nullptr) {
            rc = xdnn::broadcast_add<bfloat16>(ctx, y, reinterpret_cast<const bfloat16*>(bias_out_dtype), y, {M, N}, {N});
            if (rc != 0) return rc;
        }
    } else {
        float16* y = reinterpret_cast<float16*>(out_buf);
        rc = xdnn::copy<float16>(ctx, s0, y, MN);
        if (rc != 0) return rc;
        if (bias_out_dtype != nullptr) {
            rc = xdnn::broadcast_add<float16>(ctx, y, reinterpret_cast<const float16*>(bias_out_dtype), y, {M, N}, {N});
            if (rc != 0) return rc;
        }
    }
    return 0;
}

} // extern "C"
