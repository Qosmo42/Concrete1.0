// Linux/glibc LD_PRELOAD-only diagnostic. Never link into the measured deployment.
#include <atomic>
#include <cerrno>
#include <cstddef>
#include <cstdio>
#include <cstdint>
#include <dlfcn.h>
#include <limits>

extern "C" {
void* __libc_malloc(std::size_t);
void* __libc_calloc(std::size_t, std::size_t);
void* __libc_realloc(void*, std::size_t);
void* __libc_memalign(std::size_t, std::size_t);
}

namespace {
struct Site {
    const char* api;
    void* pc;
    void* new_caller;
    const char* phase;
    std::size_t calls;
    std::size_t requested;
};
Site sites[2048]{};
std::size_t used = 0, overflow = 0;
std::atomic<bool> active{false};
std::atomic_flag lock = ATOMIC_FLAG_INIT;
// LD_PRELOAD guarantees early loading. Initial-exec TLS keeps the recording
// path free from dynamic TLS storage allocated on first use by another thread.
thread_local __attribute__((tls_model("initial-exec"))) void* new_caller = nullptr;
thread_local __attribute__((tls_model("initial-exec"))) const char* phase = "unspecified";

struct Guard {
    Guard() { while (lock.test_and_set(std::memory_order_acquire)) {} }
    ~Guard() { lock.clear(std::memory_order_release); }
};

void record(const char* api, void* pc, std::size_t bytes) noexcept {
    if (!active.load(std::memory_order_acquire)) return;
    Guard guard;
    if (!active.load(std::memory_order_relaxed)) return;
    for (std::size_t i = 0; i < used; ++i) {
        if (sites[i].pc == pc && sites[i].api == api &&
            sites[i].new_caller == new_caller && sites[i].phase == phase) {
            ++sites[i].calls;
            sites[i].requested += bytes;
            return;
        }
    }
    if (used < sizeof(sites)/sizeof(*sites)) sites[used++] = {api, pc, new_caller, phase, 1, bytes};
    else ++overflow;
}
} // namespace

extern "C" void can_audit_phase(const char* label) noexcept { phase = label; }

// Keep the original libstdc++ allocation implementation, recording the DSO
// requesting a C++ allocation in addition to the immediate libc malloc caller.
using Allocate = void* (*)(std::size_t);
static void* observed_new(Allocate fn, std::size_t size, void* caller) {
    if (!active.load(std::memory_order_relaxed) || new_caller) return fn(size);
    new_caller = caller;
    try {
        void* p = fn(size);
        new_caller = nullptr;
        return p;
    } catch (...) {
        new_caller = nullptr;
        throw;
    }
}
void* operator new(std::size_t size) {
    static auto fn = reinterpret_cast<Allocate>(dlsym(RTLD_NEXT, "_Znwm"));
    return observed_new(fn, size, __builtin_return_address(0));
}
void* operator new[](std::size_t size) {
    static auto fn = reinterpret_cast<Allocate>(dlsym(RTLD_NEXT, "_Znam"));
    return observed_new(fn, size, __builtin_return_address(0));
}

extern "C" void can_audit_begin() {
    Guard guard;
    used = overflow = 0;
    active.store(true, std::memory_order_release);
}

extern "C" std::size_t can_audit_end() {
    active.store(false, std::memory_order_release);
    Guard guard;
    std::size_t total = overflow;
    for (std::size_t i = 0; i < used; ++i) {
        const Site& s = sites[i];
        Dl_info info{};
        dladdr(s.pc, &info);
        const auto offset = reinterpret_cast<std::uintptr_t>(s.pc) - reinterpret_cast<std::uintptr_t>(info.dli_fbase);
        Dl_info upstream{};
        if (s.new_caller) dladdr(s.new_caller, &upstream);
        const auto address = reinterpret_cast<std::uintptr_t>(s.new_caller)
                           - reinterpret_cast<std::uintptr_t>(upstream.dli_fbase);
        std::printf("site\t%s\t%s\t0x%zx\t%zu\t%zu\t%s\t%s\t0x%zx\n", s.api,
                    info.dli_fname ? info.dli_fname : "?", static_cast<std::size_t>(offset), s.calls,
                    s.requested, s.phase, upstream.dli_fname ? upstream.dli_fname : "-", static_cast<std::size_t>(address));
        total += s.calls;
    }
    std::printf("allocation_calls\t%zu\nsite_overflow_calls\t%zu\n", total, overflow);
    return total;
}

extern "C" void* malloc(std::size_t bytes) noexcept {
    record("malloc", __builtin_return_address(0), bytes);
    return __libc_malloc(bytes);
}
extern "C" void* calloc(std::size_t count, std::size_t bytes) noexcept {
    const auto max = std::numeric_limits<std::size_t>::max();
    record("calloc", __builtin_return_address(0), count && bytes > max/count ? max : count*bytes);
    return __libc_calloc(count, bytes);
}
extern "C" void* realloc(void* ptr, std::size_t bytes) noexcept {
    record("realloc", __builtin_return_address(0), bytes);
    return __libc_realloc(ptr, bytes);
}
extern "C" void* memalign(std::size_t alignment, std::size_t bytes) noexcept {
    record("memalign", __builtin_return_address(0), bytes);
    return __libc_memalign(alignment, bytes);
}
extern "C" void* aligned_alloc(std::size_t alignment, std::size_t bytes) noexcept {
    record("aligned_alloc", __builtin_return_address(0), bytes);
    if (alignment == 0 || (alignment & (alignment-1))) { errno = EINVAL; return nullptr; }
    return __libc_memalign(alignment, bytes);
}
extern "C" int posix_memalign(void** out, std::size_t alignment, std::size_t bytes) noexcept {
    record("posix_memalign", __builtin_return_address(0), bytes);
    if (alignment < sizeof(void*) || (alignment & (alignment-1))) return EINVAL;
    void* p = __libc_memalign(alignment, bytes);
    if (!p) return ENOMEM;
    *out = p;
    return 0;
}
