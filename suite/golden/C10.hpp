#pragma once
#include <cstdint>
#include <functional>
#include <stdexcept>
enum class FaultState { IDLE, ACTIVE };
class IntermittentFault {
 public:
  IntermittentFault(uint32_t minMs, uint32_t maxMs, std::function<uint32_t(uint32_t, uint32_t)> rand)
      : min_(minMs), max_(maxMs), rand_(std::move(rand)) {
    if (minMs == 0 || minMs > maxMs) throw std::invalid_argument("bad bounds");
  }
  void start(uint32_t now) {
    if (state_ == FaultState::ACTIVE) return;
    state_ = FaultState::ACTIVE; out_ = true; t0_ = now; interval_ = draw();
  }
  void stop() { state_ = FaultState::IDLE; out_ = false; }
  void update(uint32_t now) {
    if (state_ != FaultState::ACTIVE) return;
    if ((uint32_t)(now - t0_) >= interval_) { out_ = !out_; t0_ += interval_; interval_ = draw(); }
  }
  bool output() const { return out_; }
  FaultState state() const { return state_; }
 private:
  uint32_t draw() { uint32_t v = rand_(min_, max_); return v < min_ ? min_ : v > max_ ? max_ : v; }
  uint32_t min_, max_, t0_ = 0, interval_ = 0;
  std::function<uint32_t(uint32_t, uint32_t)> rand_;
  FaultState state_ = FaultState::IDLE;
  bool out_ = false;
};
