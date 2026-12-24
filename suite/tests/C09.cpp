#include "dtest.hpp"
#define main lqg_user_main
#include "solution.hpp"
#undef main
#include <tuple>
struct Mock : I2CBus {
  std::vector<std::tuple<int, int, int>> w; int failAt = -1; int n = 0;
  bool writeReg(uint8_t a, uint8_t r, uint8_t v) override { bool ok = (n++ != failAt); w.emplace_back(a, r, v); return ok; }
};
using W = std::vector<std::tuple<int, int, int>>;
static std::vector<std::pair<int, int>> FP() { return {{0, 1}, {8, 20}}; }
TEST(begin_sequence) {
  Mock m; RelayBank b(m, FP()); CHECK(b.begin());
  CHECK((m.w == W{{0x20, 0x14, 0}, {0x20, 0x15, 0}, {0x20, 0x00, 0}, {0x20, 0x01, 0}, {0x21, 0x14, 0}, {0x21, 0x15, 0}, {0x21, 0x00, 0}, {0x21, 0x01, 0}}));
  CHECK(b.mask() == 0);
}
TEST(set_before_begin_rejected) { Mock m; RelayBank b(m, FP()); CHECK(!b.setMask(1)); CHECK(m.w.empty()); }
TEST(only_changed_bytes_written) {
  Mock m; RelayBank b(m, FP()); b.begin(); m.w.clear();
  CHECK(b.setMask(0x00010004u));
  CHECK((m.w == W{{0x20, 0x14, 0x04}, {0x21, 0x14, 0x01}}));
  m.w.clear(); CHECK(b.setMask(0x00010004u)); CHECK(m.w.empty());
  CHECK(b.setMask(0x80010004u)); CHECK((m.w == W{{0x21, 0x15, 0x80}})); CHECK(b.mask() == 0x80010004u);
}
TEST(byte_to_register_mapping) {
  Mock m; RelayBank b(m, FP()); b.begin(); m.w.clear();
  CHECK(b.setMask(0x44332200u | 0x10u));
  CHECK((m.w == W{{0x20, 0x14, 0x10}, {0x20, 0x15, 0x22}, {0x21, 0x14, 0x33}, {0x21, 0x15, 0x44}}));
}
TEST(forbidden_pair_rejected_no_writes) {
  Mock m; RelayBank b(m, FP()); b.begin(); b.setMask(0x4); m.w.clear();
  CHECK(!b.setMask(0x3)); CHECK(m.w.empty()); CHECK(b.mask() == 0x4);
  CHECK(!b.setMask((1u << 8) | (1u << 20))); CHECK(m.w.empty());
}
TEST(single_bit_of_pair_allowed) { Mock m; RelayBank b(m, FP()); b.begin(); CHECK(b.setMask(1u << 20)); CHECK(b.setMask(1u)); }
TEST(write_failure_triggers_failsafe) {
  Mock m; RelayBank b(m, FP()); b.begin(); m.w.clear(); m.n = 0; m.failAt = 1;
  CHECK(!b.setMask(0x00000C0Cu));
  CHECK((m.w == W{{0x20, 0x14, 0x0C}, {0x20, 0x15, 0x0C}, {0x20, 0x14, 0}, {0x20, 0x15, 0}, {0x21, 0x14, 0}, {0x21, 0x15, 0}}));
  CHECK(b.mask() == 0);
}
TEST(failsafe_attempts_all_even_if_failing) {
  Mock m; RelayBank b(m, FP()); b.begin(); m.w.clear(); m.n = 0; m.failAt = 0;
  CHECK(!b.setMask(0x1u)); CHECK(m.w.size() == 5);
}
TEST(begin_failure_returns_false) { Mock m; m.failAt = 3; RelayBank b(m, FP()); CHECK(!b.begin()); }
TEST(invalid_forbidden_pairs_throw) {
  Mock m; bool t1 = false, t2 = false;
  try { RelayBank b(m, {{0, 32}}); } catch (const std::invalid_argument&) { t1 = true; }
  try { RelayBank b(m, {{5, 5}}); } catch (const std::invalid_argument&) { t2 = true; }
  CHECK(t1); CHECK(t2);
}
int main() { return dtest::run(); }
