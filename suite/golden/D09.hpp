#pragma once
#include <cstdint>
template <int N>
class MovingAvg {
  static_assert(N > 0, "N must be positive");
 public:
  int16_t push(int16_t x) {
    if (count_ == N) sum_ -= buf_[idx_]; else ++count_;
    buf_[idx_] = x; sum_ += x;
    idx_ = (idx_ + 1) % N;
    return avg();
  }
  int16_t avg() const {
    if (count_ == 0) return 0;
    int32_t twice = 2 * sum_ + (sum_ < 0 ? -count_ : count_);
    return (int16_t)(twice / (2 * count_));
  }
  int size() const { return count_; }
  void clear() { sum_ = 0; idx_ = 0; count_ = 0; }
 private:
  int16_t buf_[N] = {};
  int32_t sum_ = 0;
  int idx_ = 0, count_ = 0;
};
