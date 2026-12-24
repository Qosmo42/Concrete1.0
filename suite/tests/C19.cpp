#include "dtest.hpp"
#define main lqg_user_main
#include "solution.hpp"
#undef main
#include <array>
#include <ctime>
#include <random>
// Independent byte-by-byte model of the specification.
struct Model {
  std::vector<int> own; std::vector<std::array<long long, 3>> b;  // blocks: offset, size, align (id = index + 1)
  explicit Model(int cap) : own(cap, 0) {}
  std::vector<std::pair<int, int>> gaps() const {
    std::vector<std::pair<int, int>> g;
    for (int i = 0; i < (int)own.size(); i++) if (!own[i]) { if (i && !own[i - 1]) g.back().second++; else g.push_back({i, 1}); }
    return g;
  }
  int find(long long at) const { for (int i = 0; i < (int)b.size(); i++) if (b[i][1] && b[i][0] == at) return i; return -1; }
  void paint(long long at, long long n, int v) { for (long long i = at; i < at + n; i++) own[i] = v; }
  long long put(long long at, long long n, long long a) { b.push_back({at, n, a}); paint(at, n, (int)b.size()); return at; }
  static long long fit(std::pair<int, int> g, long long n, long long a) { for (long long x = g.first; x + n <= g.first + g.second; x++) if (x % a == 0) return x; return -1; }
  long long alloc(long long n, long long a) {
    if (n <= 0) return -1;
    long long at = -1; int size = 1 << 30;
    for (auto g : gaps()) { long long x = fit(g, n, a); if (x >= 0 && g.second < size) { size = g.second; at = x; } }
    return at < 0 ? -1 : put(at, n, a);
  }
  bool release(long long at) { int i = find(at); if (i < 0) return false; paint(at, b[i][1], 0); b[i][1] = 0; return true; }
  long long resize(long long at, long long n) {
    int i = find(at); if (i < 0) return -1;
    auto old = b[i];
    if (n <= 0) { release(at); return -1; }
    release(at);
    bool stay = at + n <= (long long)own.size();
    for (long long k = at; stay && k < at + n; k++) if (own[k]) stay = false;
    if (stay) return put(at, n, old[2]);
    for (auto g : gaps()) if (g.first <= at && at < g.first + g.second) { long long x = fit(g, n, old[2]); if (x >= 0) return put(x, n, old[2]); }
    paint(at, old[1], i + 1); b[i][1] = old[1];
    long long to = alloc(n, old[2]);
    if (to >= 0) release(at);
    return to;
  }
};
#define SAME(p, m) do { long long s = 0, l = 0; auto g = (m).gaps(); for (auto& x : g) { s += x.second; if (x.second > l) l = x.second; } \
  CHECK((p).freeBytes() == s); CHECK((p).largestFree() == l); CHECK((p).freeBlocks() == (long long)g.size()); } while (0)
