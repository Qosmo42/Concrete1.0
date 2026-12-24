#pragma once
#include <cstddef>
#include <cstdint>
#include <vector>
class PacketDecoder {
 public:
  std::vector<std::vector<uint8_t>> feed(const uint8_t* data, size_t n) {
    std::vector<std::vector<uint8_t>> out;
    buf_.insert(buf_.end(), data, data + n);
    size_t i = 0;
    while (i < buf_.size()) {
      if (buf_[i] != 0xAA) { ++i; ++dropped_; continue; }
      if (i + 1 >= buf_.size()) break;
      const size_t len = buf_[i + 1];
      if (len < 1 || len > 200) { ++i; ++dropped_; continue; }
      if (i + 3 + len > buf_.size()) break;
      if (crc(&buf_[i + 1], len + 1) != buf_[i + 2 + len]) { ++i; ++dropped_; continue; }
      out.emplace_back(buf_.begin() + (long)i + 2, buf_.begin() + (long)(i + 2 + len));
      i += len + 3;
    }
    buf_.erase(buf_.begin(), buf_.begin() + (long)i);
    return out;
  }
  size_t dropped() const { return dropped_; }
 private:
  static uint8_t crc(const uint8_t* p, size_t n) {
    uint8_t c = 0;
    while (n--) { c ^= *p++; for (int k = 0; k < 8; ++k) c = (uint8_t)((c & 0x80) ? (c << 1) ^ 0x07 : c << 1); }
    return c;
  }
  std::vector<uint8_t> buf_;
  size_t dropped_ = 0;
};
