#include "dtest.hpp"
#define main lqg_user_main
#include "solution.hpp"
#undef main
#include <vector>
TEST(sequence_with_all_terms) {
  PidQ8 p(384, 64, 128, -1000, 1000);
  std::vector<std::pair<int, int>> in{{500, 0}, {500, 120}, {500, 260}, {500, 410}, {500, 530}, {500, 560}, {500, 505}, {500, 480}};
  std::vector<int> want{875, 730, 570, 362, 189, 174, 296, 324}, got;
  for (auto& x : in) got.push_back(p.step(x.first, x.second));
  CHECK(got == want); CHECK(p.integral() == 282);
}
TEST(integral_anti_windup_clamps) {
  PidQ8 p(256, 512, 0, -100, 100);
  for (int i = 0; i < 3; i++) CHECK(p.step(1000, 0) == 100);
  CHECK(p.integral() == 100);
  for (int i = 0; i < 3; i++) CHECK(p.step(0, 1000) == -100);
  CHECK(p.integral() == -100);
}
TEST(floor_division_for_negatives) { PidQ8 p(100, 0, 0, -32768, 32767); CHECK(p.step(-7, 0) == -3); CHECK(p.step(7, 0) == 2); }
TEST(needs_64bit_math) { PidQ8 p(65536, 0, 0, INT32_MIN, INT32_MAX); CHECK(p.step(2000000, 0) == 512000000); }
TEST(derivative_zero_on_first_step_and_after_reset) {
  PidQ8 p(0, 0, 256, -1000, 1000);
  CHECK(p.step(100, 0) == 0); CHECK(p.step(100, 50) == -50); CHECK(p.step(100, 50) == 0);
  p.reset(); CHECK(p.step(100, 0) == 0); CHECK(p.integral() == 0);
}
TEST(output_clamped) { PidQ8 p(2560, 0, 0, -50, 75); CHECK(p.step(100, 0) == 75); CHECK(p.step(-100, 0) == -50); }
TEST(ctor_rejects_bad_limits) { bool t = false; try { PidQ8 p(1, 1, 1, 10, -10); } catch (const std::invalid_argument&) { t = true; } CHECK(t); }
int main() { return dtest::run(); }
