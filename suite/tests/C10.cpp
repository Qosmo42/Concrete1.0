#include "dtest.hpp"
#define main lqg_user_main
#include "solution.hpp"
#undef main
#include <vector>
struct Seq { std::vector<uint32_t> v; size_t i = 0; std::vector<std::pair<uint32_t, uint32_t>> args;
  uint32_t next(uint32_t lo, uint32_t hi) { args.push_back({lo, hi}); return v[i++ % v.size()]; } };
static IntermittentFault make(Seq& s, uint32_t lo = 100, uint32_t hi = 500) {
  return IntermittentFault(lo, hi, [&s](uint32_t a, uint32_t b) { return s.next(a, b); });
}
TEST(initial_idle_off) { Seq s{{200}}; auto f = make(s); CHECK(f.state() == FaultState::IDLE); CHECK(!f.output()); f.update(1000); CHECK(!f.output()); }
TEST(start_turns_on_and_draws_interval) { Seq s{{200}}; auto f = make(s); f.start(1000); CHECK(f.state() == FaultState::ACTIVE); CHECK(f.output()); CHECK(s.args.size() == 1); CHECK(s.args[0].first == 100 && s.args[0].second == 500); }
TEST(toggles_at_exact_interval) { Seq s{{200, 300}}; auto f = make(s); f.start(1000); f.update(1199); CHECK(f.output()); f.update(1200); CHECK(!f.output()); f.update(1499); CHECK(!f.output()); f.update(1500); CHECK(f.output()); }
TEST(no_drift_schedule_from_previous_deadline) { Seq s{{200, 300}}; auto f = make(s); f.start(1000); f.update(1250); CHECK(!f.output()); f.update(1499); CHECK(!f.output()); f.update(1500); CHECK(f.output()); }
TEST(one_toggle_per_update) { Seq s{{100}}; auto f = make(s); f.start(0); f.update(1000); CHECK(!f.output()); f.update(1000); CHECK(f.output()); }
TEST(rollover_safe) { Seq s{{300, 300}}; auto f = make(s); uint32_t t0 = 0xFFFFFF00u; f.start(t0); f.update(0xFFFFFFFFu); CHECK(f.output()); f.update(t0 + 299u); CHECK(f.output()); f.update(t0 + 300u); CHECK(!f.output()); }
TEST(rand_out_of_range_clamped) { Seq s{{5, 900}}; auto f = make(s); f.start(0); f.update(99); CHECK(f.output()); f.update(100); CHECK(!f.output()); f.update(599); CHECK(!f.output()); f.update(600); CHECK(f.output()); }
TEST(stop_clears_immediately) { Seq s{{200}}; auto f = make(s); f.start(0); f.stop(); CHECK(!f.output()); CHECK(f.state() == FaultState::IDLE); f.update(10000); CHECK(!f.output()); }
TEST(start_while_active_ignored) { Seq s{{200, 300}}; auto f = make(s); f.start(0); f.start(150); CHECK(s.args.size() == 1); f.update(200); CHECK(!f.output()); }
TEST(restart_after_stop) { Seq s{{200, 300}}; auto f = make(s); f.start(0); f.stop(); f.start(5000); CHECK(f.output()); f.update(5299); CHECK(f.output()); f.update(5300); CHECK(!f.output()); }
TEST(ctor_validation) { Seq s{{1}}; bool a = false, b = false;
  try { make(s, 0, 10); } catch (const std::invalid_argument&) { a = true; }
  try { make(s, 20, 10); } catch (const std::invalid_argument&) { b = true; }
  CHECK(a); CHECK(b); }
int main() { return dtest::run(); }
