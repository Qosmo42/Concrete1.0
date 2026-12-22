// [W41-P800] Fused Kernel A Prototype on Kunlunxin P800 Native C++ (xdnn+xblas):
//   "2M-Batched-Slice Single-Weight-Fetch Decode": concatenates [A0; A1] along M -> [2M, K]
//   and calls xblas::fc_fusion<int4_t> ONCE so W4 is fetched from HBM ONLY ONCE for both slices!
//   Then merges output rows Y = Y[0:M] + Y[M:2M]/16 on-device!
//   Also benchmarks continuous b_A sweep (W4.50 x A_{4.50..8.06}) at M in {1, 2, 4, 8, 16, 32, 128, 512}!
//   Strictly single-card compute (zero XCCL / communication touched).
#include <array>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <functional>
#include <string>
#include <vector>
#include "xpu/runtime.h"
#include "xpu/xdnn.h"
#include "xblas_legacy_api.h"

namespace xblas = baidu::xpu::xblas;
namespace xdnn  = baidu::xpu::api;
using int4_t = ::int4_t;

struct Shape { std::string name; int N; int K; int mult; };
struct ModelSpec { std::string name; int layers; std::vector<Shape> shapes; };

static int round128(int x) { return ((x + 127) / 128) * 128; }

static double bench_ms(xdnn::Context* ctx, std::function<int()> fn, int warmup = 6, int iters = 25) {
    for (int i = 0; i < warmup; ++i) { int r = fn(); if (r != 0) return -1.0 * r; }
    xpu_wait(ctx->xpu_stream);
    auto t0 = std::chrono::high_resolution_clock::now();
    for (int i = 0; i < iters; ++i) { int r = fn(); if (r != 0) return -1.0 * r; }
    xpu_wait(ctx->xpu_stream);
    auto t1 = std::chrono::high_resolution_clock::now();
    return std::chrono::duration<double, std::milli>(t1 - t0).count() / iters;
}

template <typename TA, typename TB, typename TC, typename TD, typename TCOMP>
static int call_fc(xdnn::Context* ctx, const void* dA, const void* dB, void* dC, void* dD,
                   const void* dSA, const void* dSB, int M, int N, int K, bool use_scales) {
    std::array<int64_t, 2> a_shape{M, K}, a_stride{K, 1};
    std::array<int64_t, 2> a_sblk = use_scales ? std::array<int64_t, 2>{1, K} : std::array<int64_t, 2>{M, K};
    std::array<int64_t, 2> a_sshape = use_scales ? std::array<int64_t, 2>{M, 1} : std::array<int64_t, 2>{1, 1};
    std::array<int64_t, 2> a_sstride{1, 1};
    std::array<int64_t, 2> b_shape{N, K}, b_stride{K, 1};
    std::array<int64_t, 2> b_sblk = use_scales ? std::array<int64_t, 2>{1, K} : std::array<int64_t, 2>{N, K};
    std::array<int64_t, 2> b_sshape = use_scales ? std::array<int64_t, 2>{N, 1} : std::array<int64_t, 2>{1, 1};
    std::array<int64_t, 2> b_sstride{1, 1};
    xblas::NdScaleTensor<2, const TA, const float> tA{
        reinterpret_cast<const TA*>(dA), nullptr, a_shape, a_stride,
        use_scales ? reinterpret_cast<const float*>(dSA) : nullptr, a_sblk, a_sshape, a_sstride};
    xblas::NdScaleTensor<2, const TB, const float> tB{
        reinterpret_cast<const TB*>(dB), nullptr, b_shape, b_stride,
        use_scales ? reinterpret_cast<const float*>(dSB) : nullptr, b_sblk, b_sshape, b_sstride};
    xblas::FcFusionTensor<const TC> tC{reinterpret_cast<const TC*>(dC), nullptr, M, N, N, false};
    xblas::FcFusionTensor<TD> tD{reinterpret_cast<TD*>(dD), nullptr, M, N, N, false};
    xblas::FcFusionDescV2<TCOMP, float, float> desc{false, true, 1.0f, 0.0f, nullptr};
    xblas::FcFusionEpilogueV3<float> epi{xdnn::Activation_t::LINEAR, nullptr, nullptr, nullptr};
    return xblas::fc_fusion<2, TA, float, 2, TB, float, TC, TD, TCOMP, float, float, float>(ctx, tA, tB, tC, tD, desc, epi);
}

