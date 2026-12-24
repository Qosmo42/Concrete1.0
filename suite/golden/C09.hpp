#pragma once
#include <cstdint>
#include <stdexcept>
#include <utility>
#include <vector>
struct I2CBus {
  virtual ~I2CBus() = default;
  virtual bool writeReg(uint8_t addr, uint8_t reg, uint8_t value) = 0;
};
class RelayBank {
 public:
  RelayBank(I2CBus& bus, std::vector<std::pair<int, int>> forbidden) : bus_(bus), forbidden_(std::move(forbidden)) {
    for (auto& p : forbidden_)
      if (p.first < 0 || p.first > 31 || p.second < 0 || p.second > 31 || p.first == p.second)
        throw std::invalid_argument("bad forbidden pair");
  }
  bool begin() {
    for (uint8_t a : {uint8_t(0x20), uint8_t(0x21)})
      for (uint8_t r : {uint8_t(0x14), uint8_t(0x15), uint8_t(0x00), uint8_t(0x01)})
        if (!bus_.writeReg(a, r, 0)) return false;
    mask_ = 0; begun_ = true; return true;
  }
  bool setMask(uint32_t m) {
    if (!begun_) return false;
    for (auto& p : forbidden_)
      if ((m >> p.first & 1u) && (m >> p.second & 1u)) return false;
    for (int i = 0; i < 4; ++i) {
      uint8_t nb = uint8_t(m >> (8 * i)), ob = uint8_t(mask_ >> (8 * i));
      if (nb != ob && !bus_.writeReg(addr(i), reg(i), nb)) { failSafe(); return false; }
    }
    mask_ = m; return true;
  }
  uint32_t mask() const { return mask_; }
 private:
  static uint8_t addr(int i) { return i < 2 ? 0x20 : 0x21; }
  static uint8_t reg(int i) { return i % 2 == 0 ? 0x14 : 0x15; }
  void failSafe() { for (int i = 0; i < 4; ++i) bus_.writeReg(addr(i), reg(i), 0); mask_ = 0; }
  I2CBus& bus_;
  std::vector<std::pair<int, int>> forbidden_;
  uint32_t mask_ = 0;
  bool begun_ = false;
};
