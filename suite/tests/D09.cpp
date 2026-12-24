#include "dtest.hpp"
#define main lqg_user_main
#include "solution.hpp"
#undef main
TEST(window_evicts_oldest) {
  MovingAvg<4> m;
  CHECK(m.push(10) == 10); CHECK(m.push(20) == 15); CHECK(m.push(30) == 20); CHECK(m.push(40) == 25);
  CHECK(m.push(50) == 35); CHECK(m.push(60) == 45); CHECK(m.avg() == 45); CHECK(m.size() == 4);
}
TEST(round_half_away_from_zero) {
  MovingAvg<2> a; a.push(1); CHECK(a.push(2) == 2);
  MovingAvg<2> b; b.push(-1); CHECK(b.push(-2) == -2);
  MovingAvg<3> c; c.push(1); c.push(1); CHECK(c.push(2) == 1);
  MovingAvg<3> d; d.push(2); d.push(2); CHECK(d.push(1) == 2);
}
TEST(sum_does_not_overflow_int16) {
  MovingAvg<8> m; int16_t r = 0;
  for (int i = 0; i < 20; i++) r = m.push(30000);
  CHECK(r == 30000);
  MovingAvg<8> n; for (int i = 0; i < 20; i++) r = n.push(-32768);
  CHECK(r == -32768);
}
TEST(empty_average_is_zero) { MovingAvg<5> m; CHECK(m.avg() == 0); CHECK(m.size() == 0); }
TEST(clear_resets_everything) {
  MovingAvg<3> m; m.push(100); m.push(200); m.push(300); m.clear();
  CHECK(m.avg() == 0); CHECK(m.size() == 0); CHECK(m.push(5) == 5); CHECK(m.push(7) == 6);
}
TEST(window_of_one) { MovingAvg<1> m; CHECK(m.push(9) == 9); CHECK(m.push(-4) == -4); }
int main() { return dtest::run(); }
