#include "dtest.hpp"
#define main lqg_user_main
#include "solution.hpp"
#undef main
#include <algorithm>
#include <random>
using Bytes = std::vector<uint8_t>;
static uint8_t tcrc(const Bytes& b, size_t from, size_t to) { unsigned c = 0; for (size_t i = from; i < to; i++) for (int k = 7; k >= 0; k--) { unsigned top = (c >> 7) ^ ((b[i] >> k) & 1); c = (c << 1) & 0xFF; if (top) c ^= 0x07; } return (uint8_t)c; }
static Bytes frame(const Bytes& p) { Bytes f{0xAA, (uint8_t)p.size()}; f.insert(f.end(), p.begin(), p.end()); f.push_back(tcrc(f, 1, f.size())); return f; }
static Bytes cat(std::initializer_list<Bytes> l) { Bytes o; for (auto& x : l) o.insert(o.end(), x.begin(), x.end()); return o; }
// Independent model: parse the whole stream seen so far, from scratch, by position.
static std::pair<std::vector<Bytes>, size_t> model(const Bytes& s) {
  std::vector<Bytes> out; size_t drop = 0, i = 0;
  while (i < s.size()) {
    bool wait = false, good = false; size_t len = 0;
    if (s[i] == 0xAA) { if (i + 1 == s.size()) wait = true; else { len = s[i + 1]; if (len >= 1 && len <= 200) { if (s.size() - i < len + 3) wait = true; else good = tcrc(s, i + 1, i + 2 + len) == s[i + 2 + len]; } } }
    if (wait) break;
    if (good) { out.emplace_back(s.begin() + (long)i + 2, s.begin() + (long)(i + 2 + len)); i += len + 3; } else { drop++; i++; }
  }
  return {out, drop};
}
static void check(const Bytes& s, const std::vector<size_t>& cuts) {
  PacketDecoder d; std::vector<Bytes> got; size_t at = 0;
  for (size_t c : cuts) { auto r = d.feed(s.data() + at, c - at); got.insert(got.end(), r.begin(), r.end()); at = c; auto m = model(Bytes(s.begin(), s.begin() + (long)c)); CHECK(got == m.first); CHECK(d.dropped() == m.second); }
}
static void all(const Bytes& s) {
  check(s, {s.size()}); std::vector<size_t> one; for (size_t i = 1; i <= s.size(); i++) one.push_back(i); check(s, one);
  for (size_t i = 0; i <= s.size(); i++) check(s, {i, s.size()});
}
TEST(crc_check_value) { Bytes b{'1', '2', '3', '4', '5', '6', '7', '8', '9'}; CHECK(tcrc(b, 0, 9) == 0xF4); }
TEST(clean_frames) { Bytes s = cat({frame({1, 2, 3}), frame({9}), frame({0xAA, 0xAA})}); PacketDecoder d; auto r = d.feed(s.data(), s.size()); CHECK(r.size() == 3); CHECK((r[0] == Bytes{1, 2, 3})); CHECK((r[2] == Bytes{0xAA, 0xAA})); CHECK(d.dropped() == 0); all(s); }
TEST(noise_between_frames) { all(cat({{0, 1, 2}, frame({5, 6}), {0xFF}, frame({7}), {3}})); }
TEST(start_byte_repeated) { all(cat({{0xAA, 0xAA}, frame({1, 2}), {0xAA}})); }
TEST(bad_lengths) { all(cat({{0xAA, 0x00}, frame({4}), {0xAA, 201}, frame({5}), {0xAA, 0xFF}, frame({6})})); }
TEST(corrupt_frame_then_good) { Bytes f = frame({10, 20, 30}); f[3] ^= 1; all(cat({f, frame({8, 8})})); }
TEST(good_frame_hidden_inside_false_start) { Bytes inner = frame({7, 7, 7}); Bytes s = cat({{0xAA, 0x09, 1}, inner, {2, 3, 4, 5}}); PacketDecoder d; auto r = d.feed(s.data(), s.size()); CHECK(r.size() == 1); CHECK((r[0] == Bytes{7, 7, 7})); all(s); }
TEST(several_frames_released_at_once) { Bytes s = cat({{0xAA, 12}, frame({1}), frame({2}), frame({3}), {0}}); s.resize(15); all(s); }
TEST(longest_payload) { Bytes p(200); for (int i = 0; i < 200; i++) p[(size_t)i] = (uint8_t)(i * 7); Bytes s = cat({frame(p), frame(Bytes(200, 0xAA)), frame({1})}); PacketDecoder d; auto r = d.feed(s.data(), s.size()); CHECK(r.size() == 3); CHECK(r[0] == p); check(s, {100, 250, 407, s.size()}); }
TEST(empty_feed) { PacketDecoder d; CHECK(d.feed(nullptr, 0).empty()); CHECK(d.dropped() == 0); }
TEST(random_streams) {
  std::mt19937 g(99); const uint8_t common[] = {0xAA, 0xAA, 1, 2, 3, 0, 201, 0x55};
  for (int k = 0; k < 400; k++) {
    Bytes s; for (int j = 0; j < 12; j++) { if (g() % 2) { Bytes p(1 + g() % 6); for (auto& x : p) x = common[g() % 8]; Bytes f = frame(p); if (g() % 4 == 0) f[g() % f.size()] ^= (uint8_t)(1u << (g() % 8)); if (g() % 6 == 0) f.resize(g() % f.size()); s.insert(s.end(), f.begin(), f.end()); } else s.push_back(common[g() % 8]); }
    std::vector<size_t> cuts; for (size_t c = 0; c < s.size();) { c = std::min(s.size(), c + g() % 9); cuts.push_back(c); } check(s, cuts);
  }
}
int main() { return dtest::run(); }
