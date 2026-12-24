#pragma once
#include <algorithm>
#include <cstdint>
#include <stdexcept>
class PidQ8 {
 public:
  PidQ8(int32_t kp, int32_t ki, int32_t kd, int32_t outMin, int32_t outMax)
      : kp_(kp), ki_(ki), kd_(kd), lo_(outMin), hi_(outMax) {
    if (outMin > outMax) throw std::invalid_argument("outMin > outMax");
  }
  int32_t step(int32_t setpoint, int32_t measured) {
    int64_t e = (int64_t)setpoint - measured;
    int64_t P = floorDiv((int64_t)kp_ * e, 256);
    i_ = std::clamp<int64_t>(i_ + floorDiv((int64_t)ki_ * e, 256), lo_, hi_);
    int64_t D = first_ ? 0 : floorDiv((int64_t)kd_ * (e - prev_), 256);
    prev_ = e; first_ = false;
    return (int32_t)std::clamp<int64_t>(P + i_ + D, lo_, hi_);
  }
  void reset() { i_ = 0; prev_ = 0; first_ = true; }
  int64_t integral() const { return i_; }
 private:
  static int64_t floorDiv(int64_t a, int64_t b) { int64_t q = a / b; if ((a % b != 0) && ((a < 0) != (b < 0))) --q; return q; }
  int32_t kp_, ki_, kd_, lo_, hi_;
  int64_t i_ = 0, prev_ = 0;
  bool first_ = true;
};
