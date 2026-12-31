// BINORYX — unit tests for layered constant evaluation in
// string_evidence.cpp (Base64 / zlib / gzip / affine-XOR / VM push-out,
// composed).  All payloads are synthesised here with keys, steps and
// tokens chosen for the test; nothing is copied from a fixture binary.
//
// Build: g++ -std=c++20 -O2 -I include tests/unit/strings_decoder_test.cpp
//            src/analyses/string_evidence.cpp src/core/image.cpp
//            -o /tmp/strings_decoder_test
// Run:   /tmp/strings_decoder_test   (exit 0 = all assertions held)
//
// SPDX-License-Identifier: MIT

#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

#include "binoryx/analysis/string_evidence.hpp"

namespace {
int failures = 0;
void check(bool ok, const char* what) {
    std::printf("%s %s\n", ok ? "ok  " : "FAIL", what);
    if (!ok) ++failures;
}

std::vector<uint8_t> bytes_of(const std::string& s) {
    return {s.begin(), s.end()};
}

// cipher[i] = plain[i] ^ (a + i*b)
std::vector<uint8_t> affine(const std::vector<uint8_t>& plain, uint8_t a,
                            uint8_t b) {
    std::vector<uint8_t> v = plain;
    for (size_t i = 0; i < v.size(); ++i)
        v[i] = uint8_t(v[i] ^ uint8_t(size_t(a) + i * size_t(b)));
    return v;
}

std::string b64_encode(const std::vector<uint8_t>& in) {
    static const char* tab =
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    std::string out;
    for (size_t i = 0; i < in.size(); i += 3) {
        const size_t left = in.size() - i;
        uint32_t acc = uint32_t(in[i]) << 16;
        if (left > 1) acc |= uint32_t(in[i + 1]) << 8;
        if (left > 2) acc |= in[i + 2];
        out += tab[(acc >> 18) & 63];
        out += tab[(acc >> 12) & 63];
        out += left > 1 ? tab[(acc >> 6) & 63] : '=';
        out += left > 2 ? tab[acc & 63] : '=';
    }
    return out;
}

uint32_t adler32_of(const std::vector<uint8_t>& v) {
    uint32_t a = 1, b = 0;
    for (uint8_t c : v) {
        a = (a + c) % 65521;
        b = (b + a) % 65521;
    }
    return (b << 16) | a;
}

uint32_t crc32_of(const std::vector<uint8_t>& v) {
    uint32_t crc = 0xffffffffu;
    for (uint8_t c : v) {
        crc ^= c;
        for (int i = 0; i < 8; ++i)
            crc = (crc >> 1) ^ (0xedb88320u & uint32_t(-int32_t(crc & 1)));
    }
    return crc ^ 0xffffffffu;
}

// zlib stream with a stored (uncompressed) DEFLATE block: exercises the
// wrapper + Adler path; dynamic-Huffman inflate is covered end-to-end by
// the matrix fixtures.
std::vector<uint8_t> zlib_stored(const std::vector<uint8_t>& plain) {
    std::vector<uint8_t> v = {0x78, 0x01, 0x01};
    const uint16_t len = uint16_t(plain.size());
    v.push_back(uint8_t(len));
    v.push_back(uint8_t(len >> 8));
    v.push_back(uint8_t(~len));
    v.push_back(uint8_t(~len >> 8));
    v.insert(v.end(), plain.begin(), plain.end());
    const uint32_t adler = adler32_of(plain);
    for (int i = 3; i >= 0; --i) v.push_back(uint8_t(adler >> (8 * i)));
    return v;
}

std::vector<uint8_t> gzip_stored(const std::vector<uint8_t>& plain) {
    std::vector<uint8_t> v = {0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 255, 0x01};
    const uint16_t len = uint16_t(plain.size());
    v.push_back(uint8_t(len));
    v.push_back(uint8_t(len >> 8));
    v.push_back(uint8_t(~len));
    v.push_back(uint8_t(~len >> 8));
    v.insert(v.end(), plain.begin(), plain.end());
    const uint32_t crc = crc32_of(plain);
    for (int i = 0; i < 4; ++i) v.push_back(uint8_t(crc >> (8 * i)));
    for (int i = 0; i < 4; ++i)
        v.push_back(uint8_t(plain.size() >> (8 * i)));
    return v;
}

bool recovers(std::vector<uint8_t> buf, const std::string& want,
              const char* method_part) {
    buf.insert(buf.end(), {0, 0, 0, 0, 0x41, 0x42, 0, 0});
    binoryx::StringEvidence ev;
    const bool ok = binoryx::referenced_string_evidence(
        buf.data(), buf.size(), true, ev);
    if (!ok || ev.text != want) {
        std::printf("     got ok=%d text='%s' method='%s'\n", int(ok),
                    ev.text.c_str(), ev.method.c_str());
        return false;
    }
    return ev.method.find(method_part) != std::string::npos;
}
}  // namespace