TEST(best_fit_not_first_fit) {
  Pool p(100); CHECK(p.alloc(30) == 0); CHECK(p.alloc(10) == 30); CHECK(p.alloc(12) == 40); CHECK(p.alloc(10) == 52);
  CHECK(p.release(0)); CHECK(p.release(40)); CHECK(p.alloc(11) == 40); CHECK(p.freeBlocks() == 3); CHECK(p.alloc(29) == 0);
}
TEST(ties_go_to_lowest_offset) { Pool p(50); for (int i = 0; i < 5; i++) p.alloc(10); p.release(30); p.release(10); CHECK(p.alloc(10) == 10); CHECK(p.alloc(10) == 30); CHECK(p.alloc(1) == -1); }
TEST(alignment_gap_stays_usable) { Pool p(64); CHECK(p.alloc(3) == 0); CHECK(p.alloc(8, 16) == 16); CHECK(p.freeBlocks() == 2); CHECK(p.alloc(13) == 3); CHECK(p.alloc(40, 8) == 24); CHECK(p.freeBytes() == 0); }
TEST(size_fits_but_alignment_does_not) { Pool p(20); CHECK(p.alloc(1) == 0); CHECK(p.alloc(16, 16) == -1); CHECK(p.alloc(16, 4) == 4); }
TEST(bad_arguments) {
  Pool p(16); CHECK(p.alloc(0) == -1); CHECK(p.alloc(-5) == -1); CHECK(p.alloc(17) == -1);
  for (int a : {0, 3, -2}) { bool t = false; try { p.alloc(1, a); } catch (const std::invalid_argument&) { t = true; } CHECK(t); }
  bool t = false; try { Pool q(0); } catch (const std::invalid_argument&) { t = true; } CHECK(t);
  CHECK(!p.release(0)); CHECK(p.alloc(4) == 0); CHECK(!p.release(1)); CHECK(p.release(0)); CHECK(!p.release(0)); CHECK(p.resize(0, 4) == -1);
}
TEST(resize_prefers_staying_put) { Pool p(100); p.alloc(20); long long b = p.alloc(20); p.release(0); CHECK(b == 20); CHECK(p.resize(20, 80) == 20); CHECK(p.freeBytes() == 20); }
TEST(resize_slides_down_over_itself) { Pool p(60); p.alloc(20); p.alloc(20); p.alloc(20); p.release(0); CHECK(p.resize(20, 35) == 0); CHECK(p.freeBytes() == 5); CHECK(p.release(0)); CHECK(p.largestFree() == 40); }
TEST(resize_keeps_alignment) { Pool p(64); p.alloc(5); CHECK(p.alloc(8, 8) == 8); CHECK(p.alloc(48) == 16); p.release(0); CHECK(p.resize(8, 12) == 0); CHECK(p.resize(0, 4) == 0); CHECK(p.resize(0, 17) == -1); CHECK(p.freeBytes() == 12); }
TEST(failed_resize_changes_nothing) { Pool p(30); p.alloc(10); p.alloc(10); p.alloc(10); p.release(20); CHECK(p.resize(0, 11) == -1); CHECK(p.freeBytes() == 10); CHECK(p.release(0)); CHECK(p.freeBlocks() == 2); }
TEST(resize_to_zero_frees) { Pool p(10); p.alloc(10); CHECK(p.resize(0, 0) == -1); CHECK(p.freeBytes() == 10); }
TEST(random_against_model) {
  std::mt19937 g(12345);
  for (int round = 0; round < 60; round++) {
    int cap = 40 + (int)(g() % 160); Pool p(cap); Model m(cap); std::vector<long long> live;
    for (int k = 0; k < 150; k++) {
      int op = (int)(g() % 10); long long n = 1 + (long long)(g() % 40), a = 1LL << (g() % 5);
      if (op < 4 || live.empty()) { long long x = m.alloc(n, a); CHECK(p.alloc(n, a) == x); if (x >= 0) live.push_back(x); }
      else {
        size_t i = g() % live.size(); long long at = live[i];
        if (op < 6) { CHECK(m.release(at)); CHECK(p.release(at)); live.erase(live.begin() + (long)i); }
        else { long long x = m.resize(at, n); CHECK(p.resize(at, n) == x); if (x >= 0) live[i] = x; }
      }
      SAME(p, m);
    }
  }
}
TEST(many_gaps_stay_fast) {
  const long long k = 100000; Pool p(k * 20);  // 100,000 gaps of 4..8 bytes between live blocks
  for (long long i = 0; i < 2 * k; i++) CHECK(p.alloc(10) == i * 10);
  for (long long i = 0; i < k; i++) CHECK(p.resize(i * 20 + 10, 2 + i % 5) == i * 20 + 10);
  // CPU time, not wall-clock time: other programs keeping the machine busy must not fail a fast answer.
  const std::clock_t t0 = std::clock();
  auto slow = [&] { return double(std::clock() - t0) / CLOCKS_PER_SEC > 8; };
  CHECK(p.freeBlocks() == k); CHECK(p.largestFree() == 8); long long sum = 0;
  for (long long i = 0; i < 150000 && !slow(); i++) {
    long long a = p.alloc(8); CHECK(a >= 0); sum += p.largestFree() + p.freeBytes() + p.freeBlocks(); CHECK(p.release(a));
    CHECK(p.alloc(9) == -1);
    long long b = (i * 7919 % k) * 20; CHECK(p.resize(b, 7) == b); CHECK(p.resize(b, 10) == b);
  }
  CHECK(!slow()); CHECK(sum > 0); CHECK(p.freeBlocks() == k);
}
int main() { return dtest::run(); }
