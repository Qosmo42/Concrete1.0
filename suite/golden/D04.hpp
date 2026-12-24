#pragma once
#include <cstdint>
inline bool intervalDue(uint32_t now, uint32_t& start, uint32_t interval) {
  if ((uint32_t)(now - start) >= interval) { start += interval; return true; }
  return false;
}
inline uint32_t hzFromCount(uint32_t count, uint32_t elapsedMs) {
  if (elapsedMs == 0) return 0;
  uint64_t v = ((uint64_t)count * 1000u + elapsedMs / 2) / elapsedMs;
  return v > 0xFFFFFFFFull ? 0xFFFFFFFFu : (uint32_t)v;
}
