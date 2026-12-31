// BINORYX — evidence tests for recovered data (see the header for the why).
// SPDX-License-Identifier: MIT

#include "binoryx/analysis/string_evidence.hpp"

#include <algorithm>
#include <cmath>
#include <cstring>
#include <vector>

namespace binoryx {
namespace {

inline bool is_alpha(uint8_t c) {
    const uint8_t l = uint8_t(c | 0x20);
    return l >= 'a' && l <= 'z';
}

inline bool is_digit(uint8_t c) { return c >= '0' && c <= '9'; }

inline bool is_word(uint8_t c) { return is_alpha(c) || is_digit(c) || c == '_'; }
inline bool is_text_char(uint8_t c);

// --- UTF-8 -----------------------------------------------------------------
// Decode one codepoint from bytes decrypted with `key` (0 = plain).  Strict
// RFC 3629: overlong forms, surrogates and values above U+10FFFF are
// rejected, as are codepoints that are never string evidence (C1 controls,
// private use, tags, U+FFFE/U+FFFF, a stray BOM).  Combining marks below
// U+00A0 are the one exception to the >= U+00A0 floor.  Returns the byte
// length, or 0 when invalid/truncated.  ASCII returns 1 with cp = byte;
// printability of ASCII remains the caller's test, as before.
size_t decode_utf8(const uint8_t* p, size_t avail, uint8_t key, uint32_t& cp) {
    if (!avail) return 0;
    const uint8_t c0 = uint8_t(p[0] ^ key);
    if (c0 < 0x80) {
        cp = c0;
        return 1;
    }
    size_t len;
    uint32_t min_cp;
    if (c0 >= 0xc2 && c0 <= 0xdf) { len = 2; cp = c0 & 0x1f; min_cp = 0x80; }
    else if (c0 >= 0xe0 && c0 <= 0xef) { len = 3; cp = c0 & 0x0f; min_cp = 0x800; }
    else if (c0 >= 0xf0 && c0 <= 0xf4) { len = 4; cp = c0 & 0x07; min_cp = 0x10000; }
    else return 0;  // continuation byte, 0xc0/0xc1 overlong lead, 0xf5+
    if (avail < len) return 0;
    for (size_t i = 1; i < len; ++i) {
        const uint8_t c = uint8_t(p[i] ^ key);
        if ((c & 0xc0) != 0x80) return 0;
        cp = (cp << 6) | (c & 0x3f);
    }
    if (cp < min_cp || cp > 0x10ffff) return 0;
    if (cp >= 0xd800 && cp <= 0xdfff) return 0;          // surrogate
    if (cp >= 0xe000 && cp <= 0xf8ff) return 0;          // private use
    if (cp >= 0xf0000) return 0;                         // private use / tags
    if (cp == 0xfeff || cp == 0xfffe || cp == 0xffff) return 0;
    const bool combining = (cp >= 0x300 && cp <= 0x36f) ||
                           (cp >= 0x1ab0 && cp <= 0x1aff) ||
                           (cp >= 0x1dc0 && cp <= 0x1dff) ||
                           (cp >= 0x20d0 && cp <= 0x20ff) ||
                           (cp >= 0xfe20 && cp <= 0xfe2f);
    if (cp < 0xa0 && !combining) return 0;               // C1 controls etc.
    return len;
}

bool is_combining_mark(uint32_t cp) {
    return (cp >= 0x300 && cp <= 0x36f) || (cp >= 0x1ab0 && cp <= 0x1aff) ||
           (cp >= 0x1dc0 && cp <= 0x1dff) || (cp >= 0x20d0 && cp <= 0x20ff) ||
           (cp >= 0xfe20 && cp <= 0xfe2f) || (cp >= 0x483 && cp <= 0x489) ||
           (cp >= 0x591 && cp <= 0x5bd) || cp == 0x5bf ||
           (cp >= 0x5c1 && cp <= 0x5c2) || (cp >= 0x5c4 && cp <= 0x5c7) ||
           (cp >= 0x610 && cp <= 0x61a) || (cp >= 0x64b && cp <= 0x65f) ||
           cp == 0x670 || (cp >= 0x6d6 && cp <= 0x6dc) ||
           (cp >= 0x6df && cp <= 0x6e4) || (cp >= 0x6e7 && cp <= 0x6e8) ||
           (cp >= 0x6ea && cp <= 0x6ed);
}

// Decimal digits of the major scripts (Arabic-Indic included).  Other
// scripts' digits fall through to "letter", which only loosens the
// digit-ratio guard for them, never the validity test.
bool is_unicode_digit(uint32_t cp) {
    return (cp >= '0' && cp <= '9') || (cp >= 0x660 && cp <= 0x669) ||
           (cp >= 0x6f0 && cp <= 0x6f9) || (cp >= 0x7c0 && cp <= 0x7c9) ||
           (cp >= 0x966 && cp <= 0x96f) || (cp >= 0x9e6 && cp <= 0x9ef) ||
           (cp >= 0xa66 && cp <= 0xa6f) || (cp >= 0xae6 && cp <= 0xae6 + 9) ||
           (cp >= 0xb66 && cp <= 0xb6f) || (cp >= 0xbe6 && cp <= 0xbef) ||
           (cp >= 0xc66 && cp <= 0xc6f) || (cp >= 0xce6 && cp <= 0xcef) ||
           (cp >= 0xd66 && cp <= 0xd6f) || (cp >= 0xde6 && cp <= 0xdef) ||
           (cp >= 0xe50 && cp <= 0xe59) || (cp >= 0xed0 && cp <= 0xed9) ||
           (cp >= 0xf20 && cp <= 0xf29) || (cp >= 0x1040 && cp <= 0x1049) ||
           (cp >= 0x1090 && cp <= 0x1099) || (cp >= 0x17e0 && cp <= 0x17e9) ||
           (cp >= 0x1810 && cp <= 0x1819) || (cp >= 0xff10 && cp <= 0xff19);
}

// Letter test for evidence ratios: scripts are letters; the punctuation,
// symbol, arrow, currency and pictograph blocks are text but not letters.
bool is_unicode_letter(uint32_t cp) {
    if (cp < 0x80) return is_alpha(uint8_t(cp));
    if (is_unicode_digit(cp)) return false;
    if (is_combining_mark(cp)) return true;
    if (cp == 0x60c || cp == 0x61b || cp == 0x61f) return false;  // ، ؛ ؟
    if (cp >= 0x66a && cp <= 0x66d) return false;                  // ٪ ٫ ٬ ٭
    if (cp >= 0xa1 && cp <= 0xbf) return false;
    if (cp == 0xd7 || cp == 0xf7) return false;
    if (cp >= 0x700 && cp <= 0x70d) return false;
    if (cp >= 0x1800 && cp <= 0x180a) return false;
    if (cp >= 0x2000 && cp <= 0x2bff) return false;  // punct/symbols/arrows
    if (cp >= 0x2e00 && cp <= 0x2e7f) return false;
    if (cp >= 0x3000 && cp <= 0x303f) return false;
    if (cp >= 0xfe10 && cp <= 0xfe1f) return false;
    if (cp >= 0xfe30 && cp <= 0xfe6f) return false;
    if (cp >= 0xff01 && cp <= 0xff0f) return false;
    if (cp >= 0xff1a && cp <= 0xff20) return false;
    if (cp >= 0xff3b && cp <= 0xff40) return false;
    if (cp >= 0xff5b && cp <= 0xff65) return false;
    if (cp >= 0x1f000) return false;  // pictographs / emoji planes
    return true;
}

inline bool is_word_cp(uint32_t cp) {
    return is_unicode_letter(cp) || is_unicode_digit(cp) || cp == '_';
}

// Does the decrypted byte immediately before a candidate string prove the
// candidate is a suffix cut out of a longer word?  An ASCII word character
// does, and so does a UTF-8 continuation byte (0x80..0xbf): it is the last
// byte of a multi-byte codepoint that may be a letter, so the candidate
// would start right after that letter with no separator.  A lead byte
// (>= 0xc0) does not: a lead byte in that position is an incomplete
// sequence -- the candidate's first byte is a letter, not the continuation
// that would complete it -- so the preceding data is not valid text under
// this key at all, which is exactly the shape of an encrypted payload
// packed behind unrelated ciphertext.  Rejecting every prev byte >= 0x80
// (the 1.0.0 form) lost such payloads: the Cython XOR bytes literal
// (34 bytes, key 0x37) sits behind AES ciphertext whose last byte decrypts
// to 0xcf, and the claim was refused at the boundary test alone
// (tests/strings_bytes, b_cython 1/2 instead of 2/2).  Inside real UTF-8
// text the byte before a codepoint boundary is never a lead byte, so this
// admits no new suffix claims there.
inline bool prev_byte_blocks_boundary(uint8_t prev_decrypted) {
    return is_word(prev_decrypted) ||
           (prev_decrypted >= 0x80 && prev_decrypted <= 0xbf);
}

// Strong wide form: a space, a major low-block letter (Latin, Greek,
// Cyrillic, Armenian, Hebrew, Arabic, Indic ranges), or an emoji.  The
// weak form -- spaceless, all CJK-range -- is also the shape of XOR
// prose packed in even length read in UTF-16 pairs, so several tests
// below treat the two forms differently.
inline bool strong_wide_text(const std::string& text) {
    for (size_t i = 0; i < text.size();) {
        uint32_t cp = 0;
        const size_t len = decode_utf8(
            reinterpret_cast<const uint8_t*>(text.data()) + i,
            text.size() - i, 0, cp);
        if (!len) return false;
        if (cp == ' ' || (cp >= 0x41 && cp < 0x900) ||
            (cp >= 0x2600 && cp < 0x27c0) || cp >= 0x1f000)
            return true;
        i += len;
    }
    return false;
}

// First codepoint of plain (already decrypted) text; 0 when invalid.
inline uint32_t first_cp(const uint8_t* p, size_t n) {
    uint32_t cp = 0;
    return decode_utf8(p, n, 0, cp) ? cp : 0;
}

// Count codepoints in plain text assumed valid UTF-8/ASCII (a stray byte
// counts as one, so ratios stay conservative on unvalidated input).
// The first `n` bytes read as text, allowing the final codepoint to be
// cut by the window itself (its available bytes must still be a valid
// sequence prefix).  Used for fixed-size head checks, where an exact
// byte count would reject every multi-byte text whose character happens
// to straddle the boundary.
bool text_head_ok(const uint8_t* p, size_t n) {
    size_t i = 0;
    while (i < n) {
        uint32_t cp = 0;
        const size_t len = decode_utf8(p + i, n - i, 0, cp);
        if (len) {
            if (cp < 0x80 && !is_text_char(uint8_t(cp))) return false;
            i += len;
            continue;
        }
        // Only a truncated-but-valid sequence prefix may end the head.
        const uint8_t c0 = p[i];
        size_t want = 0;
        if (c0 >= 0xc2 && c0 <= 0xdf) want = 2;
        else if (c0 >= 0xe0 && c0 <= 0xef) want = 3;
        else if (c0 >= 0xf0 && c0 <= 0xf4) want = 4;
        if (!want || i + want <= n) return false;
        for (size_t j = i + 1; j < n; ++j)
            if ((p[j] & 0xc0) != 0x80) return false;
        return true;
    }
    return true;
}

size_t count_cps(const uint8_t* p, size_t n) {
    size_t chars = 0;
    for (size_t i = 0; i < n;) {
        uint32_t cp = 0;
        const size_t len = decode_utf8(p + i, n - i, 0, cp);
        i += len ? len : 1;
        ++chars;
    }
    return chars;
}

// The alphabet a real string is made of.  Characters that only show up when a
// wrong key maps prose onto punctuation -- ^ ` \ | ~ -- are deliberately absent:
// including them makes "mostly printable" true for data that is not text.
inline bool is_text_char(uint8_t c) {
    if (is_alpha(c) || is_digit(c)) return true;
    switch (c) {
        case ' ': case '\t': case '.': case ',': case ':': case ';': case '-': case '_':
        case '!': case '?': case '(': case ')': case '\'': case '"': case '/': case '%':
        case '=': case '+': case '#': case '@': case '&': case '*': case '<': case '>':
        case '[': case ']': case '{': case '}': case '$':
            return true;
        default:
            return false;
    }
}

}  // namespace

size_t utf8_sequence_len(const uint8_t* p, size_t avail, uint32_t* cp_out) {
    uint32_t cp = 0;
    const size_t len = decode_utf8(p, avail, 0, cp);
    if (len && cp_out) *cp_out = cp;
    return len;
}

bool utf8_is_letter(uint32_t cp) { return is_unicode_letter(cp); }
bool utf8_is_digit(uint32_t cp) { return is_unicode_digit(cp); }

size_t printable_run(const uint8_t* p, size_t avail, uint8_t key, size_t limit) {
    size_t n = 0;
    const size_t cap = std::min(avail, limit);
    while (n < cap) {
        const uint8_t c = uint8_t(p[n] ^ key);
        if (c < 0x80) {
            if (!(c >= 0x20 && c <= 0x7e) && c != '\t') break;
            ++n;
            continue;
        }
        // A multi-byte character is printable only as a whole valid
        // sequence inside the run; a truncated tail ends the run before
        // it, never inside it.
        uint32_t cp = 0;
        const size_t len = decode_utf8(p + n, cap - n, key, cp);
        if (!len) break;
        n += len;
    }
    return n;
}

int prose_score(const uint8_t* p, size_t n, bool word_shape) {
    if (n < kMinStringLen) return 0;
    // Ratios are per codepoint, not per byte: an Arabic letter is two
    // bytes and must count once, or no non-ASCII text could ever reach
    // the letter thresholds.  A first pass validates UTF-8 and counts
    // codepoints so the early-exit bound below stays exact.
    size_t chars = 0;
    for (size_t i = 0; i < n;) {
        uint32_t cp = 0;
        const size_t len = decode_utf8(p + i, n - i, 0, cp);
        if (!len) return 0;  // invalid UTF-8 is not text, however printable
        if (cp < 0x20 && cp != '\t') return 0;
        if (cp == 0x7f) return 0;
        i += len;
        ++chars;
    }
    size_t good = 0, alnum_space = 0, letters = 0, digits = 0;
    size_t words = 0, cur = 0, maxw = 0, word_letters = 0;
    size_t same = 1, digit_run = 0, seen = 0;
    uint32_t prev = 0;
    for (size_t i = 0; i < n;) {
        uint32_t cp = 0;
        const size_t len = decode_utf8(p + i, n - i, 0, cp);
        i += len;
        ++seen;
        const bool a = is_unicode_letter(cp), d = is_unicode_digit(cp);
        if (a) ++letters;
        if (d) ++digits;
        if (a || d || cp == ' ') ++alnum_space;
        if (a || d || cp >= 0x80 || is_text_char(uint8_t(cp))) ++good;
        // Give up as soon as the remaining characters cannot lift the counts
        // over the thresholds: on wrong-key data this ends the test early.
        if ((good + (chars - seen)) * 100 < chars * 92) return 0;
        if (a || d) {
            ++cur;
            if (a) ++word_letters;
        } else if (cur) {
            ++words;
            if (cur > maxw) maxw = cur;
            cur = 0;
        }
        // A run of the same character is the signature of padding, of a
        // repeated word in periodic data, or of a wrong key over zeros.  Runs of
        // '_' are exempt up to a much longer length: Cython mangles dunders into
        // "____dict____" and that is text, not padding.
        if (seen > 1 && cp == prev) {
            if (++same >= (cp == '_' ? 24u : 4u)) return 0;
        } else {
            same = 1;
        }
        if (d) {
            if (++digit_run >= 6) return 0;
        } else {
            digit_run = 0;
        }
        prev = cp;
    }
    if (cur) {
        ++words;
        if (cur > maxw) maxw = cur;
    }
    if (word_shape) {
        if (words == 0 || maxw < 4) return 0;  // no word: not a string
        if (maxw > 40) return 0;               // one "word" of 40+: a dump, not prose
        const size_t mean_word = word_letters / words;
        if (mean_word < 2 || mean_word > 20) return 0;
    }
    if (good * 100 < chars * 92) return 0;        // text alphabet covers >= 92%
    if (alnum_space * 100 < chars * 80) return 0; // letters/digits/spaces >= 80%
    if (letters * 100 < chars * 55) return 0;     // letters >= 55%
    if (digits * 100 > chars * 30) return 0;      // a numeric table is not prose
    int score = int(letters * 100 / chars) + int(alnum_space * 100 / chars) / 2;
    if (maxw >= 4) score += 10;
    return score;
}

size_t text_prefix_len(const uint8_t* plain, size_t n) {
    size_t i = 0, same = 1;
    uint32_t prev = 0;
    while (i < n) {
        uint32_t cp = 0;
        const size_t len = decode_utf8(plain + i, n - i, 0, cp);
        if (!len) break;
        if (cp < 0x80 && !is_text_char(uint8_t(cp))) break;
        if (i && cp == prev) {
            if (++same >= (cp == '_' ? 24u : 3u)) break;
        } else {
            same = 1;
        }
        prev = cp;
        i += len;
    }
    if (i < n) {   // cut short: do not end mid-word or inside a repeat
        auto last_cp = [&](size_t end, size_t& begin) {
            begin = end - 1;
            while (begin > 0 && (plain[begin] & 0xc0) == 0x80) --begin;
            return first_cp(plain + begin, end - begin);
        };
        while (i > 0) {
            size_t begin = 0;
            if (is_word_cp(last_cp(i, begin))) break;
            i = begin;
        }
        while (i > 1) {
            size_t b1 = 0, b0 = 0;
            const uint32_t c1 = last_cp(i, b1);
            if (!b1 || last_cp(b1, b0) != c1) break;
            i = b1;
        }
    }
    return i;
}

bool key_is_ambiguous(const uint8_t* cipher, size_t len, uint8_t key, int score) {
    // A 0x20 XOR maps letters onto letters: over alphabetic text it is the same
    // text in the other case, not competing evidence.  Every other key that
    // explains the bytes at least as well does make the key unidentified.
    bool all_letters = true;
    for (size_t i = 0; i < len && all_letters;) {
        uint32_t cp = 0;
        const size_t clen = decode_utf8(cipher + i, len - i, key, cp);
        if (!clen || !is_unicode_letter(cp)) all_letters = false;
        else i += clen;
    }
    std::vector<uint8_t> plain(len);
    for (int k = 0; k < 256; ++k) {
        if (uint8_t(k) == key) continue;
        if (all_letters && uint8_t(k) == uint8_t(key ^ 0x20)) continue;
        // A key that does not even keep the range printable cannot explain it as
        // text; this costs one byte for almost every key.
        if (printable_run(cipher, len, uint8_t(k), len) < len) continue;
        for (size_t i = 0; i < len; ++i) plain[i] = uint8_t(cipher[i] ^ uint8_t(k));
        const int other = prose_score(plain.data(), len);
        if (other == 0) continue;
        // Plain data needs no key at all: if the bytes are already text under no
        // key, claiming a key for them is the weaker explanation.
        if (k == 0 && other >= score) return true;
        if (other > score) return true;
    }
    return false;
}

// The bytes at `p` already form a plain C string: printable text (the
// whitespace a format string carries included) ended by a NUL inside the
// available data.  This is the explanation prose_score cannot see: a format
// string such as "vowels=%d len=%d argc=%d\n" is mostly conversions and
// punctuation, so it fails the letters/alnum thresholds, and a wrong XOR
// key over it ("krjxqn 8y=qxs 8y" under 0x1d, measured on the matrix
// x86_64-c binary) then wins by default.  The same shape covers the
// NUL-separated identifier tables (.dynstr and friends): under key 0x20 the
// separators decrypt to spaces and the names to the other case, which reads
// as prose ("MAIN ABORT PRINTF ...") over data that was never encrypted.
// Plain data needs no key, so wherever this holds it outranks every XOR
// claim starting at the same address.  `claim` applies the stricter test
// for reporting the string itself (a word, a space, a conversion, or prose);
// the looser form only vetoes a key claim, where a printable token ended
// by its own NUL is already the simpler reading.
bool plain_c_string(const uint8_t* p, size_t avail, size_t& len_out, bool claim) {
    const size_t cap = std::min<size_t>(avail, 4096);
    size_t n = 0, chars = 0;
    size_t letters = 0, spaces = 0;
    bool conversion = false, all_word = true, has_newline = false;
    while (n < cap && p[n] != 0) {
        uint32_t cp = 0;
        const size_t len = decode_utf8(p + n, cap - n, 0, cp);
        if (!len) return false;  // invalid UTF-8: not a plain text string
        if (cp < 0x80 &&
            !((cp >= 0x20 && cp <= 0x7e) || cp == '\n' || cp == '\t' ||
              cp == '\r'))
            return false;
        if (is_unicode_letter(cp)) ++letters;
        if (cp == ' ') ++spaces;
        if (cp == '\n') has_newline = true;
        if (!is_word_cp(cp) && cp != '\n') all_word = false;
        if (cp == '%') {
            size_t j = n + 1;
            while (j < cap && p[j] &&
                   (is_digit(p[j]) || p[j] == '-' || p[j] == '+' || p[j] == ' ' ||
                    p[j] == '#' || p[j] == '.' || p[j] == '*' || p[j] == 'l' ||
                    p[j] == 'h' || p[j] == 'z' || p[j] == 'j' || p[j] == 't' ||
                    p[j] == 'L' || p[j] == 'q'))
                ++j;
            if (j < cap && p[j] && j > n + 1 - 1 &&
                (is_alpha(p[j]) || p[j] == '%'))
                conversion = true;
        }
        n += len;
        ++chars;
    }
    if (n >= cap) return false;  // no terminator inside the data: not proven
    if (n < 4 || letters < 3) return false;
    len_out = n;
    // Veto use: the token must be mostly letters.  Ciphertext under a
    // key like 0x5a is printable punctuation soup terminated by the
    // padding NUL (";..;91z;.z..." for "attack at dawn...", letters
    // ~16% -- only the spaces map to a letter), while a plain format
    // string or identifier is >=35% letters.  The ratio is per
    // codepoint so a two-byte Arabic letter counts once, not twice.
    if (!claim) return letters * 100 >= chars * 35;
    // A claimed plain string is emitted as a C literal by a path that
    // does not escape newlines (emit_recovered in decompiler.cpp), so
    // claiming a format string here breaks gcc -c on the whole output
    // (measured: 21/21 regression cases).  Format strings are recovered
    // at their call sites by codegen's literal path instead; the veto
    // use above (claim=false) is unaffected.
    if (has_newline) return false;
    if (conversion || spaces > 0 || all_word) return true;
    return prose_score(p, n, false) > 0;
}

namespace {
// ---------------------------------------------------------------------------
// Layered constant evaluation (see decoded_payload_evidence in the header).
//
// The matrix fixtures that motivated this all share one shape: the secret
// is spaceless ("WORD_WORD_1234:tail-words"), so every prose test that
// demands spaces rejects it even when the transform is known, and the
// transform itself is never a plain single-byte XOR -- it is an affine
// keystream (key + i*step), a Base64 wrap, a zlib stream, a composition of
// those, or VM bytecode whose immediates are the characters.  Each layer
// below is recognised from the data alone and verified by the decoded
// bytes reading as text; nothing is executed and every buffer is capped.
// ---------------------------------------------------------------------------

// Decoded bytes read as text: prose, or a structured spaceless token.
// `min_len` is lower only where the container already proved itself
// (Adler/CRC-verified inflate).
// Defined with the strict decrypted_-claim gate below; declared here so
// the layered decoder applies the same structured-data rejection.
bool near_periodic(const uint8_t* plain, size_t n);

bool decoded_text_evidence(const uint8_t* p, size_t n, size_t min_len,
                           std::string& text_out) {
    while (n && (p[n - 1] == 0 || p[n - 1] == '\n' || p[n - 1] == '\r' ||
                 p[n - 1] == ' '))
        --n;
    if (n < min_len || n > 8192) return false;
    // Structured data under a wrong affine key decrypts to periodic
    // token gibberish ("ACAGACAOACAGACA_...", measured false affine-xor
    // claims on the Cython vmcase/aescase binaries); real payloads and
    // secret tokens are not near-periodic.
    if (near_periodic(p, n)) return false;
    {
        // First/last codepoint, decoded whole (a trailing continuation
        // byte means the payload was cut mid-character: not text).
        size_t last = n - 1;
        while (last > 0 && (p[last] & 0xc0) == 0x80) --last;
        if (!is_unicode_letter(first_cp(p, n)) ||
            !is_word_cp(first_cp(p + last, n - last)))
            return false;
    }
    size_t letters = 0, digits = 0, spaces = 0, seps = 0, segments = 0;
    size_t seg = 0, same = 1, digit_run = 0, chars = 0;
    uint32_t prev = 0;
    bool token = true;
    for (size_t i = 0; i < n;) {
        uint32_t cp = 0;
        const size_t len = decode_utf8(p + i, n - i, 0, cp);
        if (!len) return false;
        if (cp < 0x80 && !is_text_char(uint8_t(cp)) && cp != '\n') return false;
        if (is_unicode_letter(cp)) ++letters;
        if (is_unicode_digit(cp)) {
            ++digits;
            if (++digit_run > 8) return false;
        } else {
            digit_run = 0;
        }
        if (cp == ' ') ++spaces;
        const bool sep = cp == '_' || cp == '-' || cp == ':' || cp == '.' ||
                         cp == '/';
        if (sep) {
            ++seps;
            if (seg >= 2) ++segments;
            seg = 0;
        } else if (is_word_cp(cp)) {
            ++seg;
        }
        if (!(is_word_cp(cp) || sep || cp == '=' || cp == '@')) token = false;
        if (chars && cp == prev) {
            if (++same >= (cp == '_' ? 24u : 4u)) return false;
        } else {
            same = 1;
        }
        prev = cp;
        i += len;
        ++chars;
    }
    if (seg >= 2) ++segments;
    if (letters * 100 < chars * 45) return false;
    const bool prose = prose_score(p, n, true) > 0;
    // A token claim needs structure a wrong transform does not produce:
    // several word segments joined by separators.  Length does the rest --
    // mapping 20+ bytes into this alphabet by chance is ~1e-11 per try.
    const bool tok = token && n >= 16 && seps >= 2 && segments >= 3;
    if (!prose && !tok) return false;
    if (!prose && spaces > 0) return false;
    text_out.assign(reinterpret_cast<const char*>(p), n);
    return true;
}

// --- Base64 ---------------------------------------------------------------
int b64_value(uint8_t c) {
    if (c >= 'A' && c <= 'Z') return c - 'A';
    if (c >= 'a' && c <= 'z') return c - 'a' + 26;
    if (c >= '0' && c <= '9') return c - '0' + 52;
    if (c == '+') return 62;
    if (c == '/') return 63;
    return -1;
}

// Strict Base64: whole quads, padding only at the end, and enough character
// classes that an identifier or a hex dump is not mistaken for a payload.
bool base64_decode_strict(const uint8_t* p, size_t n,
                          std::vector<uint8_t>& out) {
    if (n < 24 || n % 4 != 0 || n > 16384) return false;
    size_t pad = 0;
    if (p[n - 1] == '=') ++pad;
    if (p[n - 2] == '=') ++pad;
    bool upper = false, lower = false, digit = false, sym = pad > 0;
    for (size_t i = 0; i + pad < n; ++i) {
        if (b64_value(p[i]) < 0) return false;
        upper = upper || (p[i] >= 'A' && p[i] <= 'Z');
        lower = lower || (p[i] >= 'a' && p[i] <= 'z');
        digit = digit || is_digit(p[i]);
        sym = sym || p[i] == '+' || p[i] == '/';
    }
    if ((upper + lower + digit + sym) < 3) return false;
    out.clear();
    out.reserve(n / 4 * 3);
    for (size_t i = 0; i < n; i += 4) {
        uint32_t acc = 0;
        for (int j = 0; j < 4; ++j) {
            const uint8_t c = p[i + size_t(j)];
            acc = (acc << 6) | uint32_t(c == '=' ? 0 : b64_value(c));
        }
        out.push_back(uint8_t(acc >> 16));
        if (i + 4 < n || pad < 2) out.push_back(uint8_t(acc >> 8));
        if (i + 4 < n || pad < 1) out.push_back(uint8_t(acc));
    }
    return out.size() >= 12;
}

// --- Bounded inflate (RFC 1951) + zlib (1950) / gzip (1952) wrappers -----
struct BitReader {
    const uint8_t* p;
    size_t n, pos = 0;
    uint32_t bits = 0;
    int nbits = 0;
    bool get(int need, uint32_t& v) {
        while (nbits < need) {
            if (pos >= n) return false;
            bits |= uint32_t(p[pos++]) << nbits;
            nbits += 8;
        }
        v = bits & ((need == 32) ? 0xffffffffu : ((1u << need) - 1u));
        bits >>= need;
        nbits -= need;
        return true;
    }
    void align_byte() {
        const int drop = nbits % 8;
        bits >>= drop;
        nbits -= drop;
    }
};

struct Huffman {
    uint16_t counts[16] = {};
    std::vector<uint16_t> symbols;
    bool build(const uint8_t* lengths, size_t n) {
        for (size_t i = 0; i < n; ++i) {
            if (lengths[i] > 15) return false;
            ++counts[lengths[i]];
        }
        if (counts[0] == n) return false;
        int left = 1;
        for (int len = 1; len < 16; ++len) {
            left <<= 1;
            left -= counts[len];
            if (left < 0) return false;  // over-subscribed
        }
        uint16_t offs[16] = {};
        for (int len = 1; len < 15; ++len)
            offs[len + 1] = uint16_t(offs[len] + counts[len]);
        symbols.assign(n, 0);
        for (size_t i = 0; i < n; ++i)
            if (lengths[i]) symbols[offs[lengths[i]]++] = uint16_t(i);
        return true;
    }
    int decode(BitReader& br) const {
        int code = 0, first = 0, index = 0;
        for (int len = 1; len < 16; ++len) {
            uint32_t bit;
            if (!br.get(1, bit)) return -1;
            code = (code << 1) | int(bit);
            const int count = counts[len];
            if (code - first < count) return symbols[size_t(index + code - first)];
            index += count;
            first = (first + count) << 1;
        }
        return -1;
    }
};

bool inflate_bounded(const uint8_t* p, size_t n, std::vector<uint8_t>& out,
                     size_t& consumed) {
    constexpr size_t kMaxOut = 65536;
    out.clear();
    BitReader br{p, n};
    static const uint16_t kLenBase[29] = {3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15,
                                          17, 19, 23, 27, 31, 35, 43, 51, 59,
                                          67, 83, 99, 115, 131, 163, 195, 227, 258};
    static const uint8_t kLenExtra[29] = {0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1,
                                          2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4,
                                          5, 5, 5, 5, 0};
    static const uint16_t kDistBase[30] = {1, 2, 3, 4, 5, 7, 9, 13, 17, 25,
                                           33, 49, 65, 97, 129, 193, 257, 385,
                                           513, 769, 1025, 1537, 2049, 3073,
                                           4097, 6145, 8193, 12289, 16385, 24577};
    static const uint8_t kDistExtra[30] = {0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4,
                                           5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10,
                                           10, 11, 11, 12, 12, 13, 13};
    for (;;) {
        uint32_t final_block, type;
        if (!br.get(1, final_block) || !br.get(2, type)) return false;
        if (type == 0) {
            br.align_byte();
            uint32_t len, nlen;
            if (!br.get(16, len) || !br.get(16, nlen)) return false;
            if (len != (nlen ^ 0xffffu)) return false;
            for (uint32_t i = 0; i < len; ++i) {
                uint32_t byte;
                if (!br.get(8, byte)) return false;
                out.push_back(uint8_t(byte));
                if (out.size() > kMaxOut) return false;
            }
        } else if (type == 1 || type == 2) {
            Huffman lit, dist;
            if (type == 1) {
                uint8_t lengths[288];
                for (int i = 0; i < 288; ++i)
                    lengths[i] = uint8_t(i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8);
                if (!lit.build(lengths, 288)) return false;
                uint8_t dlengths[32];
                for (int i = 0; i < 32; ++i) dlengths[i] = 5;
                if (!dist.build(dlengths, 32)) return false;
            } else {
                uint32_t hlit, hdist, hclen;
                if (!br.get(5, hlit) || !br.get(5, hdist) || !br.get(4, hclen))
                    return false;
                hlit += 257;
                hdist += 1;
                hclen += 4;
                if (hlit > 288 || hdist > 32) return false;
                static const uint8_t kOrder[19] = {16, 17, 18, 0, 8, 7, 9, 6, 10,
                                                   5, 11, 4, 12, 3, 13, 2, 14, 1, 15};
                uint8_t clengths[19] = {};
                for (uint32_t i = 0; i < hclen; ++i) {
                    uint32_t v;
                    if (!br.get(3, v)) return false;
                    clengths[kOrder[i]] = uint8_t(v);
                }
                Huffman code;
                if (!code.build(clengths, 19)) return false;
                uint8_t lengths[320] = {};
                size_t have = 0;
                while (have < hlit + hdist) {
                    const int sym = code.decode(br);
                    if (sym < 0) return false;
                    if (sym < 16) {
                        lengths[have++] = uint8_t(sym);
                    } else if (sym == 16) {
                        if (!have) return false;
                        uint32_t rep;
                        if (!br.get(2, rep)) return false;
                        rep += 3;
                        if (have + rep > hlit + hdist) return false;
                        while (rep--) lengths[have] = lengths[have - 1], ++have;
                    } else {
                        uint32_t rep;
                        if (!br.get(sym == 17 ? 3 : 7, rep)) return false;
                        rep += sym == 17 ? 3 : 11;
                        if (have + rep > hlit + hdist) return false;
                        while (rep--) lengths[have++] = 0;
                    }
                }
                if (!lit.build(lengths, hlit)) return false;
                if (!dist.build(lengths + hlit, hdist)) return false;
            }
            for (;;) {
                const int sym = lit.decode(br);
                if (sym < 0) return false;
                if (sym < 256) {
                    out.push_back(uint8_t(sym));
                    if (out.size() > kMaxOut) return false;
                    continue;
                }
                if (sym == 256) break;
                if (sym > 285) return false;
                uint32_t extra;
                if (!br.get(kLenExtra[sym - 257], extra)) return false;
                const size_t length = kLenBase[sym - 257] + extra;
                const int dsym = dist.decode(br);
                if (dsym < 0 || dsym > 29) return false;
                if (!br.get(kDistExtra[dsym], extra)) return false;
                const size_t distance = kDistBase[dsym] + extra;
                if (distance > out.size()) return false;
                for (size_t i = 0; i < length; ++i) {
                    out.push_back(out[out.size() - distance]);
                    if (out.size() > kMaxOut) return false;
                }
            }
        } else {
            return false;
        }
        if (final_block) break;
        if (out.size() > kMaxOut) return false;
    }
    consumed = br.pos - size_t(br.nbits / 8);
    return true;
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

// zlib or gzip stream at `p`; checksum-verified, output capped.
bool compressed_decode(const uint8_t* p, size_t n, std::vector<uint8_t>& out,
                       const char*& kind) {
    if (n >= 6 && (p[0] & 0x0f) == 8 && (p[0] >> 4) <= 7 &&
        ((unsigned(p[0]) << 8) | p[1]) % 31 == 0 && !(p[1] & 0x20)) {
        size_t consumed = 0;
        if (!inflate_bounded(p + 2, n - 2, out, consumed)) return false;
        const size_t tail = 2 + consumed;
        if (tail + 4 > n) return false;
        const uint32_t want = (uint32_t(p[tail]) << 24) |
                              (uint32_t(p[tail + 1]) << 16) |
                              (uint32_t(p[tail + 2]) << 8) | p[tail + 3];
        if (want != adler32_of(out)) return false;
        kind = "zlib";
        return true;
    }
    if (n >= 18 && p[0] == 0x1f && p[1] == 0x8b && p[2] == 8) {
        size_t hdr = 10;
        const uint8_t flg = p[3];
        if (flg & 0x04) {  // FEXTRA
            if (hdr + 2 > n) return false;
            hdr += 2 + (size_t(p[hdr]) | (size_t(p[hdr + 1]) << 8));
        }
        if (flg & 0x08) { while (hdr < n && p[hdr]) ++hdr; ++hdr; }
        if (flg & 0x10) { while (hdr < n && p[hdr]) ++hdr; ++hdr; }
        if (flg & 0x02) hdr += 2;
        if (hdr + 8 > n) return false;
        size_t consumed = 0;
        if (!inflate_bounded(p + hdr, n - hdr, out, consumed)) return false;
        const size_t tail = hdr + consumed;
        if (tail + 8 > n) return false;
        uint32_t crc = 0, isize = 0;
        for (int i = 0; i < 4; ++i) {
            crc |= uint32_t(p[tail + size_t(i)]) << (8 * i);
            isize |= uint32_t(p[tail + 4 + size_t(i)]) << (8 * i);
        }
        if (crc != crc32_of(out) || isize != uint32_t(out.size()))
            return false;
        kind = "gzip";
        return true;
    }
    return false;
}

// --- Affine XOR keystream --------------------------------------------------
// cipher[i] ^ (a + i*b).  For each step b the admissible starting keys a
// are the intersection, over the head bytes, of the key sets that keep
// each byte in the text alphabet -- derived, not searched byte by byte.
struct AffineHit {
    std::string text;
    uint8_t a = 0, b = 0;
    size_t run = 0;
};

bool affine_xor_search(const uint8_t* p, size_t avail, bool exact,
                       AffineHit& hit) {
    const size_t head = exact ? std::min<size_t>(avail, 32)
                              : std::min<size_t>(avail, 24);
    if (head < (exact ? size_t(12) : size_t(20))) return false;
    if (!exact) {
        // Pointer tables and length arrays are not affine ciphertext:
        // they repeat values and carry zeros.  Real ciphertext of text
        // under a moving keystream is near-distinct in the head.
        bool seen[256] = {false};
        size_t distinct = 0, zeros = 0;
        for (size_t i = 0; i < head; ++i) {
            if (!seen[p[i]]) { seen[p[i]] = true; ++distinct; }
            if (!p[i]) ++zeros;
        }
        if (distinct < head - 4 || zeros > 1) return false;
    }
    // allowed[c] = bitmask of key bytes k with (c ^ k) in the alphabet.
    static uint64_t allowed[256][4];
    static bool allowed_ready = false;
    if (!allowed_ready) {
        for (int c = 0; c < 256; ++c)
            for (int k = 0; k < 256; ++k) {
                const uint8_t t = uint8_t(c ^ k);
                if (is_word(t) || t == ' ' || t == '-' || t == ':' ||
                    t == '.' || t == '/' || t == '=' || t == '@')
                    allowed[c][k >> 6] |= uint64_t(1) << (k & 63);
            }
        allowed_ready = true;
    }
    bool have = false, ambiguous = false;
    const size_t cap = std::min<size_t>(avail, 4096);
    for (int b = 0; b < 256; ++b) {
        uint64_t mask[4] = {~uint64_t(0), ~uint64_t(0), ~uint64_t(0),
                            ~uint64_t(0)};
        for (size_t i = 0; i < head; ++i) {
            // The keystream is additive, (a + i*b) & 0xff, so the set of
            // starting keys a that keep byte i in the alphabet is the
            // allowed-key set for cipher[i] rotated by -(i*b) modulo 256:
            // bit a of the rotated set is bit (a + i*b) of allowed[cipher[i]].
            const size_t shift = (i * size_t(b)) & 0xff;
            const size_t ws = shift >> 6, bs = shift & 63;
            for (int w = 0; w < 4; ++w) {
                uint64_t rotated = allowed[p[i]][(w + ws) & 3] >> bs;
                if (bs)
                    rotated |= allowed[p[i]][(w + ws + 1) & 3] << (64 - bs);
                mask[w] &= rotated;
            }
            if (!(mask[0] | mask[1] | mask[2] | mask[3])) break;
        }
        for (int a = 0; a < 256; ++a) {
            if (!(mask[a >> 6] & (uint64_t(1) << (a & 63)))) continue;
            if (a == 0 && b == 0) continue;  // plain data needs no key
            std::vector<uint8_t> plain;
            plain.reserve(cap);
            for (size_t i = 0; i < cap; ++i) {
                const uint8_t t =
                    uint8_t(p[i] ^ uint8_t(size_t(a) + i * size_t(b)));
                if (exact) {
                    plain.push_back(t);
                } else {
                    if (!is_text_char(t) && t != '\n' && t < 0x80) break;  // UTF-8 validated later
                    plain.push_back(t);
                }
            }
            std::string text;
            bool text_ok = false;
            for (size_t end = plain.size();
                 end >= (exact ? size_t(12) : size_t(20)); --end) {
                if (!is_word(plain[end - 1]) && plain[end - 1] < 0x80) continue;
                // Do not cut inside a repeat run: padding zeros decode
                // to the key byte repeated, glued to the token's tail.
                if (end < plain.size() && plain[end] == plain[end - 1])
                    continue;
                if (decoded_text_evidence(plain.data(), end,
                                          exact ? 12 : 20, text)) {
                    text_ok = true;
                    break;
                }
                if (exact) break;  // exact stage: every byte must explain
            }
            if (!text_ok) continue;
            if (have && text.size() == hit.text.size() && text != hit.text)
                ambiguous = true;
            if (!have || text.size() > hit.text.size()) {
                hit.text = text;
                hit.a = uint8_t(a);
                hit.b = uint8_t(b);
                hit.run = plain.size();
                have = true;
                ambiguous = false;
            }
        }
    }
    return have && !ambiguous;
}

// Affine (or single-byte) XOR wrapping a zlib/gzip stream: the starting
// key is pinned by the stream magic, so only the step is free.
bool affine_compressed_search(const uint8_t* p, size_t avail,
                              std::string& text_out, std::string& method_out,
                              uint8_t& key_out) {
    if (avail < 16) return false;
    const size_t cap = std::min<size_t>(avail, 8192);
    std::vector<uint8_t> stage(cap);
    for (int b = 0; b < 256; ++b) {
        for (uint8_t magic : {uint8_t(0x78), uint8_t(0x1f)}) {
            const uint8_t a = uint8_t(p[0] ^ magic);
            if (a == 0 && b == 0) continue;
            const uint8_t second = uint8_t(p[1] ^ uint8_t(size_t(a) + size_t(b)));
            if (magic == 0x78) {
                if ((second & 0x20) || ((unsigned(0x78) << 8) | second) % 31)
                    continue;
            } else if (second != 0x8b) {
                continue;
            }
            for (size_t i = 0; i < cap; ++i)
                stage[i] = uint8_t(p[i] ^ uint8_t(size_t(a) + i * size_t(b)));
            std::vector<uint8_t> out;
            const char* kind = nullptr;
            if (!compressed_decode(stage.data(), cap, out, kind)) continue;
            if (!decoded_text_evidence(out.data(), out.size(), 8, text_out))
                continue;
            method_out = std::string(b ? "affine-xor+" : "xor+") + kind;
            key_out = a;
            return true;
        }
    }
    return false;
}

// --- VM push/out bytecode --------------------------------------------------
// A stride-3 record (opcode, immediate, opcode) repeated with constant
// opcodes and printable immediates is a stack VM printing its immediates,
// whatever the opcode numbers are.  Under a single-byte XOR the opcodes
// stay constant and decode to small values; the key is the one that makes
// both true while the immediates read as a token.
bool vm_push_out_search(const uint8_t* p, size_t avail, std::string& text_out,
                        std::string& method_out, uint8_t& key_out) {
    if (avail < 36) return false;
    const size_t cap = std::min<size_t>(avail, 3072);
    std::string best_text;
    int best_score = -1;
    uint8_t best_key = 0;
    bool ambiguous = false;
    for (int k = 0; k < 256; ++k) {
        const uint8_t op1 = uint8_t(p[0] ^ uint8_t(k));
        const uint8_t op2 = uint8_t(p[2] ^ uint8_t(k));
        if (op1 >= 64 || op2 >= 64 || op1 == op2) continue;
        std::string imm;
        for (size_t i = 0; i + 2 < cap; i += 3) {
            if (p[i] != p[0] || p[i + 2] != p[2]) break;
            const uint8_t c = uint8_t(p[i + 1] ^ uint8_t(k));
            if (!is_text_char(c) && c != '\n' && c < 0x80) break;  // UTF-8 validated later
            imm.push_back(char(c));
        }
        if (imm.size() < 12) continue;
        std::string text;
        if (!decoded_text_evidence(
                reinterpret_cast<const uint8_t*>(imm.data()), imm.size(), 12,
                text))
            continue;
        // Bracket/operator garbage is a wrong key over immediates, not
        // printed output; structure (separators/spaces) ranks candidates
        // because a wrong key can also land in the text alphabet.
        int score = 0;
        bool garbage = false;
        for (char c : text) {
            if (c == '_' || c == '-' || c == ':' || c == ' ' || c == '.')
                score += 4;
            if (c == '[' || c == ']' || c == '{' || c == '}' || c == '<' ||
                c == '>' || c == '=' || c == '*' || c == '#')
                garbage = true;
        }
        if (garbage) continue;
        score += int(text.size());
        if (score == best_score && text != best_text) ambiguous = true;
        if (score > best_score) {
            best_score = score;
            best_text = text;
            best_key = uint8_t(k);
            ambiguous = false;
        }
    }
    if (best_score < 0 || ambiguous) return false;
    text_out = best_text;
    method_out = best_key ? "xor+vm-push-out" : "vm-push-out";
    key_out = best_key;
    return true;
}

// An arithmetic progression is a keystream/step table under a key, not
// text ("aeimquy}AEIMQUY] " from a 0,7,14,... table, measured on aarch64
// C++ where the claim also jumped the scan over the real payload behind
// it).  Prose does not step by a constant delta.
bool arithmetic_progression(const uint8_t* plain, size_t n) {
    if (n < 12) return false;
    const int delta = int(plain[1]) - int(plain[0]);
    if (delta == 0) return false;
    size_t same_delta = 0;
    for (size_t i = 1; i < n; ++i)
        if (int(plain[i]) - int(plain[i - 1]) == delta) ++same_delta;
    return same_delta * 100 >= (n - 1) * 70;
}

struct DecodedHit {
    std::string text;
    std::string method;
    uint8_t key = 0;
};

// One stage of bytes -> text, composing layers to depth 3.  `exact` means
// the stage length is the payload length (a Base64/inflate output), so a
// transform must explain every byte; otherwise the payload is a run at the
// start of a referenced region whose end the data itself must show.
bool decode_layers(const uint8_t* p, size_t n, bool exact, int depth,
                   DecodedHit& hit) {
    if (depth > 3 || n < 12) return false;
    if (exact) {
        std::string text;
        if (decoded_text_evidence(p, n, 12, text)) {
            hit.text = text;
            return true;
        }
    }
    // Compressed stream, plain or XOR-wrapped.
    {
        std::vector<uint8_t> out;
        const char* kind = nullptr;
        if (compressed_decode(p, std::min<size_t>(n, 65536), out, kind)) {
            std::string text;
            if (decoded_text_evidence(out.data(), out.size(), 8, text)) {
                hit.text = text;
                hit.method = kind;
                return true;
            }
            DecodedHit inner;
            if (decode_layers(out.data(), out.size(), true, depth + 1, inner)) {
                hit = inner;
                hit.method = std::string(kind) + "+" + inner.method;
                return true;
            }
        }
        std::string text, method;
        uint8_t key = 0;
        if (affine_compressed_search(p, n, text, method, key)) {
            hit.text = text;
            hit.method = method;
            hit.key = key;
            return true;
        }
    }
    // Base64 wrap (the stage itself must be the blob, NUL-terminated when
    // it sits in a referenced region).
    {
        size_t blob = n;
        if (!exact) {
            blob = 0;
            while (blob < n && blob < 16384 && p[blob]) ++blob;
        }
        std::vector<uint8_t> out;
        if (blob < n || exact) {
            if (base64_decode_strict(p, blob, out)) {
                DecodedHit inner;
                if (decode_layers(out.data(), out.size(), true, depth + 1,
                                  inner)) {
                    hit = inner;
                    hit.method = inner.method.empty()
                                     ? "base64"
                                     : "base64+" + inner.method;
                    return true;
                }
            }
        }
    }
    // VM bytecode, then affine/single XOR to text.
    {
        std::string text, method;
        uint8_t key = 0;
        if (vm_push_out_search(p, n, text, method, key)) {
            hit.text = text;
            hit.method = method;
            hit.key = key;
            return true;
        }
    }
    {
        AffineHit ah;
        if (affine_xor_search(p, n, exact, ah)) {
            hit.text = ah.text;
            hit.method = ah.b ? "affine-xor" : "xor";
            hit.key = ah.a;
            return true;
        }
    }
    return false;
}

}  // namespace


bool decoded_payload_evidence(const uint8_t* p, size_t avail,
                              bool at_section_start, StringEvidence& out) {
    (void)at_section_start;
    if (avail < 16) return false;
    DecodedHit hit;
    if (!decode_layers(p, std::min<size_t>(avail, 65536), false, 0, hit))
        return false;
    out.key = hit.key;
    out.len = hit.text.size();
    out.offset = 0;
    out.score = 120;
    out.terminated = false;
    out.text = hit.text;
    out.method = hit.method;
    return true;
}

namespace {

// Near-periodic plaintext is structured data read under a wrong key, not a
// payload: jump-table / offset-table entries repeat at a fixed stride, so
// their "decryption" repeats too (measured on the Cython matrix binaries:
// match ratio 0.74-0.80 at periods 21/25 for the false claims, <=0.18 for
// real prose of the same length).  A decrypted claim whose text matches
// itself at some period <= 32 more than 50% of the time is not prose,
// whatever its letter ratio says.  Short texts are exempt: below 24 bytes
// the ratio is noise, and the terminator/reference evidence carries them.
bool near_periodic(const uint8_t* plain, size_t n) {
    if (n < 24) return false;
    for (size_t period = 1; period <= 32 && period < n; ++period) {
        size_t match = 0;
        for (size_t i = period; i < n; ++i)
            if (plain[i] == plain[i - period]) ++match;
        if (match * 100 > (n - period) * 50) return true;
    }
    return false;
}

// A claimed range whose cipher bytes are all printable-or-NUL with an
// interior NUL and word-shaped segments is a plain NUL-separated string
// table, not ciphertext: "rk\0genexpr\0generator" claimed as XOR 0x20
// (measured on the Cython aescase binary; "sP\0getencodedP" on
// aarch64-cpp).  A true XOR payload's cipher bytes are
// printable-or-NUL throughout only for keys that map text onto text,
// where the plain reading is the simpler explanation anyway.
bool plain_string_table(const uint8_t* cipher, size_t n) {
    size_t nuls = 0, word = 0, non_nul = 0;
    for (size_t i = 0; i < n;) {
        if (cipher[i] == 0) { ++nuls; ++i; continue; }
        uint32_t cp = 0;
        const size_t len = decode_utf8(cipher + i, n - i, 0, cp);
        if (!len) return false;
        if (cp < 0x80 &&
            !((cp >= 0x20 && cp <= 0x7e) || cp == '\n' || cp == '\t'))
            return false;
        ++non_nul;
        if (is_word_cp(cp)) ++word;
        i += len;
    }
    return nuls >= 1 && non_nul > 0 && word * 100 >= non_nul * 85;
}

}  // namespace

bool xor_string_evidence(const uint8_t* cipher, size_t avail, size_t run, uint8_t key,
                         bool at_section_start, StringEvidence& out,
                         bool allow_short_terminated) {
    if (run < kMinStringLen) return false;
    // A strict Base64 blob that decodes (possibly through further layers)
    // to text is a payload, not a string: claiming the blob here would
    // cover the address and stop the plaintext from ever being reported.
    // Claim the decoded text instead; veto only interior suffixes of the
    // blob (the scan advances one byte at a time and would otherwise
    // claim the tail as a second string).
    if (key == 0) {
        size_t plain_len = 0;
        if (plain_c_string(cipher, std::min<size_t>(avail, 16384), plain_len,
                           false)) {
            std::vector<uint8_t> stage;
            if (base64_decode_strict(cipher, plain_len, stage)) {
                DecodedHit hit;
                if (decode_layers(stage.data(), stage.size(), true, 1, hit)) {
                    // Claim the plaintext at the blob's address: a payload
                    // reached only as table_base+offset has no reference
                    // of its own for the referenced pass to use (measured
                    // on aarch64 C++), and pruning keeps it via the
                    // referenced region around it.
                    out.key = hit.key;
                    out.len = hit.text.size();
                    out.offset = 0;
                    out.score = 120;
                    out.terminated = false;
                    out.text = hit.text;
                    out.method = hit.method.empty() ? "base64"
                                                    : "base64+" + hit.method;
                    return true;
                }
            }
            // A plain run that merely *ends* in a Base64 payload (printable
            // table bytes glued in front of it, measured on aarch64 C++)
            // must not cover the payload either.
            if (plain_len >= 25 && cipher[plain_len - 1] == '=') {
                for (size_t off = 1; off + 24 <= plain_len; ++off) {
                    std::vector<uint8_t> stage;
                    if (!base64_decode_strict(cipher + off, plain_len - off,
                                              stage))
                        continue;
                    DecodedHit hit;
                    if (decode_layers(stage.data(), stage.size(), true, 1,
                                      hit)) {
                        out.key = hit.key;
                        out.len = hit.text.size();
                        out.offset = off;
                        out.score = 120;
                        out.terminated = false;
                        out.text = hit.text;
                        out.method = hit.method.empty()
                                         ? "base64"
                                         : "base64+" + hit.method;
                        return true;
                    }
                }
            }
            if (!at_section_start && plain_len >= 20 &&
                cipher[plain_len - 1] == '=' &&
                (b64_value(cipher[-1]) >= 0 || cipher[-1] == '=')) {
                bool all_b64 = true;
                for (size_t i = 0; i < plain_len && all_b64; ++i)
                    all_b64 = b64_value(cipher[i]) >= 0 || cipher[i] == '=';
                if (all_b64) return false;
            }
        }
    }
    // A key claim over bytes that are already a plain C string is the weaker
    // explanation (see plain_c_string): format strings and identifier
    // tables decrypt to pseudo-prose under low keys, and claiming them
    // replaces a real string with garbage.  The scan is bounded by the
    // first non-printable byte, so on non-text data this costs a byte.
    if (key != 0) {
        size_t plain_len = 0;
        if (plain_c_string(cipher, std::min<size_t>(avail, 512), plain_len,
                           false))
            return false;
    }
    // The plaintext's own terminator decrypts to zero, so it sits at the first
    // byte equal to the key.  Finding it is a self-consistency check that a
    // wrong key passes only 1/256 of the time.
    size_t term = run;
    bool terminated = false;
    for (size_t i = 0; i < run; ++i) {
        if (cipher[i] == key) {
            term = i;
            terminated = true;
            break;
        }
    }
    // The terminator normally sits just past the run, not inside it:
    // printable_run stops at the byte that decrypts to NUL, which is
    // exactly the byte equal to the key.  Without this check the
    // terminated flag was unreachable for run-bounded callers and a
    // longer wrong-key reading (measured: XOR-encrypted Arabic read
    // under a rival key as valid Cyrillic UTF-8, overrunning into the
    // following format string) outranked the true key, whose own
    // terminator was sitting at the end of its run.
    if (!terminated && run < avail && cipher[run] == key)
        terminated = true;
    size_t n = terminated ? term : run;
    if (n < kMinStringLen) return false;

    // Alignment padding is zero bytes, and zero bytes decrypt to the key
    // itself ('Z' under 0x5a): a run that starts or ends in padding would
    // otherwise be reported with the padding glued to the text
    // ("ZZattack at dawn...Z", measured on tests/strings_bytes).  An
    // encrypted text byte is zero only when the plaintext byte equals the
    // key, which at the very edge of the run is padding until proven
    // otherwise; interior zero bytes are left alone.
    size_t lead = 0;
    if (key != 0) {
        while (lead < n && cipher[lead] == 0) ++lead;
        while (n > lead && cipher[n - 1] == 0) --n;
        if (n - lead < kMinStringLen) return false;
    }

    // The plain-string veto above ran at the run's first byte, but a run
    // that starts in alignment padding reaches the text only after the
    // zero lead is trimmed -- and the text it reaches is often a plain
    // identifier table ("setlocale\0memcmp\0..." claimed as XOR 0x20
    // "SETLOCALE MEMCMP ...", measured on the Cython normal binary).
    // Re-run the veto where the claimed text actually starts.
    if (key != 0 && lead > 0) {
        size_t plain_len = 0;
        if (plain_c_string(cipher + lead,
                           std::min<size_t>(avail - lead, 512), plain_len,
                           false))
            return false;
    }

    std::vector<uint8_t> plain(n - lead);
    for (size_t i = lead; i < n; ++i) plain[i - lead] = uint8_t(cipher[i] ^ key);
    n -= lead;

    // Text starts at a boundary: the byte before it is not part of a word.
    // A zero byte before it is padding or a plain terminator, and the key
    // byte itself is the previous encrypted string's terminator; both are
    // boundaries even though they decrypt to a word character ('Z' under
    // 0x5a), which is exactly how an encrypted blob after alignment padding
    // was being missed.
    if (lead == 0 && !at_section_start && cipher[-1] != 0 && cipher[-1] != key &&
        prev_byte_blocks_boundary(uint8_t(cipher[-1] ^ key)))
        return false;  // previous byte is a word char or part of a UTF-8 char

    if (key != 0 && arithmetic_progression(plain.data(), n)) return false;
    size_t plen = text_prefix_len(plain.data(), n);
    if (key != 0)
        while (plen > 0 && cipher[lead + plen - 1] == 0) --plen;
    if (plen < kMinStringLen) return false;
    if (key != 0 && near_periodic(plain.data(), plen)) return false;
    if (key != 0 && plain_string_table(cipher + lead, plen)) return false;
    // One word dominating the text is a repeated instruction pattern,
    // not prose ("ya ha ha ha ha ha ha ha ..." over aarch64 code bytes,
    // measured on the arch matrix binary).
    if (key != 0 && plen >= 24) {
        // Word spans (byte offsets) of letter runs, codepoint-decoded so
        // a two-byte letter is one letter, not a lead byte plus noise.
        struct Span { size_t begin, end; };
        std::vector<Span> spans;
        for (size_t i = 0; i < plen;) {
            uint32_t cp = 0;
            const size_t len = decode_utf8(plain.data() + i, plen - i, 0, cp);
            if (!len || !is_unicode_letter(cp)) { i += len ? len : 1; continue; }
            const size_t begin = i;
            while (i < plen) {
                const size_t l = decode_utf8(plain.data() + i, plen - i, 0, cp);
                if (!l || !is_unicode_letter(cp)) break;
                i += l;
            }
            spans.push_back({begin, i});
        }
        size_t best = 0;
        for (const Span& w : spans) {
            size_t same = 0;
            for (const Span& o : spans)
                if (o.end - o.begin == w.end - w.begin &&
                    std::memcmp(plain.data() + o.begin, plain.data() + w.begin,
                                w.end - w.begin) == 0)
                    ++same;
            if (same > best) best = same;
        }
        if (best >= 5 && !spans.empty() && best * 100 > spans.size() * 35)
            return false;
    }
    // A payload does not start with a space or punctuation soup
    // (measured false claim " ya ha ha..." over aarch64 code bytes).
    if (key != 0 && !is_unicode_letter(first_cp(plain.data(), plen)) &&
        !is_unicode_digit(first_cp(plain.data(), plen)) &&
        plain[0] != '"' && plain[0] != '\'')
        return false;

    int score = 0;
    if (key == 0) {
        // Plain data needs no justification beyond reading as text: the bytes
        // are what the image stores.  Word shape is not required, because an
        // interned-string table ("...enablegchello isenabledmod.pyxCounter...")
        // concatenates identifiers and is still text.
        score = prose_score(plain.data(), plen, false);
        if (score == 0) return false;
    } else {
        // A proven terminator is strong evidence and decides between
        // rival keys, but it does not waive the prose/spaces/coverage
        // guards: the terminated flag was previously unreachable for
        // run-bounded callers, so every existing calibration (the
        // Cython spaceless-gibberish claims, short readings over plain
        // string tables in /bin/ls) was measured with those guards
        // applied to terminated and unterminated claims alike.
        if (plen < kMinLongRun && !(terminated && allow_short_terminated))
            return false;
        // Below 128 bytes, length alone is not the evidence (a 32-48 byte
        // run inside a packed string table can map onto letters under a
        // wrong key), so word shape is required as well; the caller's
        // ambiguity test then rejects any key a rival explains as well.
        score = prose_score(plain.data(), plen, plen < 128);
        if (score == 0) return false;
        {
            // Measured on the plain Cython binaries: lowering the length
            // bound alone produced 9-11 false XOR claims, all spaceless
            // gibberish from the packed string table, with prose scores
            // indistinguishable from real text (133-149 vs 144).  What
            // separates them is spaces: prose has them, a wrong key over a
            // spaceless identifier table does not produce them.  A spaceless
            // payload (URL, token) stays unclaimed here; the same
            // rule also removes two pre-existing >=128-byte false claims on
            // the plain x86_64 Cython binary (spaceless table gibberish).
            // A short referenced payload needs only its one space.
            size_t spaces = 0;
            for (size_t i = 0; i < plen; ++i)
                if (plain[i] == ' ') ++spaces;
            if (plen < kMinLongRun ? spaces < 1
                                   : (spaces < 2 || spaces * 20 < plen))
                return false;
        }
        size_t text_chars = 0;
        for (size_t i = 0; i < plen;) {
            uint32_t cp = 0;
            const size_t len = decode_utf8(plain.data() + i, plen - i, 0, cp);
            if (!len) break;
            if (cp >= 0x80 || is_text_char(uint8_t(cp))) ++text_chars;
            i += len;
        }
        if (text_chars * 100 < count_cps(plain.data(), plen) * 97)
            return false;
        // Bytes that are already a terminated wide string need no key:
        // UTF-16LE ASCII/Arabic decrypts to spaceless pseudo-prose
        // under low keys ("9U4U U;U6U=UuUh" over a UTF-16LE emoji
        // string under 0x55, measured), and the section scan claiming
        // it there covers the address so the referenced wide claim
        // never happens.  Checked only on a claim that would otherwise
        // pass, so the scan pays for it rarely; the wide reading must
        // explain at least as many image bytes as this claim.
        if (plen >= 11) {
            StringEvidence wev;
            if (wide_string_evidence(cipher + lead, avail - lead,
                                     at_section_start || lead > 0, false,
                                     wev) &&
                wev.terminated && wev.source_len >= plen) {
                // Only the strong wide form vetoes: a spaceless
                // CJK-shaped reading is also what XOR prose packed in
                // even length looks like in UTF-16 pairs, and that
                // payload is the claim being made here.
                if (strong_wide_text(wev.text)) return false;
            }
        }
    }
    out.key = key;
    out.len = plen;
    out.offset = lead;
    out.score = score;
    out.terminated = terminated;
    out.text.assign(reinterpret_cast<const char*>(plain.data()), plen);
    return true;
}

namespace {

// ---------------------------------------------------------------------------
// Wide strings: UTF-16LE/BE and UTF-32LE/BE, plain or under a single-byte
// XOR key (see wide_string_evidence in the header for the evidence model).
// The alphabet argument is the whole design: a random 16-bit unit is a
// letter in some script block more often than not, so no single test
// below carries a claim -- terminator, boundary, letter majority, script
// coherence and the ASCII-misread veto have to hold together.
// ---------------------------------------------------------------------------

// Assigned, text-bearing codepoints.  Unassigned blocks, private use,
// controls, surrogates, tags and specials are not text; a run stops at
// the first such unit.  The table is coarse (whole blocks, not per-
// codepoint assignment) because the shape tests around it, not this
// table, are what separate a string from a table of integers.
bool wide_cp_valid(uint32_t cp) {
    if (cp < 0x20) return cp == '\t' || cp == '\n' || cp == '\r';
    if (cp < 0x7f) return true;
    if (cp < 0xa0) return false;                    // DEL + C1 controls
    if (cp == 0xad) return false;                   // soft hyphen
    if (cp < 0x250) return true;                    // Latin-1 + Latin Ext-A/B
    if (cp < 0x2b0) return true;                    // IPA
    if (cp < 0x370) return true;                    // spacing/combining marks
    if (cp < 0x1800) return true;                   // Greek..Mongolian scripts
    if (cp < 0x18b0) return true;                   // Mongolian
    if (cp < 0x1d00) return cp >= 0x1900;           // Limbu..Latin Ext-C area
    if (cp < 0x2000) return true;                   // phonetic, Latin/Greek ext
    if (cp < 0x2c00) return true;                   // punct/symbols/arrows/math
    if (cp < 0x2e80) return true;                   // Glagolitic..suppl. punct
    if (cp < 0xa000) return true;                   // CJK radicals..Yi
    if (cp < 0xd800) return true;                   // Yi..Hangul syllables
    if (cp < 0xf900) return false;                  // surrogates + private use
    if (cp < 0xff00) return cp != 0xfeff;           // compat ideographs, pres.
    if (cp < 0xfff0) return true;                   // fullwidth/halfwidth
    if (cp < 0x10000) return false;                 // specials, FFFE/FFFF
    if (cp < 0x20000)
        return (cp >= 0x10000 && cp < 0x13430) ||   // Linear B..Egyptian
               (cp >= 0x14400 && cp < 0x14680) ||   // Anatolian hieroglyphs
               (cp >= 0x16800 && cp < 0x16a40) ||   // Bamum suppl.
               (cp >= 0x16a40 && cp < 0x16b50) ||   // Mro, Bassa, Pahaw
               (cp >= 0x16e40 && cp < 0x16f00) ||   // Medefaidrin
               (cp >= 0x16f00 && cp < 0x16fe0) ||   // Miao, ideographic desc
               (cp >= 0x1b000 && cp < 0x1b160) ||   // Kana suppl.
               (cp >= 0x1bc00 && cp < 0x1c000) ||   // Duployan, shorthand
               (cp >= 0x1d000 && cp < 0x1d250) ||   // musical notation
               (cp >= 0x1e000 && cp < 0x1e030) ||   // Glagolitic suppl.
               (cp >= 0x1e100 && cp < 0x1e300) ||   // Nyiakeng, Wancho
               (cp >= 0x1e800 && cp < 0x1e960) ||   // Mende, Adlam
               (cp >= 0x1ee00 && cp < 0x1f000) ||   // Arabic math alphabetic
               (cp >= 0x1f000 && cp < 0x1fb00);     // emoji / pictographs
    if (cp < 0x30000) return cp < 0x2fa20;           // CJK ext B..compat suppl.
    return cp < 0x323b0;                            // CJK ext G/H/I
}

bool wide_is_emoji(uint32_t cp) {
    return (cp >= 0x1f000 && cp < 0x1fb00) ||
           (cp >= 0x2600 && cp < 0x27c0);
}

// Coarse script group for coherence counting; -1 is "common" (space,
// digits, punctuation, combining marks, symbols) and counts for no
// script.  A real string uses one or a few groups; random units, a
// byte-swapped reading and a misaligned reading scatter over many.
int wide_script_group(uint32_t cp) {
    if (cp < 0x250) return is_unicode_letter(cp) ? 0 : -1;      // Latin
    if (cp < 0x370) return -1;                                  // IPA/marks
    if (cp < 0x400) return 1;                                   // Greek
    if (cp < 0x530) return 2;                                   // Cyrillic
    if (cp < 0x590) return 3;                                   // Armenian
    if (cp < 0x600) return 4;                                   // Hebrew
    if (cp < 0x700) return 5;                                   // Arabic
    if (cp < 0x900) return 6;                                   // Syriac..NKo
    if (cp < 0xe00) return 7;                                   // Indic
    if (cp < 0x1000) return 8;                                  // Thai/Lao/Tibetan
    if (cp < 0x10a0) return 9;                                  // Myanmar
    if (cp < 0x1100) return 10;                                 // Georgian
    if (cp < 0x1200) return 11;                                 // Hangul Jamo
    if (cp < 0x1400) return 12;                                 // Ethiopic/Cherokee
    if (cp < 0x1680) return 13;                                 // Canadian
    if (cp < 0x1d00) return 14;                                 // other scripts
    if (cp < 0x1f00) return 0;                                  // Latin ext add.
    if (cp < 0x2000) return 1;                                  // Greek ext
    if (cp < 0x2c00) return -1;                                 // punct/symbols
    if (cp < 0x2e80) return 15;                                 // Glagolitic etc
    if (cp < 0x3040) return 16;                                 // CJK symbols
    if (cp < 0x30a0) return 17;                                 // Hiragana
    if (cp < 0x3100) return 18;                                 // Katakana
    if (cp < 0x31a0) return 19;                                 // Bopomofo/Hangul compat
    if (cp < 0x3400) return 16;                                 // enclosed CJK
    if (cp < 0xa000) return 16;                                 // CJK unified
    if (cp < 0xa500) return 20;                                 // Yi
    if (cp < 0xac00) return 21;                                 // Lisu..Meetei
    if (cp < 0xd800) return 11;                                 // Hangul syllables
    if (cp < 0xfb50) return 0;                                  // alphabetic pres.
    if (cp < 0xfe00) return 5;                                  // Arabic pres.
    if (cp < 0xfe70) return -1;                                 // variation selectors
    if (cp < 0xff00) return 5;                                  // Arabic pres-B
    if (cp < 0xff61) return is_unicode_letter(cp) ? 0 : -1;     // fullwidth Latin
    if (cp < 0xffa0) return 18;                                 // halfwidth kana
    if (cp < 0xffdc) return 11;                                 // halfwidth Hangul
    if (cp < 0x10000) return -1;
    if (wide_is_emoji(cp)) return 22;
    if (cp >= 0x20000) return 16;                               // astral CJK
    return 23;                                                  // other astral
}

void append_utf8(std::string& out, uint32_t cp) {
    if (cp < 0x80) {
        out.push_back(char(cp));
    } else if (cp < 0x800) {
        out.push_back(char(0xc0 | (cp >> 6)));
        out.push_back(char(0x80 | (cp & 0x3f)));
    } else if (cp < 0x10000) {
        out.push_back(char(0xe0 | (cp >> 12)));
        out.push_back(char(0x80 | ((cp >> 6) & 0x3f)));
        out.push_back(char(0x80 | (cp & 0x3f)));
    } else {
        out.push_back(char(0xf0 | (cp >> 18)));
        out.push_back(char(0x80 | ((cp >> 12) & 0x3f)));
        out.push_back(char(0x80 | ((cp >> 6) & 0x3f)));
        out.push_back(char(0x80 | (cp & 0x3f)));
    }
}

struct WideCandidate {
    StringEvidence ev;
    size_t cps = 0;
    int priority = 0;  // native-endian prior, tie-break only
    int rank = 0;
};

// One encoding under one key.  Decodes the maximal run of text units at
// `p`; the claim then has to pass the shape gates in the header.  Reads
// up to `unit` bytes before `p` for the boundary test when
// `at_section_start` is false (the same lookback convention as the
// single-byte tests, widened to one unit).
bool wide_candidate(const uint8_t* p, size_t avail, bool at_section_start,
                    bool referenced, int unit, bool big_endian, uint8_t key,
                    int priority, WideCandidate& out, size_t& work) {
    const size_t cap = std::min<size_t>(avail, 8192);
    if (cap < size_t(unit) * 3) return false;
    auto read_unit = [&](const uint8_t* q) {
        uint32_t v = 0;
        for (int i = 0; i < unit; ++i) {
            const int idx = big_endian ? unit - 1 - i : i;
            v |= uint32_t(uint8_t(q[idx] ^ key)) << (8 * i);
        }
        return v;
    };
    size_t pos = 0;        // bytes consumed by text units
    size_t bom = 0;
    std::string text;
    size_t cps = 0, letters = 0, digits = 0, emoji = 0, spaces = 0;
    size_t symbols = 0, grouped = 0;
    bool has_strong = false;
    bool weak_bad_group = false;
    size_t word_group_count[24] = {};
    size_t word_grouped = 0;
    bool word_mixed_bad = false;
    uint32_t emoji_seen[8] = {};
    size_t emoji_distinct = 0;
    auto end_word = [&]() {
        if (word_grouped >= 3) {
            size_t wgroups = 0, wdominant = 0;
            uint32_t mask = 0;
            for (int g = 0; g < 24; ++g)
                if (word_group_count[g]) {
                    ++wgroups;
                    mask |= 1u << g;
                    if (word_group_count[g] > wdominant)
                        wdominant = word_group_count[g];
                }
            const uint32_t cjk_kana =
                (1u << 16) | (1u << 17) | (1u << 18) | (1u << 19);
            if (wgroups > 1 && (mask & ~cjk_kana) &&
                wdominant * 100 < word_grouped * 85)
                word_mixed_bad = true;
        }
        for (size_t& c : word_group_count) c = 0;
        word_grouped = 0;
    };
    size_t both_printable = 0, units = 0;
    size_t group_count[24] = {};
    size_t groups = 0, dominant = 0;
    uint32_t first_cp = 0, last_cp = 0, prev_cp = 0;
    size_t same = 1;
    bool all_cjkish = true;
    bool high_seen[256] = {};
    size_t distinct_high = 0;
    bool terminated = false;
    while (pos + size_t(unit) <= cap) {
        const uint32_t u = read_unit(p + pos);
        work += size_t(unit);
        if (u == 0) { terminated = cps > 0; break; }
        uint32_t cp = u;
        size_t adv = size_t(unit);
        if (unit == 2 && u >= 0xd800 && u <= 0xdbff) {
            // High surrogate: only a following low surrogate completes it.
            if (pos + 4 > cap) break;
            const uint32_t lo = read_unit(p + pos + 2);
            work += 2;
            if (lo < 0xdc00 || lo > 0xdfff) return false;  // lone surrogate
            cp = 0x10000 + ((u - 0xd800) << 10) + (lo - 0xdc00);
            adv = 4;
        } else if (unit == 2 && u >= 0xdc00 && u <= 0xdfff) {
            return false;  // lone low surrogate: not a well-formed string
        }
        if (cps == 0 && bom == 0 && cp == 0xfeff) {
            bom = adv;     // byte-order mark: encoding evidence, not text
            pos += adv;
            continue;
        }
        if (!wide_cp_valid(cp)) break;
        if (prev_cp == '\r' && cp != '\n') return false;  // stray CR: table data
        if (unit == 2) {
            const uint8_t b0 = uint8_t(p[pos] ^ key);
            const uint8_t b1 = uint8_t(p[pos + 1] ^ key);
            if (b0 >= 0x20 && b0 <= 0x7e && b1 >= 0x20 && b1 <= 0x7e)
                ++both_printable;
            ++units;
        }
        if (cps == 0) first_cp = cp;
        last_cp = cp;
        if (is_unicode_letter(cp)) ++letters;
        if (is_unicode_digit(cp)) ++digits;
        if (wide_is_emoji(cp)) {
            ++emoji;
            bool seen = false;
            for (size_t e = 0; e < emoji_distinct; ++e)
                seen = seen || emoji_seen[e] == cp;
            if (!seen && emoji_distinct < 8)
                emoji_seen[emoji_distinct++] = cp;
        }
        if (cp == ' ') ++spaces;
        const int g = wide_script_group(cp);
        if (cp == ' ' || cp == '\t' || cp == '\n') {
            end_word();
        } else if (g >= 0) {
            ++word_group_count[g];
            ++word_grouped;
        }
        if (g >= 0) {
            if (group_count[g] == 0) ++groups;
            if (++group_count[g] > dominant) dominant = group_count[g];
            ++grouped;
        }
        if (cp >= 0x2000 && cp < 0xff00 && g < 0 && !wide_is_emoji(cp))
            ++symbols;
        if (g >= 0 && g != 16 && g != 11 && g != 17 && g != 18 && g != 19)
            weak_bad_group = true;
        if (cp == ' ' || wide_is_emoji(cp) ||
            (g >= 0 && g <= 7 && g != 6))
            has_strong = true;
        if (cp < 0x2000) all_cjkish = false;
        const uint32_t high = cp >> 8;
        if (high < 256 && !high_seen[high]) {
            high_seen[high] = true;
            ++distinct_high;
        }
        if (cps && cp == prev_cp) {
            if (++same >= (cp == ' ' || cp == '_' ? 9u : 5u)) return false;
        } else {
            same = 1;
        }
        prev_cp = cp;
        append_utf8(text, cp);
        pos += adv;
        ++cps;
        if (cps >= 4096) break;
    }
    end_word();
    // Word-level script coherence: a word does not switch scripts
    // mid-word (CJK+kana excepted).  Table data read as wide units
    // mixes CJK/Hangul/Latin/Arabic inside one spaceless run, which
    // whole-string group counts let through when one group dominates.
    if (word_mixed_bad) return false;
    if (cps >= 8 && emoji * 100 > cps * 25) return false;
    if (emoji >= 3 && emoji_distinct * 2 < emoji) return false;
    const size_t min_cps = referenced ? 3 : 4;
    if (cps < min_cps) return false;
    if (!terminated) {
        // No terminator of its own: only a reference plus a long,
        // coherent run carries the claim (a random uint16 table breaks
        // its run within a few units and scatters over script groups).
        if (!referenced || cps < 10) return false;
        if (groups > 3) return false;
        if ((letters + emoji) * 100 < cps * 70) return false;
        if (spaces == 0 && groups > 1) return false;
    }
    // First/last shape: a string starts with a letter, digit or emoji
    // and does not end in a space or opening punctuation.
    if (!is_unicode_letter(first_cp) && !is_unicode_digit(first_cp) &&
        !wide_is_emoji(first_cp))
        return false;
    if (last_cp == ' ' || last_cp == '\t' || last_cp == '\n')
        return false;
    if (letters < 2 && emoji < 3) return false;
    // Letter majority: structured tables read as wide units carry far
    // more symbols/punctuation than text does (measured on a static
    // aarch64 libc: 119 false wide claims before these gates, the long
    // ones over offset tables, the short ones 3-unit accidents).
    if ((letters + digits + emoji) * 100 < cps * (cps >= 8 ? 75 : 60))
        return false;
    if (spaces * 100 > cps * 40) return false;
    if (cps >= 8 && symbols * 100 > cps * 15) return false;
    // A long spaceless run is held to a tighter symbol density: real
    // spaceless wide text (CJK/kana/Hangul, identifiers) carries its
    // punctuation in-script (grouped, not counted here) or in ASCII,
    // while even-length ciphertext read in UTF-16 pairs scatters
    // arrows/math/dingbats through CJK-shaped units (measured: 4/28
    // symbols over a repeating-key XOR payload, claimed as utf-16be
    // and hiding the payload and its key from the multi-byte XOR
    // search).  Spaced prose keeps the looser gate above.
    if (cps >= 12 && spaces == 0 && symbols * 100 > cps * 5) return false;
    if (cps >= 8 && groups > 5) return false;
    // Short claims need a clean shape: all letters, one script.
    if (cps < 5 && (letters != cps || groups != 1)) return false;
    // XOR wide needs the strong shape (space / major-script letter /
    // emoji) and some length: a spaceless CJK-shaped XOR reading is
    // indistinguishable from table data under a chosen key.
    if (key != 0 && (!has_strong || cps < 5)) return false;
    if (key != 0 && groups > 3) return false;
    if (key != 0 && cps < 12 && groups > 2) return false;
    if (key != 0 && cps >= 12 && spaces == 0) return false;
    // A 3-codepoint claim needs a major low-block script: 3 CJK units
    // at a referenced table address are an accident, not a string
    // (measured on static aarch64 libc); 4+ CJK codepoints stand.
    if (cps == 3) {
        const int g0 = wide_script_group(first_cp);
        if (g0 < 0 || g0 > 7 || g0 == 6) return false;
    }
    // Near-periodic text is a structured table read in units, the same
    // signature the single-byte tests reject.
    if (cps >= 10 &&
        near_periodic(reinterpret_cast<const uint8_t*>(text.data()),
                      text.size()))
        return false;
    // Wider-period form for table strides near_periodic's 32-byte cap
    // misses (a 16-unit table stride is ~48 UTF-8 bytes of CJK text).
    if (cps >= 24) {
        const auto* tb = reinterpret_cast<const uint8_t*>(text.data());
        const size_t tn = text.size();
        for (size_t period = 33; period <= 96 && period * 2 < tn; ++period) {
            size_t match = 0;
            for (size_t i = period; i < tn; ++i)
                if (tb[i] == tb[i - period]) ++match;
            if (match * 100 > (tn - period) * 40) return false;
        }
    }
    // An ASCII string table misread as wide units is CJK-shaped pairs of
    // printable bytes; real wide text has both bytes printable only by
    // accident (Chinese ~1 unit in 5).  At 3/4 the plain reading wins.
    if (unit == 2 && units >= 4 && both_printable * 100 >= units * 75)
        return false;
    // The weak form (spaceless, no major-script letter) is also what
    // even-length ciphertext read in UTF-16 pairs looks like: the CJK
    // and Hangul blocks are over half the unit space, so random units
    // are "letters" with a terminator in the padding.  A true spaceless
    // CJK/kana/Hangul string is clean in a way ciphertext is not: no
    // symbols, at most two of those script groups, one dominant.
    if (!has_strong &&
        (symbols > 0 || groups > 2 || weak_bad_group ||
         (grouped && dominant * 100 < grouped * 90)))
        return false;
    // A long spaceless run scattered over script groups with no dominant
    // script is legacy single-byte text or random data read in pairs,
    // not a wide string (measured shape of cp1256/Latin-1 bytes).
    if (cps >= 8 && spaces == 0 && grouped &&
        dominant * 100 < grouped * 85)
        return false;
    // Constant high byte over a long all-CJK-range run is a small-integer
    // table or XORed Latin/Arabic wide text misread plain, not CJK text
    // (whose high bytes range over the block).  Short runs only lose
    // score below; at 16+ codepoints the pattern is decisive.
    if (cps >= 16 && all_cjkish && distinct_high <= 2) return false;
    // Boundary: a preceding text unit in the same encoding means this
    // run is the suffix of a longer wide string.  At a referenced
    // address the reference itself is evidence for this start, and an
    // odd-offset string's pad byte forms a fake preceding unit (pad
    // 0x7f + preceding NUL reads as U+7F00, a CJK letter), so there the
    // veto needs the preceding unit to share the candidate's script
    // group or sit in the low blocks where pad bytes cannot fake it.
    if (!at_section_start) {
        const uint32_t pu = read_unit(p - unit);
        work += size_t(unit);
        if (pu != 0 && wide_cp_valid(pu) &&
            (is_unicode_letter(pu) || is_unicode_digit(pu) ||
             wide_is_emoji(pu))) {
            if (!referenced) return false;
            if (pu < 0x2000 ||
                wide_script_group(pu) == wide_script_group(first_cp))
                return false;
        }
    }
    int score = int((letters + emoji) * 100 / cps) +
                int(std::min<size_t>(spaces * 200 / cps, 30)) +
                int(digits * 50 / cps) -
                15 * int(groups ? groups - 1 : 0);
    if (cps >= 8 && all_cjkish && distinct_high <= 2) score -= 25;
    if (score < 40) return false;
    out.ev.key = key;
    out.ev.len = text.size();
    out.ev.offset = bom;
    out.ev.score = score;
    out.ev.terminated = terminated;
    out.ev.text = text;
    out.ev.method = std::string(key ? "xor+" : "") +
                    (unit == 2 ? "utf-16" : "utf-32") +
                    (big_endian ? "be" : "le");
    out.ev.source_len = pos - bom;
    out.cps = cps;
    out.priority = priority;
    out.rank = score + int(std::min<size_t>(cps, 40));
    return true;
}

}  // namespace

bool wide_string_evidence(const uint8_t* p, size_t avail,
                          bool at_section_start, bool referenced,
                          StringEvidence& out, size_t* work) {
    size_t local_work = 0;
    size_t& work_ref = work ? *work : local_work;
    struct Enc { int unit; bool be; int priority; };
    const Enc encs[4] = {{2, false, 4}, {2, true, 3}, {4, false, 2}, {4, true, 1}};
    WideCandidate best;
    bool have = false;
    bool ambiguous = false;
    auto consider = [&](const WideCandidate& cand) {
        if (!have) { best = cand; have = true; return; }
        const bool cand_better =
            cand.ev.terminated != best.ev.terminated
                ? cand.ev.terminated
                : cand.rank != best.rank
                      ? cand.rank > best.rank
                      : cand.ev.source_len != best.ev.source_len
                            ? cand.ev.source_len > best.ev.source_len
                            : cand.priority > best.priority;
        // A rival key explaining the same bytes about as well means the
        // key is not identified; a rival encoding under the same key is
        // decided by score and the native-endian prior (a short Arabic
        // UTF-16LE string reads as equally clean CJK in BE -- the prior
        // is the only evidence, and LE is the native form on every
        // target this engine reads).
        if (cand.ev.key != best.ev.key &&
            cand.ev.terminated == best.ev.terminated &&
            cand.ev.text != best.ev.text &&
            cand.rank >= best.rank - 5 && best.rank >= cand.rank - 5)
            ambiguous = true;
        if (cand_better) best = cand;
    };
    for (const Enc& e : encs) {
        WideCandidate cand;
        if (wide_candidate(p, avail, at_section_start, referenced, e.unit,
                           e.be, 0, e.priority, cand, work_ref))
            consider(cand);
    }
    if (referenced) {
        // Every key: the reference bounds the cost, and each candidate
        // dies on its first invalid unit almost always.
        for (int k = 1; k < 256; ++k) {
            for (const Enc& e : encs) {
                WideCandidate cand;
                if (wide_candidate(p, avail, at_section_start, referenced,
                                   e.unit, e.be, uint8_t(k), e.priority,
                                   cand, work_ref))
                    consider(cand);
            }
        }
    } else if (!at_section_start && avail >= 4) {
        // Section scan: an XOR key is tried only where the data pins it
        // -- the constant high byte of a Latin/Arabic-range wide string
        // (stored high byte == key) matching the byte before the string
        // (the previous encrypted terminator's second byte).
        for (const Enc& e : encs) {
            const uint8_t key = e.be ? p[0] : p[1];
            if (key == 0 || p[-1] != key) continue;
            if (e.unit == 4 && (p[2] != key || p[3] != key)) continue;
            WideCandidate cand;
            if (wide_candidate(p, avail, at_section_start, referenced,
                               e.unit, e.be, key, e.priority, cand, work_ref))
                consider(cand);
        }
    }
    if (!have || ambiguous) return false;
    out = best.ev;
    return true;
}

bool referenced_string_evidence(const uint8_t* cipher, size_t avail,
                                bool at_section_start, StringEvidence& out) {
    if (avail < 5) return false;  // shortest claimable string plus its NUL
    avail = std::min<size_t>(avail, 4096);
    // A referenced plain C string is claimed as itself before any key is
    // tried.  Format strings are the measured case: "fib15=%d\n" and
    // "vowels=%d len=%d argc=%d\n" fail prose_score on conversion density,
    // so the section scan leaves them inside a data blob and call sites
    // kept the numeric address, while a wrong key over the same bytes was
    // claimed as a decrypted string.  The reference from code plus the
    // string's own terminator is the evidence; no key is involved.
    {
        size_t plain_len = 0;
        const bool is_plain = plain_c_string(cipher, avail, plain_len, true);
        // Layered payloads first when the bytes are not plain text, or
        // are a Base64 blob: the reference is the evidence that this
        // address holds a payload, and the decoded text is the claim.
        // Plain prose/token strings are claimed as themselves below and
        // never reinterpreted.
        bool b64_blob = false;
        if (is_plain) {
            std::vector<uint8_t> stage;
            b64_blob = base64_decode_strict(cipher, plain_len, stage);
        }
        // Wide strings before the layered decoder: UTF-16/32 evidence
        // (own terminator, script coherence) is stronger than a layered
        // reading of the same bytes, and the layered search's affine
        // stage would otherwise get first claim on wide data.  The +1
        // alignment is the odd-offset placement (a pad byte in front of
        // a UTF-16 string, referenced at the pad): a misaligned reading
        // at the pad can itself pass the gates (pad 0x7f + "o\\0d\\0..."
        // reads in BE as one CJK unit then the ASCII text), so when the
        // first alignment is weak, mixed-script at its head, or
        // unterminated, both alignments are compared by rank.
        if (!is_plain) {
            auto wide_rank = [](const StringEvidence& ev, bool& strong,
                                bool& mixed_head) {
                strong = false;
                mixed_head = false;
                size_t cps = 0;
                uint32_t first = 0;
                bool has_major_low = false;
                for (size_t i = 0; i < ev.text.size();) {
                    uint32_t cp = 0;
                    const size_t len = decode_utf8(
                        reinterpret_cast<const uint8_t*>(ev.text.data()) + i,
                        ev.text.size() - i, 0, cp);
                    if (!len) break;
                    if (cps == 0) first = cp;
                    const int g = wide_script_group(cp);
                    // Major low-block scripts (Latin, Greek, Cyrillic,
                    // Armenian, Hebrew, Arabic, Indic): a letter there,
                    // a space, or an emoji cannot come from the
                    // spaceless-CJK accident below.
                    if (cp == ' ' || wide_is_emoji(cp) ||
                        (g >= 0 && g <= 7 && g != 6))
                        strong = true;
                    if (g >= 0 && g <= 7 && g != 6) has_major_low = true;
                    i += len;
                    ++cps;
                }
                mixed_head = first >= 0x2000 && has_major_low;
                return ev.score + int(std::min<size_t>(cps, 40));
            };
            StringEvidence wide;
            bool have_wide = wide_string_evidence(
                cipher, avail, at_section_start, true, wide);
            bool strong = false, mixed_head = false;
            int rank = have_wide ? wide_rank(wide, strong, mixed_head) : 0;
            auto consider_alignment = [&](size_t off) {
                if (off == 0 || off + 8 > avail) return;
                StringEvidence cand;
                if (!wide_string_evidence(cipher + off, avail - off,
                                          at_section_start, true, cand))
                    return;
                cand.offset += off;
                bool strong_c = false, mixed_c = false;
                const int rank_c = wide_rank(cand, strong_c, mixed_c);
                if (!have_wide ||
                    (cand.terminated && !wide.terminated) ||
                    (cand.terminated == wide.terminated && rank_c > rank)) {
                    wide = cand;
                    have_wide = true;
                    strong = strong_c;
                    rank = rank_c;
                }
            };
            if (!have_wide || !strong || mixed_head || !wide.terminated)
                consider_alignment(1);
            // Alignment padding in front of the string, referenced at
            // the padding: the single-byte tests trim a zero lead, and
            // a wide string behind 4-8 zero bytes is the same shape
            // (measured: the Arabic array referenced at its padding,
            // where claiming nothing let a data dump cover it).
            {
                size_t zero_lead = 0;
                while (zero_lead < avail && zero_lead < 16 &&
                       cipher[zero_lead] == 0)
                    ++zero_lead;
                if (zero_lead > 1 && zero_lead < avail)
                    consider_alignment(zero_lead);
            }
            if (have_wide) {
                // A spaceless all-CJK-range wide reading is the weak
                // form: single-byte XOR prose packed in even length
                // reads exactly like that in UTF-16LE pairs (measured:
                // the Cython XOR bytes literal as 17 CJK units).  When
                // the same bytes also explain themselves as prose under
                // a key, or as a layered payload, that explanation
                // wins and the wide reading is dropped; a true Chinese
                // wide string has no such rival.
                if (strong) {
                    out = wide;
                    return true;
                }
                bool rival = false;
                {
                    StringEvidence decoded;
                    rival = decoded_payload_evidence(
                        cipher, avail, at_section_start, decoded);
                }
                for (int k = 1; k < 256 && !rival; ++k) {
                    const size_t run = printable_run(
                        cipher, avail, uint8_t(k), avail);
                    if (run < 11) continue;
                    StringEvidence ev;
                    if (xor_string_evidence(cipher, avail, run, uint8_t(k),
                                            true, ev, true) &&
                        ev.text.find(' ') != std::string::npos &&
                        !key_is_ambiguous(cipher + ev.offset, ev.len,
                                          ev.key, ev.score))
                        rival = true;
                }
                if (!rival) {
                    out = wide;
                    return true;
                }
            }
        }
        if (!is_plain || b64_blob) {
            StringEvidence decoded;
            if (decoded_payload_evidence(cipher, avail, at_section_start,
                                         decoded)) {
                out = decoded;
                return true;
            }
        }
        // Referenced table base with printable bytes glued in front of a
        // Base64 payload (measured on aarch64 C++): claim the decoded
        // payload at its own offset instead of the glued plain run.
        if (is_plain && plain_len >= 25 && cipher[plain_len - 1] == '=') {
            for (size_t off = 1; off + 24 <= plain_len; ++off) {
                StringEvidence decoded;
                if (decoded_payload_evidence(cipher + off, avail - off,
                                             false, decoded)) {
                    decoded.offset = off;
                    out = decoded;
                    return true;
                }
            }
        }
        if (is_plain) {
            out.key = 0;
            out.len = plain_len;
            out.offset = 0;
            const int score = prose_score(cipher, plain_len, false);
            out.score = score > 0 ? score : 100;
            out.terminated = true;
            out.text.assign(reinterpret_cast<const char*>(cipher), plain_len);
            return true;
        }
    }
    // Plain data that is not claimable as a string (e.g. a format string
    // with a newline) must not fall through to a key claim either: no
    // key claim may replace plain data.  Layered payloads were already
    // tried above, so this only stops the single-byte key loop.
    {
        size_t plain_len = 0;
        if (plain_c_string(cipher, avail, plain_len, false) &&
            !plain_c_string(cipher, avail, plain_len, true))
            return false;
    }
    if (avail < kMinStringLen) return false;
    StringEvidence best;
    bool have = false;
    auto stronger = [](const StringEvidence& a, const StringEvidence& b) {
        if (a.terminated != b.terminated) return a.terminated;
        if (a.len != b.len) return a.len > b.len;
        if (a.score != b.score) return a.score > b.score;
        return a.key < b.key;
    };
    for (int k = 0; k < 256; ++k) {
        const uint8_t key = uint8_t(k);
        const size_t run = printable_run(cipher, avail, key, avail);
        if (run < kMinStringLen) continue;
        StringEvidence ev;
        if (xor_string_evidence(cipher, avail, run, key, at_section_start, ev,
                                true)) {
            if (!have || stronger(ev, best)) { best = ev; have = true; }
            continue;
        }
        if (key == 0) continue;
        // Unterminated and shorter than the section scan's floor: the
        // reference is the extra evidence, prose shape does the rest.
        // The run must end because the data ends being text under this
        // key (a following byte exists and is not printable), or at the
        // edge of the available data; a run cut by the avail cap proves
        // nothing about where the payload ends.
        size_t n = run;
        while (n > 0 && cipher[n - 1] == 0) --n;  // trailing padding
        if (n < 11) continue;
        if (run >= avail && avail >= 4096) continue;
        // Leading padding is not text either: a reference landing on the
        // NUL before a plain identifier claimed " pYcfUNCTION" (XOR 0x20
        // over "\0PyCFunction", measured on the Cython xorcase binary).
        // Trim the zero lead, then apply the same plain-string veto as
        // the section scan at the byte where the text actually starts.
        size_t lead = 0;
        while (lead < n && cipher[lead] == 0) ++lead;
        if (n - lead < 11) continue;
        {
            size_t plain_len = 0;
            if (plain_c_string(cipher + lead,
                               std::min<size_t>(avail - lead, 512),
                               plain_len, false))
                continue;
        }
        std::vector<uint8_t> plain(n - lead);
        for (size_t i = lead; i < n; ++i)
            plain[i - lead] = uint8_t(cipher[i] ^ key);
        size_t plen = text_prefix_len(plain.data(), n - lead);
        while (plen > 0 && cipher[lead + plen - 1] == 0) --plen;
        if (plen < 11) continue;
        // A payload does not start with a space or punctuation soup, and
        // structured data under a wrong key is near-periodic.
        if (!is_unicode_letter(first_cp(plain.data(), plen)) &&
            !is_unicode_digit(first_cp(plain.data(), plen)) &&
            plain[0] != '"' && plain[0] != '\'')
            continue;
        if (near_periodic(plain.data(), plen)) continue;
        if (plain_string_table(cipher + lead, plen)) continue;
        if (arithmetic_progression(plain.data(), plen)) continue;
        const int score = prose_score(plain.data(), plen, true);
        if (score == 0) continue;
        size_t spaces = 0, text_chars = 0;
        for (size_t i = 0; i < plen;) {
            uint32_t cp = 0;
            const size_t len = decode_utf8(plain.data() + i, plen - i, 0, cp);
            if (!len) break;
            if (cp == ' ') ++spaces;
            if (cp >= 0x80 || is_text_char(uint8_t(cp))) ++text_chars;
            i += len;
        }
        if (spaces < 1 ||
            text_chars * 100 < count_cps(plain.data(), plen) * 97)
            continue;
        if (lead == 0 && !at_section_start && cipher[-1] != 0 &&
            cipher[-1] != key &&
            prev_byte_blocks_boundary(uint8_t(cipher[-1] ^ key)))
            continue;
        // Same wide veto as xor_string_evidence: bytes that are a
        // strong terminated wide string are not XOR prose, however
        // the reference landed (padding in front of a wide string
        // reaches this fallback with the wide text as its "payload").
        {
            StringEvidence wev;
            if (wide_string_evidence(cipher + lead, avail - lead,
                                     at_section_start || lead > 0, false,
                                     wev) &&
                wev.terminated && wev.source_len >= plen &&
                strong_wide_text(wev.text))
                continue;
        }
        ev.key = key;
        ev.len = plen;
        ev.offset = lead;
        ev.score = score;
        ev.terminated = false;
        ev.text.assign(reinterpret_cast<const char*>(plain.data()), plen);
        if (!have || stronger(ev, best)) { best = ev; have = true; }
    }
    if (!have) return false;
    if (best.key != 0 &&
        key_is_ambiguous(cipher + best.offset, best.len, best.key, best.score))
        return false;
    out = best;
    return true;
}

bool multi_xor_evidence(const uint8_t* cipher, size_t avail, const uint8_t* key,
                        size_t klen, bool at_section_start, std::string& text_out,
                        int& score_out) {
    if (klen < 2 || klen > 32 || avail < 20) return false;
    bool all_same = true;
    for (size_t i = 1; i < klen; ++i) all_same = all_same && key[i] == key[0];
    if (all_same) return false;  // single-byte: the other tests own it
    // Key material is not a pointer table or a length array: a window of
    // mostly zeros with a few small integers "decrypts" plain text to
    // near-plain text with periodic corruption, which prose scoring
    // alone accepts (measured: dozens of false claims on a plain Cython
    // module).  A real key, random or passphrase, has distinct bytes.
    {
        bool seen[256] = {false};
        size_t distinct = 0, zeros = 0;
        for (size_t i = 0; i < klen; ++i) {
            if (!seen[key[i]]) { seen[key[i]] = true; ++distinct; }
            if (key[i] == 0) ++zeros;
        }
        if (zeros > 1 || distinct + 2 < klen) return false;
    }
    const size_t n = std::min<size_t>(avail, 512);
    // Ciphertext that already reads as text needs no key; claiming one
    // for it would be the weaker explanation.  Likewise a ciphertext of
    // mostly zeros/small integers is a table, and any key turns it into
    // a repetition of the key itself.  Only the first 20 bytes decide
    // this, so do not scan (or decrypt) all 512 for every candidate
    // pair: the caller tries up to 300k pairs, and a wrong key is
    // exposed by its first bytes almost every time.
    if (text_head_ok(cipher, std::min<size_t>(n, 20))) return false;
    uint8_t head[20];
    for (size_t i = 0; i < 20; ++i) head[i] = uint8_t(cipher[i] ^ key[i % klen]);
    if (!text_head_ok(head, 20)) return false;
    std::vector<uint8_t> plain(n);
    for (size_t i = 0; i < n; ++i) plain[i] = uint8_t(cipher[i] ^ key[i % klen]);
    size_t plen = text_prefix_len(plain.data(), n);
    while (plen > 0 && cipher[plen - 1] == 0) --plen;  // trailing padding
    if (plen < 20) return false;
    // The ciphertext range itself (not whatever follows it in the
    // section) must look like ciphertext: few zeros, many distinct bytes.
    {
        bool seen[256] = {false};
        size_t distinct = 0, zeros = 0;
        for (size_t i = 0; i < plen; ++i) {
            if (!seen[cipher[i]]) { seen[cipher[i]] = true; ++distinct; }
            if (cipher[i] == 0) ++zeros;
        }
        if (zeros * 8 > plen || distinct * 3 < plen) return false;
    }
    const int score = prose_score(plain.data(), plen, true);
    if (score == 0) return false;
    size_t spaces = 0, text_chars = 0;
    for (size_t i = 0; i < plen;) {
        uint32_t cp = 0;
        const size_t len = decode_utf8(plain.data() + i, plen - i, 0, cp);
        if (!len) break;
        if (cp == ' ') ++spaces;
        if (cp >= 0x80 || is_text_char(uint8_t(cp))) ++text_chars;
        i += len;
    }
    if (text_chars * 100 < count_cps(plain.data(), plen) * 97) return false;
    if (spaces < 2) {
        // Spaceless structured token: same evidence standard as the
        // layered decoder, instead of demanding prose spaces a secret
        // token never has.
        std::string tok;
        if (!decoded_text_evidence(plain.data(), plen, 20, tok) ||
            tok.size() != plen)
            return false;
    }
    // A payload does not start with a space: the measured false claims
    // start in zero padding in front of plain text, which decrypts to a
    // leading space under a key whose first byte is 0x20.
    if (!is_unicode_letter(first_cp(plain.data(), plen)) &&
        !is_unicode_digit(first_cp(plain.data(), plen)) &&
        plain[0] != '"' && plain[0] != '\'')
        return false;
    // Ciphertext that contains a plain C string is plain data with
    // padding, however it decrypts: "value too large to convert to
    // %.200s" behind eight zero bytes was claimed as multi-byte XOR
    // (measured on the Cython normal binary).  A real ciphertext does
    // not contain an 8+ byte terminated plain token.
    for (size_t o = 0; o < plen && o < 64; ++o) {
        size_t plain_len = 0;
        if (plain_c_string(cipher + o, std::min<size_t>(avail - o, 512),
                           plain_len, false) &&
            plain_len >= 8)
            return false;
    }
    // Periodic plaintext is the signature of a key repeated over zeros or
    // over itself, not of a payload: "cannot picannot pi..." has period
    // equal to the key length.  Real prose is not periodic at any period
    // up to the key length (near_periodic: >50% self-match at any period
    // <= 32, measured 0.74-0.80 for structured-data false claims,
    // <=0.18 for prose).
    if (near_periodic(plain.data(), plen)) return false;
    if (!at_section_start && cipher[-1] != 0 &&
        prev_byte_blocks_boundary(uint8_t(cipher[-1] ^ key[klen - 1])))
        return false;
    text_out.assign(reinterpret_cast<const char*>(plain.data()), plen);
    score_out = score;
    return true;
}

bool short_string_evidence(const uint8_t* p, size_t avail, bool at_section_start,
                           StringEvidence& out) {
    // Longest literal first: a longer word is the same word with more evidence.
    // Lengths are bytes, so a short Arabic word ("نعم", 6 bytes) fits the
    // same 3..7 window an ASCII word does; the word test itself is by
    // codepoint.
    auto word_under_key = [](const uint8_t* q, size_t n, uint8_t key,
                             size_t& letters, size_t& chars) {
        letters = 0;
        chars = 0;
        for (size_t i = 0; i < n;) {
            uint32_t cp = 0;
            const size_t len = decode_utf8(q + i, n - i, key, cp);
            if (!len || !is_word_cp(cp)) return false;
            if (is_unicode_letter(cp)) ++letters;
            i += len;
            ++chars;
        }
        return chars > 0;
    };
    for (size_t n = kMaxShortLen; n >= kMinShortLen; --n) {
        if (n + 1 > avail) continue;
        // A C string literal ends in NUL, which under a single-byte XOR is
        // stored as the key itself: the terminator pins the key exactly.
        const uint8_t key = p[n];
        size_t letters = 0, chars = 0;
        if (!word_under_key(p, n, key, letters, chars) || letters < 2)
            continue;
        // Cipher bytes that are already a plain word followed by printable
        // text need no key: "main next" is not "MAIN" under 0x20 with a
        // space for a terminator.  A real short XOR literal whose cipher
        // and terminator both happen to be printable is indistinguishable
        // from plain text, and the plain reading wins.
        if (key != 0 && key >= 0x20 && key <= 0x7e) {
            size_t pl = 0, pc = 0;
            if (word_under_key(p, n, 0, pl, pc)) continue;
        }
        uint32_t first = 0;
        decode_utf8(p, n, key, first);
        if (is_unicode_digit(first)) continue;  // "123" is a number, not a word
        // Word boundary in front: the byte before the literal must not be a
        // word character, or the "word" is a cut-out of longer text.  There is
        // no matching test behind it: the terminator already fixes the length,
        // and the next literal in a string table starts immediately after it.
        if (!at_section_start && p[-1] != 0 && p[-1] != key &&
            prev_byte_blocks_boundary(uint8_t(p[-1] ^ key)))
            continue;
        // Coincidence guard, for a key that is actually claimed: how many other
        // keys make these n bytes a word?  Over three or four bytes several do
        // by arithmetic alone (gcd, fbe, eaf ...), so the guard can only reject
        // the wildly ambiguous, not the merely ambiguous.  Plain data claims no
        // key at all, so nothing is ambiguous about it.
        if (key != 0) {
            int rivals = 0;
            for (int k = 0; k < 256 && rivals <= 6; ++k) {
                if (uint8_t(k) == key) continue;
                size_t rl = 0, rc = 0;
                if (word_under_key(p, n, uint8_t(k), rl, rc)) ++rivals;
            }
            if (rivals > (n <= 4 ? 6 : 2)) continue;
        }
        out.key = key;
        out.len = n;
        out.score = int(letters * 100 / chars);
        out.terminated = true;
        out.text.clear();
        for (size_t i = 0; i < n; ++i) out.text.push_back(char(p[i] ^ key));
        return true;
    }
    return false;
}

double shannon_entropy(const uint8_t* p, size_t n) {
    if (!n) return 0.0;
    size_t hist[256] = {0};
    for (size_t i = 0; i < n; ++i) ++hist[p[i]];
    double h = 0.0;
    for (size_t i = 0; i < 256; ++i) {
        if (!hist[i]) continue;
        const double pr = double(hist[i]) / double(n);
        h -= pr * std::log2(pr);
    }
    return h;
}

bool high_entropy_block(const uint8_t* p, size_t n) {
    if (n < 8) return false;
    size_t hist[256] = {0};
    size_t longest = 1, cur = 1;
    for (size_t i = 0; i < n; ++i) {
        ++hist[p[i]];
        if (i && p[i] == p[i - 1]) {
            if (++cur > longest) longest = cur;
        } else {
            cur = 1;
        }
    }
    size_t distinct = 0, top = 0;
    for (size_t i = 0; i < 256; ++i) {
        if (hist[i]) ++distinct;
        if (hist[i] > top) top = hist[i];
    }
    // Random bytes: nearly every value appears, none dominates, no repeats.
    // The count is capped by the alphabet (256 values), or a long random block
    // could never reach 80% of its own length.
    const size_t expected = std::min<size_t>(n, 256);
    if (distinct * 100 < expected * 80) return false;
    if (top * 100 > n * 25) return false;
    if (longest >= 3) return false;
    return shannon_entropy(p, n) >= 3.0;
}

bool aes_key_evidence(const Binary& bin, const uint8_t* p, size_t klen) {
    if (klen != 16 && klen != 24 && klen != 32) return false;
    // A program's key field lives in program data (SHT_PROGBITS, or NOBITS
    // which has no file bytes to point at), never in loader metadata.  The
    // .gnu.hash bloom filter and chain are uniformly random-looking 32/64-bit
    // words, so byte statistics accept windows of them as keys (measured:
    // one false candidate at 0xfec in the obfuscated arm64 Cython module,
    // spanning the .gnu.hash tail); the same holds for .hash, symbol/string
    // tables, relocations, .dynamic, notes (a build-id is 20 random bytes)
    // and the version tables.  When the candidate's file range is covered
    // only by such metadata sections it is not a key field, whatever its
    // bytes look like.  No section cover (stripped headers, the unit test's
    // bare buffers) falls through to the statistics below, and non-ELF
    // formats are untouched (PE sections carry no ELF type), so true-key
    // acceptance is unchanged.
    if (bin.format == BinFormat::ELF && bin.image_data() && p >= bin.image_data() &&
        p + klen <= bin.image_data() + bin.image_size()) {
        const uint64_t off = uint64_t(p - bin.image_data());
        bool covered = false, in_program_data = false;
        for (const Section& s : bin.sections) {
            if (!s.alloc || !s.size || s.type == 8) continue;  // NOBITS: no bytes
            if (off < s.offset || off + klen > s.offset + s.size) continue;
            covered = true;
            if (s.type == 1) in_program_data = true;  // SHT_PROGBITS
        }
        if (covered && !in_program_data) return false;
    }
    // A key is drawn uniformly from 0..255, so every threshold below is a
    // binomial tail bound for uniform bytes, chosen so that a true key is
    // rejected well under 1% of the time in total (measured: ~99% acceptance
    // over 20000 random keys per size, tests/cython/aes_key_evidence_test.cpp).
    // The previous screen rejected 31% of AES-128 keys (42% of AES-192, 55% of
    // AES-256): its "45% printable" rule fires on 21% of random 16-byte keys
    // (printable bytes are 95/256 of the alphabet, so 8 of 16 is ordinary) and
    // its "run of 4 printable" rule on another 16%.  Those rules were aimed at
    // text, but text is not 45% printable -- it is ~100% printable, so the
    // calibrated bound below still rejects it while keeping real keys.
    // What this screen cannot do is separate a key from other random bytes:
    // they have the same distribution.  That separation is the job of
    // aes_key_plaintext_evidence() and of the caller's boundedness test.
    size_t printable = 0, printable_run = 0, longest_printable = 0;
    size_t control = 0, high = 0, zeros = 0;
    size_t hist[256] = {0};
    size_t longest = 1, cur = 1;
    for (size_t i = 0; i < klen; ++i) {
        const uint8_t c = p[i];
        ++hist[c];
        if (c < 0x20) ++control;
        if (c >= 0x80) ++high;
        if (c == 0) ++zeros;
        if (c >= 0x20 && c < 0x7f) {
            ++printable;
            if (++printable_run > longest_printable) longest_printable = printable_run;
        } else {
            printable_run = 0;
        }
        if (i && c == p[i - 1]) {
            if (++cur > longest) longest = cur;
        } else {
            cur = 1;
        }
    }
    // Unwind records, length fields and index tables live in the low range:
    // the .eh_frame false positives this rule is aimed at had 9-10 of 16 bytes
    // below 0x20.  A random key averages 2; more than half is ~2e-5 likely.
    if (control * 2 > klen) return false;
    if (high * 8 < klen) return false;  // fewer than an eighth above 0x80
    // Text, and windows that are mostly text, are not keys.  >=75% printable
    // happens for ~0.1% of random 16-byte keys; a run of half the key
    // printable for ~0.3%.
    if (printable * 4 >= klen * 3) return false;
    if (longest_printable * 2 >= klen) return false;
    // Pointer tables and padded structs carry NULs; a random key essentially
    // never carries three.
    if (zeros >= 3) return false;
    // Distribution shape: eight 32-value bins, chi-square against uniform.
    // Structured records (unwind entries, type-spec tables) concentrate in a
    // few bins -- the Cython .rodata records that flooded this screen score
    // 33 -- while a random key exceeds 18 only ~1% of the time (simulated
    // over 60000 keys per size; the unit test re-measures acceptance).
    {
        size_t bins[8] = {0};
        for (size_t i = 0; i < klen; ++i) ++bins[p[i] >> 5];
        const double expected = double(klen) / 8.0;
        double chi2 = 0.0;
        for (size_t b : bins) {
            const double d = double(b) - expected;
            chi2 += d * d / expected;
        }
        if (chi2 > 18.0) return false;
    }

    size_t distinct = 0, max_freq = 0;
    for (size_t i = 0; i < 256; ++i) {
        if (hist[i]) ++distinct;
        if (hist[i] > max_freq) max_freq = hist[i];
    }
    // One value three times in a 16-byte key is a ~1.5% tail for uniform
    // bytes, but it is the norm for the structured windows that pass the
    // rest of this screen (measured false candidates on the Cython
    // vmcase/aescase binaries: 255x3, and jump-table windows with 14x3).
    if (max_freq >= (klen == 16 ? 3u : (klen == 24 ? 4u : 5u))) return false;
    // A key draws 16/24/32 values from 256 with birthday-paradox repetition
    // (a 32-byte key averages 28.3 distinct values, not 32); a table of small
    // integers, a pointer array or bytecode repeats far more heavily than
    // losing five values to collisions.
    if (distinct + 5 < klen) return false;
    if (longest >= 3) return false;
    const double h = shannon_entropy(p, klen);
    const double min_h = klen == 16 ? 3.0 : (klen == 24 ? 3.4 : 3.8);
    if (h < min_h) return false;

    // A pointer table looks random until every word is resolved to an address.
    bool all_pointers = true, all_small = true;
    for (size_t off = 0; off + 8 <= klen; off += 8) {
        uint64_t v = 0;
        for (int b = 7; b >= 0; --b) v = (v << 8) | p[off + size_t(b)];
        if (!bin.readable(v, 1)) all_pointers = false;
        if (v > 0xffff) all_small = false;
    }
    if (all_pointers || all_small) return false;
    return true;
}

namespace {

// AES (FIPS-197) decryption, tables generated from the GF(2^8) definition so
// there is no transcribed S-box to get wrong.  Only decryption is needed:
// verification asks what a candidate key *opens*, never seals anything.
uint8_t gf_mul(uint8_t a, uint8_t b) {
    uint8_t r = 0;
    while (b) {
        if (b & 1) r ^= a;
        a = uint8_t((a << 1) ^ ((a & 0x80) ? 0x1b : 0));
        b >>= 1;
    }
    return r;
}

struct AesTables {
    uint8_t sbox[256];
    uint8_t inv_sbox[256];
    uint8_t mul[4][256];  // InvMixColumns coefficients 9, 11, 13, 14
    AesTables() {
        for (int i = 0; i < 256; ++i) {
            uint8_t inv = 0;
            if (i) {
                // a^254 = a^-1 in GF(2^8).
                uint8_t base = uint8_t(i), acc = 1;
                int e = 254;
                while (e) {
                    if (e & 1) acc = gf_mul(acc, base);
                    base = gf_mul(base, base);
                    e >>= 1;
                }
                inv = acc;
            }
            uint8_t s = inv;
            for (int k = 1; k <= 4; ++k) s ^= uint8_t((inv << k) | (inv >> (8 - k)));
            sbox[i] = uint8_t(s ^ 0x63);
            inv_sbox[sbox[i]] = uint8_t(i);
        }
        const uint8_t coeff[4] = {9, 11, 13, 14};
        for (int k = 0; k < 4; ++k)
            for (int i = 0; i < 256; ++i) mul[k][i] = gf_mul(uint8_t(i), coeff[k]);
    }
};

const AesTables& aes_tables() {
    static const AesTables t;
    return t;
}

}  // namespace

namespace {

// Expanded key, computed once per candidate: verification decrypts thousands
// of blocks under one key and must not re-expand it per block.
struct AesExpanded {
    uint8_t w[240];
    size_t nr = 0;
};

AesExpanded aes_expand(const uint8_t* key, size_t klen) {
    const AesTables& t = aes_tables();
    const size_t nk = klen / 4;        // 4, 6 or 8 words
    AesExpanded ex;
    ex.nr = nk + 6;                    // rounds
    uint8_t* w = ex.w;
    const size_t nr = ex.nr;
    std::memcpy(w, key, klen);
    uint8_t rcon = 1;
    for (size_t i = nk; i < 4 * (nr + 1); ++i) {
        uint8_t tmp[4] = {w[4 * (i - 1)], w[4 * (i - 1) + 1], w[4 * (i - 1) + 2],
                          w[4 * (i - 1) + 3]};
        if (i % nk == 0) {
            const uint8_t rot[4] = {uint8_t(t.sbox[tmp[1]] ^ rcon), t.sbox[tmp[2]],
                                    t.sbox[tmp[3]], t.sbox[tmp[0]]};
            std::memcpy(tmp, rot, 4);
            rcon = gf_mul(rcon, 2);
        } else if (nk > 6 && i % nk == 4) {
            for (int j = 0; j < 4; ++j) tmp[j] = t.sbox[tmp[j]];
        }
        for (int j = 0; j < 4; ++j) w[4 * i + j] = uint8_t(w[4 * (i - nk) + j] ^ tmp[j]);
    }
    return ex;
}

void aes_decrypt_expanded(const AesExpanded& ex, const uint8_t in[16], uint8_t out[16]) {
    const AesTables& t = aes_tables();
    const uint8_t* w = ex.w;
    const size_t nr = ex.nr;
    uint8_t s[16];
    for (int i = 0; i < 16; ++i) s[i] = uint8_t(in[i] ^ w[16 * nr + i]);
    for (size_t round = nr; round-- > 0;) {
        // InvShiftRows + InvSubBytes.
        uint8_t u[16];
        for (int r = 0; r < 4; ++r)
            for (int c = 0; c < 4; ++c)
                u[4 * c + r] = t.inv_sbox[s[4 * ((c + 4 - r) % 4) + r]];
        for (int i = 0; i < 16; ++i) s[i] = uint8_t(u[i] ^ w[16 * round + i]);
        if (round == 0) break;
        // InvMixColumns.
        for (int c = 0; c < 4; ++c) {
            uint8_t* col = s + 4 * c;
            const uint8_t a[4] = {col[0], col[1], col[2], col[3]};
            col[0] = uint8_t(t.mul[3][a[0]] ^ t.mul[1][a[1]] ^ t.mul[2][a[2]] ^
                             t.mul[0][a[3]]);
            col[1] = uint8_t(t.mul[0][a[0]] ^ t.mul[3][a[1]] ^ t.mul[1][a[2]] ^
                             t.mul[2][a[3]]);
            col[2] = uint8_t(t.mul[2][a[0]] ^ t.mul[0][a[1]] ^ t.mul[3][a[2]] ^
                             t.mul[1][a[3]]);
            col[3] = uint8_t(t.mul[1][a[0]] ^ t.mul[2][a[1]] ^ t.mul[0][a[2]] ^
                             t.mul[3][a[3]]);
        }
    }
    std::memcpy(out, s, 16);
}

}  // namespace

void aes_decrypt_block(const uint8_t* key, size_t klen, const uint8_t in[16],
                       uint8_t out[16]) {
    aes_decrypt_expanded(aes_expand(key, klen), in, out);
}

namespace {

// Structure of one decrypted block: how much of it reads as text.
struct BlockShape {
    size_t text = 0;
    size_t letters = 0;
    size_t pkcs7 = 0;  // valid padding length, 0 = none
};

BlockShape block_shape(const uint8_t pt[16]) {
    BlockShape sh;
    // Text is counted in bytes (the >=14/16 threshold is a byte count),
    // letters in codepoints.  A block boundary may split a multi-byte
    // character: leading continuation bytes and a trailing incomplete
    // sequence count as text when their available bytes are a valid
    // sequence fragment, so an Arabic payload is not rejected for the
    // accident of where its characters fall.  Interior bytes must still
    // decode as whole valid characters -- random data does not.
    size_t i = 0;
    while (i < 16 && (pt[i] & 0xc0) == 0x80 && i < 3) { ++sh.text; ++i; }
    if (i == 3 && (pt[i] & 0xc0) == 0x80) i = 0;  // 4+ continuations: not text
    for (; i < 16;) {
        uint32_t cp = 0;
        const size_t len = decode_utf8(pt + i, 16 - i, 0, cp);
        if (len) {
            if (cp >= 0x80 || is_text_char(uint8_t(cp))) sh.text += len;
            if (is_unicode_letter(cp)) ++sh.letters;
            i += len;
            continue;
        }
        // Trailing incomplete sequence fragment?
        const uint8_t c0 = pt[i];
        size_t want = 0;
        if (c0 >= 0xc2 && c0 <= 0xdf) want = 2;
        else if (c0 >= 0xe0 && c0 <= 0xef) want = 3;
        else if (c0 >= 0xf0 && c0 <= 0xf4) want = 4;
        bool frag = want && i + want > 16;
        for (size_t j = i + 1; frag && j < 16; ++j)
            frag = (pt[j] & 0xc0) == 0x80;
        if (frag) sh.text += 16 - i;
        break;
    }
    const uint8_t pad = pt[15];
    if (pad >= 1 && pad <= 16) {
        bool ok = true;
        for (int j = 16 - pad; j < 16; ++j) ok = ok && pt[j] == pad;
        if (ok) sh.pkcs7 = pad;
    }
    return sh;
}

// Length of the whole-character prefix of a 16-byte block (a character
// split by the block boundary is excluded), for prose tests that need
// complete UTF-8.
size_t block_whole_prefix(const uint8_t pt[16]) {
    size_t i = 0;
    while (i < 16) {
        uint32_t cp = 0;
        const size_t len = decode_utf8(pt + i, 16 - i, 0, cp);
        if (!len) break;
        i += len;
    }
    return i;
}

std::string block_text(const uint8_t pt[16], size_t n) {
    size_t len = n;
    while (len && (pt[len - 1] == 0)) --len;
    return std::string(reinterpret_cast<const char*>(pt), len);
}

}  // namespace

std::vector<std::string> aes_key_plaintexts(const Binary& bin, const uint8_t* key,
                                            size_t klen, size_t window) {
    std::vector<std::string> results;
    if (klen != 16 && klen != 24 && klen != 32) return results;
    const uint8_t* img = bin.image_data();
    const size_t size = bin.image_size();
    if (!img || key < img || key + klen > img + size) return results;
    const size_t koff = size_t(key - img);
    // Key and ciphertext are normally the same field's neighbours (one
    // referenced object, one .rodata cluster).  +-16 KiB covers that without
    // turning verification into a whole-image scan per candidate.
    const size_t lo = koff > window ? koff - window : 0;
    const size_t hi = std::min(size, koff + klen + window);
    if (hi < lo + 16) return results;

    const AesExpanded expanded = aes_expand(key, klen);
    // Decrypt the block at image offset `o`; mode 0 = ECB, mode 1 = CBC
    // chained from the preceding image block.
    auto decrypt_at = [&](size_t o, int mode, uint8_t pt[16]) {
        uint8_t dec[16];
        aes_decrypt_expanded(expanded, img + o, dec);
        for (int i = 0; i < 16; ++i)
            pt[i] = uint8_t(dec[i] ^ (mode ? img[o - 16 + i] : 0));
    };
    auto structured = [](const BlockShape& sh) {
        return sh.text >= 14 && sh.letters >= 4;
    };
    // A PKCS#7 tail: padding behind a text prefix (possibly empty, for a
    // payload that is an exact number of blocks plus a padding block).
    auto pkcs7_tail = [](const uint8_t pt[16], const BlockShape& sh) {
        if (!sh.pkcs7) return false;
        const size_t n = 16 - sh.pkcs7;
        for (size_t i = 0; i < n;) {
            uint32_t cp = 0;
            const size_t len = decode_utf8(pt + i, n - i, 0, cp);
            if (!len) return false;
            if (cp < 0x80 && !is_text_char(uint8_t(cp))) return false;
            i += len;
        }
        return true;
    };

    struct Payload {
        size_t begin, end;  // ciphertext range in the image
        std::string text;
    };
    std::vector<Payload> payloads;

    std::vector<size_t> cand;
    for (size_t residue : {koff % 16, size_t(0)}) {
        size_t first = lo + ((residue + 16 - lo % 16) % 16);
        for (size_t o = first; o + 16 <= hi; o += 16) {
            if (o + 16 <= koff || o >= koff + klen) cand.push_back(o);
        }
    }
    std::sort(cand.begin(), cand.end());
    cand.erase(std::unique(cand.begin(), cand.end()), cand.end());

    for (size_t o : cand) {
        for (int mode = 0; mode < 2; ++mode) {
            if (mode == 1 && o < 16) continue;
            uint8_t pt[16];
            decrypt_at(o, mode, pt);
            const BlockShape sh = block_shape(pt);
            const bool head_structured = structured(sh);
            const bool head_pkcs7 = sh.pkcs7 && 16 - sh.pkcs7 >= 8 &&
                                    pkcs7_tail(pt, sh);
            const bool head_full = sh.text == 16 &&
                prose_score(pt, block_whole_prefix(pt), false) > 0;
            if (!head_structured && !head_pkcs7 && !head_full) continue;

            // Extend forward while blocks stay structured; a PKCS#7 tail
            // ends the payload.  Proof needs two structured blocks, or one
            // perfect block (full prose, or padded text): a wrong key
            // produces a >=14/16-text block with probability ~5e-5, two in
            // a row ~2e-9 per position, and a full prose block ~1e-7.
            std::string text;
            size_t end = o;
            int blocks = 0;
            bool padded = false;
            for (size_t b = o; b + 16 <= hi && text.size() < 4096; b += 16) {
                uint8_t pb[16];
                decrypt_at(b, mode, pb);
                const BlockShape sb = block_shape(pb);
                if (structured(sb) && !pkcs7_tail(pb, sb)) {
                    text += block_text(pb, 16);
                    end = b + 16;
                    ++blocks;
                    continue;
                }
                if (pkcs7_tail(pb, sb) && (blocks >= 1 || 16 - sb.pkcs7 >= 8)) {
                    text += block_text(pb, 16 - sb.pkcs7);
                    end = b + 16;
                    ++blocks;
                    padded = true;
                }
                break;
            }
            const bool proven = blocks >= 2 || head_pkcs7 || head_full;
            if (!proven || text.empty()) continue;
            (void)padded;

            // Extend backwards: the scan reaches a payload's second block
            // as readily as its first, and reporting from there truncates
            // the text (measured: "oad recovered" for a 29-byte payload).
            size_t begin = o;
            while (begin >= lo + 16) {
                const size_t b = begin - 16;
                if (b + 16 > koff && b < koff + klen) break;  // the key itself
                uint8_t pb[16];
                if (mode == 1 && b < 16) break;
                decrypt_at(b, mode, pb);
                const BlockShape sb = block_shape(pb);
                if (!structured(sb) || pkcs7_tail(pb, sb)) break;
                text = block_text(pb, 16) + text;
                begin = b;
            }
            // CBC head with a stored IV: the first block chains from an
            // IV array, not from the preceding image bytes, so backward
            // extension above stops one block short.  Search IV windows
            // near the key and the ciphertext for one that opens the head
            // block to full text.  A wrong IV does that with probability
            // ~(86/256)^16 ~ 3e-8; over ~32k windows that is ~1e-3, and
            // the letters/space requirements below cut it further.  The
            // payload behind the head is already proven, so this only
            // completes a verified text, never creates one.
            if (mode == 1 && begin >= 16) {
                const size_t b = begin - 16;
                if (!(b + 16 > koff && b < koff + klen)) {
                    uint8_t dec[16];
                    aes_decrypt_expanded(expanded, img + b, dec);
                    const size_t iv_lo = koff > window ? koff - window : 0;
                    const size_t iv_hi = std::min(size, std::max(koff + klen, end) + window);
                    bool done = false;
                    for (size_t iv = iv_lo; iv + 16 <= iv_hi && !done; ++iv) {
                        if (iv + 16 > b && iv < end) continue;  // inside the ct
                        uint8_t head[16];
                        for (int i = 0; i < 16; ++i)
                            head[i] = uint8_t(dec[i] ^ img[iv + i]);
                        const BlockShape hs = block_shape(head);
                        size_t spaces = 0;
                        for (int i = 0; i < 16; ++i)
                            if (head[i] == ' ') ++spaces;
                        if (hs.text != 16 || hs.letters < 6 || spaces < 1)
                            continue;
                        if (prose_score(head, block_whole_prefix(head),
                                        false) == 0)
                            continue;
                        text = block_text(head, 16) + text;
                        begin = b;
                        done = true;
                    }
                }
            }
            payloads.push_back(Payload{begin, end, text});
        }
    }

    // Longest first; drop payloads overlapping a kept payload's ciphertext
    // range or contained in its text (the same payload reached from a
    // later block, or under the other mode's chaining).
    std::sort(payloads.begin(), payloads.end(), [](const Payload& a, const Payload& b) {
        if (a.text.size() != b.text.size()) return a.text.size() > b.text.size();
        return a.begin < b.begin;
    });
    std::vector<Payload> kept;
    for (auto& p : payloads) {
        bool dup = false;
        for (const auto& q : kept) {
            if (p.begin < q.end && q.begin < p.end) dup = true;
            if (q.text.find(p.text) != std::string::npos) dup = true;
        }
        if (!dup) kept.push_back(std::move(p));
        if (kept.size() >= 16) break;
    }
    for (auto& p : kept) results.push_back(std::move(p.text));
    return results;
}

bool aes_key_plaintext_evidence(const Binary& bin, const uint8_t* key, size_t klen,
                                std::string* plaintext_out, size_t window) {
    const std::vector<std::string> all = aes_key_plaintexts(bin, key, klen, window);
    if (all.empty()) return false;
    if (plaintext_out) *plaintext_out = all.front();
    return true;
}

}  // namespace binoryx
