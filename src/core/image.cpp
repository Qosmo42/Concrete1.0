// BINORYX — file image ownership: mmap, or a read when mapping is not
// possible.
// SPDX-License-Identifier: MIT
#include "binoryx/core/image.hpp"
#include "binoryx/core/core.hpp"

#include <cerrno>
#include <cstdlib>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <iterator>
#include <utility>

#if defined(__unix__) || defined(__APPLE__)
#include <fcntl.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>
#define BINORYX_HAVE_MMAP 1
#else
#define BINORYX_HAVE_MMAP 0
#endif

namespace binoryx {
namespace {

// Images at least this large are worth telling the kernel we will read them
// front to back: MADV_SEQUENTIAL lets it drop pages once they are behind the
// read pointer, which is what keeps the resident set of a multi-gigabyte
// image near the size of the working set rather than the size of the file.
// Below the threshold the advice is pure bookkeeping, so it is skipped.
constexpr size_t kSequentialAdviceThreshold = 64u << 20;  // 64 MiB

const char* errno_text(int e) { return std::strerror(e); }

}  // namespace

Image::~Image() { reset(); }

Image::Image(Image&& other) noexcept { *this = std::move(other); }

Image& Image::operator=(Image&& other) noexcept {
    if (this == &other) return *this;
    reset();
    data_ = other.data_;
    size_ = other.size_;
    map_ = other.map_;
    map_len_ = other.map_len_;
    owned_ = std::move(other.owned_);
    // A moved-from owned buffer has no storage, so a mapping's address stays
    // valid and a buffer's address is taken from the moved-to vector.
    if (map_ == nullptr) data_ = owned_.empty() ? nullptr : owned_.data();
    other.data_ = nullptr;
    other.size_ = 0;
    other.map_ = nullptr;
    other.map_len_ = 0;
    return *this;
}

void Image::reset() noexcept {
    if (map_ != nullptr) {
#if BINORYX_HAVE_MMAP
        ::munmap(map_, map_len_);
#endif
        map_ = nullptr;
        map_len_ = 0;
    }
    owned_.clear();
    data_ = nullptr;
    size_ = 0;
}

Image Image::from_bytes(std::vector<uint8_t> bytes) {
    Image img;
    img.owned_ = std::move(bytes);
    img.data_ = img.owned_.empty() ? nullptr : img.owned_.data();
    img.size_ = img.owned_.size();
    return img;
}

Image Image::map_file(const std::string& path, std::string* error) {
    std::string fallback_reason;

#if BINORYX_HAVE_MMAP
    // BINORYX_NO_MMAP=1 forces the buffered fallback.  It exists so the fallback
    // path is testable, and so an operator who hits a mapping limit can prove
    // which path a run took.
    if (const char* no_mmap = binoryx_env::get("BINORYX_NO_MMAP"); no_mmap && *no_mmap == '1')
        fallback_reason = "mapping disabled by BINORYX_NO_MMAP";

    // O_CLOEXEC: the descriptor must not leak into anything the engine spawns.
    const int fd = fallback_reason.empty() ? ::open(path.c_str(), O_RDONLY | O_CLOEXEC) : -1;
    if (fd < 0 && fallback_reason.empty()) {
        if (error) *error = "cannot open '" + path + "': " + errno_text(errno);
        return {};
    }

    struct stat st {};
    if (fd < 0) {
        // mapping disabled: fall through to the buffered read below
    } else if (::fstat(fd, &st) != 0) {
        fallback_reason = std::string("fstat failed: ") + errno_text(errno);
    } else if (!S_ISREG(st.st_mode)) {
        fallback_reason = "not a regular file";
    } else if (st.st_size <= 0) {
        ::close(fd);
        return {};  // nothing to map, nothing to parse
    } else {
        const size_t len = size_t(st.st_size);
        void* p = ::mmap(nullptr, len, PROT_READ, MAP_PRIVATE, fd, 0);
        if (p == MAP_FAILED) {
            fallback_reason = std::string("mmap failed: ") + errno_text(errno);
        } else {
            ::close(fd);
            Image img;
            img.map_ = p;
            img.map_len_ = len;
            img.data_ = static_cast<const uint8_t*>(p);
            img.size_ = len;
#if defined(MADV_SEQUENTIAL)
            if (len >= kSequentialAdviceThreshold)
                ::madvise(p, len, MADV_SEQUENTIAL);  // advisory only
#endif
            return img;
        }
    }
    if (fd >= 0) ::close(fd);
#else
    fallback_reason = "mmap is not available on this platform";
#endif

    // Fallback: read the file into an owned buffer.  This is the pre-mmap
    // behaviour, kept so a failure to map degrades to "works, but costs
    // memory" instead of "fails".
    std::ifstream f(path, std::ios::binary);
    if (!f) {
        if (error) *error = "cannot open '" + path + "'";
        return {};
    }
    std::vector<uint8_t> bytes;
    if (f.seekg(0, std::ios::end)) {
        const auto end = f.tellg();
        if (end > 0) bytes.reserve(size_t(end));
    }
    f.seekg(0, std::ios::beg);
    bytes.assign(std::istreambuf_iterator<char>(f), std::istreambuf_iterator<char>());
    if (!f && !f.eof()) {
        if (error) *error = "read error on '" + path + "'";
        return {};
    }
    (void)fallback_reason;  // reported through diagnostics by the caller if needed
    return from_bytes(std::move(bytes));
}

}  // namespace binoryx
