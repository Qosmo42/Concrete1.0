// BINORYX — evidence tests for recovered data.
//
// Everything here answers one question: "how do we know?"  A single-byte XOR
// key, an AES key and a short string literal are all *claims about data*, and
// each claim is only worth making when the data itself supports it.  The tests
// live in one place so the section-wide scanner and the per-reference recovery
// in the type stage cannot drift apart and disagree about the same bytes.
//
// SPDX-License-Identifier: MIT
#pragma once

#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

#include "binoryx/core/core.hpp"

namespace binoryx {

// A recovered printable string: the plaintext, the key that produced it (0 for
// data that is already text) and how strong the evidence for it was.
struct StringEvidence {
    uint8_t key = 0;
    size_t len = 0;          // plaintext bytes reported
    size_t offset = 0;       // leading padding bytes trimmed before the text
    int score = 0;           // prose score of the accepted plaintext
    bool terminated = false; // the plaintext's own NUL follows the text
    std::string text;
    // How the plaintext was obtained when it was not stored as text
    // ("base64", "zlib", "affine-xor", "base64+affine-xor",
    // "affine-xor+zlib", "vm-push-out", ...); empty for plain/single-XOR.
    // Callers that only know `key` should prefer this label when present:
    // `key` then holds only the first XOR byte, not the whole transform.
    std::string method;
    // Bytes the claim occupies in the image, excluding its terminator,
    // when that differs from `len` (the UTF-8 text length): a UTF-16
    // string of 10 codepoints is ~20 image bytes but 10-30 UTF-8 bytes.
    // 0 means "same as len" (every single-byte encoding).  Callers that
    // reason about address extents (overlap, pruning, scan jumps) must
    // use this; callers that emit the text use `text`/`len`.
    size_t source_len = 0;
};

// Shortest run reported by the section-wide scanner: eight bytes is the length
// at which a wrong key almost never produces text by chance.
constexpr size_t kMinStringLen = 8;
// Short literals are handled separately, under stricter evidence: a reference
// from code, the literal's own terminator, and a word boundary on both sides.
// A run with no terminator behind it needs this much text before the scan will
// call it a string.  The number is a counting argument, not a taste: a given key
// maps a byte into the printable range with probability 95/256, so a run of 32
// bytes is 0.37^32 ~ 1e-14 per key.  Length alone at 32 was measured not to be
// enough (Cython's packed string table is surrounded by 32-48 byte runs that a
// wrong key maps onto letters), so below 128 bytes xor_string_evidence also
// requires word shape and >=97% text characters, and the caller rejects any
// key a rival key explains as well (key_is_ambiguous).  With those, the plain
// Cython binaries produce zero XOR claims and the 36-byte unterminated
// obfuscated payload is recovered (tests/cython/obfuscation_pipeline.py).
constexpr size_t kMinLongRun = 32;
constexpr size_t kMinShortLen = 3;
constexpr size_t kMaxShortLen = 7;

// UTF-8 text support.  String evidence is codepoint-based, not ASCII-only:
// a strict multi-byte sequence (no overlong forms, no surrogates, no C1
// controls, no private-use/tag codepoints) is text exactly as an ASCII
// letter is, while a lone continuation byte or a truncated/invalid
// sequence is not -- binary data does not become a string by containing
// bytes >= 0x80.  Returns the sequence length in bytes (1 for ASCII,
// whose printability the caller still checks), or 0 when the bytes at
// `p` are not a valid, text-bearing UTF-8 sequence within `avail`.
size_t utf8_sequence_len(const uint8_t* p, size_t avail, uint32_t* cp_out = nullptr);
// Approximate Unicode letter/digit classification for evidence ratios
// (scripts are letters; punctuation/symbol blocks are not).  ASCII is
// classified too, so callers can use one test for a whole string.
bool utf8_is_letter(uint32_t cp);
bool utf8_is_digit(uint32_t cp);

// Length of the run of printable bytes at `p` under `key`, bounded by `avail`
// and by `limit`.
size_t printable_run(const uint8_t* p, size_t avail, uint8_t key, size_t limit);

// Score `n` decrypted bytes as prose.  Returns 0 when the bytes are not text.
// A higher score is better text.  With `word_shape` the bytes must also have the
// shape of words (a longest word in a plausible range, a plausible mean word
// length); that is the right test for a C string literal and the wrong test for
// an interned-string table, which concatenates identifiers with no separators
// at all.
int prose_score(const uint8_t* plain, size_t n, bool word_shape = true);

// Length of the maximal prefix of `plain` that reads as text.  Stops at the
// first byte outside the text alphabet or at the third repeat of one character,
// then trims back so the text does not end inside a word or a repeat.
size_t text_prefix_len(const uint8_t* plain, size_t n);

// True when a key other than `key` explains the same `len` bytes at least as
// well as `key` does, so the key is not identified by the data.
bool key_is_ambiguous(const uint8_t* cipher, size_t len, uint8_t key, int score);

// Full evidence test for the run of `run` printable bytes at `cipher` under
// `key`.  Fills `out` and returns true only when the claim is supported.
// `allow_short_terminated` is for callers that already hold a reference
// to the address: a terminated payload shorter than kMinLongRun can be
// claimed there, while the section scan keeps its 32-byte floor (short
// terminated readings over plain string tables are false claims there,
// measured on /bin/ls).
bool xor_string_evidence(const uint8_t* cipher, size_t avail, size_t run, uint8_t key,
                         bool at_section_start, StringEvidence& out,
                         bool allow_short_terminated = false);

// Evidence test for a short literal at `p`: `p[n]` is the terminator, so the
// key is pinned to that byte and the plaintext must read as a word.
bool short_string_evidence(const uint8_t* p, size_t avail, bool at_section_start,
                           StringEvidence& out);

// Evidence test at an address code (or a pointer table) is known to use.
// The reference itself is evidence the section-wide scan does not have, so
// an unterminated single-byte-XOR payload shorter than kMinLongRun can be
// claimed here -- measured on tests/strings_bytes fixtures: 11-25 byte
// payloads with no encrypted NUL are the common shape of a decrypt loop
// over a fixed-length array, and the scan's 32-byte floor misses all of
// them.  The claim still needs prose with word shape, at least one space,
// >=97% text characters and no rival key explaining the bytes as well
// (key_is_ambiguous is applied inside).  Plain text at the address is
// claimed with key 0.  This does not lower the section scan's floor: the
// packed-table false claims that floor exists to stop have no reference
// pointing at their start.
bool referenced_string_evidence(const uint8_t* cipher, size_t avail,
                                bool at_section_start, StringEvidence& out);

// Wide-string evidence: UTF-16LE/BE and UTF-32LE/BE, plain or under a
// single-byte XOR key, decoded to UTF-8 in `out.text` with `out.method`
// naming the encoding ("utf-16le", "xor+utf-16be", ...) and
// `out.source_len` the image bytes the string occupies (terminator
// excluded).  Surrogate pairs are combined; lone surrogates, private
// use, controls and unassigned blocks are not text.
//
// The evidence differs from the single-byte tests because the alphabet
// does: a random 16-bit unit lands in some script block more often than
// not (the CJK blocks alone are ~42% of the space), so "a run of letter
// units" proves almost nothing.  What proves a wide string is the whole
// shape at once: a maximal run of assigned-script codepoints, closed by
// the encoding's own NUL unit, starting at a boundary (section start, a
// zero byte, or a preceding unit that is not wide text -- so a suffix of
// a longer wide string is not a second string), with a letter/digit/
// emoji majority, no long same-character repeat, and not the
// both-bytes-printable-ASCII pattern an ASCII string table makes when
// misread as CJK units.  The section scan (`referenced` false) requires
// that terminator and at least 4 codepoints, and tries an XOR key only
// where the key is pinned by the data (the constant high byte of an
// ASCII/Latin wide string, matching the byte before it: a previous
// encrypted terminator).  At a referenced address the reference is
// extra evidence: 3 codepoints suffice, an unterminated run of 8+
// codepoints ending at non-text data can be claimed, and every XOR key
// is tried (a rival key explaining the bytes as well rejects the claim,
// exactly as in the single-byte tests).  `work`, when given, is charged
// the bytes examined so the section scan's work cap bounds this too.
// When `at_section_start` is false the caller must allow reading up to
// four bytes before `p` (the boundary test examines the preceding unit),
// the wide form of the single-byte tests' one-byte lookback.
bool wide_string_evidence(const uint8_t* p, size_t avail,
                          bool at_section_start, bool referenced,
                          StringEvidence& out, size_t* work = nullptr);

// Layered constant evaluation at an address code is known to reference:
// Base64 (strict, padded or mixed-class), zlib/gzip (self-contained bounded
// inflate, Adler/CRC verified), affine XOR keystream `cipher[i] ^ (a + i*b)`
// (b = 0 is the single-byte case; a and b are *derived* by intersecting the
// key bytes that keep the head in the text alphabet, never guessed from a
// fixture), those layers composed up to depth 3 (base64+affine-xor,
// affine-xor+zlib, ...), and a stride-3 VM push/out bytecode pattern
// (constant opcode, printable immediate, constant opcode, optionally under
// a single-byte XOR).  Static/abstract evaluation only: nothing is
// executed, output is capped, and a claim needs the decoded bytes to read
// as prose or as a structured spaceless token (segments joined by
// `_ - : . /`), which is the shape runtime-decoded secrets actually have
// and the shape prose_score alone rejects.  Measured motivation (matrix
// 0.5.4): VM/XOR/Base64/Zlib fixtures decompiled 28/28 with secret
// plaintext recovered 0/28, because every payload was spaceless, affine,
// compressed, base64-wrapped or bytecode -- none of which the tests above
// could claim.  Fills `out` (text/method/key) on success.
bool decoded_payload_evidence(const uint8_t* p, size_t avail,
                              bool at_section_start, StringEvidence& out);

// Repeating multi-byte XOR: does `key[0..klen)` (2..32 bytes, themselves
// recovered from the image by the caller) open the ciphertext at `cipher`
// to prose?  The key is not guessed here -- with no key in the image a
// repeating-XOR payload of this length is not identifiable, and this test
// says so by construction.  At least 20 plaintext bytes with word shape
// and two spaces are required: a wrong key of any length maps 20 bytes
// into the text alphabet with probability ~(86/256)^20 ~ 4e-10, so the
// caller's bounded pair search cannot manufacture a claim.
bool multi_xor_evidence(const uint8_t* cipher, size_t avail, const uint8_t* key,
                        size_t klen, bool at_section_start, std::string& text_out,
                        int& score_out);

// Shannon entropy of `n` bytes, in bits per byte.
double shannon_entropy(const uint8_t* p, size_t n);

// True when the block is indistinguishable from random bytes (high entropy, no
// repeats, no low-byte bias).  Used to recognise keys and to refuse to call a
// random region a key.
bool high_entropy_block(const uint8_t* p, size_t n);

// True when `klen` (16/24/32) bytes at `p` carry the statistics of a symmetric
// key rather than of a table, a pointer array or text.  The thresholds are
// binomial tail bounds for uniform bytes, calibrated so a true random key is
// accepted ~99% of the time (measured in tests/cython/aes_key_evidence_test.cpp);
// they cannot, and do not claim to, separate a key from other random bytes.
bool aes_key_evidence(const Binary& bin, const uint8_t* p, size_t klen);

// Decrypt one 16-byte block under an AES-128/192/256 key (FIPS-197).
void aes_decrypt_block(const uint8_t* key, size_t klen, const uint8_t in[16],
                       uint8_t out[16]);

// Known-plaintext verification: true when some ciphertext block near the key
// in the image (within +-16 KiB, on the key's 16-byte grid or the image's)
// decrypts under this key -- ECB, or CBC chained from the preceding block --
// to structured plaintext: at least two consecutive text blocks, or one full
// text block / PKCS#7-padded text block.  This is the evidence that separates
// a key sitting inside random data from the random windows around it, which
// no byte statistic can do.  On success `plaintext_out` (when given) receives
// the recovered text.  `key` must point into `bin`'s image.
bool aes_key_plaintext_evidence(const Binary& bin, const uint8_t* key, size_t klen,
                                std::string* plaintext_out, size_t window = 16384);

// Every distinct payload this key opens near itself, longest first.  One
// key commonly seals several payloads (and one payload is reachable from
// several block offsets); reporting only the first block that proves the
// key truncates the rest -- measured: a 29-byte ECB payload reported as
// its last 13 bytes because the scan reached the second block first.
// Payloads are extended backwards and forwards block by block while the
// neighbouring block also decrypts to structured text, a CBC head block
// is opened with an IV searched in the image near the key/ciphertext
// (an IV stored as its own array is not the preceding ciphertext block),
// and overlapping/subsumed payloads are dropped.  The proof threshold per
// payload is exactly aes_key_plaintext_evidence's; collecting more of
// them does not lower it.  Empty when the key opens nothing.
std::vector<std::string> aes_key_plaintexts(const Binary& bin, const uint8_t* key,
                                            size_t klen, size_t window = 16384);

}  // namespace binoryx
