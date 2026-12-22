#include "fused_gn_act_kernel.hpp"

#include <cuda_fp16.h>
#include <cuda_runtime.h>

#include <cmath>

namespace {
constexpr int groups = 8;
constexpr int threads = 256;
constexpr int warp_threads = 32;

__device__ float warp_sum(float value) {
    for (int offset = warp_threads / 2; offset > 0; offset /= 2) {
        value += __shfl_down_sync(0xffffffff, value, offset);
    }
    return value;
}

__device__ float block_sum(float value, float* partial) {
    const int lane = threadIdx.x % warp_threads;
    const int warp = threadIdx.x / warp_threads;
    value = warp_sum(value);
    if (lane == 0) {
        partial[warp] = value;
    }
    __syncthreads();
    if (warp == 0) {
        value = lane < threads / warp_threads ? partial[lane] : 0.0f;
        value = warp_sum(value);
        if (lane == 0) {
            partial[threads / warp_threads] = value;
        }
    }
    __syncthreads();
    return partial[threads / warp_threads];
}

__device__ float mish(float value) {
    const float softplus = fmaxf(value, 0.0f) + log1pf(expf(-fabsf(value)));
    return value * tanhf(softplus);
}

template<int items, int mode, bool hwc>
__global__ void fused_gn(const __half* x, const __half* gamma, const __half* beta,
                         const __half* extra1, const __half* extra2, __half* out,
                         int channels, int length, float eps
#ifdef CAN_GN_LAYOUT_DIAGNOSTIC
                         , int layouts
#endif
                         ) {
    constexpr int elements = items * threads;
    __shared__ float partial[2][threads / warp_threads + 1];
    __shared__ float anchor;
    int indices[items];
#ifdef CAN_GN_LAYOUT_DIAGNOSTIC
    const bool inputHwc = (layouts & 1) != 0;
    const bool outputHwc = (layouts & 2) != 0;
    const bool residualHwc = (layouts & 4) != 0;
#else
    constexpr bool inputHwc = hwc;
#endif
    int channel[items];
    float values[items];

    // Keep the same logical reduction order for both physical layouts.
    #pragma unroll
    for (int i = 0; i < items; ++i) {
        const int logical = threadIdx.x + i * threads;
        channel[i] = blockIdx.x * (channels / groups) + logical / length;
        indices[i] = inputHwc ? (logical % length) * channels + channel[i]
                         : blockIdx.x * elements + logical;
        values[i] = __half2float(x[indices[i]]);
    }
    if (threadIdx.x == 0) {
        anchor = values[0];
    }
    __syncthreads();

    // Center the mean around one sample, then sum centered squares.
    // This avoids cancellation both at large means and at small variances.
    float sum = 0.0f;
    #pragma unroll
    for (int i = 0; i < items; ++i) {
        values[i] -= anchor;
        sum += values[i];
    }
    const float mean = block_sum(sum, partial[0]) / elements;
    float squared = 0.0f;
    #pragma unroll
    for (int i = 0; i < items; ++i) {
        values[i] -= mean;
        squared = fmaf(values[i], values[i], squared);
    }
    const float inverse_std = rsqrtf(block_sum(squared, partial[1]) / elements + eps);
    #pragma unroll
    for (int i = 0; i < items; ++i) {
        const int c = channel[i];
        float value = fmaf(values[i] * inverse_std, __half2float(gamma[c]), __half2float(beta[c]));
        value = mish(value);
        if constexpr (mode == 1) {
            value = fmaf(value, __half2float(extra1[c]), __half2float(extra2[c]));
        }
#ifdef CAN_GN_LAYOUT_DIAGNOSTIC
        const int logical = threadIdx.x + i * threads;
        const int linearIndex = blockIdx.x * elements + logical;
        const int hwcIndex = (logical % length) * channels + c;
        if constexpr (mode == 2) {
            value += __half2float(extra1[residualHwc ? hwcIndex : linearIndex]);
        }
        out[outputHwc ? hwcIndex : linearIndex] = __float2half_rn(value);
#else
        if constexpr (mode == 2) {
            value += __half2float(extra1[indices[i]]);
        }
        out[indices[i]] = __float2half_rn(value);
#endif
    }
}

template<int items, bool hwc>
void launch(int mode, const __half* x, const __half* gamma, const __half* beta,
            const __half* extra1, const __half* extra2, __half* out,
            int channels, int length, float eps, cudaStream_t stream
#ifdef CAN_GN_LAYOUT_DIAGNOSTIC
            , int layouts
#endif
            ) {
    switch (mode) {
    case 0:
        fused_gn<items, 0, hwc><<<groups, threads, 0, stream>>>(
            x, gamma, beta, extra1, extra2, out, channels, length, eps
#ifdef CAN_GN_LAYOUT_DIAGNOSTIC
            , layouts
#endif
            );
        break;
    case 1:
        fused_gn<items, 1, hwc><<<groups, threads, 0, stream>>>(
            x, gamma, beta, extra1, extra2, out, channels, length, eps
#ifdef CAN_GN_LAYOUT_DIAGNOSTIC
            , layouts
#endif
            );
        break;
    case 2:
        fused_gn<items, 2, hwc><<<groups, threads, 0, stream>>>(
            x, gamma, beta, extra1, extra2, out, channels, length, eps
#ifdef CAN_GN_LAYOUT_DIAGNOSTIC
            , layouts
#endif
            );
        break;
    }
}
}  // namespace

