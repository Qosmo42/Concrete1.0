// SPDX-License-Identifier: AGPL-3.0-only
// Write EXL3's slice output table without a host transfer on every projection.
// The caller validates all offsets and keeps the metadata alive on this stream.
#include <cuda_runtime.h>
#include <cstdint>
using Address = std::uint64_t;
struct Bases {
    Address values[4];
};
__global__ void slice_addresses(Address* out, const int* slices, int count, Bases bases) {
    int i = threadIdx.x;
    if (i < count)
        out[i] = bases.values[slices[i]] + slices[count + i];
}
#ifdef _WIN32
#define GLIMMER_EXPORT __declspec(dllexport)
#else
#define GLIMMER_EXPORT __attribute__((visibility("default")))
#endif
extern "C" GLIMMER_EXPORT int qkv(Address stream, Address* out, const int* slices, int count,
                                  Address a, Address b, Address c, Address d) {
    if (!out || !slices || count < 1 || count > 256)
        return int(cudaErrorInvalidValue);
    slice_addresses<<<1, 256, 0, reinterpret_cast<cudaStream_t>(stream)>>>(out, slices, count,
                                                                           Bases{{a, b, c, d}});
    return int(cudaGetLastError());
}
