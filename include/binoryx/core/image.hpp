// BINORYX — the file image a loaded binary is read from.
// SPDX-License-Identifier: MIT
//
// A binary's bytes are needed by every stage, but almost never all at once:
// the loader walks the ELF headers, the decoder reads a function at a time and
// the data scanners sweep one section at a time.  Copying a multi-gigabyte
// file into a std::vector turns a 3 GiB input into a 3 GiB heap allocation,
// which is fatal in any container smaller than the input.
//
// `Image` is therefore a read-only *view*: on POSIX it is the file mapped with
// MAP_PRIVATE|PROT_READ (private, read-only, so writes never reach the file),
// and only when mapping is unavailable does it fall back to owning a copy.
// Either way the bytes are contiguous, so `data()`/`size()` behave exactly like
// the vector they replace.
//
// Ownership is RAII and move-only: the mapping (or the fallback buffer) is
// released by the destructor, and a moved-from Image is empty.
#pragma once

#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

namespace binoryx {

class Image {
public:
    Image() noexcept = default;
    ~Image();

    Image(Image&& other) noexcept;
    Image& operator=(Image&& other) noexcept;
    Image(const Image&) = delete;
    Image& operator=(const Image&) = delete;

    // Map `path` read-only.  Returns an empty Image on failure and, when
    // `error` is non-null, describes why.  An empty image is also returned for
    // a zero-length file (there is nothing to map and nothing to parse).
    // Falls back to reading the file into memory when mapping is unavailable
    // or fails, so behaviour never gets worse than the old loader.
    static Image map_file(const std::string& path, std::string* error = nullptr);

    // Own `bytes` directly (used by the fallback path and by callers that
    // already hold the file contents).
    static Image from_bytes(std::vector<uint8_t> bytes);

    const uint8_t* data() const noexcept { return data_; }
    size_t size() const noexcept { return size_; }
    bool empty() const noexcept { return size_ == 0; }

    // True when the bytes are a file mapping rather than an owned buffer.
    // File-backed pages are reclaimable, which is what lets an image far
    // larger than the container's memory limit be processed at all.
    bool mapped() const noexcept { return map_ != nullptr; }

    const uint8_t* begin() const noexcept { return data_; }
    const uint8_t* end() const noexcept { return data_ + size_; }
    const uint8_t& operator[](size_t i) const noexcept { return data_[i]; }
    const uint8_t& front() const noexcept { return *data_; }
    const uint8_t& back() const noexcept { return data_[size_ - 1]; }

    // Bounds-checked slice.  Returns nullptr when the range is not fully
    // inside the image; `len` is clamped to what remains otherwise.
    const uint8_t* at(uint64_t offset, size_t len = 1) const noexcept {
        if (offset > size_ || len > size_ - size_t(offset)) return nullptr;
        return data_ + offset;
    }

private:
    void reset() noexcept;

    const uint8_t* data_ = nullptr;
    size_t size_ = 0;
    void* map_ = nullptr;  // non-null when the bytes are a mapping
    size_t map_len_ = 0;
    std::vector<uint8_t> owned_;  // populated only by the fallback path
};

}  // namespace binoryx
