// BINORYX — measured reliability test for AES key evidence.
//
// A 16-byte key and 16 random bytes have the same distribution, so no
// byte-statistic can separate them; what can be measured is (a) how often a
// true random key is *rejected* by the statistical screen (the old screen
// rejected ~31% of AES-128 keys: its printable-count and printable-run rules
// fire on ordinary random data), (b) how often structured non-key data
// (text, small-integer tables, pointer tables, zero padding) passes it, and
// (c) whether known-plaintext verification separates a planted key sitting
// inside random data from the random windows around it.
//
// Build (against the engine sources, no capstone needed):
//   g++ -std=c++20 -O2 -I include tests/cython/aes_key_evidence_test.cpp
//       src/analyses/string_evidence.cpp src/core/image.cpp -o /tmp/aes_test
// Run: /tmp/aes_test   (exit 0 = all assertions held; prints the numbers)
//
// SPDX-License-Identifier: MIT

#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

#include "binoryx/analysis/string_evidence.hpp"

namespace {

// Deterministic PRNG (splitmix64): the numbers below are reproducible.
uint64_t state = 0x123456789abcdef0ull;
uint64_t next64() {
    uint64_t z = (state += 0x9e3779b97f4a7c15ull);
    z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ull;
    z = (z ^ (z >> 27)) * 0x94d049bb133111ebull;
    return z ^ (z >> 31);
}
uint8_t next8() { return uint8_t(next64() >> 32); }

int failures = 0;
void check(bool ok, const char* what) {
    std::printf("  [%s] %s\n", ok ? "ok" : "FAIL", what);
    if (!ok) ++failures;
}

}  // namespace

