// BINORYX — semantic helpers for lifted instructions without a C operator.
// SPDX-License-Identifier: MIT
//
// The x86-64 lifter carries a 128-bit vector register as two 64-bit halves and
// lifts each SIMD instruction to one helper call per half (or, when an
// instruction moves data across the 64-bit boundary, to two calls that each
// receive both halves). Every helper below therefore implements one instruction
// on a single 64-bit half, lane by lane: the lane structure of the instruction
// is written out explicitly instead of being derived from a mask constant, which
// is what keeps it checkable by eye.

#include "binoryx/codegen/intrinsic_helpers.hpp"

#include <cstdio>
#include <map>
#include <sstream>
#include <string>

namespace binoryx {
namespace {

constexpr const char* kPrefix = "binoryx_";

struct HelperDef {
    const char* name;
    const char* text;
};

// A 2 x 32-bit lane operation over one 64-bit half.
#define BINORYX_LANE32(name, expr)                                    \
    "static uint64_t " name "(uint64_t a, uint64_t b)\n"          \
    "{\n"                                                         \
    "    uint64_t r = 0;\n"                                       \
    "    for (unsigned i = 0; i < 2u; ++i) {\n"                   \
    "        const unsigned sh = 32u * i;\n"                      \
    "        const uint32_t x = (uint32_t)(a >> sh);\n"           \
    "        const uint32_t y = (uint32_t)(b >> sh);\n"           \
    "        r |= (uint64_t)(" expr ") << sh;\n"                  \
    "    }\n"                                                     \
    "    return r;\n"                                             \
    "}\n"

// An 8 x 8-bit lane operation over one 64-bit half.
#define BINORYX_LANE8(name, expr)                                     \
    "static uint64_t " name "(uint64_t a, uint64_t b)\n"          \
    "{\n"                                                         \
    "    uint64_t r = 0;\n"                                       \
    "    for (unsigned i = 0; i < 8u; ++i) {\n"                   \
    "        const unsigned sh = 8u * i;\n"                       \
    "        const uint8_t x = (uint8_t)(a >> sh);\n"             \
    "        const uint8_t y = (uint8_t)(b >> sh);\n"             \
    "        r |= (uint64_t)(" expr ") << sh;\n"                  \
    "    }\n"                                                     \
    "    return r;\n"                                             \
    "}\n"

// An 8 x 8-bit lane equality: every bit of a lane is set when the lanes match.
#define BINORYX_CMP8(name)                                                        \
    "static uint64_t " name "(uint64_t a, uint64_t b)\n"                      \
    "{\n"                                                                     \
    "    uint64_t r = 0;\n"                                                   \
    "    for (unsigned i = 0; i < 8u; ++i) {\n"                               \
    "        const unsigned sh = 8u * i;\n"                                   \
    "        if ((uint8_t)(a >> sh) == (uint8_t)(b >> sh)) r |= 0xffull << sh;\n" \
    "    }\n"                                                                 \
    "    return r;\n"                                                         \
    "}\n"

// Interleave `count` lanes of `unit` bytes starting at lane `off` of the two
// 64-bit operands: result lane 2i comes from a, lane 2i+1 from b. The unpack
// instructions consume one quadword of each operand and produce all 16 result
// bytes from it, so the caller passes the relevant quadword and the lane group
// it wants.
#define BINORYX_UNPACK(name, count, unit)                                           \
    "static uint64_t " name "(uint64_t a, uint64_t b, uint64_t off)\n"         \
    "{\n"                                                                       \
    "    uint64_t r = 0;\n"                                                     \
    "    for (unsigned i = 0; i < " #count "u; ++i) {\n"                        \
    "        const unsigned sh = " #unit "u * (i + (unsigned)off);\n"           \
    "        r |= (uint64_t)(uint" #unit "_t)(a >> sh) << (" #unit "u * (2u * i));\n" \
    "        r |= (uint64_t)(uint" #unit "_t)(b >> sh) << (" #unit "u * (2u * i + 1u));\n" \
    "    }\n"                                                                   \
    "    return r;\n"                                                           \
    "}\n"

const HelperDef kHelpers[] = {
    {"binoryx_paddd", BINORYX_LANE32("binoryx_paddd", "x + y")},
    {"binoryx_psubd", BINORYX_LANE32("binoryx_psubd", "x - y")},
    {"binoryx_paddb", BINORYX_LANE8("binoryx_paddb", "(uint8_t)(x + y)")},
    {"binoryx_psubb", BINORYX_LANE8("binoryx_psubb", "(uint8_t)(x - y)")},
    {"binoryx_pminub", BINORYX_LANE8("binoryx_pminub", "(uint8_t)(x < y ? x : y)")},
    {"binoryx_pmaxub", BINORYX_LANE8("binoryx_pmaxub", "(uint8_t)(x > y ? x : y)")},
    {"binoryx_pcmpeqb", BINORYX_CMP8("binoryx_pcmpeqb")},
    // pmullw: 8 x 16-bit products, keeping the low 16 bits of each.
    {"binoryx_pmullw",
     "static uint64_t binoryx_pmullw(uint64_t a, uint64_t b)\n"
     "{\n"
     "    uint64_t r = 0;\n"
     "    for (unsigned i = 0; i < 4u; ++i) {\n"
     "        const unsigned sh = 16u * i;\n"
     "        const uint32_t x = (uint16_t)(a >> sh);\n"
     "        const uint32_t y = (uint16_t)(b >> sh);\n"
     "        r |= (uint64_t)(uint16_t)(x * y) << sh;\n"
     "    }\n"
     "    return r;\n"
     "}\n"},
    // pcmpeqd: 4 x 32-bit lane equality.
    {"binoryx_pcmpeqd",
     "static uint64_t binoryx_pcmpeqd(uint64_t a, uint64_t b)\n"
     "{\n"
     "    uint64_t r = 0;\n"
     "    for (unsigned i = 0; i < 2u; ++i) {\n"
     "        const unsigned sh = 32u * i;\n"
     "        if ((uint32_t)(a >> sh) == (uint32_t)(b >> sh)) r |= 0xffffffffull << sh;\n"
     "    }\n"
     "    return r;\n"
     "}\n"},
    {"binoryx_punpckbw", BINORYX_UNPACK("binoryx_punpckbw", 4, 8)},
    // ---- AArch64 NEON: one call per 64-bit half of the register ----------
    // Lane arithmetic on a 64-bit half, with the element size passed in so one
    // helper covers every arrangement (16b/8b/8h/4h/4s/2s). Wraparound within a
    // lane is what the machine does, hence the mask after the add.
    {"binoryx_vadd",
     "static uint64_t binoryx_vadd(uint64_t a, uint64_t b, uint64_t esize)\n"
     "{\n"
     "    const uint64_t m = (esize >= 8u) ? ~0ull : ((1ull << (8u * esize)) - 1ull);\n"
     "    uint64_t r = 0;\n"
     "    for (unsigned sh = 0; sh < 64u; sh += 8u * (unsigned)esize) {\n"
     "        const uint64_t x = (a >> sh) & m;\n"
     "        const uint64_t y = (b >> sh) & m;\n"
     "        r |= ((x + y) & m) << sh;\n"
     "    }\n"
     "    return r;\n"
     "}\n"},
    {"binoryx_vsub",
     "static uint64_t binoryx_vsub(uint64_t a, uint64_t b, uint64_t esize)\n"
     "{\n"
     "    const uint64_t m = (esize >= 8u) ? ~0ull : ((1ull << (8u * esize)) - 1ull);\n"
     "    uint64_t r = 0;\n"
     "    for (unsigned sh = 0; sh < 64u; sh += 8u * (unsigned)esize) {\n"
     "        const uint64_t x = (a >> sh) & m;\n"
     "        const uint64_t y = (b >> sh) & m;\n"
     "        r |= ((x - y) & m) << sh;\n"
     "    }\n"
     "    return r;\n"
     "}\n"},
    // Broadcast the low `esize` bytes of x across all 64 bits (DUP).
    {"binoryx_bcast",
     "static uint64_t binoryx_bcast(uint64_t x, uint64_t esize)\n"
     "{\n"
     "    const uint64_t m = (esize >= 8u) ? ~0ull : ((1ull << (8u * esize)) - 1ull);\n"
     "    const uint64_t lane = x & m;\n"
     "    uint64_t r = 0;\n"
     "    for (unsigned sh = 0; sh < 64u; sh += 8u * (unsigned)esize) r |= lane << sh;\n"
     "    return r;\n"
     "}\n"},
    // REV / REV32 / REV16: byte reversal over the whole 64/32-bit value or
    // within each 16-bit lane.
    {"binoryx_bswap64",
     "static uint64_t binoryx_bswap64(uint64_t x)\n"
     "{\n"
     "    uint64_t r = 0;\n"
     "    for (unsigned i = 0; i < 8u; ++i)\n"
     "        r |= ((x >> (8u * i)) & 0xffull) << (56u - 8u * i);\n"
     "    return r;\n"
     "}\n"},
    {"binoryx_bswap32",
     "static uint64_t binoryx_bswap32(uint64_t x)\n"
     "{\n"
     "    uint64_t r = 0;\n"
     "    for (unsigned i = 0; i < 2u; ++i) {\n"
     "        const unsigned sh = 32u * i;\n"
     "        const uint32_t v = (uint32_t)(x >> sh);\n"
     "        const uint32_t s = ((v & 0xffu) << 24) | ((v & 0xff00u) << 8) |\n"
     "                           ((v >> 8) & 0xff00u) | (v >> 24);\n"
     "        r |= (uint64_t)s << sh;\n"
     "    }\n"
     "    return r;\n"
     "}\n"},
    {"binoryx_bswap16",
     "static uint64_t binoryx_bswap16(uint64_t x)\n"
     "{\n"
     "    uint64_t r = 0;\n"
     "    for (unsigned i = 0; i < 4u; ++i) {\n"
     "        const unsigned sh = 16u * i;\n"
     "        const uint32_t v = (uint32_t)((x >> sh) & 0xffffu);\n"
     "        r |= (uint64_t)(((v & 0xffu) << 8) | (v >> 8)) << sh;\n"
     "    }\n"
     "    return r;\n"
     "}\n"},
    // UMULH / SMULH: the high 64 bits of a 64 x 64 product, computed from the
    // 32-bit halves because C has no 128-bit type here.
    {"binoryx_mulhi_u",
     "static uint64_t binoryx_mulhi_u(uint64_t a, uint64_t b)\n"
     "{\n"
     "    const uint64_t al = (uint32_t)a, ah = a >> 32;\n"
     "    const uint64_t bl = (uint32_t)b, bh = b >> 32;\n"
     "    const uint64_t ll = al * bl;\n"
     "    const uint64_t lh = al * bh;\n"
     "    const uint64_t hl = ah * bl;\n"
     "    const uint64_t hh = ah * bh;\n"
     "    const uint64_t mid = (ll >> 32) + (uint32_t)lh + (uint32_t)hl;\n"
     "    return hh + (lh >> 32) + (hl >> 32) + (mid >> 32);\n"
     "}\n"},
    {"binoryx_mulhi_s",
     "static uint64_t binoryx_mulhi_s(uint64_t a, uint64_t b)\n"
     "{\n"
     "    const uint64_t al = (uint32_t)a, ah = a >> 32;\n"
     "    const uint64_t bl = (uint32_t)b, bh = b >> 32;\n"
     "    const uint64_t ll = al * bl;\n"
     "    const uint64_t lh = al * bh;\n"
     "    const uint64_t hl = ah * bl;\n"
     "    const uint64_t hh = ah * bh;\n"
     "    const uint64_t mid = (ll >> 32) + (uint32_t)lh + (uint32_t)hl;\n"
     "    uint64_t r = hh + (lh >> 32) + (hl >> 32) + (mid >> 32);\n"
     "    if ((int64_t)a < 0) r -= b;\n"
     "    if ((int64_t)b < 0) r -= a;\n"
     "    return r;\n"
     "}\n"},
    // CLZ: leading zero bits inside `bytes` bytes. A 32-bit CLZ counts within
    // 32 bits, so the width is an argument rather than being inferred from the
    // value: CLZ w0 of 0x00000001 is 31, CLZ x0 of the same value is 63.
    {"binoryx_clz",
     "static uint64_t binoryx_clz(uint64_t x, uint64_t bytes)\n"
     "{\n"
     "    const unsigned bits = 8u * (unsigned)bytes;\n"
     "    unsigned n = 0;\n"
     "    for (unsigned i = 0; i < bits; ++i) {\n"
     "        if ((x >> (bits - 1u - i)) & 1ull) break;\n"
     "        ++n;\n"
     "    }\n"
     "    return n;\n"
     "}\n"},
    // CLS: leading bits that match the sign bit, not counting the sign bit
    // itself. CLS(0) = CLS(-1) = width - 1.
    {"binoryx_cls",
     "static uint64_t binoryx_cls(uint64_t x, uint64_t bytes)\n"
     "{\n"
     "    const unsigned bits = 8u * (unsigned)bytes;\n"
     "    const uint64_t m = (bytes >= 8u) ? ~0ull : ((1ull << bits) - 1ull);\n"
     "    const uint64_t v = x & m;\n"
     "    const uint64_t s = (v >> (bits - 1u)) & 1ull;\n"
     "    unsigned n = 0;\n"
     "    for (unsigned i = 1; i < bits; ++i) {\n"
     "        if (((v >> (bits - 1u - i)) & 1ull) != s) break;\n"
     "        ++n;\n"
     "    }\n"
     "    return n;\n"
     "}\n"},
    // RBIT: reverse the bit order of the whole register.
    {"binoryx_rbit",
     "static uint64_t binoryx_rbit(uint64_t x, uint64_t bytes)\n"
     "{\n"
     "    const unsigned bits = 8u * (unsigned)bytes;\n"
     "    uint64_t r = 0;\n"
     "    for (unsigned i = 0; i < bits; ++i)\n"
     "        r |= ((x >> i) & 1ull) << (bits - 1u - i);\n"
     "    return r;\n"
     "}\n"},
    // TBL: byte-table lookup. The table is up to four 128-bit registers (64
    // bytes) and every byte of the index vector selects one; an index past the
    // end of the table yields zero. Both halves of every table register and the
    // index half are passed in, because a byte lane can come from anywhere in
    // the table.
    {"binoryx_vtbl",
     "static uint64_t binoryx_vtbl(uint64_t t0lo, uint64_t t0hi, uint64_t t1lo, uint64_t t1hi,\n"
     "                        uint64_t t2lo, uint64_t t2hi, uint64_t t3lo, uint64_t t3hi,\n"
     "                        uint64_t idx, uint64_t nregs)\n"
     "{\n"
     "    const uint64_t t[8] = {t0lo, t0hi, t1lo, t1hi, t2lo, t2hi, t3lo, t3hi};\n"
     "    const unsigned limit = 16u * (unsigned)nregs;\n"
     "    uint64_t r = 0;\n"
     "    for (unsigned i = 0; i < 8u; ++i) {\n"
     "        const unsigned k = (unsigned)((idx >> (8u * i)) & 0xffull);\n"
     "        if (k >= limit) continue;\n"
     "        const uint64_t w = t[k / 8u];\n"
     "        r |= ((w >> (8u * (k % 8u))) & 0xffull) << (8u * i);\n"
     "    }\n"
     "    return r;\n"
     "}\n"},
    // ROR: rotate right by n within `bytes` bytes.
    {"binoryx_ror",
     "static uint64_t binoryx_ror(uint64_t x, uint64_t n, uint64_t bytes)\n"
     "{\n"
     "    const unsigned bits = 8u * (unsigned)bytes;\n"
     "    const uint64_t m = (bytes >= 8u) ? ~0ull : ((1ull << bits) - 1ull);\n"
     "    const unsigned k = (unsigned)(n & (bits - 1u));\n"
     "    if (k == 0u) return x & m;\n"
     "    return ((x >> k) | (x << (bits - k))) & m;\n"
     "}\n"},
    {"binoryx_punpckwd", BINORYX_UNPACK("binoryx_punpckwd", 2, 16)},
    // packuswb: one 64-bit half of the result holds the eight 16-bit words of a
    // whole 128-bit operand saturated to unsigned bytes, so both halves of that
    // operand are passed in. The lifter calls this once per operand: the first
    // call fills the destination's low half, the second its high half.
    {"binoryx_packuswb",
     "static uint64_t binoryx_packuswb(uint64_t lo, uint64_t hi)\n"
     "{\n"
     "    uint64_t r = 0;\n"
     "    for (unsigned i = 0; i < 8u; ++i) {\n"
     "        const uint64_t w = (i < 4u) ? (lo >> (16u * i)) : (hi >> (16u * (i - 4u)));\n"
     "        const int32_t v = (int16_t)w;\n"
     "        const uint32_t c = (v < 0) ? 0u : ((v > 255) ? 255u : (uint32_t)v);\n"
     "        r |= (uint64_t)(uint8_t)c << (8u * i);\n"
     "    }\n"
     "    return r;\n"
     "}\n"},
    // pshufd moves 32-bit lanes across the whole 128-bit register, so both
    // halves of the source are passed to each of the two result halves.
    {"binoryx_pshufd_lo",
     "static uint64_t binoryx_pshufd_lo(uint64_t lo, uint64_t hi, uint64_t imm)\n"
     "{\n"
     "    uint64_t r = 0;\n"
     "    for (unsigned j = 0; j < 2u; ++j) {\n"
     "        const unsigned k = (unsigned)((imm >> (2u * j)) & 3u);\n"
     "        const uint64_t w = (k < 2u) ? (lo >> (32u * k)) : (hi >> (32u * (k - 2u)));\n"
     "        r |= (uint64_t)(uint32_t)w << (32u * j);\n"
     "    }\n"
     "    return r;\n"
     "}\n"},
    {"binoryx_pshufd_hi",
     "static uint64_t binoryx_pshufd_hi(uint64_t lo, uint64_t hi, uint64_t imm)\n"
     "{\n"
     "    uint64_t r = 0;\n"
     "    for (unsigned j = 2u; j < 4u; ++j) {\n"
     "        const unsigned k = (unsigned)((imm >> (2u * j)) & 3u);\n"
     "        const uint64_t w = (k < 2u) ? (lo >> (32u * k)) : (hi >> (32u * (k - 2u)));\n"
     "        r |= (uint64_t)(uint32_t)w << (32u * (j - 2u));\n"
     "    }\n"
     "    return r;\n"
     "}\n"},
    // Integer shifts on 32-bit lanes. Each 64-bit half holds two lanes, so the
    // helper works per half and the lanes never cross.
    {"binoryx_psrld",
     "static uint64_t binoryx_psrld(uint64_t v, uint64_t n)\n"
     "{\n"
     "    const unsigned s = (unsigned)(n & 31u);\n"
     "    uint64_t r = 0;\n"
     "    for (unsigned i = 0; i < 2u; ++i) {\n"
     "        const uint32_t lane = (uint32_t)(v >> (32u * i));\n"
     "        r |= (uint64_t)(uint32_t)(lane >> s) << (32u * i);\n"
     "    }\n"
     "    return r;\n"
     "}\n"},
    {"binoryx_pslld",
     "static uint64_t binoryx_pslld(uint64_t v, uint64_t n)\n"
     "{\n"
     "    const unsigned s = (unsigned)(n & 31u);\n"
     "    uint64_t r = 0;\n"
     "    for (unsigned i = 0; i < 2u; ++i) {\n"
     "        const uint32_t lane = (uint32_t)(v >> (32u * i));\n"
     "        r |= (uint64_t)(uint32_t)(lane << s) << (32u * i);\n"
     "    }\n"
     "    return r;\n"
     "}\n"},
    {"binoryx_psrad",
     "static uint64_t binoryx_psrad(uint64_t v, uint64_t n)\n"
     "{\n"
     "    const unsigned s = (unsigned)(n & 31u);\n"
     "    uint64_t r = 0;\n"
     "    for (unsigned i = 0; i < 2u; ++i) {\n"
     "        const int32_t lane = (int32_t)(uint32_t)(v >> (32u * i));\n"
     "        r |= (uint64_t)(uint32_t)(lane >> s) << (32u * i);\n"
     "    }\n"
     "    return r;\n"
     "}\n"},
    // 16-bit lane shuffles inside one half; the other half is copied through.
    {"binoryx_pshuflw",
     "static uint64_t binoryx_pshuflw(uint64_t v, uint64_t imm)\n"
     "{\n"
     "    uint64_t r = 0;\n"
     "    for (unsigned j = 0; j < 4u; ++j) {\n"
     "        const unsigned k = (unsigned)((imm >> (2u * j)) & 3u);\n"
     "        r |= (v & (0xffffull << (16u * k))) >> (16u * k) << (16u * j);\n"
     "    }\n"
     "    return r;\n"
     "}\n"},
    {"binoryx_pshufhw",
     "static uint64_t binoryx_pshufhw(uint64_t v, uint64_t imm)\n"
     "{\n"
     "    uint64_t r = 0;\n"
     "    for (unsigned j = 0; j < 4u; ++j) {\n"
     "        const unsigned k = (unsigned)((imm >> (2u * j)) & 3u);\n"
     "        r |= (v & (0xffffull << (16u * k))) >> (16u * k) << (16u * j);\n"
     "    }\n"
     "    return r;\n"
     "}\n"},
};

// ---------------------------------------------------------------------------
// AArch64 NEON lane helpers, specialised per lane width
// ---------------------------------------------------------------------------
// The lane width of a NEON instruction is part of the instruction, not of the
// call: `add v0.4s` is always four 32-bit lanes. Passing the width as a runtime
// argument forces every helper to loop over its lanes, which is both slower and
// hides the masks from the compiler. These helpers carry the width in their
// name (`binoryx_vadd_4`), so every mask below is a literal and the lane loop is
// unrolled: the emitted code stays a handful of instructions per lane even when
// it is rebuilt without optimisation, which matters because a decompiler's
// output is routinely compiled at -O0 to compare it against the original.
//
// Everything here is generated from one template per operation, so the review
// surface is the template, not the 4 lane widths x 12 operations.
std::string lane_helper_text(const std::string& kind, unsigned esize) {
    const unsigned bits = 8u * esize;                 // lane width in bits
    const unsigned lanes = 8u / esize;                // lanes in one 64-bit half
    char buf[128];
    std::ostringstream o;
    auto mask = [&](unsigned b) {
        if (b >= 64u) { snprintf(buf, sizeof(buf), "0xffffffffffffffffull"); return std::string(buf); }
        snprintf(buf, sizeof(buf), "0x%llxull", (unsigned long long)((1ull << b) - 1ull));
        return std::string(buf);
    };
    auto shl = [&](unsigned sh) {
        snprintf(buf, sizeof(buf), "%u", sh);
        return std::string(buf);
    };
    const std::string m = mask(bits);
    const std::string top = mask(bits - 1u);          // per-lane top bits, cleared
    const std::string name = "binoryx_" + kind + "_" + std::to_string(esize);

    auto head = [&](const char* params) {
        o << "BINORYX_LANE_HELPER uint64_t " << name << "(" << params << ")\n{\n";
    };
    auto lane = [&](const char* src, unsigned i) {
        // ((src >> sh) & m)
        return "(((" + std::string(src) + " >> " + shl(bits * i) + ") & " + m + "))";
    };

    if (kind == "vadd" || kind == "vsub") {
        // Lane-wise add/sub with no carry between lanes: operate on the lanes
        // with their top bit removed, then put the top bits back from the
        // exclusive-or of the operands, which is where the carry would differ.
        head("uint64_t a, uint64_t b");
        // H is the per-lane top-bit pattern and L its complement: the lanes are
        // added with their top bit held out, so no carry can cross a boundary.
        std::string H;
        if (bits >= 64u) {
            H = "0x0ull";
        } else {
            unsigned long long hv = 0;
            for (unsigned i = 0; i < lanes; ++i) hv |= (1ull << (bits - 1u)) << (bits * i);
            snprintf(buf, sizeof(buf), "0x%llxull", hv);
            H = std::string(buf);
        }
        const std::string L = (bits >= 64u) ? std::string("0xffffffffffffffffull")
                                            : ("(~" + H + ")");
        if (kind == "vadd")
            o << "    return ((a & " << L << ") + (b & " << L << ")) ^ ((a ^ b) & " << H << ");\n";
        else
            o << "    return ((a | " << H << ") - (b & " << L << ")) ^ ((a ^ ~b) & " << H << ");\n";
        o << "}\n";
        return o.str();
    }
    if (kind == "vmul") {
        head("uint64_t a, uint64_t b");
        if (bits >= 64u) {
            o << "    return a * b;\n";
        } else {
            o << "    uint64_t r = 0;\n";
            for (unsigned i = 0; i < lanes; ++i)
                o << "    r |= ((" << lane("a", i) << " * " << lane("b", i) << ") & " << m
                  << ") << " << shl(bits * i) << ";\n";
            o << "    return r;\n";
        }
        o << "}\n";
        return o.str();
    }
    if (kind == "vceqz" || kind == "vcmpeq" || kind == "vcmhs" || kind == "vcmhi" ||
        kind == "vcmge" || kind == "vcmgt") {
        const bool unary = (kind == "vceqz");
        const bool sign = (kind == "vcmge" || kind == "vcmgt");
        head(unary ? "uint64_t a" : "uint64_t a, uint64_t b");
        o << "    uint64_t r = 0;\n";
        const std::string half = (bits >= 64u) ? std::string("0x8000000000000000ull")
                                               : ("(1ull << " + shl(bits - 1u) + ")");
        for (unsigned i = 0; i < lanes; ++i) {
            std::string x = lane("a", i);
            std::string y = unary ? std::string("0") : lane("b", i);
            if (sign) {
                // Bias by the sign bit: that turns the signed order into the
                // unsigned one, so one comparison covers every lane width.
                x = "(" + x + " ^ " + half + ")";
                y = "(" + y + " ^ " + half + ")";
            }
            const char* cmp = (kind == "vceqz" || kind == "vcmpeq") ? "=="
                              : (kind == "vcmhs") ? ">="
                              : (kind == "vcmhi")  ? ">"
                              : (kind == "vcmge")  ? ">="
                                                   : ">";
            o << "    if (" << x << " " << cmp << " " << y << ") r |= " << m << " << "
              << shl(bits * i) << ";\n";
        }
        o << "    return r;\n}\n";
        return o.str();
    }
    if (kind == "vneg") {
        // Per-lane negation: 0 - lane, wrapped inside the lane width.
        head("uint64_t a");
        o << "    uint64_t r = 0;\n";
        for (unsigned i = 0; i < lanes; ++i)
            o << "    r |= ((0ull - " << lane("a", i) << ") & " << m << ") << "
              << shl(bits * i) << ";\n";
        o << "    return r;\n}\n";
        return o.str();
    }
    if (kind == "vrev64") {
        // REV64: reverse the order of the elements *within* each 64-bit half,
        // which is why it is a half-local operation.
        head("uint64_t a");
        o << "    uint64_t r = 0;\n";
        for (unsigned i = 0; i < lanes; ++i)
            o << "    r |= " << lane("a", lanes - 1u - i) << " << " << shl(bits * i) << ";\n";
        o << "    return r;\n}\n";
        return o.str();
    }
    if (kind == "vcnt") {
        // CNT: population count of every byte lane.
        if (bits != 8u) return std::string();
        head("uint64_t a");
        o << "    uint64_t r = 0;\n";
        for (unsigned i = 0; i < lanes; ++i) {
            o << "    {\n        uint64_t v = " << lane("a", i) << ";\n"
                 "        unsigned c = 0;\n"
                 "        while (v) { c += (unsigned)(v & 1ull); v >>= 1; }\n"
                 "        r |= (uint64_t)c << "
              << shl(bits * i) << ";\n    }\n";
        }
        o << "    return r;\n}\n";
        return o.str();
    }
    if (kind == "vushl") {
        // USHL: shift every lane left by the amount in the matching lane of the
        // second operand. A shift count at or beyond the lane width produces
        // zero, which is what the instruction does (it does not wrap the count).
        head("uint64_t a, uint64_t b");
        o << "    uint64_t r = 0;\n";
        for (unsigned i = 0; i < lanes; ++i) {
            o << "    {\n        const unsigned sh = (unsigned)" << lane("b", i) << ";\n"
                 "        if (sh < " << bits << "u) r |= ((" << lane("a", i) << " << sh) & " << m
              << ") << " << shl(bits * i) << ";\n    }\n";
        }
        o << "    return r;\n}\n";
        return o.str();
    }
    if (kind == "vsxtn_lane") {  // never generated; keeps the kind list honest
        return std::string();
    }
    if (kind == "vuaddw" || kind == "vumull_lo" || kind == "vumull_hi" ||
        kind == "vsmull_lo" || kind == "vsmull_hi") {
        // Widening add (UADDW) and widening multiply (UMULL): the result lane is
        // twice as wide as the source lanes, so one 64-bit half holds fewer of
        // them and the second half of the result comes from the next group of
        // source lanes. `_lo`/`_hi` pick that group.
        const unsigned dbits = 2u * bits;
        const unsigned per = 64u / dbits;
        const std::string dm = mask(dbits);
        const bool hi_half = (kind == "vumull_hi" || kind == "vsmull_hi");
        const bool sgn = (kind.compare(0, 3, "vsm") == 0);
        const unsigned base = hi_half ? per : 0u;
        head("uint64_t a, uint64_t b");
        o << "    uint64_t r = 0;\n";
        const std::string halfb = (bits >= 64u) ? std::string("0x8000000000000000ull")
                                                : ("(1ull << " + shl(bits - 1u) + ")");
        for (unsigned i = 0; i < per; ++i) {
            std::string x = lane("a", base + i), y = lane("b", base + i);
            if (sgn) {
                // Sign-extend a lane by flipping its top bit, subtracting, and
                // letting the mask keep the wide two's-complement result.
                x = "(((" + x + " ^ " + halfb + ") - " + halfb + "))";
                y = "(((" + y + " ^ " + halfb + ") - " + halfb + "))";
            }
            o << "    r |= ((" << x << (kind == "vuaddw" ? " + " : " * ") << y << ") & " << dm
              << ") << " << shl(dbits * i) << ";\n";
        }
        o << "    return r;\n}\n";
        return o.str();
    }
    // An element of the 128-bit register named by its two halves.
    auto elem = [&](const char* lo, const char* hi, unsigned i) {
        return (i < lanes) ? lane(lo, i) : lane(hi, i - lanes);
    };
    if (kind == "vsshr_i") {
        // Arithmetic shift right of every lane: sign-extend the lane to 64 bits,
        // shift it, and keep the low lane-width bits of the result.
        const std::string halfb = (bits >= 64u) ? std::string("0x8000000000000000ull")
                                                : ("(1ull << " + shl(bits - 1u) + ")");
        head("uint64_t a, uint64_t shift");
        o << "    uint64_t r = 0;\n";
        for (unsigned i = 0; i < lanes; ++i)
            o << "    r |= ((((" << lane("a", i) << " ^ " << halfb << ") - " << halfb
              << ") >> shift) & " << m << ") << " << shl(bits * i) << ";\n";
        o << "    return r;\n}\n";
        return o.str();
    }
    if (kind == "vshl_i" || kind == "vshr_i") {
        // Shift every lane by an immediate amount. The count is a runtime
        // argument so one helper serves every encoding of the instruction.
        head("uint64_t a, uint64_t shift");
        o << "    uint64_t r = 0;\n";
        for (unsigned i = 0; i < lanes; ++i)
            o << "    r |= ((" << lane("a", i) << (kind == "vshl_i" ? " << " : " >> ")
              << "shift) & " << m << ") << " << shl(bits * i) << ";\n";
        o << "    return r;\n}\n";
        return o.str();
    }
    if (kind == "vusra" || kind == "vsra") {
        // Shift right and accumulate into the destination (USRA/SSRA).
        head("uint64_t a, uint64_t shift, uint64_t c");
        o << "    uint64_t r = 0;\n";
        for (unsigned i = 0; i < lanes; ++i)
            o << "    r |= ((c + (" << lane("a", i) << " >> shift)) & " << m << ") << "
              << shl(bits * i) << ";\n";
        o << "    return r;\n}\n";
        return o.str();
    }
    if (kind == "vmla" || kind == "vmls") {
        // Multiply-accumulate into the destination: c is the destination half,
        // which is why this helper takes three halves instead of two.
        head("uint64_t a, uint64_t b, uint64_t c");
        o << "    uint64_t r = 0;\n";
        for (unsigned i = 0; i < lanes; ++i)
            o << "    r |= ((c " << (kind == "vmla" ? "+ " : "- ") << lane("a", i) << " * "
              << lane("b", i) << ") & " << m << ") << " << shl(bits * i) << ";\n";
        o << "    return r;\n}\n";
        return o.str();
    }
    if (kind == "vxtn" || kind == "vshrn") {
        // Narrow: the source lanes are twice as wide as the result's, so both
        // halves of the source are read and the whole 64-bit result is one half.
        const unsigned dbits = bits / 2u;
        const std::string dm = mask(dbits);
        if (kind == "vxtn") head("uint64_t a_lo, uint64_t a_hi");
        else head("uint64_t a_lo, uint64_t a_hi, uint64_t shift");
        o << "    uint64_t r = 0;\n";
        for (unsigned i = 0; i < lanes; ++i) {
            o << "    r |= ((" << elem("a_lo", "a_hi", i)
              << (kind == "vxtn" ? "" : " >> shift") << ") & " << dm << ") << "
              << shl(dbits * i) << ";\n";
        }
        o << "    return r;\n}\n";
        return o.str();
    }
    if (kind.compare(0, 4, "vzip") == 0 || kind.compare(0, 4, "vtrn") == 0 ||
        kind.compare(0, 4, "vuzp") == 0) {
        // The interleave family. ZIP1/ZIP2 pair up the lower/upper half of both
        // sources, TRN1/TRN2 pair up their even/odd elements, UZP1/UZP2 take the
        // even/odd elements of both sources in turn. Every one of them builds a
        // full 128-bit result out of elements of two sources, so each helper
        // produces one half: `_lo` the first `lanes` result elements, `_hi` the
        // rest. For each result element j the table below says which source
        // (a or b) and which element of it to take.
        const bool upper = (kind.compare(kind.size() - 2, 2, "hi") == 0);
        const bool zip = kind.compare(0, 4, "vzip") == 0;
        const bool trn = kind.compare(0, 4, "vtrn") == 0;
        const bool odd = (kind[3] == '2');   // zip2, trn2, uzp2 all read the odd/late half
        head("uint64_t a_lo, uint64_t a_hi, uint64_t b_lo, uint64_t b_hi");
        o << "    uint64_t r = 0;\n";
        for (unsigned i = 0; i < lanes; ++i) {
            const unsigned j = (upper ? lanes : 0u) + i;   // result element
            bool from_a;
            unsigned src;
            if (zip) {                 // pairs: a[0],b[0],a[1],b[1] ...
                from_a = (j % 2u == 0);
                src = (odd ? lanes : 0u) + j / 2u;
            } else if (trn) {          // pairs of even (trn1) or odd (trn2) elements
                from_a = (j % 2u == 0);
                src = 2u * (j / 2u) + (odd ? 1u : 0u);
            } else {                   // uzp: all of a's elements, then all of b's
                from_a = (j < lanes);
                src = 2u * (j % lanes) + (odd ? 1u : 0u);
            }
            o << "    r |= " << elem(from_a ? "a_lo" : "b_lo", from_a ? "a_hi" : "b_hi", src)
              << " << " << shl(bits * i) << ";\n";
        }
        o << "    return r;\n}\n";
        return o.str();
    }
    if (kind == "vaddv") {
        // Horizontal add of every lane of the 128-bit register into lane 0.
        head("uint64_t lo, uint64_t hi");
        o << "    return (";
        bool first = true;
        for (unsigned i = 0; i < lanes; ++i) {
            o << (first ? "" : " + ") << lane("lo", i);
            first = false;
        }
        for (unsigned i = 0; i < lanes; ++i) o << " + " << lane("hi", i);
        o << ") & " << m << ";\n}\n";
        return o.str();
    }
    if (kind == "vshll_lo" || kind == "vshll_hi") {
        // Widen each lane of the low half and shift it left; the result is
        // 128 bits, so one helper produces each output half.
        head("uint64_t a, uint64_t shift, uint64_t sgn");
        const unsigned dbits = 2u * bits;
        const unsigned per = 64u / dbits;             // output lanes per half
        const std::string dm = mask(dbits);
        const std::string halfb = (bits >= 64u) ? std::string("0x8000000000000000ull")
                                                : ("(1ull << " + shl(bits - 1u) + ")");
        const unsigned base = (kind == "vshll_hi") ? per : 0u;
        o << "    uint64_t x, r = 0;\n";
        for (unsigned i = 0; i < per; ++i) {
            o << "    x = " << lane("a", base + i) << ";\n";
            o << "    if (sgn) x = (x ^ " << halfb << ") - " << halfb << ";\n";
            o << "    r |= ((x << shift) & " << dm << ") << " << shl(dbits * i) << ";\n";
        }
        o << "    return r;\n}\n";
        return o.str();
    }
    return std::string();
}

const std::map<std::string, std::string>& lane_helpers() {
    static const std::map<std::string, std::string> kTable = [] {
        std::map<std::string, std::string> t;
        static const char* kKinds[] = {"vadd",     "vsub",     "vmul",     "vceqz",
                                       "vcmpeq",   "vcmhs",    "vcmhi",    "vcmge",
                                       "vcmgt",    "vaddv",    "vshll_lo", "vshll_hi",
                                       "vneg",     "vrev64",   "vcnt",     "vushl",
                                       "vuaddw",   "vumull_lo", "vumull_hi",
                                       "vsmull_lo", "vsmull_hi",
                                       "vshl_i",   "vshr_i",   "vsshr_i",  "vusra",
                                       "vmla",     "vmls",
                                       "vxtn",     "vshrn",    "vzip1_lo", "vzip1_hi",
                                       "vzip2_lo", "vzip2_hi", "vtrn1_lo", "vtrn1_hi",
                                       "vtrn2_lo", "vtrn2_hi", "vuzp1_lo", "vuzp1_hi",
                                       "vuzp2_lo", "vuzp2_hi"};
        static const unsigned kSizes[] = {1, 2, 4, 8};
        for (const char* k : kKinds)
            for (unsigned s : kSizes) t["binoryx_" + std::string(k) + "_" + std::to_string(s)] =
                lane_helper_text(k, s);
        return t;
    }();
    return kTable;
}

// ---------------------------------------------------------------------------
// x86-64 scalar floating point (SSE, single and double precision)
// ---------------------------------------------------------------------------
// A *scalar* SSE instruction touches lane 0 and leaves the rest of the register
// alone. The IR carries an xmm register as two 64-bit cells, so a `float` lives
// in the low 32 bits of the low cell and a `double` in the whole of it; the high
// cell is untouched by every instruction in this family, which is exactly what
// the machine does. Each helper below therefore puns the 64-bit cell to
// float/double through a union: the arithmetic is written once, in C, instead of
// being expanded into shifts and masks at every use, and the emitted C needs no
// header, no library and no compiler builtin to compile.
//
// The `ss` helpers take the destination cell as their first argument because a
// single precision scalar instruction *preserves* bits 127:32 of the destination
// (only lane 0 is written). The merge is part of the instruction, so it is part
// of the helper: `binoryx_addss(a, b)` returns `a`'s upper 32 bits with `a+b` in lane
// 0. The `sd` helpers need no merge — the low cell is the whole double — so they
// ignore the destination they are handed, and keep the same two-argument shape
// so that the lifter has one calling convention for both precisions.
//
// Helper names are the instruction mnemonic (`binoryx_addss` is ADDSS,
// `binoryx_cmpltss` is CMPLTSS, `binoryx_cvttsd2si` is CVTTSD2SI). The one family that
// is *not* named after an instruction is `binoryx_fcmp<cond>_ss`: UCOMISS does not
// produce a value, it produces flags, and what the reconstructed C needs is the
// predicate those flags stand for (`setb` after UCOMISS is `a < b`), so the
// helper is named after the condition rather than the instruction.

// Per-precision spelling: the union that puns the cell, the C type, the member
// that names lane 0, and the bit mask of lane 0.
struct FpType {
    const char* suf;     // "ss" / "sd"
    const char* ctype;   // "float" / "double"
    const char* lane0;   // "f[0]" / "d"
    const char* pun;     // the union declaration for the operands
    const char* lane_mask;  // lane 0 bits
};

const FpType kFpTypes[] = {
    {"ss", "float", "f[0]", "union { uint64_t u; float f[2]; }", "0xffffffffull"},
    {"sd", "double", "d", "union { uint64_t u; double d; }", "0xffffffffffffffffull"},
};

// `r.f[1] = x.f[1];` — the merge that single precision needs and double does not.
std::string fp_keep_upper(const FpType& t) {
    if (std::string(t.suf) != "ss") return std::string();
    return "    r.f[1] = x.f[1];    /* bits 127:32 of the destination are preserved */\n";
}

// `binoryx_addss(a, b)`: one arithmetic instruction. `expr` uses x and y.
std::string fp_arith_text(const char* name, const FpType& t, const char* expr) {
    std::string s = std::string("static uint64_t ") + name + "(uint64_t a, uint64_t b)\n{\n";
    s += std::string("    ") + t.pun + " x, y, r;\n";
    s += "    x.u = a;\n    y.u = b;\n";
    s += std::string("    r.") + t.lane0 + " = " + expr + ";\n";
    s += fp_keep_upper(t);
    s += "    return r.u;\n}\n";
    return s;
}

// `binoryx_cmpeqss(a, b)`: a compare that produces an all-ones mask in lane 0
// (CMPSS/CMPPD, the legacy form that keeps the rest of the destination).
std::string fp_cmp_mask_text(const char* name, const FpType& t, const char* cond) {
    std::string s = std::string("static uint64_t ") + name + "(uint64_t a, uint64_t b)\n{\n";
    s += std::string("    ") + t.pun + " x, y;\n";
    s += "    x.u = a;\n    y.u = b;\n";
    s += std::string("    return (a & ~") + t.lane_mask + ") | (uint64_t)((" + cond +
         ") ? " + t.lane_mask + " : 0ull);\n";
    s += "}\n";
    return s;
}

// `binoryx_fcmpeq_ss(a, b)`: the predicate a conditional branch or SETcc asks for,
// computed from the operands rather than materialised from flags. `cond` is
// written with C operators on `x` and `y`, so the NaN behaviour is C's: an
// unordered comparison makes `<`, `<=`, `>`, `>=` and `==` false and `!=` true,
// which is what the source-level comparison meant.
std::string fp_flag_text(const char* name, const FpType& t, const char* cond) {
    std::string s = std::string("static uint64_t ") + name + "(uint64_t a, uint64_t b)\n{\n";
    s += std::string("    ") + t.pun + " x, y;\n";
    s += "    x.u = a;\n    y.u = b;\n";
    s += std::string("    return (uint64_t)(") + cond + ");\n}\n";
    return s;
}

// SQRTSD / SQRTSS. There is no libm in the reconstructed translation unit, so
// the square root is computed here: Newton-Raphson carried in `long double`,
// which on this target has 64 significand bits, eleven more than the double it
// rounds to. The iteration converges quadratically from a seed that is already
// within 25 %, so the final rounding reproduces the instruction's own correctly
// rounded result. The operand is first split into a mantissa in [1,4) and an
// even power of two (multiplying by a power of two is exact), which keeps every
// intermediate finite and makes subnormal inputs work like normal ones.
std::string fp_sqrt_text(const char* name, const FpType& t) {
    const bool single = std::string(t.suf) == "ss";
    const std::string nan = single ? "0x7fc00000ull" : "0x7ff8000000000000ull";
    std::string s = std::string("static uint64_t ") + name +
                    (single ? "(uint64_t a, uint64_t b)\n{\n" : "(uint64_t a)\n{\n");
    s += std::string("    ") + t.pun + " x" + (single ? ", y" : "") + ", r;\n";
    s += "    long double v, g, sc, m;\n";
    s += "    int i;\n";
    s += "    x.u = a;\n";
    if (single) s += "    y.u = b;\n";
    s += std::string("    v = (long double)") + (single ? "y.f[0]" : "x.d") + ";\n";
    s += "    if (!(v > 0.0L)) {\n";
    s += "        /* NaN, +0 and -0: the instruction's own answer. */\n";
    s += std::string("        if (v == 0.0L) { r.u = ") + (single ? "b" : "a") +
         "; return r.u; }\n";
    s += std::string("        r.u = ") + nan + ";    /* negative operand: NaN */\n";
    s += "        return r.u;\n    }\n";
    s += "    m = v; sc = 1.0L;\n";
    s += "    while (m >= 4.0L) { m *= 0.25L; sc *= 2.0L; }\n";
    s += "    while (m < 1.0L) { m *= 4.0L; sc *= 0.5L; }\n";
    s += "    g = 0.5L * (m + 1.0L);\n";
    s += "    for (i = 0; i < 8; ++i) g = 0.5L * (g + m / g);\n";
    s += std::string("    r.") + t.lane0 + " = (" + t.ctype + ")(g * sc);\n";
    s += fp_keep_upper(t);
    s += "    return r.u;\n}\n";
    return s;
}

// Truncating and round-to-nearest conversions from float/double to an integer.
// The machine answers the "integer indefinite" value for a NaN or an
// out-of-range operand instead of trapping; C would make that undefined, so the
// range is tested first and the same indefinite value is returned.
std::string fp_to_int_text(const char* name, const FpType& t, bool round) {
    std::string s = std::string("static uint64_t ") + name + "(uint64_t a)\n{\n";
    s += std::string("    ") + t.pun + " x;\n";
    s += "    double v, t0;\n";
    s += "    x.u = a;\n";
    s += std::string("    v = (double)x.") + t.lane0 + ";\n";
    s += "    if (!(v > -9.2e18 && v < 9.2e18)) return 0x8000000000000000ull;\n";
    if (round) {
        s += "    /* round to nearest, ties to even: the default MXCSR mode */\n";
        s += "    t0 = (double)(int64_t)v;\n";
        s += "    if (v - t0 > 0.5) t0 += 1.0;\n";
        s += "    else if (v - t0 == 0.5 && (((int64_t)t0) & 1)) t0 += 1.0;\n";
        s += "    else if (v - t0 < -0.5) t0 -= 1.0;\n";
        s += "    else if (v - t0 == -0.5 && (((int64_t)t0) & 1)) t0 -= 1.0;\n";
        s += "    return (uint64_t)(int64_t)t0;\n";
    } else {
        s += "    return (uint64_t)(int64_t)v;\n";
    }
    s += "}\n";
    return s;
}

// One entry per (operation, precision) pair. The condition expressions are
// written against `x`/`y` in the precision's own C type, so the same text serves
// both precisions.
const std::map<std::string, std::string>& fp_helpers() {
    static const std::map<std::string, std::string> kTable = [] {
        std::map<std::string, std::string> t;

        struct Arith { const char* mn; const char* expr; };
        static const Arith kArith[] = {
            {"add", "x.L0 + y.L0"}, {"sub", "x.L0 - y.L0"}, {"mul", "x.L0 * y.L0"},
            {"div", "x.L0 / y.L0"},
            // MINSS/MAXSS return the second operand when the comparison is false,
            // which is also the specified answer for a NaN in either operand and
            // for equal zeros.
            {"min", "(x.L0 < y.L0) ? x.L0 : y.L0"},
            {"max", "(x.L0 > y.L0) ? x.L0 : y.L0"},
        };
        // Compare predicates: the CMPSS/CMPPD imm8 encodings that have a
        // mnemonic alias. The unordered forms are C's NaN behaviour spelled out.
        struct Pred { const char* mn; const char* expr; };
        static const Pred kPreds[] = {
            {"eq", "x.L0 == y.L0"},     {"lt", "x.L0 < y.L0"},
            {"le", "x.L0 <= y.L0"},     {"unord", "x.L0 != x.L0 || y.L0 != y.L0"},
            {"neq", "!(x.L0 == y.L0)"}, {"nlt", "!(x.L0 < y.L0)"},
            {"nle", "!(x.L0 <= y.L0)"}, {"ord", "x.L0 == x.L0 && y.L0 == y.L0"},
            {"nge", "!(x.L0 >= y.L0)"}, {"ngt", "!(x.L0 > y.L0)"},
            {"ge", "x.L0 >= y.L0"},     {"gt", "x.L0 > y.L0"},
        };
        // The condition names a branch or SETcc asks for, which is a different
        // vocabulary from the instruction aliases above.
        static const Pred kFlagPreds[] = {
            {"eq", "x.L0 == y.L0"},     {"ne", "!(x.L0 == y.L0)"},
            {"lt", "x.L0 < y.L0"},      {"le", "x.L0 <= y.L0"},
            {"gt", "x.L0 > y.L0"},      {"ge", "x.L0 >= y.L0"},
            {"unord", "x.L0 != x.L0 || y.L0 != y.L0"},
            {"ord", "x.L0 == x.L0 && y.L0 == y.L0"},
        };

        auto expand = [](const char* tmpl, const FpType& p) {
            std::string s = tmpl;
            for (size_t at = s.find("L0"); at != std::string::npos; at = s.find("L0", at))
                s.replace(at, 2, p.lane0);
            return s;
        };

        for (const auto& p : kFpTypes) {
            const std::string suf = p.suf;
            for (const auto& a : kArith) {
                const std::string name = std::string("binoryx_") + a.mn + suf;
                t[name] = fp_arith_text(name.c_str(), p, expand(a.expr, p).c_str());
            }
            t["binoryx_sqrt" + suf] = fp_sqrt_text(("binoryx_sqrt" + suf).c_str(), p);
            for (const auto& c : kPreds) {
                // CMPSS/CMPPD: the mask-producing compare, named after the
                // instruction alias (`cmpltss`).
                const std::string cmp = std::string("binoryx_cmp") + c.mn + suf;
                t[cmp] = fp_cmp_mask_text(cmp.c_str(), p, expand(c.expr, p).c_str());
            }
            // The predicates a UCOMISS/UCOMISD flag test can ask for. These are
            // named after the condition, not the instruction: `setne` after
            // UCOMISS is `a != b`, and that is what the output needs.
            for (const auto& f : kFlagPreds) {
                const std::string flag = std::string("binoryx_fcmp") + f.mn + "_" + suf;
                t[flag] = fp_flag_text(flag.c_str(), p, expand(f.expr, p).c_str());
            }
            const std::string tr = std::string("binoryx_cvtt") + suf + "2si";
            const std::string rn = std::string("binoryx_cvt") + suf + "2si";
            t[tr] = fp_to_int_text(tr.c_str(), p, false);
            t[rn] = fp_to_int_text(rn.c_str(), p, true);
        }

        // Integer to float/double. The source is sign extended to 64 bits by the
        // lifter, so one helper covers both the 32-bit and the 64-bit form.
        t["binoryx_cvtsi2sd"] =
            "static uint64_t binoryx_cvtsi2sd(uint64_t a)\n"
            "{\n"
            "    union { uint64_t u; double d; } r;\n"
            "    r.d = (double)(int64_t)a;\n"
            "    return r.u;\n"
            "}\n";
        t["binoryx_cvtsi2ss"] =
            "static uint64_t binoryx_cvtsi2ss(uint64_t a, uint64_t b)\n"
            "{\n"
            "    union { uint64_t u; float f[2]; } x, r;\n"
            "    x.u = a;\n"
            "    r.f[0] = (float)(int64_t)b;\n"
            "    r.f[1] = x.f[1];    /* bits 127:32 of the destination are preserved */\n"
            "    return r.u;\n"
            "}\n";
        // Precision change. CVTSS2SD writes the whole low cell; CVTSD2SS keeps
        // bits 127:32 of its destination, hence the merge.
        t["binoryx_cvtss2sd"] =
            "static uint64_t binoryx_cvtss2sd(uint64_t a)\n"
            "{\n"
            "    union { uint64_t u; float f[2]; } x;\n"
            "    union { uint64_t u; double d; } r;\n"
            "    x.u = a;\n"
            "    r.d = (double)x.f[0];\n"
            "    return r.u;\n"
            "}\n";
        t["binoryx_cvtsd2ss"] =
            "static uint64_t binoryx_cvtsd2ss(uint64_t a, uint64_t b)\n"
            "{\n"
            "    union { uint64_t u; float f[2]; } x, r;\n"
            "    union { uint64_t u; double d; } y;\n"
            "    x.u = a;\n"
            "    y.u = b;\n"
            "    r.f[0] = (float)y.d;\n"
            "    r.f[1] = x.f[1];    /* bits 127:32 of the destination are preserved */\n"
            "    return r.u;\n"
            "}\n";
        // MOVSS register-to-register: lane 0 from the source, everything above it
        // from the destination. (MOVSS from memory zeroes the rest instead, and
        // the lifter writes that form directly.)
        t["binoryx_movss"] =
            "static uint64_t binoryx_movss(uint64_t a, uint64_t b)\n"
            "{\n"
            "    return (a & ~0xffffffffull) | (b & 0xffffffffull);\n"
            "}\n";
        return t;
    }();
    return kTable;
}

}  // namespace

bool is_intrinsic_helper(const std::string& name) {
    if (name.compare(0, std::char_traits<char>::length(kPrefix), kPrefix) != 0)
        return false;
    for (const auto& h : kHelpers)
        if (name == h.name) return true;
    return lane_helpers().count(name) != 0 || fp_helpers().count(name) != 0;
}

const char* intrinsic_helper_definition(const std::string& name) {
    for (const auto& h : kHelpers)
        if (name == h.name) return h.text;
    auto it = lane_helpers().find(name);
    if (it != lane_helpers().end()) return it->second.c_str();
    auto fp = fp_helpers().find(name);
    return fp == fp_helpers().end() ? nullptr : fp->second.c_str();
}

}  // namespace binoryx
