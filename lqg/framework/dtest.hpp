// Tiny deterministic test framework for hidden tests (C++ items).
#pragma once
#include <cstdio>
#include <exception>
#include <functional>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>
namespace dtest {
inline std::vector<std::pair<std::string, std::function<void()>>>& cases() {
  static std::vector<std::pair<std::string, std::function<void()>>> c; return c;
}
struct Reg { Reg(const char* n, std::function<void()> f) { cases().emplace_back(n, std::move(f)); } };
struct Fail : std::runtime_error { using std::runtime_error::runtime_error; };
inline std::string esc(const std::string& s) {
  std::string o; for (char ch : s) { if (ch == '"' || ch == '\\') o += '\\'; if (ch == '\n') { o += "\\n"; continue; } if ((unsigned char)ch >= 32) o += ch; } return o;
}
inline int run() {
  int passed = 0; std::string fails;
  for (auto& c : cases()) {
    try { c.second(); ++passed; }
    catch (const std::exception& e) { if (!fails.empty()) fails += ","; fails += "\"" + esc(c.first + ": " + e.what()).substr(0, 240) + "\""; }
    catch (...) { if (!fails.empty()) fails += ","; fails += "\"" + esc(c.first) + ": unknown exception\""; }
  }
  std::printf("\nLQG_RESULT {\"passed\":%d,\"total\":%d,\"failures\":[%s]}\n", passed, (int)cases().size(), fails.c_str());
  return 0;
}
}  // namespace dtest
#define DT_CAT2(a, b) a##b
#define DT_CAT(a, b) DT_CAT2(a, b)
#define TEST(name) static void name(); static dtest::Reg DT_CAT(reg_, name)(#name, name); static void name()
#define CHECK(c) do { if (!(c)) throw dtest::Fail(std::string("line ") + std::to_string(__LINE__) + ": " #c); } while (0)
