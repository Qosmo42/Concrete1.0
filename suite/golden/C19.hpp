#pragma once
#include <cstdint>
#include <iterator>
#include <map>
#include <set>
#include <utility>
#include <stdexcept>
class Pool {
 public:
  explicit Pool(int64_t capacity) : cap_(capacity) {
    if (capacity <= 0) throw std::invalid_argument("capacity");
    add(0, capacity);
  }
  int64_t alloc(int64_t n, int64_t align = 1) {
    if (align <= 0 || (align & (align - 1))) throw std::invalid_argument("align");
    if (n <= 0) return -1;
    auto best = bySize_.lower_bound({n, 0});
    while (best != bySize_.end() && up(best->second, align) + n > best->second + best->first) ++best;
    if (best == bySize_.end()) return -1;
    const int64_t start = best->second, size = best->first, at = up(start, align);
    take(start, size, at, n);
    used_[at] = {n, align};
    return at;
  }
  bool release(int64_t at) {
    auto it = used_.find(at);
    if (it == used_.end()) return false;
    int64_t n = it->second.n;
    used_.erase(it);
    give(at, n);
    return true;
  }
  int64_t resize(int64_t at, int64_t n) {
    auto it = used_.find(at);
    if (it == used_.end()) return -1;
    if (n <= 0) { release(at); return -1; }
    const Block old = it->second;
    if (n <= old.n) {
      it->second.n = n;
      if (n < old.n) give(at + n, old.n - n);
      return at;
    }
    auto next = free_.find(at + old.n);
    int64_t after = next == free_.end() ? 0 : next->second;
    if (old.n + after >= n) {
      drop(next);
      if (old.n + after > n) add(at + n, old.n + after - n);
      it->second.n = n;
      return at;
    }
    auto prev = free_.lower_bound(at);
    if (prev != free_.begin()) {
      --prev;
      if (prev->first + prev->second == at) {
        int64_t start = prev->first, total = prev->second + old.n + after, to = up(start, old.align);
        if (to + n <= start + total) {
          used_.erase(it);
          if (next != free_.end()) drop(next);
          drop(prev);
          add(start, total);
          take(start, total, to, n);
          used_[to] = {n, old.align};
          return to;
        }
      }
    }
    int64_t to = alloc(n, old.align);
    if (to >= 0) release(at);
    return to;
  }
  int64_t freeBytes() const { return total_; }
  int64_t largestFree() const { return bySize_.empty() ? 0 : bySize_.rbegin()->first; }
  int64_t freeBlocks() const { return (int64_t)free_.size(); }
 private:
  struct Block { int64_t n, align; };
  static int64_t up(int64_t x, int64_t a) { return (x + a - 1) & ~(a - 1); }
  void take(int64_t start, int64_t size, int64_t at, int64_t n) {
    drop(free_.find(start));
    if (at > start) add(start, at - start);
    if (at + n < start + size) add(at + n, start + size - at - n);
  }
  void give(int64_t at, int64_t n) {
    auto next = free_.lower_bound(at);
    if (next != free_.end() && at + n == next->first) { n += next->second; next = drop(next); }
    if (next != free_.begin()) {
      auto prev = std::prev(next);
      if (prev->first + prev->second == at) { at = prev->first; n += prev->second; drop(prev); }
    }
    add(at, n);
  }
  void add(int64_t at, int64_t n) { free_[at] = n; bySize_.insert({n, at}); total_ += n; }
  std::map<int64_t, int64_t>::iterator drop(std::map<int64_t, int64_t>::iterator it) {
    bySize_.erase({it->second, it->first});
    total_ -= it->second;
    return free_.erase(it);
  }
  int64_t cap_, total_ = 0;
  std::set<std::pair<int64_t, int64_t>> bySize_;
  std::map<int64_t, int64_t> free_;
  std::map<int64_t, Block> used_;
};
