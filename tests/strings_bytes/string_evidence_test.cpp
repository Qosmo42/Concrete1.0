// BINORYX — unit tests for referenced/multi-byte XOR and AES payload
// collection in string_evidence.cpp.  End-to-end measurement on real
// C++/Cython fixtures lives in run_strings_bytes.py beside this file.
//
// Build (against the engine sources, no capstone needed):
//   g++ -std=c++20 -O2 -I include tests/strings_bytes/string_evidence_test.cpp
//       src/analyses/string_evidence.cpp src/core/image.cpp -o /tmp/str_test
// Run: /tmp/str_test   (exit 0 = all assertions held)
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
std::vector<uint8_t> xored(const std::string& text, uint8_t key) {
    std::vector<uint8_t> v;
    for (char c : text) v.push_back(uint8_t(uint8_t(c) ^ key));
    return v;
}
}  // namespace

int main() {
    using namespace binoryx;

    // Referenced unterminated single-byte XOR, shorter than the section
    // scan's 32-byte floor.
    {
        auto ct = xored("secret launch code", 0x5a);
        ct.insert(ct.end(), {0, 0, 0, 0});
        StringEvidence ev;
        check(referenced_string_evidence(ct.data(), ct.size(), true, ev) &&
                  ev.key == 0x5a && ev.text == "secret launch code",
              "referenced xor1 medium unterminated");
    }
    {
        auto ct = xored("open sesame", 0x5a);
        ct.insert(ct.end(), {0, 0, 0});
        StringEvidence ev;
        check(referenced_string_evidence(ct.data(), ct.size(), true, ev) &&
                  ev.text == "open sesame",
              "referenced xor1 short unterminated");
    }
    // Padding zeros around an encrypted payload are not part of the text.
    {
        std::vector<uint8_t> buf = {0, 0};
        auto ct = xored("attack at dawn from the northern ridge line", 0x5a);
        buf.insert(buf.end(), ct.begin(), ct.end());
        buf.insert(buf.end(), {0, 0, 0});
        StringEvidence ev;
        const size_t run = printable_run(buf.data(), buf.size(), 0x5a, buf.size());
        check(xor_string_evidence(buf.data(), buf.size(), run, 0x5a, true, ev) &&
                  ev.offset == 2 &&
                  ev.text == "attack at dawn from the northern ridge line",
              "xor padding trimmed, offset reported");
    }
    // Random bytes at a referenced address claim nothing.
    {
        std::vector<uint8_t> rnd;
        uint64_t s = 0x9e3779b97f4a7c15ull;
        for (int i = 0; i < 64; ++i) {
            s ^= s << 13; s ^= s >> 7; s ^= s << 17;
            rnd.push_back(uint8_t(s >> 32));
        }
        StringEvidence ev;
        check(!referenced_string_evidence(rnd.data(), rnd.size(), true, ev),
              "referenced random bytes: no claim");
        std::string text;
        int score = 0;
        const uint8_t key[] = {0x13, 0x7f, 0x42, 0xa5, 0x09, 0xc3, 0x5e, 0x21};
        check(!multi_xor_evidence(rnd.data(), rnd.size(), key, sizeof(key), true,
                                  text, score),
              "multi-xor random bytes: no claim");
    }
    // Repeating multi-byte XOR with the key supplied from the image.
    {
        const uint8_t key[] = {0x13, 0x7f, 0x42, 0xa5, 0x09, 0xc3, 0x5e, 0x21};
        const std::string plain = "rendezvous at pier nine";
        std::vector<uint8_t> ct;
        for (size_t i = 0; i < plain.size(); ++i)
            ct.push_back(uint8_t(uint8_t(plain[i]) ^ key[i % sizeof(key)]));
        ct.insert(ct.end(), {0, 0, 0});
        std::string text;
        int score = 0;
        check(multi_xor_evidence(ct.data(), ct.size(), key, sizeof(key), true,
                                 text, score) &&
                  text == plain,
              "multi-xor 8-byte key recovered");
        // A wrong key length does not manufacture the text.
        check(!multi_xor_evidence(ct.data(), ct.size(), key, 4, true, text, score),
              "multi-xor wrong key length: no claim");
    }
    // AES: several payloads under one key, reported whole, including a
    // CBC payload whose IV is stored as its own array.  Ciphertexts are
    // pinned (generated once with OpenSSL, AES-128, PKCS#7).
    {
        const uint8_t key[16] = {43, 126, 21, 22, 40, 174, 210, 166,
                                 171, 247, 21, 136, 9, 207, 79, 60};
        const uint8_t ecb_ct[32] = {12, 212, 215, 212, 23, 85, 43, 116,
                                    100, 50, 130, 31, 105, 168, 54, 176,
                                    12, 41, 158, 230, 148, 190, 203, 236,
                                    89, 72, 68, 18, 216, 38, 94, 143};
        // "cbc chained plaintext with iv stored nearby" CBC, IV 0x30..0x3f.
        const uint8_t iv[16] = {0x30, 0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37,
                                0x38, 0x39, 0x3a, 0x3b, 0x3c, 0x3d, 0x3e, 0x3f};
        std::vector<uint8_t> img(4096, 0);
        std::memcpy(img.data() + 512, key, 16);
        std::memcpy(img.data() + 1024, ecb_ct, 32);
        std::memcpy(img.data() + 2048, iv, 16);
        // Build the CBC ciphertext with the engine's own decrypt inverse
        // is not available; instead verify ECB collection + truncation
        // fix here, and CBC end-to-end in run_strings_bytes.py.
        Binary bin;
        bin.set_image(img);
        const auto plains = aes_key_plaintexts(bin, bin.image_data() + 512, 16);
        bool found = false;
        for (const auto& t : plains)
            if (t == "BINORYX AES payload recovered") found = true;
        check(found, "aes ecb payload reported whole (not truncated tail)");
        check(aes_key_plaintext_evidence(bin, bin.image_data() + 512, 16, nullptr),
              "aes evidence bool unchanged");
        // A key that opens nothing: empty, no claim.
        std::vector<uint8_t> img2(4096, 0);
        const uint8_t other[16] = {1, 2, 3, 4, 5, 6, 7, 8,
                                   9, 10, 11, 12, 13, 14, 15, 16};
        std::memcpy(img2.data() + 512, other, 16);
        std::memcpy(img2.data() + 1024, ecb_ct, 32);
        Binary bin2;
        bin2.set_image(img2);
        check(aes_key_plaintexts(bin2, bin2.image_data() + 512, 16).empty(),
              "aes wrong key: no payload claimed");
    }


    // UTF-8 text (Arabic) is recovered like ASCII text, plain and under
    // a single-byte XOR key; invalid UTF-8 is not text at all.
    {
        const std::string arabic =
            "مرحبا بالعالم، هذا اختبار استرجاع النصوص العربية";
        std::vector<uint8_t> buf(arabic.begin(), arabic.end());
        buf.insert(buf.end(), {0, 0, 0});
        StringEvidence ev;
        check(referenced_string_evidence(buf.data(), buf.size(), true, ev) &&
                  ev.key == 0 && ev.text == arabic,
              "referenced plain arabic utf-8 recovered");
        check(prose_score(buf.data(), arabic.size(), true) > 0,
              "arabic prose scores as prose");
        check(printable_run(buf.data(), buf.size(), 0, buf.size()) ==
                  arabic.size(),
              "printable_run traverses utf-8 sequences");
    }
    {
        const std::string arabic =
            "سر عربي مشفر لا يجب أن يضيع أبدا في الترجمة";
        auto ct = xored(arabic, 0x5a);
        ct.push_back(0x5a);  // encrypted NUL terminator
        ct.insert(ct.end(), {0, 0, 0});
        StringEvidence ev;
        check(referenced_string_evidence(ct.data(), ct.size(), true, ev) &&
                  ev.key == 0x5a && ev.text == arabic && ev.terminated,
              "referenced xor arabic recovered, terminator recognised");
    }
    {
        // Mixed Arabic/ASCII with digits and punctuation.
        const std::string mixed =
            "النتيجة: value=42 و الحالة ناجحة بنسبة 100%!";
        std::vector<uint8_t> buf(mixed.begin(), mixed.end());
        buf.push_back(0);
        StringEvidence ev;
        check(referenced_string_evidence(buf.data(), buf.size(), true, ev) &&
                  ev.text == mixed,
              "mixed arabic/ascii/digits recovered");
    }
    {
        // Short Arabic word in the 3..7 byte window.
        const std::string word = "نعم";
        std::vector<uint8_t> buf(word.begin(), word.end());
        buf.push_back(0);
        StringEvidence ev;
        check(short_string_evidence(buf.data(), buf.size(), true, ev) &&
                  ev.text == word,
              "short arabic word recovered");
    }
    {
        // Invalid UTF-8 (lone continuations, overlong, truncated) must
        // not become strings.
        const uint8_t bad1[] = {0x85, 0x85, 0x85, 0x85, 0x85, 0x85, 0x85, 0x85, 0};
        const uint8_t bad2[] = {0xc0, 0xaf, 0xc0, 0xaf, 0xc0, 0xaf, 0xc0, 0xaf, 0};
        const uint8_t bad3[] = {0xd9, 0x85, 0xd8, 0xb1, 0xd8, 0xad, 0xd8, 0};
        StringEvidence ev;
        check(printable_run(bad1, sizeof(bad1), 0, sizeof(bad1)) == 0 &&
                  printable_run(bad2, sizeof(bad2), 0, sizeof(bad2)) == 0,
              "invalid utf-8 bytes are not printable");
        check(!referenced_string_evidence(bad1, sizeof(bad1), true, ev) &&
                  !referenced_string_evidence(bad2, sizeof(bad2), true, ev) &&
                  !referenced_string_evidence(bad3, sizeof(bad3), true, ev),
              "invalid utf-8: no string claimed");
        check(prose_score(bad1, 8, false) == 0,
              "invalid utf-8 does not score as prose");
    }
    {
        // Base64-wrapped Arabic payload decodes to text.
        const std::string b64 =
            "2YXYsdit2KjYpyDYqNin2YTYudin2YTZhSDZh9iw2Kcg2LPYsSDZhdiu2YHZiiDYr9in2K7ZhCDYqtix2YXZitiyINin2YTZgtin2LnYr9ip";
        std::vector<uint8_t> buf(b64.begin(), b64.end());
        buf.push_back(0);
        StringEvidence ev;
        check(referenced_string_evidence(buf.data(), buf.size(), true, ev) &&
                  ev.text ==
                      "مرحبا بالعالم هذا سر مخفي داخل ترميز القاعدة",
              "base64 arabic payload recovered");
    }

    // Wide strings: UTF-16LE/BE and UTF-32LE/BE, plain and XORed,
    // decoded to UTF-8 with the encoding named in `method`.
    {
        auto wide16 = [](const std::u16string& s, bool be, uint8_t key) {
            std::vector<uint8_t> v;
            for (char16_t c : s) {
                const uint8_t lo = uint8_t(c), hi = uint8_t(c >> 8);
                v.push_back(uint8_t((be ? hi : lo) ^ key));
                v.push_back(uint8_t((be ? lo : hi) ^ key));
            }
            v.push_back(key);
            v.push_back(key);  // encrypted terminator unit
            v.insert(v.end(), {0, 0, 0, 0});
            return v;
        };
        auto wide32 = [](const std::u32string& s, bool be) {
            std::vector<uint8_t> v;
            for (char32_t c : s)
                for (int i = 0; i < 4; ++i)
                    v.push_back(uint8_t(c >> (8 * (be ? 3 - i : i))));
            v.insert(v.end(), {0, 0, 0, 0, 0, 0});
            return v;
        };
        StringEvidence ev;
        auto buf = wide16(u"Hello wide world", false, 0);
        check(referenced_string_evidence(buf.data(), buf.size(), true, ev) &&
                  ev.text == "Hello wide world" && ev.method == "utf-16le" &&
                  ev.source_len == 32 && ev.terminated,
              "utf-16le ascii recovered");
        buf = wide16(u"مرحبا بالعالم من بينوريكس", false, 0);
        check(referenced_string_evidence(buf.data(), buf.size(), true, ev) &&
                  ev.text == "مرحبا بالعالم من بينوريكس" &&
                  ev.method == "utf-16le",
              "utf-16le arabic recovered");
        buf = wide16(u"你好世界这是一个宽字符串测试", false, 0);
        check(referenced_string_evidence(buf.data(), buf.size(), true, ev) &&
                  ev.text == "你好世界这是一个宽字符串测试",
              "utf-16le chinese recovered (not byte-swapped)");
        buf = wide16(u"北京上海广州深圳", true, 0);
        check(referenced_string_evidence(buf.data(), buf.size(), true, ev) &&
                  ev.text == "北京上海广州深圳" && ev.method == "utf-16be",
              "utf-16be chinese recovered");
        buf = wide16(u"مرحبا بالعالم BE 123", true, 0);
        check(referenced_string_evidence(buf.data(), buf.size(), true, ev) &&
                  ev.text == "مرحبا بالعالم BE 123" &&
                  ev.method == "utf-16be",
              "utf-16be arabic recovered");
        buf = wide16(u"launch 🚀🎉 done ok", false, 0);
        check(referenced_string_evidence(buf.data(), buf.size(), true, ev) &&
                  ev.text == "launch 🚀🎉 done ok",
              "utf-16le surrogate pairs recovered");
        buf = wide16(u"نعم", false, 0);
        check(referenced_string_evidence(buf.data(), buf.size(), true, ev) &&
                  ev.text == "نعم",
              "utf-16le short arabic (3 cp, referenced) recovered");
        auto buf32 = wide32(U"UTF32 مرحبا test 7", false);
        check(referenced_string_evidence(buf32.data(), buf32.size(), true,
                                         ev) &&
                  ev.text == "UTF32 مرحبا test 7" &&
                  ev.method == "utf-32le",
              "utf-32le recovered");
        buf32 = wide32(U"三十二位宽字符串", true);
        check(referenced_string_evidence(buf32.data(), buf32.size(), true,
                                         ev) &&
                  ev.text == "三十二位宽字符串" && ev.method == "utf-32be",
              "utf-32be chinese recovered");
        buf = wide16(u"secret wide payload here", false, 0x5a);
        check(referenced_string_evidence(buf.data(), buf.size(), true, ev) &&
                  ev.text == "secret wide payload here" && ev.key == 0x5a &&
                  ev.method == "xor+utf-16le",
              "xor utf-16le ascii recovered");
        buf = wide16(u"رسالة سرية واسعة", false, 0x37);
        check(referenced_string_evidence(buf.data(), buf.size(), true, ev) &&
                  ev.text == "رسالة سرية واسعة" && ev.key == 0x37,
              "xor utf-16le arabic recovered");
        // Odd-offset placement: pad byte in front, referenced at the pad.
        {
            auto inner = wide16(u"odd offset wide string", false, 0);
            std::vector<uint8_t> odd = {0x7f};
            odd.insert(odd.end(), inner.begin(), inner.end());
            check(referenced_string_evidence(odd.data(), odd.size(), true,
                                             ev) &&
                      ev.text == "odd offset wide string" && ev.offset == 1,
                  "utf-16le odd offset recovered with offset");
        }
        // Section-scan form: terminator required, 4+ codepoints.
        buf = wide16(u"scan wide string here", false, 0);
        check(wide_string_evidence(buf.data(), buf.size(), true, false,
                                   ev) &&
                  ev.text == "scan wide string here",
              "wide scan form recovered");
        // Negative controls: random uint16 table, small-integer table,
        // ASCII table, legacy single-byte encodings.  None may turn
        // into a wide (or any) string claim at a referenced address.
        {
            std::vector<uint8_t> rnd;
            uint64_t s = 20261219;
            for (int i = 0; i < 96; ++i) {
                s = s * 6364136223846793005ull + 1442695040888963407ull;
                const uint16_t u = uint16_t(s >> 33);
                rnd.push_back(uint8_t(u));
                rnd.push_back(uint8_t(u >> 8));
            }
            rnd.insert(rnd.end(), {0, 0});
            check(!wide_string_evidence(rnd.data(), rnd.size(), true, true,
                                        ev),
                  "random uint16 table: no wide claim");
            std::vector<uint8_t> small;
            for (int i = 0; i < 64; ++i) {
                const uint16_t u = uint16_t(i * 37 % 500);
                small.push_back(uint8_t(u));
                small.push_back(uint8_t(u >> 8));
            }
            small.insert(small.end(), {0, 0});
            check(!wide_string_evidence(small.data(), small.size(), true,
                                        true, ev),
                  "small-integer uint16 table: no wide claim");
            const char* ascii = "plain ascii string table entry one";
            std::vector<uint8_t> ab(ascii, ascii + std::strlen(ascii) + 1);
            check(!wide_string_evidence(ab.data(), ab.size(), true, true,
                                        ev),
                  "ascii table: no wide claim");
            // Windows-1256 Arabic bytes and Latin-1 bytes are not wide
            // text and not valid UTF-8: no claim of either kind.
            const uint8_t cp1256[] = {0xe3, 0xd1, 0xcd, 0xc8, 0xc7, 0x20,
                                      0xc8, 0xc7, 0xe1, 0xda, 0xc7, 0xe1,
                                      0xe3, 0x00, 0x00, 0x00};
            check(!referenced_string_evidence(cp1256, sizeof(cp1256), true,
                                              ev),
                  "legacy cp1256 bytes: no claim");
            const uint8_t latin1[] = {'c', 'a', 'f', 0xe9, ' ', 'r', 0xe9,
                                      's', 'u', 'm', 0xe9, ' ', 'n', 'a',
                                      0xef, 'v', 'e', ' ', 'f', 'a', 0xe7,
                                      'a', 'd', 'e', 0x00, 0x00, 0x00};
            check(!referenced_string_evidence(latin1, sizeof(latin1), true,
                                              ev),
                  "legacy latin-1 bytes: no claim");
        }
    }
    // Boundary regression: an XOR payload packed behind unrelated
    // ciphertext whose last byte decrypts to a UTF-8 lead byte (0xcf)
    // is not a suffix of a word and must be claimed; behind a
    // continuation byte (end of a multi-byte letter) it must not.
    {
        std::vector<uint8_t> buf = {0x00, 0xf8};
        auto ct = xored("cython xor payload hidden in bytes", 0x37);
        buf.insert(buf.end(), ct.begin(), ct.end());
        buf.insert(buf.end(), {0, 0, 0});
        StringEvidence ev;
        check(referenced_string_evidence(buf.data() + 2, buf.size() - 2,
                                         false, ev) &&
                  ev.key == 0x37 &&
                  ev.text == "cython xor payload hidden in bytes",
              "xor payload behind lead-byte-decrypting ciphertext claimed");
        buf[1] = uint8_t(0x8c ^ 0x37);  // decrypts to continuation byte
        check(!referenced_string_evidence(buf.data() + 2, buf.size() - 2,
                                          false, ev),
              "xor payload behind continuation byte not claimed");
    }

    std::printf("%s (%d failures)\n", failures ? "FAILED" : "all ok", failures);
    return failures ? 1 : 0;
}
