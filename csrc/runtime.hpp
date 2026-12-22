#pragma once

#include <cstdint>
#include <memory>
#include <string>

namespace can {
struct Inputs {
    // C-contiguous FP32, upright RGB [1,2,3,84,84] in [0,1].
    const float *agentview;
    const float *wrist;
    // Time-major [2,3], [2,4], [2,2].
    const float *pos;
    const float *quat;
    const float *grip;
};

struct Diagnostics {
    float *cond;        // [274]
    float *eps;         // [10,16,10]
    float *prev;        // [10,16,10]
    float *trajectory;  // [16,10] unnormalized
    float *action;      // [8,10] unnormalized
};

// All pointers in this interface refer to host buffers. Access from one thread at a time.
// The runtime owns the pinned staging area and GPU buffers for its entire lifetime.
class Runtime {
public:
    Runtime(const std::string &vision_engine, const std::string &unet_engine,
            const std::string &runtime_meta, bool external_proprio);
    Runtime(const std::string &vision_engine, const std::string &unet_engine,
            const std::string &runtime_meta, bool external_proprio, bool cuda_graph);
    ~Runtime();
    Runtime(const Runtime &) = delete;
    Runtime &operator=(const Runtime &) = delete;
    void reseed(std::uint64_t seed);
    void predict(const Inputs &inputs, const float *fixed_noise, float *env_action,
                 Diagnostics *diagnostics = nullptr);
private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};
} // namespace can