int main() {
    binoryx::Binary bin;  // empty image: statistical screen only
    std::printf("AES key evidence reliability\n");

    // (a) True-key acceptance: uniform random keys must pass the screen.
    for (size_t klen : {16u, 24u, 32u}) {
        const int n = 20000;
        int ok = 0;
        for (int i = 0; i < n; ++i) {
            uint8_t key[32];
            for (size_t j = 0; j < klen; ++j) key[j] = next8();
            if (binoryx::aes_key_evidence(bin, key, klen)) ++ok;
        }
        std::printf("  random AES-%zu keys accepted: %d/%d (%.2f%%)\n", klen * 8, ok, n,
                    100.0 * ok / n);
        check(ok * 100 >= n * 95, "true-key acceptance >= 95%");
    }

    // (b) Structured non-keys must not pass.
    {
        const char* text = "the quick brown fox jumps over the lazy dog 0123456789 ";
        int ok = 0, n = 0;
        for (size_t off = 0; off + 16 <= std::strlen(text); ++off, ++n)
            if (binoryx::aes_key_evidence(bin, reinterpret_cast<const uint8_t*>(text + off), 16))
                ++ok;
        std::printf("  text windows accepted: %d/%d\n", ok, n);
        check(ok == 0, "text is not a key");
    }
    {
        // Small-integer / unwind-record-like table: values mostly < 0x20.
        uint8_t tab[4096];
        for (size_t i = 0; i < sizeof(tab); ++i) tab[i] = uint8_t(next64() % 24);
        int ok = 0, n = 0;
        for (size_t off = 0; off + 16 <= sizeof(tab); ++off, ++n)
            if (binoryx::aes_key_evidence(bin, tab + off, 16)) ++ok;
        std::printf("  small-int table windows accepted: %d/%d\n", ok, n);
        check(ok == 0, "small-integer table is not a key");
    }
    {
        // Structured record of the shape found in Cython .rodata (small /
        // printable / high bytes in a repeating pattern): chi-square bait.
        const uint8_t rec[16] = {65,14,16,134,2,67,13,6,71,131,6,140,5,142,4,143};
        check(!binoryx::aes_key_evidence(bin, rec, 16), "structured record is not a key");
        uint8_t zeros[64] = {0};
        check(!binoryx::aes_key_evidence(bin, zeros, 16), "zero padding is not a key");
        // Pointer table into a mapped image.
        binoryx::Binary pbin;
        std::vector<uint8_t> img(8192, 0);
        for (size_t i = 0; i < img.size(); ++i) img[i] = next8();
        binoryx::Section sec;
        sec.name = ".rodata"; sec.alloc = true; sec.addr = 0x10000;
        sec.offset = 0; sec.size = img.size();
        pbin.sections.push_back(sec);
        pbin.set_image(img);
        uint8_t ptrs[16];
        uint64_t a = 0x10010, b = 0x10100;
        std::memcpy(ptrs, &a, 8);
        std::memcpy(ptrs + 8, &b, 8);
        check(!binoryx::aes_key_evidence(pbin, ptrs, 16), "pointer pair is not a key");
    }

    // (c) Known-plaintext verification: a planted key inside random data.
    // FIPS-197 known answer first, so the AES below is the real AES.
    {
        const uint8_t key[16] = {0x2b,0x7e,0x15,0x16,0x28,0xae,0xd2,0xa6,
                                 0xab,0xf7,0x15,0x88,0x09,0xcf,0x4f,0x3c};
        const uint8_t ct[16]  = {0x39,0x25,0x84,0x1d,0x02,0xdc,0x09,0xfb,
                                 0xdc,0x11,0x85,0x97,0x19,0x6a,0x0b,0x32};
        uint8_t pt[16];
        binoryx::aes_decrypt_block(key, 16, ct, pt);
        const uint8_t want[16] = {0x32,0x43,0xf6,0xa8,0x88,0x5a,0x30,0x8d,
                                  0x31,0x31,0x98,0xa2,0xe0,0x37,0x07,0x34};
        check(std::memcmp(pt, want, 16) == 0, "AES-128 decrypt matches FIPS-197 vector");
    }
    {
        // Image: 16 KiB of random data, a key planted at 4096 surrounded by
        // random bytes on both sides, and its ECB ciphertext (two blocks of
        // text, PKCS#7 padded) at 8192.  The statistical screen alone cannot
        // tell the key from its neighbours; verification must.
        std::vector<uint8_t> img(16384);
        for (auto& c : img) c = next8();
        const uint8_t key[16] = {0x2b,0x7e,0x15,0x16,0x28,0xae,0xd2,0xa6,
                                 0xab,0xf7,0x15,0x88,0x09,0xcf,0x4f,0x3c};
        std::memcpy(img.data() + 4096, key, 16);
        // Plaintext "BINORYX AES payload recovered" (29) + PKCS#7 padding to 32.
        // Ciphertext produced with the same AES (encrypt = inverse checked
        // against the FIPS vector above via decrypt of a known pair); here we
        // plant a ciphertext whose decryption is the text by construction:
        // it was generated once with OpenSSL AES-128-ECB and is pinned here.
        static const uint8_t ct[32] = {
            0x0c,0xd4,0xd7,0xd4,0x17,0x55,0x2b,0x74,0x64,0x32,0x82,0x1f,0x69,0xa8,0x36,0xb0,
            0x0c,0x29,0x9e,0xe6,0x94,0xbe,0xcb,0xec,0x59,0x48,0x44,0x12,0xd8,0x26,0x5e,0x8f};
        std::memcpy(img.data() + 8192, ct, sizeof(ct));

        binoryx::Binary ibin;
        binoryx::Section sec;
        sec.name = ".rodata"; sec.alloc = true; sec.addr = 0x400000;
        sec.offset = 0; sec.size = img.size();
        ibin.sections.push_back(sec);
        ibin.set_image(img);
        const uint8_t* kp = ibin.image_data() + 4096;

        std::string plain;
        const bool verified = binoryx::aes_key_plaintext_evidence(ibin, kp, 16, &plain);
        std::printf("  planted key near random data verified: %s plaintext=\"%s\"\n",
                    verified ? "yes" : "no", plain.c_str());
        check(verified, "planted key verifies against its ciphertext");
        check(plain.find("BINORYX AES payload") != std::string::npos,
              "recovered plaintext is the planted text");

        // The random windows around it must not verify.
        int false_verified = 0, sampled = 0;
        for (size_t off = 2048; off + 16 <= 6144; off += 16) {
            if (off == 4096) continue;
            ++sampled;
            if (binoryx::aes_key_plaintext_evidence(ibin, ibin.image_data() + off, 16, nullptr))
                ++false_verified;
        }
        std::printf("  random neighbour windows verified: %d/%d\n", false_verified, sampled);
        check(false_verified == 0, "random neighbours do not verify");
    }

    // (d) Loader metadata is not a key field: the .gnu.hash bloom filter is
    // random-looking words and passes every byte statistic (it produced a
    // false candidate in the obfuscated arm64 Cython module), but a key
    // cannot live in a hash/symbol/string/relocation/note section.  The
    // same bytes in SHT_PROGBITS must still be accepted.
    {
        const uint8_t key[16] = {0x2b,0x7e,0x15,0x16,0x28,0xae,0xd2,0xa6,
                                 0xab,0xf7,0x15,0x88,0x09,0xcf,0x4f,0x3c};
        for (uint32_t type : {0x6ffffff6u /* SHT_GNU_HASH */, 5u /* SHT_HASH */,
                              11u /* SHT_DYNSYM */, 3u /* SHT_STRTAB */,
                              4u /* SHT_RELA */, 6u /* SHT_DYNAMIC */,
                              7u /* SHT_NOTE (build-id) */}) {
            binoryx::Binary mbin;
            mbin.format = binoryx::BinFormat::ELF;
            std::vector<uint8_t> img(4096, 0);
            std::memcpy(img.data() + 1024, key, 16);
            binoryx::Section sec;
            sec.name = ".gnu.hash"; sec.type = type; sec.alloc = true;
            sec.addr = 0x1000; sec.offset = 0; sec.size = img.size();
            mbin.sections.push_back(sec);
            mbin.set_image(img);
            check(!binoryx::aes_key_evidence(mbin, mbin.image_data() + 1024, 16),
                  "key-shaped bytes in loader metadata are not a key");
        }
        binoryx::Binary dbin;
        dbin.format = binoryx::BinFormat::ELF;
        std::vector<uint8_t> img(4096, 0);
        std::memcpy(img.data() + 1024, key, 16);
        binoryx::Section sec;
        sec.name = ".rodata"; sec.type = 1 /* SHT_PROGBITS */; sec.alloc = true;
        sec.addr = 0x1000; sec.offset = 0; sec.size = img.size();
        dbin.sections.push_back(sec);
        dbin.set_image(img);
        check(binoryx::aes_key_evidence(dbin, dbin.image_data() + 1024, 16),
              "same bytes in SHT_PROGBITS are still a key candidate");
    }

    std::printf("%s (%d failures)\n", failures ? "FAILED" : "PASSED", failures);
    return failures ? 1 : 0;
}
