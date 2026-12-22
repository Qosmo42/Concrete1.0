// Supply packed FP32 image A, image B, position, quaternion, gripper, x_T in this order.
#include "runtime.hpp"

#include <array>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <dlfcn.h>
#include <fstream>
#include <stdexcept>

namespace {
using Begin = void (*)();
using End = std::size_t (*)();
constexpr int kImage = 2*3*84*84;
struct Fixture {
    std::array<float, kImage> a, b;
    std::array<float, 6> pos;
    std::array<float, 8> quat;
    std::array<float, 4> grip;
    std::array<float, 160> noise;
};
}

int main(int argc, char** argv) {
    if ((argc != 6 && argc != 7) || (std::strcmp(argv[5], "rgb") && std::strcmp(argv[5], "legacy")) ||
        (argc == 7 && std::strcmp(argv[6], "graph-on") && std::strcmp(argv[6], "graph-off"))) {
        std::fprintf(stderr,"Usage: can_alloc_probe VISION.engine UNET.engine meta.json fixture.bin rgb|legacy [graph-off|graph-on]\n");
        return 2;
    }
    auto begin = reinterpret_cast<Begin>(dlsym(RTLD_DEFAULT,"can_audit_begin"));
    auto end = reinterpret_cast<End>(dlsym(RTLD_DEFAULT,"can_audit_end"));
    auto allocate = reinterpret_cast<void*(*)(std::size_t)>(dlsym(RTLD_DEFAULT,"malloc"));
    auto cpp_new = reinterpret_cast<void*(*)(std::size_t)>(dlsym(RTLD_DEFAULT,"_Znwm"));
    auto cpp_delete = reinterpret_cast<void(*)(void*)>(dlsym(RTLD_DEFAULT,"_ZdlPv"));
    if (!begin || !end || !allocate || !cpp_new || !cpp_delete)
        throw std::runtime_error("LD_PRELOAD=libcan_malloc_audit.so required");
    Fixture f{};
    static_assert(sizeof(Fixture) == (2*kImage + 6 + 8 + 4 + 160)*sizeof(float));
    std::ifstream input(argv[4], std::ios::binary);
    if (!input.read(reinterpret_cast<char*>(&f), sizeof(f)) || input.peek() != EOF)
        throw std::runtime_error("Invalid FP32 validation fixture length");
    std::puts("window\tpositive_control");
    begin();
    void* test = allocate(123);
    std::free(test);
    test = cpp_new(321);
    cpp_delete(test);
    if (end() != 2) throw std::runtime_error("Allocation interception positive controls failed");

    const bool graph = argc == 7 && !std::strcmp(argv[6], "graph-on");
    can::Runtime runtime(argv[1], argv[2], argv[3], !std::strcmp(argv[5],"rgb"), graph);
    can::Inputs obs{f.a.data(), f.b.data(), f.pos.data(), f.quat.data(), f.grip.data()};
    std::array<float, 56> command{};
    for (int i = 0; i < 3; ++i) {
        runtime.predict(obs, f.noise.data(), command.data());
        runtime.predict(obs, nullptr, command.data());
    }
    for (const float* noise : std::array<const float*, 2>{f.noise.data(), nullptr}) {
        std::printf("window\t%s\n", noise ? "20_fixed_x_T_calls" : "20_cuRAND_calls");
        begin();
        for (int i = 0; i < 20; ++i) runtime.predict(obs, noise, command.data());
        end();
    }
}