int main() {
    xpu_set_device(0);
    xdnn::Context* ctx = xdnn::create_context();
    std::vector<ModelSpec> models = {
        {"Qwen3-8B", 36, {{"qkv", 6144, 4096, 1}, {"o", 4096, 4096, 1}, {"gu", 24576, 4096, 1}, {"dn", 4096, 12288, 1}}},
        {"Llama-3.1-8B", 32, {{"qkv", 6144, 4096, 1}, {"o", 4096, 4096, 1}, {"gu", 28672, 4096, 1}, {"dn", 4096, 14336, 1}}},
    };
    std::vector<int> Ms = {1, 2, 4, 8, 16, 32, 128, 512};
    const double rho = 0.109375; // 4.50b

    std::string out_path = "./p800_xblas_2m_bench.json";
    std::ofstream ofs(out_path);
    ofs << "{\n  \"device\": \"Kunlunxin P800 OAM 96GB (Native C++ xdnn+xblas, Single-Card Compute)\",\n";
    ofs << "  \"kernel_a_trick\": \"2M-Batched-Slice Single-Weight-Fetch: packs [A0; A1] as [2M, K_w45] and calls xblas::fc_fusion<int4_t> ONCE so W4 is fetched from HBM ONCE instead of twice, then adds Y[0:M] + Y[M:2M]!\",\n";
    ofs << "  \"models\": {\n";

    for (size_t mi = 0; mi < models.size(); ++mi) {
        const auto& m = models[mi];
        printf("\n=== [W41-P800 Fused Kernel A: 2M-Batched-Slice Single-Weight-Fetch] %s (%dL) ===\n", m.name.c_str(), m.layers);
        ofs << "    \"" << m.name << "\": {\"layers\": " << m.layers << ", \"rows\": [\n";
        for (size_t bi = 0; bi < Ms.size(); ++bi) {
            int M = Ms[bi];
            int M2 = 2 * M;
            double fp16=0, i8=0, w45_a45=0, w45_a8_unfused=0, w45_a8_fused2M=0, w8_a8_par3t=0;
            for (const auto& sh : m.shapes) {
                int N = sh.N, K = sh.K;
                int hot_g = int(std::round((K / 128) * rho));
                int K_sym = K + 2 * hot_g * 128; // 1.22K
                int K_w45 = K + hot_g * 128;     // 1.11K (physical W4.50 width!)
                int maxK = round128(std::max({K, K_sym, K_w45}));

                void *dAf=0,*dBf=0,*dA8=0,*dB8=0,*dA4=0,*dA4b=0,*dA4_2M=0,*dB4=0,*dB4b=0,*dC=0,*dD=0,*dD2=0,*dD2M=0,*dSA=0,*dSA2M=0,*dSB=0;
                xpu_malloc(&dAf, size_t(M2)*maxK*2); xpu_malloc(&dBf, size_t(N)*maxK*2);
                xpu_malloc(&dA8, size_t(M2)*maxK);   xpu_malloc(&dB8, size_t(N)*maxK);
                xpu_malloc(&dA4, size_t(M)*maxK/2);  xpu_malloc(&dA4b, size_t(M)*maxK/2);
                xpu_malloc(&dA4_2M, size_t(M2)*maxK/2);
                xpu_malloc(&dB4, size_t(N)*maxK/2);  xpu_malloc(&dB4b, size_t(N)*maxK/2);
                xpu_malloc(&dC, size_t(M2)*N*2);     xpu_malloc(&dD, size_t(M)*N*2);
                xpu_malloc(&dD2, size_t(M)*N*2);     xpu_malloc(&dD2M, size_t(M2)*N*2);
                xpu_malloc(&dSA, size_t(M)*4);       xpu_malloc(&dSA2M, size_t(M2)*4);
                xpu_malloc(&dSB, size_t(N)*4);
                std::vector<float> hSA(M, 0.01f), hSA2M(M2, 0.01f), hSB(N, 0.01f);
                for (int r = M; r < M2; ++r) hSA2M[r] = 0.01f / 16.0f; // low slice scale s/16!
                xpu_memcpy(dSA, hSA.data(), M*4, XPUMemcpyKind::XPU_HOST_TO_DEVICE);
                xpu_memcpy(dSA2M, hSA2M.data(), M2*4, XPUMemcpyKind::XPU_HOST_TO_DEVICE);
                xpu_memcpy(dSB, hSB.data(), N*4, XPUMemcpyKind::XPU_HOST_TO_DEVICE);

                auto run_q = [&](const void* src, int m_rows, int kc) -> int {
                    if (kc <= 8192) return xdnn::quant2d<float16>(ctx, (const float16*)src, (int8_t*)dA8, (float*)dSA2M, m_rows, kc);
                    int h = kc / 2;
                    int e = xdnn::quant2d<float16>(ctx, (const float16*)src, (int8_t*)dA8, (float*)dSA2M, m_rows, h);
                    return e ? e : xdnn::quant2d<float16>(ctx, (const float16*)src + size_t(m_rows)*h, (int8_t*)dA8 + size_t(m_rows)*h, (float*)dSA2M, m_rows, kc - h);
                };

                double mult = double(sh.mult) * double(m.layers);
                fp16 += bench_ms(ctx, [&]() { return call_fc<float16,float16,float16,float16,float16>(ctx, dAf, dBf, dC, dD, 0, 0, M, N, K, false); }) * mult;
                i8   += bench_ms(ctx, [&]() { int e = run_q(dAf, M, K); return e ? e : call_fc<int8_t,int8_t,float16,float16,int8_t>(ctx, dA8, dB8, dC, dD, dSA, dSB, M, N, K, true); }) * mult;

                // 1. Symmetric W4.50 x A4.50 (1.22K)
                w45_a45 += bench_ms(ctx, [&]() {
                    int e = run_q(dAf, M, K); if (e) return e;
                    e = xdnn::cast<int8_t,int8_t>(ctx, (const int8_t*)dA8, (int8_t*)dA4, int64_t(M)*K_sym/2); if (e) return e;
                    return call_fc<int4_t,int4_t,float16,float16,int4_t>(ctx, dA4, dB4, dC, dD, dSA, dSB, M, N, K_sym, true);
                }) * mult;

                // 2. Unfused 2-call W4.50 x A8.06 (reads W4 from HBM TWICE!)
                w45_a8_unfused += bench_ms(ctx, [&]() {
                    int e = run_q(dAf, M, K); if (e) return e;
                    e = xdnn::cast<int8_t,int8_t>(ctx, (const int8_t*)dA8, (int8_t*)dA4, int64_t(M)*K_w45/2); if (e) return e;
                    e = xdnn::cast<int8_t,int8_t>(ctx, (const int8_t*)dA8, (int8_t*)dA4b, int64_t(M)*K/2); if (e) return e;
                    e = call_fc<int4_t,int4_t,float16,float16,int4_t>(ctx, dA4, dB4, dC, dD, dSA, dSB, M, N, K_w45, true); if (e) return e;
                    e = call_fc<int4_t,int4_t,float16,float16,int4_t>(ctx, dA4b, dB4, dC, dD2, dSA, dSB, M, N, K, true); if (e) return e;
                    return xdnn::add<float16>(ctx, (const float16*)dD, (const float16*)dD2, (float16*)dD, int64_t(M)*N);
                }) * mult;

                // 3. FUSED KERNEL A: 2M-Batched-Slice Single-Weight-Fetch W4.50 x A8.06!
                //    Reads W4 (width K_w45) from HBM ONLY ONCE across [A0; A1] ([2M, K_w45]) + merges Y[0:M] + Y[M:2M]!
                w45_a8_fused2M += bench_ms(ctx, [&]() {
                    int e = run_q(dAf, M, K); if (e) return e;
                    e = xdnn::cast<int8_t,int8_t>(ctx, (const int8_t*)dA8, (int8_t*)dA4_2M, int64_t(M2)*K_w45/2); if (e) return e;
                    e = call_fc<int4_t,int4_t,float16,float16,int4_t>(ctx, dA4_2M, dB4, dC, dD2M, dSA2M, dSB, M2, N, K_w45, true); if (e) return e;
                    return xdnn::add<float16>(ctx, (const float16*)dD2M, (const float16*)dD2M + size_t(M)*N, (float16*)dD, int64_t(M)*N);
                }) * mult;

                // 4. Symmetric W8.06 x A8.06 Par3T (3K)
                w8_a8_par3t += bench_ms(ctx, [&]() {
                    int e = run_q(dAf, M, K); if (e) return e;
                    e = xdnn::cast<int8_t,int8_t>(ctx, (const int8_t*)dA8, (int8_t*)dA4, int64_t(M)*K/2); if (e) return e;
                    e = xdnn::cast<int8_t,int8_t>(ctx, (const int8_t*)dA8, (int8_t*)dA4b, int64_t(M)*K/2); if (e) return e;
                    e = call_fc<int4_t,int4_t,float16,float16,int4_t>(ctx, dA4, dB4, dC, dD, dSA, dSB, M, N, K, true); if (e) return e;
                    e = call_fc<int4_t,int4_t,float16,float16,int4_t>(ctx, dA4, dB4b, dC, dD2, dSA, dSB, M, N, K, true); if (e) return e;
                    e = xdnn::add<float16>(ctx, (const float16*)dD, (const float16*)dD2, (float16*)dD, int64_t(M)*N); if (e) return e;
                    e = call_fc<int4_t,int4_t,float16,float16,int4_t>(ctx, dA4b, dB4, dC, dD2, dSA, dSB, M, N, K, true); if (e) return e;
                    return xdnn::add<float16>(ctx, (const float16*)dD, (const float16*)dD2, (float16*)dD, int64_t(M)*N);
                }) * mult;

                xpu_free(dAf); xpu_free(dBf); xpu_free(dA8); xpu_free(dB8);
                xpu_free(dA4); xpu_free(dA4b); xpu_free(dA4_2M); xpu_free(dB4); xpu_free(dB4b);
                xpu_free(dC); xpu_free(dD); xpu_free(dD2); xpu_free(dD2M);
                xpu_free(dSA); xpu_free(dSA2M); xpu_free(dSB);
            }
            printf("  M=%3d | FP16=%5.2f INT8=%5.2f | W4.5xA4.5=%5.2f | W4.5xA8: Unfused=%5.2f -> FUSED_2M=%5.2fms (%.2fx vs Unfused, %.2fx vs FP16, %.2fx vs INT8!) | Par3T=%5.2f\n",
                   M, fp16, i8, w45_a45, w45_a8_unfused, w45_a8_fused2M,
                   w45_a8_unfused/w45_a8_fused2M, fp16/w45_a8_fused2M, i8/w45_a8_fused2M, w8_a8_par3t);
            fflush(stdout);
            ofs << "      {\"M\": " << M << ", \"fp16_ms\": " << fp16 << ", \"int8_ms\": " << i8
                << ", \"w45_a45_ms\": " << w45_a45
                << ", \"w45_a8_unfused_ms\": " << w45_a8_unfused
                << ", \"w45_a8_fused2M_ms\": " << w45_a8_fused2M
                << ", \"w8_a8_par3t_ms\": " << w8_a8_par3t
                << ", \"fused2M_vs_unfused\": " << (w45_a8_unfused / w45_a8_fused2M)
                << ", \"fused2M_vs_fp16\": " << (fp16 / w45_a8_fused2M)
                << ", \"fused2M_vs_int8\": " << (i8 / w45_a8_fused2M)
                << ", \"fused2M_vs_par3t\": " << (w8_a8_par3t / w45_a8_fused2M)
                << ", \"fused2M_tok_s\": " << (1000.0 * M / w45_a8_fused2M)
                << ", \"fp16_tok_s\": " << (1000.0 * M / fp16)
                << "}" << (bi + 1 < Ms.size() ? "," : "") << "\n";
        }
        ofs << "    ]}" << (mi + 1 < models.size() ? "," : "") << "\n";
    }
    ofs << "  }\n}\n";
    ofs.close();
    printf("\n=== [W41-P800 Fused Kernel A] DONE -> %s ===\n", out_path.c_str());
    return 0;
}
