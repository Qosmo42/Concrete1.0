#include "kernels.hpp"

#include <cuda_runtime.h>
#include <math_constants.h>
#include <curand_kernel.h>
#include <cmath>

namespace can::gpu {
namespace {

constexpr int kHorizon = 16;
constexpr int kActionDim = 10;
constexpr int kExecute = 8;

__global__ void initial_noise(float* x, unsigned long long seed, unsigned long long call) {
    // Match the baseline CUDA randn for the fixed 160-float trajectory:
    // one 256-thread block, one Philox subsequence per output, first normal
    // from a normal4 draw, and a four-word offset increment per call.
    const int i = threadIdx.x;
    if (i < kHorizon * kActionDim) {
        curandStatePhilox4_32_10_t state;
        curand_init(seed, i, 4ULL * call, &state);
        x[i] = curand_normal4(&state).x;
    }
}

__global__ void assemble_condition(const float* image, const float* pos, const float* quat,
                                   const float* grip, const float* scale, const float* offset,
                                   float* cond) {
    const int frame = blockIdx.x;
    const int j = threadIdx.x;
    if (j < 128) {
        cond[137 * frame + j] = image[128 * frame + j];
    } else if (j < 137) {
        const int k = j - 128;
        float raw;
        if (k < 3) {
            raw = pos[3 * frame + k];
        } else if (k < 7) {
            raw = quat[4 * frame + k - 3];
        } else {
            raw = grip[2 * frame + k - 7];
        }
        cond[137 * frame + j] = __fadd_rn(__fmul_rn(raw, scale[k]), offset[k]);
    }
}

__global__ void ddim_update(const float* x, float* next, const float* eps, DdimCoefficients c, const int* record,
                            float* saved_eps, float* saved_prev) {
    const int i = threadIdx.x;
    if (i >= kHorizon * kActionDim) return;

    // Separate round-to-nearest operations reproduce the FP32 NumPy DDIM
    // reference. Fusing products with addition here can perturb the next U-Net.
    const float e = eps[i];
    float x0 = __fdiv_rn(__fsub_rn(x[i], __fmul_rn(c.noise, e)), c.signal);
    if (x0 > 1.f) x0 = 1.f;
    if (x0 < -1.f) x0 = -1.f;
    const float prev = __fadd_rn(__fmul_rn(c.prev_signal, x0), __fmul_rn(c.prev_noise, e));
    next[i] = prev;
    if (record && !*record) return;
    if (saved_eps) saved_eps[i] = e;
    if (saved_prev) saved_prev[i] = prev;
}

__device__ double norm3(const double* v) {
    return sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
}

__device__ bool normalize3(double* v) {
    const double n = norm3(v);
    if (!(n >= 1e-8) || !isfinite(n)) return false;
    for (int j = 0; j < 3; ++j) v[j] /= n;
    return true;
}

// Rotation-6D uses the first two ROWS of the world orientation, in xyzw
// quaternion convention. Work in double for the small rotation conversion.
__device__ void rotation_vector(const float* repr, float* out) {
    double m[3][3] = {{repr[0], repr[1], repr[2]}, {repr[3], repr[4], repr[5]}, {}};
    bool valid = normalize3(m[0]);
    const double dot = m[0][0]*m[1][0] + m[0][1]*m[1][1] + m[0][2]*m[1][2];
    for (int j = 0; j < 3; ++j) m[1][j] -= dot * m[0][j];
    if (!valid || !normalize3(m[1])) {
        // Host validates commands after its normal final stream synchronization.
        out[0] = out[1] = out[2] = CUDART_NAN_F;
        return;
    }
    for (int j = 0; j < 3; ++j) {
        const int a = (j + 1) % 3;
        const int b = (j + 2) % 3;
        m[2][j] = m[0][a]*m[1][b] - m[0][b]*m[1][a];
    }

    // Recover the largest quaternion component first. Unlike division by
    // sin(angle), this works when the angle is pi or close to zero.
    const double tr = m[0][0] + m[1][1] + m[2][2];
    const double decision[4] = {m[0][0], m[1][1], m[2][2], tr};
    int i = 0;
    for (int j = 1; j < 4; ++j) {
        if (decision[j] > decision[i]) i = j;
    }
    double q[4];
    if (i < 3) {
        const int j = (i + 1) % 3;
        const int k = (i + 2) % 3;
        q[i] = 1.0 - tr + 2.0 * m[i][i];
        q[j] = m[j][i] + m[i][j];
        q[k] = m[k][i] + m[i][k];
        q[3] = m[k][j] - m[j][k];
    } else {
        q[0] = m[2][1] - m[1][2];
        q[1] = m[0][2] - m[2][0];
        q[2] = m[1][0] - m[0][1];
        q[3] = 1.0 + tr;
    }

    // SciPy canonicalizes the quaternion to angle <= pi. The first nonzero
    // vector component breaks the sign tie for an exactly zero scalar part.
    double sign_key = q[3];
    for (int j = 0; j < 3 && sign_key == 0.0; ++j) sign_key = q[j];
    if (sign_key < 0.0) {
        for (double& v : q) v = -v;
    }
    const double n = norm3(q);
    const double factor = n == 0.0 ? 0.0 : 2.0 * atan2(n, q[3]) / n;
    for (int j = 0; j < 3; ++j) out[j] = static_cast<float>(q[j] * factor);
}

__global__ void action_output(const float* x, const float* scale, const float* offset,
                              float* full, float* action, float* command) {
    const int t = threadIdx.x;
    if (t >= kHorizon) return;
    float values[kActionDim];
    for (int j = 0; j < kActionDim; ++j) {
        values[j] = __fdiv_rn(__fsub_rn(x[t * kActionDim + j], offset[j]), scale[j]);
        full[t * kActionDim + j] = values[j];
    }
    if (t < 1 || t > kExecute) return;
    const int s = t - 1;
    for (int j = 0; j < kActionDim; ++j) action[s * kActionDim + j] = values[j];
    for (int j = 0; j < 3; ++j) command[s * 7 + j] = values[j];
    rotation_vector(values + 3, command + s * 7 + 3);
    command[s * 7 + 6] = values[9];
}

}  // namespace

cudaError_t noise(float* x, std::uint64_t seed, std::uint64_t call, cudaStream_t stream) {
    initial_noise<<<1, 256, 0, stream>>>(x, seed, call);
    return cudaGetLastError();
}

cudaError_t fuse_condition(const float* image, const float* pos, const float* quat,
                           const float* grip, const float* scale, const float* offset,
                           float* cond, cudaStream_t stream) {
    assemble_condition<<<2, 160, 0, stream>>>(image, pos, quat, grip, scale, offset, cond);
    return cudaGetLastError();
}

cudaError_t ddim(float* x, const float* eps, DdimCoefficients coeff,
                 float* debug_eps, float* debug_prev, cudaStream_t stream) {
    return ddim_step(x, x, eps, coeff, nullptr, debug_eps, debug_prev, stream);
}

cudaError_t ddim_step(const float* current, float* next, const float* eps, DdimCoefficients coeff,
                      const int* record, float* debug_eps, float* debug_prev, cudaStream_t stream) {
    ddim_update<<<1, 160, 0, stream>>>(current, next, eps, coeff, record, debug_eps, debug_prev);
    return cudaGetLastError();
}

cudaError_t postprocess(const float* x, const float* scale, const float* offset,
                        float* full, float* action, float* command, cudaStream_t stream) {
    action_output<<<1, 32, 0, stream>>>(x, scale, offset, full, action, command);
    return cudaGetLastError();
}

}  // namespace can::gpu
