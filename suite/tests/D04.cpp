#include "dtest.hpp"
#define main lqg_user_main
#include "solution.hpp"
#undef main
TEST(not_due_before_interval) { uint32_t s = 1000; CHECK(!intervalDue(1999, s, 1000)); CHECK(s == 1000); }
TEST(due_at_exact_interval) { uint32_t s = 1000; CHECK(intervalDue(2000, s, 1000)); }
TEST(advances_by_interval_not_now) { uint32_t s = 1000; CHECK(intervalDue(2350, s, 1000)); CHECK(s == 2000); }
TEST(rollover) { uint32_t s = 0xFFFFFE00u; CHECK(!intervalDue(0x00000100u, s, 1000)); CHECK(intervalDue(0x000001E8u, s, 1000)); CHECK(s == (uint32_t)(0xFFFFFE00u + 1000u)); }
TEST(start_near_max_no_overflow_false_trigger) { uint32_t s = 0xFFFFFFF0u; CHECK(!intervalDue(0xFFFFFFF5u, s, 1000)); }
TEST(hz_basic) { CHECK(hzFromCount(500, 1000) == 500); CHECK(hzFromCount(3, 2000) == 2); CHECK(hzFromCount(1, 3000) == 0); }
TEST(hz_rounds_half_up) { CHECK(hzFromCount(5, 2000) == 3); CHECK(hzFromCount(7, 2000) == 4); }
TEST(hz_no_overflow) { CHECK(hzFromCount(5000000u, 1000) == 5000000u); CHECK(hzFromCount(4294967295u, 1000) == 4294967295u); }
TEST(hz_zero_elapsed) { CHECK(hzFromCount(123, 0) == 0); }
int main() { return dtest::run(); }
