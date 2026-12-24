// SPDX-License-Identifier: AGPL-3.0-only
// Glimmer sandwich normalization. Match the v1.7.5 1024-thread, two-float4
// accumulation order so that the second reduction sees the rounded FP32 residual.
// This kernel never changes the attention window or the number of verified rows.
#include <cuda_runtime.h>
#include <cuda_bf16.h>
#include <cuda_fp16.h>
#include <cstdint>

__device__ __forceinline__ float warp_sum(float v) {
#pragma unroll
    for (int i = 16; i; i >>= 1)
        v += __shfl_xor_sync(0xffffffff, v, i);
    return v;
}
__device__ __forceinline__ float inv_rms(float* a, float* s, float eps) {
    int t = threadIdx.x;
    float sum = 0;
#pragma unroll
    for (int i = 0; i < 8; i++)
        sum = fmaf(a[i], a[i], sum);
    sum = warp_sum(sum);
    if (!(t & 31))
        s[t >> 5] = sum;
    __syncthreads();
    sum = warp_sum(s[t & 31]);
    return rsqrtf(sum / 6656.0f + eps);
}
template <bool add, bool next>
__global__ __launch_bounds__(1024) void norm_pair(const float* __restrict__ y,
                                                  float* __restrict__ x, half* __restrict__ tmp,
                                                  const __nv_bfloat16* __restrict__ post,
                                                  const __nv_bfloat16* __restrict__ pre, float ep,
                                                  float eq) {
    __shared__ float scratch[64];
    int col = threadIdx.x * 4;
    int base = blockIdx.x * 6656;
    float vals[8] = {};
#pragma unroll
    for (int j = 0; j < 2; j++) {
        int k = col + 4096 * j;
        if (k < 6656) {
            float4 v = *reinterpret_cast<const float4*>((add ? y : x) + base + k);
            vals[4 * j] = v.x;
            vals[4 * j + 1] = v.y;
            vals[4 * j + 2] = v.z;
            vals[4 * j + 3] = v.w;
        }
    }
    if constexpr (add) {
        float r = inv_rms(vals, scratch, ep);
#pragma unroll
        for (int j = 0; j < 2; j++) {
            int k = col + 4096 * j;
            if (k < 6656) {
#pragma unroll
                for (int t = 0; t < 4; t++) {
                    float z = vals[4 * j + t] * (1.f + __bfloat162float(post[k + t]));
                    vals[4 * j + t] = z * r + x[base + k + t];
                    x[base + k + t] = vals[4 * j + t];
                }
            }
        }
    }
    if constexpr (next) {
        float r = inv_rms(vals, scratch + 32, eq);
#pragma unroll
        for (int j = 0; j < 2; j++) {
            int k = col + 4096 * j;
            if (k < 6656) {
#pragma unroll
                for (int t = 0; t < 4; t++)
                    tmp[base + k + t] =
                        __float2half_rn(vals[4 * j + t] * (1.f + __bfloat162float(pre[k + t])) * r);
            }
        }
    }
}
extern "C" int launch_pair(void* stream, int rows, const float* y, float* x, void* tmp,
                           const void* post, const void* pre, float ep, float eq) {
    cudaStream_t s = static_cast<cudaStream_t>(stream);
    auto p = static_cast<const __nv_bfloat16*>(post), q = static_cast<const __nv_bfloat16*>(pre);
    auto v = static_cast<half*>(tmp);
    if (!post)
        norm_pair<false, true><<<rows, 1024, 0, s>>>(y, x, v, p, q, ep, eq);
    else if (pre)
        norm_pair<true, true><<<rows, 1024, 0, s>>>(y, x, v, p, q, ep, eq);
    else
        norm_pair<true, false><<<rows, 1024, 0, s>>>(y, x, v, p, q, ep, eq);
    return static_cast<int>(cudaPeekAtLastError());
}