extern "C" int can_fused_gn(const void* x, const void* gamma, const void* beta,
                           const void* extra1, const void* extra2, void* out,
                           int channels, int length, int mode, int hwc,
                           float eps, cudaStream_t stream) {
    if (channels <= 0 || channels % groups != 0 || length <= 0 ||
        mode < 0 || mode > 2 || hwc < 0 ||
#ifdef CAN_GN_LAYOUT_DIAGNOSTIC
        hwc > 7 ||
#else
        hwc > 1 ||
#endif
        !std::isfinite(eps) || eps <= 0.0f ||
        !x || !gamma || !beta || !out || (mode != 0 && !extra1) || (mode == 1 && !extra2)) {
        return cudaErrorInvalidValue;
    }
    const auto input = static_cast<const __half*>(x);
    const auto weight = static_cast<const __half*>(gamma);
    const auto bias = static_cast<const __half*>(beta);
    const auto first = static_cast<const __half*>(extra1);
    const auto second = static_cast<const __half*>(extra2);
    const auto output = static_cast<__half*>(out);
    const long long elements = static_cast<long long>(channels / groups) * length;
#ifdef CAN_GN_LAYOUT_DIAGNOSTIC
    switch (elements) {
    case threads:
        launch<1, false>(mode, input, weight, bias, first, second, output, channels, length, eps, stream, hwc);
        break;
    case 2 * threads:
        launch<2, false>(mode, input, weight, bias, first, second, output, channels, length, eps, stream, hwc);
        break;
    case 4 * threads:
        launch<4, false>(mode, input, weight, bias, first, second, output, channels, length, eps, stream, hwc);
        break;
    default:
        return cudaErrorInvalidValue;
    }
#else
    switch (elements) {
    case threads:
        if (hwc) {
            launch<1, true>(mode, input, weight, bias, first, second, output, channels, length, eps, stream);
        } else {
            launch<1, false>(mode, input, weight, bias, first, second, output, channels, length, eps, stream);
        }
        break;
    case 2 * threads:
        if (hwc) {
            launch<2, true>(mode, input, weight, bias, first, second, output, channels, length, eps, stream);
        } else {
            launch<2, false>(mode, input, weight, bias, first, second, output, channels, length, eps, stream);
        }
        break;
    case 4 * threads:
        if (hwc) {
            launch<4, true>(mode, input, weight, bias, first, second, output, channels, length, eps, stream);
        } else {
            launch<4, false>(mode, input, weight, bias, first, second, output, channels, length, eps, stream);
        }
        break;
    default:
        return cudaErrorInvalidValue;
    }
#endif
    return cudaGetLastError();
}