int main() {
    using namespace binoryx;
    const std::string token = "ORBIT_TOKEN_7319:window-open-42";
    const auto plain = bytes_of(token);

    check(recovers(affine(plain, 0x3d, 11), token, "affine-xor"),
          "affine xor spaceless token");
    check(recovers(affine(plain, 0x5a, 0), token, "xor"),
          "single xor spaceless token");
    check(recovers(bytes_of(b64_encode(plain)), token, "base64"),
          "base64 token");
    check(recovers(bytes_of(b64_encode(affine(plain, 0x21, 5))), token,
                   "base64+affine-xor"),
          "base64 + affine xor");
    check(recovers(zlib_stored(plain), token, "zlib"), "zlib token");
    check(recovers(gzip_stored(plain), token, "gzip"), "gzip token");
    check(recovers(affine(zlib_stored(plain), 0x44, 9), token,
                   "affine-xor+zlib"),
          "affine xor + zlib");

    // VM push/out bytecode, plain and under a single-byte XOR.  Opcode
    // numbers differ from any fixture on purpose.
    for (uint8_t key : {uint8_t(0), uint8_t(0x9c)}) {
        std::vector<uint8_t> code;
        for (char c : token) {
            code.push_back(uint8_t(3 ^ key));            // PUSH
            code.push_back(uint8_t(uint8_t(c) ^ key));   // immediate
            code.push_back(uint8_t(9 ^ key));            // OUT
        }
        check(recovers(code, token, "vm-push-out"),
              key ? "xor vm push/out" : "vm push/out");
    }

    // Negatives: random bytes, a pointer table, plain prose (claimed as
    // itself, not reinterpreted), and a long identifier.
    {
        std::vector<uint8_t> rnd(64);
        uint32_t s = 12345;
        for (auto& c : rnd) {
            s = s * 1664525u + 1013904223u;
            c = uint8_t(s >> 24);
        }
        StringEvidence ev;
        check(!decoded_payload_evidence(rnd.data(), rnd.size(), true, ev),
              "random bytes not decoded");
    }
    {
        std::vector<uint8_t> ptrs;
        for (int i = 0; i < 8; ++i) {
            const uint64_t v = 0x55550000ull + uint64_t(i * 0x40);
            for (int b = 0; b < 8; ++b) ptrs.push_back(uint8_t(v >> (8 * b)));
        }
        StringEvidence ev;
        check(!decoded_payload_evidence(ptrs.data(), ptrs.size(), true, ev),
              "pointer table not decoded");
    }
    {
        auto buf = bytes_of("the quick brown fox jumps over");
        buf.push_back(0);
        StringEvidence ev;
        check(referenced_string_evidence(buf.data(), buf.size(), true, ev) &&
                  ev.text == "the quick brown fox jumps over" &&
                  ev.method.empty(),
              "plain prose claimed as itself");
    }
    {
        auto buf = bytes_of("some_long_identifier_name_here");
        buf.push_back(0);
        StringEvidence ev;
        check(referenced_string_evidence(buf.data(), buf.size(), true, ev) &&
                  ev.text == "some_long_identifier_name_here",
              "identifier not base64-decoded");
    }
    std::printf(failures ? "FAILURES %d\n" : "ALL OK\n", failures);
    return failures ? 1 : 0;
}
