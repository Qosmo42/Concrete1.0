// BINORYX — DWARF reader.
// SPDX-License-Identifier: MIT
//
// Extracts, per function, the parameters and locals the producer recorded,
// with the frame-base offset that places them in the frame and their real C
// types; the function's return type; the compilation-unit globals with
// their addresses; and every struct/union/enum/typedef definition those
// types reach (see dwarf.hpp for the contract). Everything here is
// bounds-checked: a truncated or hostile debug section yields fewer facts, it
// never reads out of the image or crashes.
//
// Structure of the parse:
//   * walk .debug_info one compilation unit at a time (DWARF 2-5, 32/64-bit);
//   * parse that unit's abbreviation table from .debug_abbrev;
//   * walk the DIE tree, recording every DIE under its absolute offset in the
//     file so cross-DIE references (DW_AT_specification, DW_AT_abstract_origin)
//     can be followed;
//   * per DW_TAG_subprogram with a code address, collect the named
//     DW_TAG_formal_parameter / DW_TAG_variable descendants and their
//     DW_OP_fbreg location, and register the result under its entry address.
//
// A subprogram split into hot/cold parts (the -O2 default) often has no
// DW_AT_low_pc at all, only DW_AT_ranges into .debug_rnglists (DWARF 5) or
// .debug_ranges (DWARF <= 4); dropping it loses every parameter/local name
// the producer recorded for that function, so the first range's start is
// used as the entry when neither low_pc nor entry_pc is present.  Likewise
// an optimised variable's DW_AT_location is a location list
// (.debug_loclists / .debug_loc), not an inline expression; the lists are
// scanned for a DW_OP_fbreg entry.  The entry-kind tables follow
// pyelftools' elftools/dwarf/ranges.py and locationlists.py (public domain,
// eliben/pyelftools), reimplemented here against this reader's bounds checks.
//
// Set BINORYX_DWARF_TRACE=1 to print what the reader saw on stderr.

#include "binoryx/binary/dwarf.hpp"
#include "binoryx/core/core.hpp"

#include <algorithm>
#include <cctype>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <map>
#include <memory>
#include <set>
#include <string>
#include <vector>

namespace binoryx {
namespace {

// DWARF constants used here (kept local so the file has no external headers).
enum : int {
    TAG_array_type = 0x01,
    TAG_class_type = 0x02,
    TAG_enumeration_type = 0x04,
    TAG_formal_parameter = 0x05,
    TAG_lexical_block = 0x0b,
    TAG_pointer_type = 0x0f,
    TAG_compile_unit = 0x11,
    TAG_structure_type = 0x13,
    TAG_typedef = 0x16,
    TAG_union_type = 0x17,
    TAG_inlined_subroutine = 0x1d,
    TAG_base_type = 0x24,
    TAG_const_type = 0x26,
    TAG_subprogram = 0x2e,
    TAG_variable = 0x34,
    TAG_volatile_type = 0x35,
    TAG_restrict_type = 0x37,
    TAG_member = 0x0d,
    TAG_reference_type = 0x10,
    TAG_subroutine_type = 0x15,
    TAG_unspecified_parameters = 0x18,
    TAG_inheritance = 0x1c,
    TAG_ptr_to_member_type = 0x1f,
    TAG_subrange_type = 0x21,
    TAG_enumerator = 0x28,
    TAG_namespace = 0x39,
    TAG_rvalue_reference_type = 0x42,
    TAG_atomic_type = 0x47,

    AT_location = 0x02,
    AT_name = 0x03,
    AT_byte_size = 0x0b,
    AT_stmt_list = 0x10,
    AT_low_pc = 0x11,
    AT_high_pc = 0x12,
    AT_language = 0x13,
    AT_comp_dir = 0x1b,
    AT_producer = 0x25,
    AT_abstract_origin = 0x31,
    AT_declaration = 0x3c,
    AT_specification = 0x47,
    AT_type = 0x49,
    AT_entry_pc = 0x52,
    AT_ranges = 0x55,
    AT_str_offsets_base = 0x72,
    AT_addr_base = 0x73,
    AT_rnglists_base = 0x74,
    AT_loclists_base = 0x8c,
    AT_bit_size = 0x0d,
    AT_const_value = 0x1c,
    AT_upper_bound = 0x2f,
    AT_artificial = 0x34,
    AT_count = 0x37,
    AT_data_member_location = 0x38,
    AT_encoding = 0x3e,
    AT_external = 0x3f,
    AT_data_bit_offset = 0x6b,

    FORM_addr = 0x01,
    FORM_block2 = 0x03,
    FORM_block4 = 0x04,
    FORM_data2 = 0x05,
    FORM_data4 = 0x06,
    FORM_data8 = 0x07,
    FORM_string = 0x08,
    FORM_block = 0x09,
    FORM_block1 = 0x0a,
    FORM_data1 = 0x0b,
    FORM_flag = 0x0c,
    FORM_sdata = 0x0d,
    FORM_strp = 0x0e,
    FORM_udata = 0x0f,
    FORM_ref_addr = 0x10,
    FORM_ref1 = 0x11,
    FORM_ref2 = 0x12,
    FORM_ref4 = 0x13,
    FORM_ref8 = 0x14,
    FORM_ref_udata = 0x15,
    FORM_indirect = 0x16,
    FORM_sec_offset = 0x17,
    FORM_exprloc = 0x18,
    FORM_flag_present = 0x19,
    FORM_strx = 0x1a,
    FORM_addrx = 0x1b,
    FORM_ref_sup4 = 0x1c,
    FORM_strp_sup = 0x1d,
    FORM_data16 = 0x1e,
    FORM_line_strp = 0x1f,
    FORM_ref_sig8 = 0x20,
    FORM_implicit_const = 0x21,
    FORM_loclistx = 0x22,
    FORM_rnglistx = 0x23,
    FORM_ref_sup8 = 0x24,
    FORM_strx1 = 0x25,
    FORM_strx2 = 0x26,
    FORM_strx3 = 0x27,
    FORM_strx4 = 0x28,
    FORM_addrx1 = 0x29,
    FORM_addrx2 = 0x2a,
    FORM_addrx3 = 0x2b,
    FORM_addrx4 = 0x2c,

    DW_OP_addr = 0x03,
    DW_OP_plus_uconst = 0x23,
    DW_OP_fbreg = 0x91,
    DW_OP_addrx = 0xa1,
    DW_OP_GNU_addr_index = 0xfb,
};

static bool trace_on() {
    static const bool on = binoryx_env::get("BINORYX_DWARF_TRACE") != nullptr;
    return on;
}
#define TR(...)                          \
    do {                                 \
        if (trace_on()) {                \
            fputs("[dwarf] ", stderr);   \
            fprintf(stderr, __VA_ARGS__); \
            fputc('\n', stderr);         \
        }                                \
    } while (0)

struct Attr {
    int form = 0;   // DW_FORM_* the value arrived in (sec_offset vs *listx)
    uint64_t u = 0;
    int64_t s = 0;
    std::string str;
    std::vector<uint8_t> block;
    bool has_u = false, has_str = false, has_block = false;
    bool is_ref = false;      // u is an absolute offset into the image (.debug_info DIE)
    bool str_index = false;   // u indexes .debug_str_offsets
    bool addr_index = false;  // u indexes .debug_addr
};

struct Die {
    size_t off = 0;              // absolute offset in the file image
    int tag = 0;
    int depth = 0;
    uint64_t str_base = 0;       // .debug_str_offsets base in force for this DIE
    uint64_t addr_base = 0;      // .debug_addr base in force for this DIE
    uint64_t rng_base = 0;       // .debug_rnglists offset-table base
    uint64_t loc_base = 0;       // .debug_loclists offset-table base
    uint64_t cu_base = 0;        // CU low_pc: base for offset_pair entries
    uint8_t addr_size = 8;       // of the owning unit (resolve() runs later,
    uint8_t offset_size = 4;     // when the reader's current unit has moved on)
    int version = 0;
    std::map<int, Attr> attrs;
    std::vector<size_t> children;

    const Attr* at(int a) const {
        auto it = attrs.find(a);
        return it == attrs.end() ? nullptr : &it->second;
    }
};


// ---- zlib/DEFLATE decompression for compressed DWARF sections -----------
// Compressed debug sections are common (distro -g packages, Android):
// either SHF_COMPRESSED with an Elf_Chdr (ELFCOMPRESS_ZLIB) or the legacy
// GNU .zdebug_* form.  pyelftools decompresses these with Python's zlib
// and rejects ELFCOMPRESS_ZSTD; BINORYX cannot take a zlib dependency
// (Termux `pip install .` must stay dependency-free), so this is a small
// self-contained inflate.  It is strictly bounded: the output must be
// exactly the declared size, every read is checked, and any malformed
// stream yields failure, never a hang or an over-read.  ZSTD sections are
// reported by name as unsupported, exactly as in pyelftools.
struct Inflate {
    const uint8_t* in = nullptr;
    size_t in_len = 0, in_pos = 0;
    uint32_t bitbuf = 0;
    int bitcnt = 0;
    std::vector<uint8_t> out;
    size_t out_cap = 0;

    bool bits(int n, uint32_t& v) {
        while (bitcnt < n) {
            if (in_pos >= in_len) return false;
            bitbuf |= uint32_t(in[in_pos++]) << bitcnt;
            bitcnt += 8;
        }
        v = bitbuf & ((n == 32) ? 0xffffffffu : ((1u << n) - 1));
        bitbuf >>= n;
        bitcnt -= n;
        return true;
    }
    struct Huff {
        uint16_t count[16] = {};
        std::vector<uint16_t> syms;
        bool build(const uint8_t* lengths, size_t n) {
            for (size_t i = 0; i < n; ++i) {
                if (lengths[i] > 15) return false;
                count[lengths[i]]++;
            }
            if (count[0] == n) return false;  // no codes at all
            // Reject over-subscribed / incomplete codes (one-code tables
            // with a single 1-bit code are legal in DEFLATE).
            int left = 1;
            for (int len = 1; len < 16; ++len) {
                left <<= 1;
                left -= count[len];
                if (left < 0) return false;
            }
            uint16_t offs[16] = {};
            for (int len = 1; len < 15; ++len) offs[len + 1] = offs[len] + count[len];
            syms.assign(n, 0);
            size_t total = 0;
            for (size_t i = 0; i < n; ++i)
                if (lengths[i]) syms[offs[lengths[i]]++] = uint16_t(i), ++total;
            syms.resize(total);
            return true;
        }
        // Canonical decode, one bit at a time (bounded by 15 bits).
        int decode(Inflate& z) const {
            int code = 0, first = 0, index = 0;
            for (int len = 1; len < 16; ++len) {
                uint32_t bit = 0;
                if (!z.bits(1, bit)) return -1;
                code |= int(bit);
                const int cnt = count[len];
                if (code - first < cnt) return syms[size_t(index + (code - first))];
                index += cnt;
                first = (first + cnt) << 1;
                code <<= 1;
            }
            return -1;
        }
    };
    bool block(const Huff& lit, const Huff& dist) {
        static const uint16_t len_base[29] = {3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17,
                                              19, 23, 27, 31, 35, 43, 51, 59, 67, 83,
                                              99, 115, 131, 163, 195, 227, 258};
        static const uint8_t len_extra[29] = {0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2,
                                              2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0};
        static const uint16_t dist_base[30] = {1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49,
                                               65, 97, 129, 193, 257, 385, 513, 769,
                                               1025, 1537, 2049, 3073, 4097, 6145,
                                               8193, 12289, 16385, 24577};
        static const uint8_t dist_extra[30] = {0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6,
                                               6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12,
                                               12, 13, 13};
        for (;;) {
            const int sym = lit.decode(*this);
            if (sym < 0) return false;
            if (sym < 256) {
                if (out.size() >= out_cap) return false;
                out.push_back(uint8_t(sym));
            } else if (sym == 256) {
                return true;
            } else {
                if (sym > 285) return false;
                uint32_t extra = 0;
                if (len_extra[sym - 257] && !bits(len_extra[sym - 257], extra)) return false;
                const size_t length = len_base[sym - 257] + extra;
                const int dsym = dist.decode(*this);
                if (dsym < 0 || dsym > 29) return false;
                extra = 0;
                if (dist_extra[dsym] && !bits(dist_extra[dsym], extra)) return false;
                const size_t distance = dist_base[dsym] + extra;
                if (distance > out.size() || length > out_cap - out.size()) return false;
                for (size_t i = 0; i < length; ++i)
                    out.push_back(out[out.size() - distance]);
            }
        }
    }
    bool run() {
        for (;;) {
            uint32_t bfinal = 0, btype = 0;
            if (!bits(1, bfinal) || !bits(2, btype)) return false;
            if (btype == 0) {  // stored
                bitbuf = 0;
                bitcnt = 0;
                if (in_pos + 4 > in_len) return false;
                const uint32_t len = in[in_pos] | (uint32_t(in[in_pos + 1]) << 8);
                const uint32_t nlen = in[in_pos + 2] | (uint32_t(in[in_pos + 3]) << 8);
                in_pos += 4;
                if (len != (nlen ^ 0xffff) || in_pos + len > in_len ||
                    len > out_cap - out.size())
                    return false;
                out.insert(out.end(), in + in_pos, in + in_pos + len);
                in_pos += len;
            } else if (btype == 1 || btype == 2) {
                uint8_t lit_len[288], dist_len[32];
                if (btype == 1) {  // fixed Huffman
                    for (int i = 0; i < 288; ++i)
                        lit_len[i] = i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8;
                    for (int i = 0; i < 32; ++i) dist_len[i] = 5;
                } else {  // dynamic Huffman
                    uint32_t hlit = 0, hdist = 0, hclen = 0;
                    if (!bits(5, hlit) || !bits(5, hdist) || !bits(4, hclen)) return false;
                    hlit += 257;
                    hdist += 1;
                    hclen += 4;
                    if (hlit > 288 || hdist > 32) return false;
                    static const uint8_t order[19] = {16, 17, 18, 0, 8, 7, 9, 6, 10, 5,
                                                      11, 4, 12, 3, 13, 2, 14, 1, 15};
                    uint8_t code_len[19] = {};
                    for (uint32_t i = 0; i < hclen; ++i) {
                        uint32_t v = 0;
                        if (!bits(3, v)) return false;
                        code_len[order[i]] = uint8_t(v);
                    }
                    Huff code_huff;
                    if (!code_huff.build(code_len, 19)) return false;
                    uint8_t lengths[288 + 32] = {};
                    size_t got = 0;
                    const size_t want = hlit + hdist;
                    while (got < want) {
                        const int sym = code_huff.decode(*this);
                        if (sym < 0) return false;
                        if (sym < 16) {
                            lengths[got++] = uint8_t(sym);
                        } else if (sym == 16) {
                            if (!got) return false;
                            uint32_t rep = 0;
                            if (!bits(2, rep)) return false;
                            rep += 3;
                            if (got + rep > want) return false;
                            while (rep--) lengths[got] = lengths[got - 1], ++got;
                        } else {
                            uint32_t rep = 0;
                            if (!bits(sym == 17 ? 3 : 7, rep)) return false;
                            rep += sym == 17 ? 3 : 11;
                            if (got + rep > want) return false;
                            got += rep;  // lengths[] already zero there
                        }
                    }
                    if (!lengths[256]) return false;  // end-of-block must exist
                    std::memcpy(lit_len, lengths, hlit);
                    std::memset(lit_len + hlit, 0, 288 - hlit);
                    std::memcpy(dist_len, lengths + hlit, hdist);
                    std::memset(dist_len + hdist, 0, 32 - hdist);
                }
                Huff lit, dist;
                if (!lit.build(lit_len, 288) || !dist.build(dist_len, 32)) return false;
                if (!block(lit, dist)) return false;
            } else {
                return false;  // reserved block type
            }
            if (bfinal) return true;
        }
    }
};

// Decompress a zlib stream (RFC 1950) into exactly `expected` bytes.
bool zlib_decompress(const uint8_t* in, size_t in_len, size_t expected,
                     std::vector<uint8_t>& out) {
    if (in_len < 6) return false;
    const uint32_t cmf = in[0], flg = in[1];
    if ((cmf & 0x0f) != 8 || ((cmf << 8) | flg) % 31 != 0 || (flg & 0x20)) return false;
    Inflate z;
    z.in = in + 2;
    z.in_len = in_len - 2;
    z.out_cap = expected;
    z.out.reserve(std::min<size_t>(expected, size_t(64) << 20));
    if (!z.run() || z.out.size() != expected) return false;
    // Adler-32 trailer follows the deflate stream, byte-aligned.
    size_t pos = 2 + z.in_pos - size_t(z.bitcnt / 8);
    if (pos + 4 > in_len) return false;
    uint32_t want = 0;
    for (int i = 0; i < 4; ++i) want = (want << 8) | in[pos + size_t(i)];
    uint32_t a = 1, b = 0;
    for (uint8_t c : z.out) {
        a = (a + c) % 65521;
        b = (b + a) % 65521;
    }
    if (want != ((b << 16) | a)) return false;
    out = std::move(z.out);
    return true;
}

// A section, plus the file bounds of its contents.
struct Blob {
    uint64_t off = 0;
    size_t end = 0;   // one past the last byte that belongs to the section
    bool ok = false;
};

// ---- DWARF type recovery -------------------------------------------------
// The type DIE graph reachable from a variable/parameter/return/global is
// resolved into a small TypeNode tree, rendered as abstract C spelling
// ("const char *", "struct point *", "int[12]", "long (*)(long, long)") and
// as a declaration with a name. Named struct/union/enum/typedef DIEs the
// rendering touches are recorded in referenced_types_ and later emitted as
// definitions (build_type_decls), so the spelling never names a type the
// output does not define. Everything is depth- and cycle-bounded: a
// malformed type graph yields an empty spelling (caller keeps its guess),
// never a hang.

struct TypeNode {
    DwarfTypeKind kind = DwarfTypeKind::Unknown;
    std::string name;  // base spelling, "struct point", "enum color", typedef
    uint64_t byte_size = 0;
    bool is_signed = false;
    bool is_const = false;
    std::shared_ptr<TypeNode> child;  // pointee/elem/underlying/return
    std::vector<std::shared_ptr<TypeNode>> params;  // Function
    bool variadic = false;
    uint64_t array_len = 0;
    bool array_sized = false;
    std::string qualifier;  // Qualified: "const" / "volatile" / ...
    // Anonymous aggregate/enum rendered inline:
    std::vector<DwarfFieldInfo> fields;
    std::vector<DwarfEnumeratorInfo> enumerators;
    size_t die_off = 0;
};
using TypePtr = std::shared_ptr<TypeNode>;

static bool is_c_keyword(const std::string& s) {
    static const char* kws[] = {
        "auto", "break", "case", "char", "const", "continue", "default",
        "do", "double", "else", "enum", "extern", "float", "for", "goto",
        "if", "inline", "int", "long", "register", "restrict", "return",
        "short", "signed", "sizeof", "static", "struct", "switch",
        "typedef", "union", "unsigned", "void", "volatile", "while",
        "_Bool", "_Complex", "_Atomic", "_Generic", "_Noreturn",
        "_Static_assert", "_Thread_local",
    };
    for (const char* k : kws)
        if (s == k) return true;
    return false;
}

// A DWARF name as a C identifier: C++ scopes/templates and other
// punctuation become underscores, keywords gain a suffix. Empty stays
// empty (anonymous). Deterministic, so the same DIE always spells the
// same identifier.
static std::string sanitise_ident(const std::string& raw) {
    std::string out;
    for (char c : raw) {
        const bool ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||
                        (c >= '0' && c <= '9') || c == '_';
        out += ok ? c : '_';
    }
    while (!out.empty() && out.back() == '_') out.pop_back();
    if (out.empty()) return out;
    if (out[0] >= '0' && out[0] <= '9') out = "_" + out;
    if (is_c_keyword(out)) out += "_";
    return out;
}

// Typedefs <stdint.h>/<stddef.h> already provide: spelling uses the name,
// no definition is re-emitted (a same-name redefinition to a different
// underlying type would not compile).
static bool is_header_typedef(const std::string& name) {
    static const char* names[] = {
        "int8_t", "int16_t", "int32_t", "int64_t", "uint8_t", "uint16_t",
        "uint32_t", "uint64_t", "intptr_t", "uintptr_t", "intmax_t",
        "uintmax_t", "size_t", "ptrdiff_t", "wchar_t", "wint_t",
        "sig_atomic_t",
    };
    for (const char* n : names)
        if (name == n) return true;
    return false;
}


// Normalise a DW_TAG_base_type to a canonical C spelling. Producers spell
// the same type differently ("long unsigned int", "short int"); the output
// uses one spelling, and signedness/size come from DW_AT_encoding /
// DW_AT_byte_size, not from parsing the name. Char-ness is preserved
// because `char` vs `signed char` is a real distinction in C.
static TypePtr base_type_node(const std::string& producer_name, uint64_t encoding,
                              uint64_t byte_size) {
    auto node = std::make_shared<TypeNode>();
    node->byte_size = byte_size;
    const std::string& n = producer_name;
    auto has = [&](const char* tok) { return n.find(tok) != std::string::npos; };
    switch (encoding) {
        case 0x02:  // DW_ATE_boolean
            node->kind = DwarfTypeKind::Bool;
            node->name = "_Bool";
            node->byte_size = byte_size ? byte_size : 1;
            return node;
        case 0x04:  // DW_ATE_float
        case 0x03:  // DW_ATE_complex_float (spelled via _Complex below)
            node->kind = DwarfTypeKind::Float;
            node->is_signed = true;
            if (byte_size == 4) node->name = "float";
            else if (byte_size == 8) node->name = "double";
            else if (byte_size == 16) node->name = "long double";
            else if (byte_size == 2) node->name = "_Float16";
            else node->name = n.empty() ? "double" : n;
            if (encoding == 0x03) node->name = "_Complex " + node->name;
            return node;
        case 0x01:  // DW_ATE_address
            node->kind = DwarfTypeKind::Pointer;
            node->name = "void *";
            return node;
        case 0x05: case 0x06:  // signed / signed_char
        case 0x07: case 0x08:  // unsigned / unsigned_char
        case 0x10: {           // DW_ATE_UTF (char16_t/char32_t storage)
            node->kind = DwarfTypeKind::Int;
            node->is_signed = encoding == 0x05 || encoding == 0x06;
            const bool is_char = has("char") || encoding == 0x06 || encoding == 0x08;
            if (is_char && byte_size == 1) {
                node->name = n == "char" ? "char"
                             : node->is_signed ? "signed char" : "unsigned char";
            } else if (byte_size == 1) {
                node->name = node->is_signed ? "int8_t" : "uint8_t";
            } else if (byte_size == 2) {
                node->name = node->is_signed ? "short" : "unsigned short";
            } else if (byte_size == 4) {
                node->name = node->is_signed ? "int" : "unsigned int";
            } else if (byte_size == 8) {
                if (has("long long"))
                    node->name = node->is_signed ? "long long" : "unsigned long long";
                else
                    node->name = node->is_signed ? "long" : "unsigned long";
            } else if (byte_size == 16) {
                node->name = node->is_signed ? "__int128" : "unsigned __int128";
            } else {
                node->name = node->is_signed ? "int64_t" : "uint64_t";
                node->byte_size = 8;
            }
            return node;
        }
        default:
            // Unknown encoding: keep a plausible producer spelling, else
            // fall back to a sized integer. Never invent a name with
            // characters C cannot spell.
            node->kind = DwarfTypeKind::Int;
            node->is_signed = true;
            bool plausible = !n.empty();
            for (char c : n)
                if (!((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||
                      (c >= '0' && c <= '9') || c == '_' || c == ' '))
                    plausible = false;
            node->name = plausible ? n : "int";
            if (!node->byte_size) node->byte_size = 4;
            return node;
    }
}

// Render `node` as a declaration of declarator `decl` ("" for the abstract
// type). Classic C declarator placement: arrays/functions bind tighter
// than pointers, so a pointer to either is parenthesised.
static std::string declare_type(const TypePtr& node, const std::string& decl,
                                int depth = 0) {
    if (!node || depth > 40) return decl.empty() ? "void" : "void " + decl;
    switch (node->kind) {
        case DwarfTypeKind::Pointer:
        case DwarfTypeKind::Reference: {
            const std::string qual =
                node->qualifier.empty() ? "" : node->qualifier + " ";
            std::string inner = "*" + qual + decl;
            if (node->child && (node->child->kind == DwarfTypeKind::Array ||
                                node->child->kind == DwarfTypeKind::Function))
                inner = "(*" + qual + decl + ")";
            if (!node->child) return "void *" + decl;
            return declare_type(node->child, inner, depth + 1);
        }
        case DwarfTypeKind::Array: {
            std::string dim = "[";
            if (node->array_sized) dim += std::to_string(node->array_len);
            dim += "]";
            return declare_type(node->child, decl + dim, depth + 1);
        }
        case DwarfTypeKind::Function: {
            std::string params = "(";
            if (node->params.empty() && !node->variadic) {
                params += "void";
            } else {
                for (size_t i = 0; i < node->params.size(); ++i) {
                    if (i) params += ", ";
                    params += declare_type(node->params[i], "", depth + 1);
                }
                if (node->variadic) params += node->params.empty() ? "..." : ", ...";
            }
            params += ")";
            return declare_type(node->child, decl + params, depth + 1);
        }
        case DwarfTypeKind::Qualified: {
            // "const char *p", "const int x[3]": the qualifier prefixes the
            // whole declaration. A qualified pointer itself ("char * const
            // p") is a Pointer node whose child is qualified only when the
            // pointee is; DWARF const_type wrapping pointer_type means the
            // pointer is const, handled in resolve_type.
            std::string inner = declare_type(node->child, decl, depth + 1);
            if (node->qualifier == "_Atomic")
                return "_Atomic(" + declare_type(node->child, "", depth + 1) + ")" +
                       (decl.empty() ? "" : " " + decl);
            return node->qualifier + " " + inner;
        }
        default: {
            std::string base = node->name.empty() ? "void" : node->name;
            if (decl.empty()) return base;
            // "char *p" already carries its star in decl; "int x" needs a
            // space, "int (*fp)(void)" does not.
            if (decl[0] == '*') return base + " " + decl;
            if (decl[0] == '(') return base + " " + decl;
            return base + " " + decl;
        }
    }
}

static std::string abstract_type(const TypePtr& node) {
    std::string s = declare_type(node, "");
    // "int [12]" -> "int[12]" (the spelling parse_ctype-style consumers
    // and Var::ctype already use); "void *" keeps its space.
    std::string out;
    for (size_t i = 0; i < s.size(); ++i) {
        if (s[i] == ' ' && i + 1 < s.size() && s[i + 1] == '[') continue;
        out += s[i];
    }
    while (!out.empty() && out.back() == ' ') out.pop_back();
    return out;
}

class Reader {
public:
    explicit Reader(const Binary& bin) : bin_(bin) {}

    DwarfInfo run() {
        const Section* info = find_debug(".debug_info");
        const Section* abbrev = find_debug(".debug_abbrev");
        if (!info || !abbrev) {
            TR("no .debug_info/.debug_abbrev: info=%p abbrev=%p", (const void*)info,
               (const void*)abbrev);
            return out_;
        }
        const uint8_t* d = bin_.bytes();
        if (!d || info->size < 4) {
            TR("no image bytes or a truncated .debug_info (%llu bytes)",
               (unsigned long long)info->size);
            return out_;
        }
        // Compressed sections (.zdebug_* or SHF_COMPRESSED) force arena
        // mode; a zstd-compressed .debug_info is named in the trace and
        // yields no functions, it is never parsed as if it were plain.
        for (const char* n : {".debug_info", ".debug_abbrev", ".debug_str",
                              ".debug_line_str", ".debug_str_offsets", ".debug_addr",
                              ".debug_rnglists", ".debug_ranges", ".debug_loclists",
                              ".debug_loc"}) {
            const Section* sec = find_debug(n);
            if (sec && is_compressed(*sec)) arena_mode_ = true;
        }
        info_ = blob(*info);
        if (!info_.ok) {
            TR(".debug_info present but unreadable (compressed with an "
               "unsupported algorithm, e.g. ELFCOMPRESS_ZSTD, or corrupt)");
            return out_;
        }
        out_.present = true;

        abbrev_ = blob(*abbrev);
        str_ = blob_opt(".debug_str");
        line_str_ = blob_opt(".debug_line_str");
        str_offsets_ = blob_opt(".debug_str_offsets");
        addr_ = blob_opt(".debug_addr");
        rnglists_ = blob_opt(".debug_rnglists");
        ranges_ = blob_opt(".debug_ranges");
        loclists_ = blob_opt(".debug_loclists");
        loc_ = blob_opt(".debug_loc");
        TR(".debug_info @%llu (%llu bytes), .debug_abbrev @%llu (%llu bytes), "
           ".debug_str @%llu, .debug_str_offsets @%llu, .debug_addr @%llu, image %zu bytes",
           (unsigned long long)info->offset, (unsigned long long)info->size,
           (unsigned long long)abbrev->offset, (unsigned long long)abbrev->size,
           (unsigned long long)str_.off, (unsigned long long)str_offsets_.off,
           (unsigned long long)addr_.off, bin_.size());

        size_t p = size_t(info_.off);
        while (p + 4 <= info_.end) {
            if (!parse_unit(p)) break;
        }
        resolve();
        TR("done: %zu unit(s), %zu DIE(s), %zu function(s) in by_entry, producer '%s'",
           units_, dies_.size(), out_.by_entry.size(), out_.producer.c_str());
        return out_;
    }

private:
    const Binary& bin_;
    DwarfInfo out_;
    // When any needed section is compressed, every blob is materialised
    // (copied or decompressed) into this arena and Blob offsets index it;
    // otherwise blobs index the file image directly, zero-copy as before.
    std::vector<uint8_t> arena_;
    bool arena_mode_ = false;
    const uint8_t* data() const { return arena_mode_ ? arena_.data() : bin_.bytes(); }
    Blob info_, abbrev_, str_, line_str_, str_offsets_, addr_;
    Blob rnglists_, ranges_, loclists_, loc_;
    std::map<size_t, Die> dies_;
    uint8_t addr_size_ = 8;
    uint8_t offset_size_ = 4;
    int version_ = 0;
    size_t units_ = 0;

    static constexpr size_t kMaxDies = 2000000;

    // ---- section helpers -------------------------------------------------
    const Section* find(const char* name) const {
        for (const auto& s : bin_.sections)
            if (s.name == name) return &s;
        return nullptr;
    }
    // ".debug_info" also matches the legacy GNU ".zdebug_info" spelling.
    const Section* find_debug(const char* name) const {
        if (const Section* s = find(name)) return s;
        std::string z = ".z";
        z += name + 1;  // .debug_x -> .zdebug_x
        return find(z.c_str());
    }
    static bool is_compressed(const Section& s) {
        return (s.flags & 0x800) != 0 || s.name.rfind(".zdebug_", 0) == 0;
    }
    Blob blob(const Section& s) {
        Blob b;
        if (s.offset >= bin_.size() || s.size > bin_.size() - s.offset) return b;
        if (!arena_mode_) {
            b.off = s.offset;
            b.end = size_t(s.offset + s.size);
            b.ok = b.end > b.off;
            return b;
        }
        const uint8_t* raw = bin_.bytes() + s.offset;
        std::vector<uint8_t> plain;
        if (!is_compressed(s)) {
            plain.assign(raw, raw + s.size);
        } else if (s.name.rfind(".zdebug_", 0) == 0) {
            // Legacy GNU: "ZLIB" + 4 zero bytes + u64 big-endian size.
            if (s.size < 12 || std::memcmp(raw, "ZLIB", 4) != 0) return b;
            uint64_t expected = 0;
            for (int i = 0; i < 8; ++i) expected = (expected << 8) | raw[4 + i];
            if (expected > (uint64_t(2) << 30) ||
                !zlib_decompress(raw + 12, size_t(s.size) - 12, size_t(expected), plain))
                return b;
        } else {
            // SHF_COMPRESSED: Elf64_Chdr {u32 type, reserved; u64 size,
            // addralign} or Elf32_Chdr {u32 type, size, addralign}.
            const size_t hdr = bin_.is_64 ? 24 : 12;
            if (s.size < hdr) return b;
            uint32_t ch_type = 0;
            std::memcpy(&ch_type, raw, 4);
            uint64_t expected = 0;
            if (bin_.is_64)
                std::memcpy(&expected, raw + 8, 8);
            else {
                uint32_t v = 0;
                std::memcpy(&v, raw + 4, 4);
                expected = v;
            }
            if (ch_type != 1) {  // ELFCOMPRESS_ZLIB; 2 = ZSTD, unsupported
                TR("section %s uses compression type %u (only zlib is "
                   "supported, as in pyelftools)",
                   s.name.c_str(), ch_type);
                return b;
            }
            if (expected > (uint64_t(2) << 30) ||
                !zlib_decompress(raw + hdr, size_t(s.size) - hdr, size_t(expected), plain))
                return b;
        }
        b.off = arena_.size();
        arena_.insert(arena_.end(), plain.begin(), plain.end());
        b.end = arena_.size();
        b.ok = b.end > b.off;
        return b;
    }
    Blob blob_opt(const char* name) {
        const Section* s = find_debug(name);
        return s ? blob(*s) : Blob{};
    }

    // ---- bounds-checked primitive reads ----------------------------------
    bool rd(size_t& p, size_t end, int n, uint64_t& out) const {
        if (p > end || size_t(n) > end - p) return false;
        const uint8_t* d = data();
        uint64_t v = 0;
        for (int i = 0; i < n; ++i) v |= uint64_t(d[p + size_t(i)]) << (8 * size_t(i));
        p += size_t(n);
        out = v;
        return true;
    }
    bool uleb(size_t& p, size_t end, uint64_t& out) const {
        const uint8_t* d = data();
        uint64_t v = 0;
        int sh = 0;
        while (p < end && sh < 64) {
            const uint8_t c = d[p++];
            v |= uint64_t(c & 0x7f) << sh;
            if (!(c & 0x80)) {
                out = v;
                return true;
            }
            sh += 7;
        }
        return false;
    }
    bool sleb(size_t& p, size_t end, int64_t& out) const {
        const uint8_t* d = data();
        int64_t v = 0;
        int sh = 0;
        uint8_t c = 0;
        bool done = false;
        while (p < end && sh < 64) {
            c = d[p++];
            v |= int64_t(c & 0x7f) << sh;
            sh += 7;
            if (!(c & 0x80)) {
                done = true;
                break;
            }
        }
        if (!done) return false;
        if (sh < 64 && (c & 0x40)) v |= -(int64_t(1) << sh);
        out = v;
        return true;
    }
    // NUL-terminated string at `off` inside `b`.
    std::string cstr(const Blob& b, uint64_t off) const {
        if (!b.ok) return {};
        const size_t start = size_t(b.off + off);
        if (start >= b.end) return {};
        const uint8_t* d = data();
        std::string r;
        for (size_t p = start; p < b.end && d[p]; ++p) r.push_back(char(d[p]));
        return r;
    }
    std::string str_at(uint64_t off) const { return cstr(str_, off); }

    // Resolve an index into .debug_str_offsets (DW_FORM_strx family).
    std::string str_at_index(uint64_t base, uint64_t idx) const {
        if (!str_offsets_.ok) return {};
        if (idx > (uint64_t(1) << 31)) return {};   // a nonsense index: no string
        size_t p = size_t(str_offsets_.off + base + idx * offset_size_);
        uint64_t off = 0;
        if (!rd(p, str_offsets_.end, int(offset_size_), off)) return {};
        return str_at(off);
    }
    bool addr_at_index(uint64_t base, uint64_t idx, uint64_t& out,
                       uint8_t addr_size = 0) const {
        if (!addr_.ok) return false;
        if (idx > (uint64_t(1) << 31)) return false;
        const uint8_t n = addr_size ? addr_size : addr_size_;
        size_t p = size_t(addr_.off + base + idx * n);
        return rd(p, addr_.end, int(n), out);
    }

    // ---- attribute values ------------------------------------------------
    std::string str_of(const Die& die, const Attr& a) const {
        if (a.has_str) return a.str;
        if (a.str_index) return str_at_index(die.str_base, a.u);
        return {};
    }
    std::string attr_str(const Die& die, int at) const {
        const Attr* a = die.at(at);
        return a ? str_of(die, *a) : std::string{};
    }
    bool attr_u(const Die& die, int at, uint64_t& out) const {
        const Attr* a = die.at(at);
        if (!a) return false;
        if (a->addr_index) return addr_at_index(die.addr_base, a->u, out, die.addr_size);
        if (!a->has_u) return false;
        out = a->u;
        return true;
    }

    // ---- abbreviation tables ---------------------------------------------
    struct AbbrevSpec {
        int attr = 0;
        int form = 0;
        int64_t implicit = 0;
    };
    struct Abbrev {
        int tag = 0;
        bool children = false;
        std::vector<AbbrevSpec> specs;
    };

    std::map<uint64_t, Abbrev> parse_abbrev(uint64_t off) const {
        std::map<uint64_t, Abbrev> table;
        if (!abbrev_.ok) return table;
        size_t p = size_t(abbrev_.off + off);
        const size_t end = abbrev_.end;
        if (p >= end) return table;
        while (p < end) {
            uint64_t code = 0, tag = 0;
            if (!uleb(p, end, code)) break;
            if (code == 0) break;   // end of this table
            if (!uleb(p, end, tag)) break;
            if (p >= end) break;
            Abbrev ab;
            ab.tag = int(tag);
            ab.children = data()[p++] != 0;
            for (;;) {
                uint64_t attr = 0, form = 0;
                if (!uleb(p, end, attr) || !uleb(p, end, form)) break;
                if (attr == 0 && form == 0) break;
                AbbrevSpec spec;
                spec.attr = int(attr);
                spec.form = int(form);
                if (spec.form == FORM_implicit_const) {
                    if (!sleb(p, end, spec.implicit)) break;
                }
                ab.specs.push_back(spec);
            }
            table[code] = std::move(ab);
        }
        return table;
    }

    // ---- forms -----------------------------------------------------------
    bool read_block(Attr& a, size_t len, size_t& p, size_t end) const {
        if (p > end || len > end - p) return false;
        const uint8_t* d = data();
        a.block.assign(d + p, d + p + len);
        a.has_block = true;
        p += len;
        return true;
    }

    bool read_form(Attr& a, int form, int64_t implicit, size_t& p, size_t end) const {
        a.form = form;   // FORM_indirect recurses and overwrites with the real form
        uint64_t v = 0;
        switch (form) {
            case FORM_addr:
                if (!rd(p, end, int(addr_size_), v)) return false;
                a.u = v;
                a.has_u = true;
                return true;
            case FORM_data1:
            case FORM_flag:
                if (!rd(p, end, 1, v)) return false;
                a.u = v;
                a.has_u = true;
                return true;
            case FORM_data2:
                if (!rd(p, end, 2, v)) return false;
                a.u = v;
                a.has_u = true;
                return true;
            case FORM_data4:
                if (!rd(p, end, 4, v)) return false;
                a.u = v;
                a.has_u = true;
                return true;
            case FORM_data8:
                if (!rd(p, end, 8, v)) return false;
                a.u = v;
                a.has_u = true;
                return true;
            case FORM_data16:
                return rd(p, end, 16, v);
            case FORM_sdata:
                if (!sleb(p, end, a.s)) return false;
                a.u = uint64_t(a.s);
                a.has_u = true;
                return true;
            case FORM_udata:
                if (!uleb(p, end, v)) return false;
                a.u = v;
                a.has_u = true;
                return true;
            case FORM_implicit_const:
                a.s = implicit;
                a.u = uint64_t(implicit);
                a.has_u = true;
                return true;
            case FORM_string: {
                const uint8_t* d = data();
                while (p < end && d[p]) a.str.push_back(char(d[p++]));
                if (p >= end) return false;
                ++p;   // the terminator
                a.has_str = true;
                return true;
            }
            case FORM_strp:
                if (!rd(p, end, int(offset_size_), v)) return false;
                a.str = str_at(v);
                a.has_str = true;
                return true;
            case FORM_line_strp:
                if (!rd(p, end, int(offset_size_), v)) return false;
                a.str = cstr(line_str_, v);
                a.has_str = true;
                return true;
            case FORM_strx:
            case FORM_strx1:
            case FORM_strx2:
            case FORM_strx3:
            case FORM_strx4: {
                const int n = form == FORM_strx     ? 0
                              : form == FORM_strx1 ? 1
                              : form == FORM_strx2 ? 2
                              : form == FORM_strx3 ? 3
                                                   : 4;
                if (n == 0) {
                    if (!uleb(p, end, v)) return false;
                } else if (!rd(p, end, n, v)) {
                    return false;
                }
                a.u = v;
                a.has_u = true;
                a.str_index = true;   // resolved lazily: the base may follow
                return true;
            }
            case FORM_addrx:
            case FORM_addrx1:
            case FORM_addrx2:
            case FORM_addrx3:
            case FORM_addrx4: {
                const int n = form == FORM_addrx   ? 0
                              : form == FORM_addrx1 ? 1
                              : form == FORM_addrx2 ? 2
                              : form == FORM_addrx3 ? 3
                                                    : 4;
                if (n == 0) {
                    if (!uleb(p, end, v)) return false;
                } else if (!rd(p, end, n, v)) {
                    return false;
                }
                a.u = v;
                a.has_u = true;
                a.addr_index = true;
                return true;
            }
            case FORM_ref1:
            case FORM_ref2:
            case FORM_ref4:
            case FORM_ref8: {
                const int n = form == FORM_ref1 ? 1 : form == FORM_ref2 ? 2 : form == FORM_ref4 ? 4 : 8;
                if (!rd(p, end, n, v)) return false;
                a.u = uint64_t(info_.off) + v;   // offsets are from .debug_info's start
                a.has_u = true;
                a.is_ref = true;
                return true;
            }
            case FORM_ref_udata:
                if (!uleb(p, end, v)) return false;
                a.u = uint64_t(info_.off) + v;
                a.has_u = true;
                a.is_ref = true;
                return true;
            case FORM_ref_addr:
                // DWARF 2: an address-sized offset; DWARF 3+: an offset-sized one.
                if (!rd(p, end, int(version_ == 2 ? addr_size_ : offset_size_), v)) return false;
                a.u = uint64_t(info_.off) + v;
                a.has_u = true;
                a.is_ref = true;
                return true;
            case FORM_sec_offset:
                if (!rd(p, end, int(offset_size_), v)) return false;
                a.u = v;
                a.has_u = true;
                return true;
            case FORM_ref_sup4:
            case FORM_strp_sup:
                return rd(p, end, 4, v);
            case FORM_ref_sup8:
            case FORM_ref_sig8:
                return rd(p, end, 8, v);
            case FORM_flag_present:
                a.u = 1;
                a.has_u = true;
                return true;
            case FORM_loclistx:
            case FORM_rnglistx:
                if (!uleb(p, end, v)) return false;
                a.u = v;
                a.has_u = true;
                return true;
            case FORM_exprloc: {
                uint64_t len = 0;
                if (!uleb(p, end, len)) return false;
                return read_block(a, size_t(len), p, end);
            }
            case FORM_block1: {
                uint64_t len = 0;
                if (!rd(p, end, 1, len)) return false;
                return read_block(a, size_t(len), p, end);
            }
            case FORM_block2: {
                uint64_t len = 0;
                if (!rd(p, end, 2, len)) return false;
                return read_block(a, size_t(len), p, end);
            }
            case FORM_block4: {
                uint64_t len = 0;
                if (!rd(p, end, 4, len)) return false;
                return read_block(a, size_t(len), p, end);
            }
            case FORM_block: {
                uint64_t len = 0;
                if (!uleb(p, end, len)) return false;
                return read_block(a, size_t(len), p, end);
            }
            case FORM_indirect: {
                uint64_t f = 0;
                if (!uleb(p, end, f)) return false;
                return read_form(a, int(f), implicit, p, end);
            }
            default: return false;   // unknown form: the DIE cannot be sized
        }
    }

    // ---- units -----------------------------------------------------------
    // Parse one compilation unit starting at `p` (its initial-length field).
    // Advances `p` past the unit. Returns false when the section ends.
    bool parse_unit(size_t& p) {
        const size_t unit_start = p;
        ++units_;
        uint64_t len = 0;
        if (!rd(p, info_.end, 4, len)) return false;
        offset_size_ = 4;
        if (len == 0xffffffffull) {   // 64-bit DWARF
            if (!rd(p, info_.end, 8, len)) return false;
            offset_size_ = 8;
        } else if (len == 0) {
            return false;             // padding / end of section
        }
        const size_t unit_end = size_t(std::min<uint64_t>(p + len, info_.end));

        uint64_t version = 0;
        if (!rd(p, unit_end, 2, version) || version < 2 || version > 5) {
            TR("unit @%zu: bad version %llu (length %llu) -> stop", unit_start,
               (unsigned long long)version, (unsigned long long)len);
            p = unit_end;
            return p < info_.end;
        }
        version_ = int(version);

        uint64_t abbrev_off = 0;
        if (version >= 5) {
            if (p + 2 > unit_end) {
                p = unit_end;
                return p < info_.end;
            }
            const uint8_t unit_type = data()[p];
            addr_size_ = data()[p + 1];
            p += 2;
            if (!rd(p, unit_end, int(offset_size_), abbrev_off)) {
                p = unit_end;
                return p < info_.end;
            }
            // Type units carry a type signature and a type offset.
            if (unit_type == 0x02 || unit_type == 0x06) {
                if (!rd(p, unit_end, 8, abbrev_off) || !rd(p, unit_end, 4, abbrev_off)) {
                    p = unit_end;
                    return p < info_.end;
                }
            }
        } else {
            if (!rd(p, unit_end, int(offset_size_), abbrev_off)) {
                p = unit_end;
                return p < info_.end;
            }
            if (p >= unit_end) {
                p = unit_end;
                return p < info_.end;
            }
            addr_size_ = data()[p++];
        }
        if (addr_size_ != 4 && addr_size_ != 8) addr_size_ = 8;

        // DWARF 5 defaults when the unit does not carry the base attributes:
        // the offsets/addresses of the first contribution follow its header.
        const uint64_t default_str_base = offset_size_ == 8 ? 16 : 8;
        const uint64_t default_addr_base = offset_size_ == 8 ? 16 : 8;
        // .debug_rnglists/.debug_loclists header: unit_length + version(2) +
        // address_size(1) + segment_selector_size(1) + offset_entry_count(4).
        const uint64_t default_list_base = offset_size_ == 8 ? 20 : 12;
        const size_t die_start = p;
        const size_t dies_before = dies_.size();

        auto table = parse_abbrev(abbrev_off);
        if (table.empty()) {
            TR("unit @%zu (v%llu): abbreviation table at .debug_abbrev+%llu is empty -> no DIEs",
               unit_start, (unsigned long long)version, (unsigned long long)abbrev_off);
            p = unit_end;
            return p < info_.end;
        }

        parse_dies(p, unit_end, table, default_str_base, default_addr_base,
                   default_list_base, default_list_base);

        const size_t unit_dies = dies_.size() - dies_before;
        std::map<int, int> hist;
        for (auto it = dies_.lower_bound(die_start); it != dies_.end(); ++it) hist[it->second.tag]++;
        TR("unit @%zu: v%llu addr_size=%u offset_size=%u abbrev entries=%zu DIEs=%zu "
           "(header %zu bytes, data %zu bytes)",
           unit_start, (unsigned long long)version, unsigned(addr_size_),
           unsigned(offset_size_), table.size(), unit_dies, die_start - unit_start,
           unit_end - die_start);
        if (trace_on() && !hist.empty()) {
            std::string line;
            for (const auto& [tag, n] : hist) {
                char buf[32];
                snprintf(buf, sizeof(buf), "0x%02x x%d ", tag, n);
                line += buf;
            }
            TR("  tags: %s", line.c_str());
        }

        p = std::max(p, unit_end);
        return p < info_.end;
    }

    void parse_dies(size_t& p, size_t unit_end, const std::map<uint64_t, Abbrev>& table,
                    uint64_t str_base, uint64_t addr_base, uint64_t rng_base,
                    uint64_t loc_base) {
        uint64_t cu_base = 0;
        std::vector<size_t> stack;   // absolute offsets of the open parents
        int depth = 0;
        while (p < unit_end) {
            const size_t die_off = p;
            uint64_t code = 0;
            if (!uleb(p, unit_end, code)) return;
            if (code == 0) {   // end of a sibling chain
                if (!stack.empty()) stack.pop_back();
                if (depth > 0) --depth;
                continue;
            }
            auto it = table.find(code);
            if (it == table.end()) {
                TR("  unknown abbreviation code %llu at offset %zu -> unit abandoned",
                   (unsigned long long)code, die_off);
                return;
            }
            if (dies_.size() >= kMaxDies) return;

            Die die;
            die.off = die_off;
            die.tag = it->second.tag;
            die.depth = depth;
            die.str_base = str_base;
            die.addr_base = addr_base;
            die.rng_base = rng_base;
            die.loc_base = loc_base;
            die.cu_base = cu_base;
            die.addr_size = addr_size_;
            die.offset_size = offset_size_;
            die.version = version_;

            bool ok = true;
            for (const auto& spec : it->second.specs) {
                Attr a;
                if (!read_form(a, spec.form, spec.implicit, p, unit_end)) {
                    TR("  form 0x%02x for attribute 0x%02x at offset %zu is unreadable -> "
                       "unit abandoned",
                       spec.form, spec.attr, p);
                    ok = false;
                    break;
                }
                die.attrs[spec.attr] = std::move(a);
            }
            if (!ok) return;

            if (!stack.empty()) dies_[stack.back()].children.push_back(die_off);
            const bool children = it->second.children;
            dies_[die_off] = std::move(die);
            if (children) {
                stack.push_back(die_off);
                ++depth;
            }

            // The compilation-unit DIE may carry the bases its own DIEs index
            // through. They apply to the rest of this unit, and (because string
            // and address attributes are resolved on use, not on parse) to the
            // unit DIE itself.
            if (it->second.tag == TAG_compile_unit) {
                Die& cu = dies_[die_off];
                if (const Attr* a = cu.at(AT_str_offsets_base); a && a->has_u && !a->str_index) {
                    str_base = a->u;
                    cu.str_base = str_base;
                }
                if (const Attr* a = cu.at(AT_addr_base); a && a->has_u && !a->addr_index) {
                    addr_base = a->u;
                    cu.addr_base = addr_base;
                }
                if (const Attr* a = cu.at(AT_rnglists_base); a && a->has_u) {
                    rng_base = a->u;
                    cu.rng_base = rng_base;
                }
                if (const Attr* a = cu.at(AT_loclists_base); a && a->has_u) {
                    loc_base = a->u;
                    cu.loc_base = loc_base;
                }
                // Base address for offset_pair range/location entries.
                uint64_t low = 0;
                if (attr_u(cu, AT_low_pc, low)) {
                    cu_base = low;
                    cu.cu_base = cu_base;
                }
            }
        }
    }

    // ---- names -----------------------------------------------------------
    // A definition often has no name of its own: it lives on a declaration
    // reached through DW_AT_specification, or on the abstract instance reached
    // through DW_AT_abstract_origin.
    std::string die_name(const Die& die, int depth = 0) const {
        if (depth > 8) return {};
        if (const Attr* a = die.at(AT_name)) {
            const std::string s = str_of(die, *a);
            if (!s.empty()) return s;
        }
        for (int ref_attr : {AT_specification, AT_abstract_origin}) {
            const Attr* r = die.at(ref_attr);
            if (!r || !r->has_u || !r->is_ref) continue;
            auto it = dies_.find(size_t(r->u));
            if (it == dies_.end()) continue;
            const std::string s = die_name(it->second, depth + 1);
            if (!s.empty()) return s;
        }
        return {};
    }

    bool is_declaration(const Die& die) const {
        const Attr* a = die.at(AT_declaration);
        return a && a->has_u && a->u != 0;
    }

    // ---- range / location lists ------------------------------------------
    // Resolve a DW_FORM_rnglistx/loclistx index through the section's offset
    // table (entry value is relative to the base), or pass a sec_offset
    // through unchanged.  Returns false when the list cannot be located.
    bool list_offset(const Blob& b, uint64_t base, const Attr& a, int offset_size,
                     size_t& out) const {
        if (!b.ok || !a.has_u) return false;
        uint64_t off = a.u;
        if (a.form == FORM_rnglistx || a.form == FORM_loclistx) {
            if (a.u > (uint64_t(1) << 31)) return false;
            size_t p = size_t(b.off + base + a.u * uint64_t(offset_size));
            uint64_t rel = 0;
            if (!rd(p, b.end, offset_size, rel)) return false;
            off = base + rel;
        }
        if (off >= uint64_t(b.end - b.off)) return false;
        out = size_t(b.off + off);
        return true;
    }

    // First range start of a subprogram's DW_AT_ranges, or 0.  This is the
    // entry address when the DIE carries neither low_pc nor entry_pc (a
    // hot/cold-split function); DWARF defines the default entry_pc that way.
    uint64_t first_range_start(const Die& die) const {
        const Attr* a = die.at(AT_ranges);
        if (!a || !a->has_u) return 0;
        uint64_t base = die.cu_base;
        if (die.version >= 5 && rnglists_.ok) {
            size_t p = 0;
            if (!list_offset(rnglists_, die.rng_base, *a, die.offset_size, p)) return 0;
            for (int guard = 0; guard < 100000 && p < rnglists_.end; ++guard) {
                const uint8_t kind = data()[p++];
                uint64_t x = 0, y = 0;
                switch (kind) {
                    case 0x00: return 0;   // DW_RLE_end_of_list
                    case 0x01:             // base_addressx
                        if (!uleb(p, rnglists_.end, x) ||
                            !addr_at_index(die.addr_base, x, base, die.addr_size))
                            return 0;
                        break;
                    case 0x05:             // base_address
                        if (!rd(p, rnglists_.end, die.addr_size, base)) return 0;
                        break;
                    case 0x02:             // startx_endx
                        if (!uleb(p, rnglists_.end, x) || !uleb(p, rnglists_.end, y) ||
                            !addr_at_index(die.addr_base, x, x, die.addr_size))
                            return 0;
                        if (x) return x;
                        break;
                    case 0x03:             // startx_length
                        if (!uleb(p, rnglists_.end, x) || !uleb(p, rnglists_.end, y) ||
                            !addr_at_index(die.addr_base, x, x, die.addr_size))
                            return 0;
                        if (x) return x;
                        break;
                    case 0x04:             // offset_pair
                        if (!uleb(p, rnglists_.end, x) || !uleb(p, rnglists_.end, y))
                            return 0;
                        if (base + x) return base + x;
                        break;
                    case 0x06:             // start_end
                        if (!rd(p, rnglists_.end, die.addr_size, x) ||
                            !rd(p, rnglists_.end, die.addr_size, y))
                            return 0;
                        if (x) return x;
                        break;
                    case 0x07:             // start_length
                        if (!rd(p, rnglists_.end, die.addr_size, x) ||
                            !uleb(p, rnglists_.end, y))
                            return 0;
                        if (x) return x;
                        break;
                    default: return 0;     // unknown kind: cannot size the entry
                }
            }
            return 0;
        }
        if (ranges_.ok) {   // DWARF <= 4 .debug_ranges: address pairs
            size_t p = 0;
            if (!list_offset(ranges_, 0, *a, die.offset_size, p)) return 0;
            const uint64_t all_ones =
                die.addr_size == 8 ? ~uint64_t(0) : uint64_t(0xffffffffu);
            for (int guard = 0; guard < 100000; ++guard) {
                uint64_t begin = 0, end = 0;
                if (!rd(p, ranges_.end, die.addr_size, begin) ||
                    !rd(p, ranges_.end, die.addr_size, end))
                    return 0;
                if (begin == all_ones) {   // base address selection entry
                    base = end;
                    continue;
                }
                if (begin == 0 && end == 0) return 0;   // end of list
                if (base + begin) return base + begin;
            }
        }
        return 0;
    }

    // One location expression in the image: DW_OP_fbreg <sleb> (a frame
    // slot), DW_OP_addr <address> or DW_OP_addrx <index> (a global/static
    // object). Records the first fact found on `v`; false when the
    // expression says neither (register, implicit, computed, ...).
    bool loc_expr_at(size_t p, size_t end, const Die& die, DwarfVarInfo& v) const {
        if (p >= end) return false;
        const uint8_t op = data()[p++];
        if (op == DW_OP_fbreg) {
            int64_t off = 0;
            if (!sleb(p, end, off)) return false;
            v.fbreg = off;
            v.has_fbreg = true;
            return true;
        }
        if (op == DW_OP_addr) {
            uint64_t addr = 0;
            if (!rd(p, end, int(die.addr_size), addr)) return false;
            v.address = addr;
            v.has_address = true;
            return true;
        }
        if (op == DW_OP_addrx || op == DW_OP_GNU_addr_index) {
            uint64_t idx = 0, addr = 0;
            if (!uleb(p, end, idx)) return false;
            if (!addr_at_index(die.addr_base, idx, addr, die.addr_size))
                return false;
            v.address = addr;
            v.has_address = true;
            return true;
        }
        return false;
    }

    // ---- frame offsets ---------------------------------------------------
    // DW_OP_fbreg is what an unoptimised frame uses: the variable lives at a
    // fixed offset from the frame base.  Optimised code records a location
    // list instead; scan it for the first fbreg entry (a variable that moves
    // between frame slots across ranges keeps the first recorded slot).
    void read_location(const Die& die, DwarfVarInfo& v) const {
        const Attr* loc = die.at(AT_location);
        if (!loc) return;
        if (loc->has_block) {
            // Parse the inline expression through a scratch copy in the
            // same shape loc_expr_at reads from the image.
            const std::vector<uint8_t>& b = loc->block;
            if (b.empty()) return;
            if (b[0] == DW_OP_fbreg) {
                size_t bp = 1;
                int64_t value = 0;
                int sh = 0;
                uint8_t c = 0;
                bool done = false;
                while (bp < b.size() && sh < 64) {
                    c = b[bp++];
                    value |= int64_t(c & 0x7f) << sh;
                    sh += 7;
                    if (!(c & 0x80)) {
                        done = true;
                        break;
                    }
                }
                if (!done) return;
                if (sh < 64 && (c & 0x40)) value |= -(int64_t(1) << sh);
                v.fbreg = value;
                v.has_fbreg = true;
            } else if (b[0] == DW_OP_addr) {
                if (b.size() < 1u + die.addr_size) return;
                uint64_t addr = 0;
                for (int i = 0; i < die.addr_size; ++i)
                    addr |= uint64_t(b[1 + size_t(i)]) << (8 * size_t(i));
                v.address = addr;
                v.has_address = true;
            } else if (b[0] == DW_OP_addrx || b[0] == DW_OP_GNU_addr_index) {
                size_t bp = 1;
                uint64_t idx = 0;
                int sh = 0;
                bool done = false;
                while (bp < b.size() && sh < 64) {
                    const uint8_t c = b[bp++];
                    idx |= uint64_t(c & 0x7f) << sh;
                    sh += 7;
                    if (!(c & 0x80)) {
                        done = true;
                        break;
                    }
                }
                uint64_t addr = 0;
                if (!done || !addr_at_index(die.addr_base, idx, addr, die.addr_size))
                    return;
                v.address = addr;
                v.has_address = true;
            }
            return;
        }
        if (!loc->has_u) return;
        if (die.version >= 5 && loclists_.ok) {
            size_t p = 0;
            if (!list_offset(loclists_, die.loc_base, *loc, die.offset_size, p)) return;
            for (int guard = 0; guard < 100000 && p < loclists_.end; ++guard) {
                const uint8_t kind = data()[p++];
                uint64_t x = 0, y = 0;
                bool has_expr = true;
                switch (kind) {
                    case 0x00: return;                     // DW_LLE_end_of_list
                    case 0x01:                             // base_addressx
                        if (!uleb(p, loclists_.end, x)) return;
                        has_expr = false;
                        break;
                    case 0x06:                             // base_address
                        if (!rd(p, loclists_.end, die.addr_size, x)) return;
                        has_expr = false;
                        break;
                    case 0x02:                             // startx_endx
                    case 0x03:                             // startx_length
                    case 0x04:                             // offset_pair
                        if (!uleb(p, loclists_.end, x) || !uleb(p, loclists_.end, y))
                            return;
                        break;
                    case 0x05: break;                      // default_location
                    case 0x07:                             // start_end
                        if (!rd(p, loclists_.end, die.addr_size, x) ||
                            !rd(p, loclists_.end, die.addr_size, y))
                            return;
                        break;
                    case 0x08:                             // start_length
                        if (!rd(p, loclists_.end, die.addr_size, x) ||
                            !uleb(p, loclists_.end, y))
                            return;
                        break;
                    default: return;                       // unknown kind
                }
                if (!has_expr) continue;
                uint64_t len = 0;
                if (!uleb(p, loclists_.end, len) || len > loclists_.end - p) return;
                if (loc_expr_at(p, p + size_t(len), die, v)) return;
                p += size_t(len);
            }
            return;
        }
        if (loc_.ok) {   // DWARF <= 4 .debug_loc: pairs + u16-length expression
            size_t p = 0;
            if (!list_offset(loc_, 0, *loc, die.offset_size, p)) return;
            const uint64_t all_ones =
                die.addr_size == 8 ? ~uint64_t(0) : uint64_t(0xffffffffu);
            for (int guard = 0; guard < 100000; ++guard) {
                uint64_t begin = 0, end = 0, len = 0;
                if (!rd(p, loc_.end, die.addr_size, begin) ||
                    !rd(p, loc_.end, die.addr_size, end))
                    return;
                if (begin == all_ones) continue;           // base selection
                if (begin == 0 && end == 0) return;        // end of list
                if (!rd(p, loc_.end, 2, len) || len > loc_.end - p) return;
                if (loc_expr_at(p, p + size_t(len), die, v)) return;
                p += size_t(len);
            }
        }
    }

    // ---- type graph resolution -------------------------------------------
    // Mutable caches: collect()/resolve() are const walks, but type
    // resolution memoises and records referenced definitions.
    mutable std::map<size_t, TypePtr> type_cache_;
    mutable std::set<size_t> type_in_progress_;
    mutable std::set<size_t> referenced_types_;
    mutable std::map<size_t, std::string> assigned_name_;
    mutable std::map<std::string, std::string> name_fingerprint_;
    mutable std::map<std::string, int64_t> enumerator_owner_;

    const Die* die_at(size_t off) const {
        auto it = dies_.find(off);
        return it == dies_.end() ? nullptr : &it->second;
    }

    // The DIE that carries the definition facts: a definition DIE often
    // points at its declaration via DW_AT_specification /
    // DW_AT_abstract_origin for name and type.
    const Die* spec_die(const Die& die) const {
        for (int ref_attr : {AT_specification, AT_abstract_origin}) {
            const Attr* r = die.at(ref_attr);
            if (r && r->has_u && r->is_ref)
                if (const Die* d = die_at(size_t(r->u))) return d;
        }
        return nullptr;
    }

    // DW_AT_type of a DIE, following specification when absent.
    bool type_ref_of(const Die& die, size_t& out, int depth = 0) const {
        if (depth > 8) return false;
        const Attr* a = die.at(AT_type);
        if (a && a->has_u && a->is_ref) {
            out = size_t(a->u);
            return true;
        }
        if (const Die* spec = spec_die(die)) return type_ref_of(*spec, out, depth + 1);
        return false;
    }

    uint64_t attr_u_or(const Die& die, int at, uint64_t fallback) const {
        uint64_t v = 0;
        if (attr_u(die, at, v)) return v;
        if (const Die* spec = spec_die(die))
            if (attr_u(*spec, at, v)) return v;
        return fallback;
    }

    // Structural fingerprint of a named type, for telling "the same
    // struct point from another CU" apart from "a different struct point
    // that happens to share the tag". References to other named types
    // contribute only kind+name, so recursive types terminate.
    std::string type_fingerprint(size_t off, int depth = 0) const {
        const Die* die = die_at(off);
        if (!die || depth > 12) return "?";
        std::string fp = std::to_string(die->tag) + ":" + die_name(*die) + ":" +
                         std::to_string(attr_u_or(*die, AT_byte_size, 0));
        size_t tref = 0;
        if (type_ref_of(*die, tref)) {
            const Die* t = die_at(tref);
            if (t && (t->tag == TAG_structure_type || t->tag == TAG_union_type ||
                      t->tag == TAG_class_type || t->tag == TAG_enumeration_type ||
                      t->tag == TAG_typedef))
                fp += "->" + std::to_string(t->tag) + ":" + die_name(*t);
            else
                fp += "->" + type_fingerprint(tref, depth + 1);
        }
        for (size_t child_off : die->children) {
            const Die* child = die_at(child_off);
            if (!child) continue;
            if (child->tag == TAG_member || child->tag == TAG_enumerator ||
                child->tag == TAG_subrange_type ||
                child->tag == TAG_formal_parameter) {
                fp += "|" + std::to_string(child->tag) + ":" + die_name(*child) +
                      ":" + std::to_string(attr_u_or(*child, AT_const_value, 0)) +
                      ":" + std::to_string(attr_u_or(*child, AT_data_member_location, 0)) +
                      ":" + std::to_string(attr_u_or(*child, AT_bit_size, 0));
                size_t cref = 0;
                if (type_ref_of(*child, cref)) {
                    const Die* ct = die_at(cref);
                    if (ct && (ct->tag == TAG_structure_type ||
                               ct->tag == TAG_union_type ||
                               ct->tag == TAG_class_type ||
                               ct->tag == TAG_enumeration_type ||
                               ct->tag == TAG_typedef))
                        fp += ":" + std::to_string(ct->tag) + ":" + die_name(*ct);
                    else
                        fp += ":" + type_fingerprint(cref, depth + 1);
                }
            }
        }
        return fp;
    }

    // The C name a named type DIE is emitted under: its own sanitised
    // name, suffixed when a *different* type already claimed that name.
    std::string assigned_type_name(size_t off, const std::string& raw_name,
                                   bool is_tag) const {
        auto it = assigned_name_.find(off);
        if (it != assigned_name_.end()) return it->second;
        std::string base = sanitise_ident(raw_name);
        std::string fp = type_fingerprint(off);
        // Tags (struct/union/enum) and ordinary names (typedefs,
        // enumerators) are separate C namespaces and may coincide.
        const std::string ns = is_tag ? "tag:" : "ord:";
        std::string chosen = base;
        for (int n = 1;; ++n) {
            auto owner = name_fingerprint_.find(ns + chosen);
            if (owner == name_fingerprint_.end()) {
                name_fingerprint_[ns + chosen] = fp;
                break;
            }
            if (owner->second == fp) break;  // same type, another CU
            chosen = base + "__" + std::to_string(n + 1);
        }
        assigned_name_[off] = chosen;
        return chosen;
    }

    TypePtr resolve_type_ref(size_t off, int depth = 0) const {
        if (depth > 32) return nullptr;
        auto cached = type_cache_.find(off);
        if (cached != type_cache_.end()) return cached->second;
        const Die* die = die_at(off);
        if (!die) return nullptr;
        if (!type_in_progress_.insert(off).second) return nullptr;  // cycle
        TypePtr node = resolve_type_die(*die, depth);
        type_in_progress_.erase(off);
        if (node) {
            node->die_off = off;
            type_cache_[off] = node;
        }
        return node;
    }

    // The type a DIE *refers to* via DW_AT_type; void when it records none
    // (a subprogram/pointer with no type is void / void* in C).
    TypePtr referred_type(const Die& die, int depth) const {
        size_t tref = 0;
        if (type_ref_of(die, tref))
            if (TypePtr t = resolve_type_ref(tref, depth + 1)) return t;
        auto node = std::make_shared<TypeNode>();
        node->kind = DwarfTypeKind::Void;
        node->name = "void";
        return node;
    }

    std::vector<DwarfFieldInfo> aggregate_fields(const Die& die, int depth) const {
        std::vector<DwarfFieldInfo> fields;
        for (size_t child_off : die.children) {
            const Die* child = die_at(child_off);
            if (!child) continue;
            if (child->tag == TAG_inheritance) {
                // C++ base subobject: emitted as a leading field so layout
                // and size survive in C.
                TypePtr base = referred_type(*child, depth + 1);
                DwarfFieldInfo f;
                f.name = "__base_" + sanitise_ident(die_name(*child).empty()
                                                        ? abstract_type(base)
                                                        : die_name(*child));
                f.type = abstract_type(base);
                f.declaration = declare_type(base, f.name);
                f.offset = attr_u_or(*child, AT_data_member_location, 0);
                fields.push_back(std::move(f));
                continue;
            }
            if (child->tag != TAG_member) continue;
            if (is_declaration(*child)) continue;  // static data member decl
            TypePtr ft = referred_type(*child, depth + 1);
            DwarfFieldInfo f;
            f.name = sanitise_ident(die_name(*child));
            f.type = abstract_type(ft);
            // DW_AT_data_member_location is a constant or an exprloc
            // DW_OP_plus_uconst <offset>.
            const Attr* loc = child->at(AT_data_member_location);
            if (loc && loc->has_u && !loc->is_ref) {
                f.offset = loc->u;
            } else if (loc && loc->has_block && loc->block.size() >= 2 &&
                       loc->block[0] == DW_OP_plus_uconst) {
                uint64_t v = 0;
                int sh = 0;
                for (size_t i = 1; i < loc->block.size() && sh < 64; ++i) {
                    v |= uint64_t(loc->block[i] & 0x7f) << sh;
                    sh += 7;
                    if (!(loc->block[i] & 0x80)) break;
                }
                f.offset = v;
            }
            if (f.name.empty() &&
                f.type.find('{') == std::string::npos)
                f.name = "__anon_" + std::to_string(f.offset);
            const uint64_t bit_size = attr_u_or(*child, AT_bit_size, 0);
            if (bit_size) {
                f.is_bitfield = true;
                f.bit_size = bit_size;
                uint64_t dbo = 0;
                if (attr_u(*child, AT_data_bit_offset, dbo))
                    f.bit_offset = int64_t(dbo);
                f.declaration = declare_type(ft, f.name) + " : " +
                                std::to_string(bit_size);
            } else {
                f.declaration = declare_type(ft, f.name);
            }
            fields.push_back(std::move(f));
        }
        return fields;
    }

    std::vector<DwarfEnumeratorInfo> enum_values(const Die& die) const {
        std::vector<DwarfEnumeratorInfo> values;
        for (size_t child_off : die.children) {
            const Die* child = die_at(child_off);
            if (!child || child->tag != TAG_enumerator) continue;
            DwarfEnumeratorInfo e;
            e.name = sanitise_ident(die_name(*child));
            const Attr* cv = child->at(AT_const_value);
            if (cv && cv->has_u) e.value = int64_t(cv->u);
            if (!e.name.empty()) values.push_back(std::move(e));
        }
        return values;
    }

    TypePtr resolve_type_die(const Die& die, int depth) const {
        auto node = std::make_shared<TypeNode>();
        switch (die.tag) {
            case TAG_base_type: {
                TypePtr base = base_type_node(
                    die_name(die), attr_u_or(die, AT_encoding, 0),
                    attr_u_or(die, AT_byte_size, 0));
                return base;
            }
            case TAG_pointer_type:
            case TAG_reference_type:
            case TAG_rvalue_reference_type:
            case TAG_ptr_to_member_type: {
                node->kind = die.tag == TAG_pointer_type ||
                                     die.tag == TAG_ptr_to_member_type
                                 ? DwarfTypeKind::Pointer
                                 : DwarfTypeKind::Reference;
                node->byte_size = attr_u_or(die, AT_byte_size, die.addr_size);
                node->child = referred_type(die, depth);
                return node;
            }
            case TAG_const_type:
            case TAG_volatile_type:
            case TAG_restrict_type:
            case TAG_atomic_type: {
                TypePtr inner = referred_type(die, depth);
                const char* qual = die.tag == TAG_const_type    ? "const"
                                   : die.tag == TAG_volatile_type ? "volatile"
                                   : die.tag == TAG_restrict_type ? "restrict"
                                                                  : "_Atomic";
                // `const int x[4]` is recorded as const(array(const int)):
                // the qualifier already on the element is the same fact,
                // spelling it twice ("const const int") is not C.
                if (inner->kind == DwarfTypeKind::Qualified &&
                    inner->qualifier == qual)
                    return inner;
                if (inner->kind == DwarfTypeKind::Array && inner->child &&
                    inner->child->kind == DwarfTypeKind::Qualified &&
                    inner->child->qualifier == qual)
                    return inner;
                if (inner->kind == DwarfTypeKind::Pointer ||
                    inner->kind == DwarfTypeKind::Reference) {
                    // const pointer, not pointer-to-const: "char * const p".
                    auto copy = std::make_shared<TypeNode>(*inner);
                    copy->qualifier = qual;
                    copy->is_const = die.tag == TAG_const_type;
                    return copy;
                }
                node->kind = DwarfTypeKind::Qualified;
                node->qualifier = qual;
                node->is_const = die.tag == TAG_const_type;
                node->child = inner;
                node->byte_size = inner->byte_size;
                node->is_signed = inner->is_signed;
                return node;
            }
            case TAG_typedef: {
                const std::string raw = die_name(die);
                TypePtr inner = referred_type(die, depth);
                if (raw.empty()) return inner;
                node->kind = DwarfTypeKind::Typedef;
                node->name = assigned_type_name(die.off, raw, false);
                node->child = inner;
                node->byte_size = inner->byte_size;
                node->is_signed = inner->is_signed;
                if (!is_header_typedef(node->name))
                    referenced_types_.insert(die.off);
                return node;
            }
            case TAG_structure_type:
            case TAG_union_type:
            case TAG_class_type: {
                const bool is_union = die.tag == TAG_union_type;
                node->kind = is_union ? DwarfTypeKind::Union : DwarfTypeKind::Struct;
                node->byte_size = attr_u_or(die, AT_byte_size, 0);
                const std::string raw = die_name(die);
                if (raw.empty()) {
                    // Anonymous aggregate: spelled inline with its fields.
                    node->fields = aggregate_fields(die, depth);
                    std::string spelling = is_union ? "union {" : "struct {";
                    for (const DwarfFieldInfo& f : node->fields)
                        spelling += " " + f.declaration + ";";
                    spelling += " }";
                    node->name = spelling;
                } else {
                    node->name = std::string(is_union ? "union " : "struct ") +
                                 assigned_type_name(die.off, raw, true);
                    referenced_types_.insert(die.off);
                }
                return node;
            }
            case TAG_enumeration_type: {
                node->kind = DwarfTypeKind::Enum;
                size_t tref = 0;
                TypePtr underlying;
                if (type_ref_of(die, tref)) underlying = resolve_type_ref(tref, depth + 1);
                node->child = underlying;
                node->byte_size = attr_u_or(
                    die, AT_byte_size, underlying ? underlying->byte_size : 4);
                node->is_signed = underlying ? underlying->is_signed : true;
                const std::string raw = die_name(die);
                if (raw.empty()) {
                    node->enumerators = enum_values(die);
                    std::string spelling = "enum {";
                    bool first = true;
                    for (const DwarfEnumeratorInfo& e : node->enumerators) {
                        spelling += first ? " " : ", ";
                        first = false;
                        spelling += e.name + " = " + std::to_string(e.value);
                    }
                    spelling += " }";
                    node->name = spelling;
                } else {
                    node->name = "enum " + assigned_type_name(die.off, raw, true);
                    referenced_types_.insert(die.off);
                }
                return node;
            }
            case TAG_array_type: {
                TypePtr elem = referred_type(die, depth);
                // One subrange child per dimension, outermost first.
                std::vector<std::pair<bool, uint64_t>> dims;
                for (size_t child_off : die.children) {
                    const Die* child = die_at(child_off);
                    if (!child || child->tag != TAG_subrange_type) continue;
                    uint64_t count = 0;
                    if (attr_u(*child, AT_count, count)) {
                        dims.emplace_back(true, count);
                    } else {
                        const Attr* ub = child->at(AT_upper_bound);
                        if (ub && ub->has_u && !ub->is_ref)
                            dims.emplace_back(true, ub->u + 1);
                        else
                            dims.emplace_back(false, 0);  // VLA / flexible
                    }
                }
                if (dims.empty()) dims.emplace_back(false, 0);
                TypePtr result = elem;
                uint64_t total = elem->byte_size;
                for (size_t i = dims.size(); i-- > 0;) {
                    auto arr = std::make_shared<TypeNode>();
                    arr->kind = DwarfTypeKind::Array;
                    arr->child = result;
                    arr->array_sized = dims[i].first;
                    arr->array_len = dims[i].second;
                    arr->is_signed = elem->is_signed;
                    total = dims[i].first ? total * dims[i].second : 0;
                    arr->byte_size = total;
                    result = arr;
                }
                return result;
            }
            case TAG_subroutine_type: {
                node->kind = DwarfTypeKind::Function;
                node->child = referred_type(die, depth);  // return type
                for (size_t child_off : die.children) {
                    const Die* child = die_at(child_off);
                    if (!child) continue;
                    if (child->tag == TAG_formal_parameter)
                        node->params.push_back(referred_type(*child, depth + 1));
                    else if (child->tag == TAG_unspecified_parameters)
                        node->variadic = true;
                }
                return node;
            }
            default: {
                // Unknown type tag (shared, interface, ...): follow its
                // DW_AT_type when present, else give up cleanly.
                size_t tref = 0;
                if (type_ref_of(die, tref))
                    return resolve_type_ref(tref, depth + 1);
                return nullptr;
            }
        }
    }

    // Fill a variable's type facts from its DW_AT_type. Adoption facts
    // (signedness, pointer/float/aggregate) unwrap qualifiers and
    // typedefs: a `score_t` local is a signed 4-byte int underneath.
    void fill_var_type(const Die& die, DwarfVarInfo& v) const {
        size_t tref = 0;
        if (!type_ref_of(die, tref)) return;
        TypePtr node = resolve_type_ref(tref);
        if (!node) return;
        v.type = abstract_type(node);
        v.declaration = v.name.empty() ? v.type
                                       : declare_type(node, sanitise_ident(v.name));
        v.kind = node->kind;
        v.byte_size = node->byte_size;
        TypePtr core = node;
        while (core && (core->kind == DwarfTypeKind::Qualified ||
                        core->kind == DwarfTypeKind::Typedef)) {
            if (core->is_const) v.is_const = true;
            core = core->child;
        }
        if (!core) return;
        v.is_signed = core->is_signed;
        v.is_pointer = core->kind == DwarfTypeKind::Pointer ||
                       core->kind == DwarfTypeKind::Reference;
        v.is_float = core->kind == DwarfTypeKind::Float;
        v.is_aggregate = core->kind == DwarfTypeKind::Struct ||
                         core->kind == DwarfTypeKind::Union;
        v.is_array = core->kind == DwarfTypeKind::Array;
        if (core->is_const) v.is_const = true;
    }

    // Build definitions for every named type the recovered variables,
    // returns and globals reached, expanding through fields/underlying
    // types until the set is closed. Definitions are ordered so a type
    // used by value is defined before its user where the graph allows;
    // c_declarations() additionally forward-declares every tag, so
    // pointer cycles (struct node { struct node *next; }) compile in
    // any order.
    void build_type_decls() {
        std::map<std::string, DwarfTypeDecl> by_name;
        std::set<size_t> done;
        // Worklist: building a definition can reference more types.
        for (;;) {
            std::vector<size_t> pending;
            for (size_t off : referenced_types_)
                if (!done.count(off)) pending.push_back(off);
            if (pending.empty()) break;
            for (size_t off : pending) {
                done.insert(off);
                const Die* die = die_at(off);
                if (!die) continue;
                DwarfTypeDecl decl;
                decl.byte_size = attr_u_or(*die, AT_byte_size, 0);
                if (die->tag == TAG_structure_type || die->tag == TAG_union_type ||
                    die->tag == TAG_class_type) {
                    const bool is_union = die->tag == TAG_union_type;
                    decl.kind = is_union ? DwarfTypeKind::Union : DwarfTypeKind::Struct;
                    decl.name = assigned_type_name(off, die_name(*die), true);
                    decl.fields = aggregate_fields(*die, 0);
                    if (!decl.fields.empty()) {
                        decl.has_definition = true;
                        decl.c_definition =
                            std::string(is_union ? "union " : "struct ") + decl.name +
                            " {\n";
                        for (const DwarfFieldInfo& f : decl.fields)
                            decl.c_definition += "    " + f.declaration + ";\n";
                        decl.c_definition += "};";
                    } else if (!is_declaration(*die) && decl.byte_size > 0) {
                        // Sized but fieldless (opaque): preserve the size
                        // so by-value uses keep their layout.
                        decl.has_definition = true;
                        decl.c_definition =
                            std::string(is_union ? "union " : "struct ") + decl.name +
                            " { unsigned char __binoryx_opaque[" +
                            std::to_string(decl.byte_size) + "]; };";
                    }
                } else if (die->tag == TAG_enumeration_type) {
                    decl.kind = DwarfTypeKind::Enum;
                    decl.name = assigned_type_name(off, die_name(*die), true);
                    size_t tref = 0;
                    if (type_ref_of(*die, tref))
                        if (TypePtr u = resolve_type_ref(tref))
                            decl.underlying = abstract_type(u);
                    decl.enumerators = enum_values(*die);
                    // Enumerator names live in the ordinary namespace: a
                    // later enum reusing a name for a different value is
                    // renamed in the definition, never silently merged.
                    for (DwarfEnumeratorInfo& e : decl.enumerators) {
                        auto owner = enumerator_owner_.find(e.name);
                        if (owner == enumerator_owner_.end()) {
                            enumerator_owner_[e.name] = e.value;
                        } else if (owner->second != e.value) {
                            std::string renamed = e.name + "__" + decl.name;
                            e.name = renamed;
                            enumerator_owner_[renamed] = e.value;
                        }
                    }
                    if (!decl.enumerators.empty()) {
                        decl.has_definition = true;
                        decl.c_definition = "enum " + decl.name + " {";
                        bool first = true;
                        for (const DwarfEnumeratorInfo& e : decl.enumerators) {
                            decl.c_definition += first ? " " : ", ";
                            first = false;
                            decl.c_definition +=
                                e.name + " = " + std::to_string(e.value);
                        }
                        decl.c_definition += " };";
                    }
                } else if (die->tag == TAG_typedef) {
                    decl.kind = DwarfTypeKind::Typedef;
                    decl.name = assigned_type_name(off, die_name(*die), false);
                    if (is_header_typedef(decl.name)) continue;
                    TypePtr inner = referred_type(*die, 0);
                    decl.underlying = abstract_type(inner);
                    decl.byte_size = inner->byte_size;
                    decl.has_definition = true;
                    decl.c_definition =
                        "typedef " + declare_type(inner, decl.name) + ";";
                } else {
                    continue;
                }
                const std::string key =
                    std::string(decl.kind == DwarfTypeKind::Typedef ? "ord:" : "tag:") +
                    decl.name;
                auto existing = by_name.find(key);
                if (existing == by_name.end() ||
                    (!existing->second.has_definition && decl.has_definition)) {
                    by_name[key] = std::move(decl);
                }
            }
        }
        // Dependencies: emitted names used in each definition text,
        // found by tokenising each definition once (linear, not pairwise),
        // recording whether each use is by value or only through a
        // pointer.
        std::map<std::string, std::map<std::string, bool>> deps;
        {
            std::set<std::string> all_names;
            for (const auto& [key, decl] : by_name) all_names.insert(decl.name);
            for (const auto& [key, decl] : by_name) {
                const std::string& text = decl.c_definition;
                size_t i = 0;
                while (i < text.size()) {
                    if (!(std::isalnum((unsigned char)text[i]) || text[i] == '_')) {
                        ++i;
                        continue;
                    }
                    size_t j = i;
                    while (j < text.size() &&
                           (std::isalnum((unsigned char)text[j]) || text[j] == '_'))
                        ++j;
                    const std::string token = text.substr(i, j - i);
                    size_t k = j;
                    while (k < text.size() && text[k] == ' ') ++k;
                    const bool pointer_use = k < text.size() && text[k] == '*';
                    if (token != decl.name && all_names.count(token)) {
                        bool& by_value = deps[key][token];
                        if (!pointer_use) by_value = true;
                    }
                    i = j;
                }
            }
        }
        // Emission order in two phases. Phase 0: enums and typedefs whose
        // definition needs only declared names (tag aliases, scalar and
        // pointer/function-pointer typedefs). Phase 1: struct/union
        // definitions and aggregate/array typedefs, whose fields need
        // complete types for by-value uses. A single topological order
        // over all names cycles on mutually referencing structs
        // (CPython's PyObject/PyTypeObject/PyNumberMethods cluster:
        // struct _object holds a PyTypeObject*, the _typeobject holds a
        // PyNumberMethods*, and PyNumberMethods holds unaryfunc fields
        // returning PyObject*), and breaking the cycle by name emitted
        // definitions before typedefs they use, which does not compile.
        // Tag uses through a pointer need no edge at all:
        // c_declarations() forward-declares every tag. Typedef names
        // always need an edge (C has no typedef forward declaration).
        std::map<std::string, int> phase;
        for (const auto& [key, decl] : by_name) {
            int ph = 1;
            if (decl.kind == DwarfTypeKind::Enum) ph = 0;
            if (decl.kind == DwarfTypeKind::Typedef &&
                decl.c_definition.find('{') == std::string::npos &&
                decl.underlying.find('[') == std::string::npos)
                ph = 0;
            phase[key] = ph;
        }
        // A phase-0 typedef that names a phase-1 typedef (a function
        // pointer taking an aggregate typedef) is promoted after it.
        for (bool changed = true; changed;) {
            changed = false;
            for (const auto& [key, decl] : by_name) {
                if (phase[key] != 0) continue;
                for (const auto& [dep, by_value] : deps[key]) {
                    (void)by_value;
                    auto it = by_name.find("ord:" + dep);
                    if (it != by_name.end() && phase[it->first] == 1) {
                        phase[key] = 1;
                        changed = true;
                        break;
                    }
                }
            }
        }
        std::vector<std::string> order;
        std::set<std::string> emitted;
        for (int ph = 0; ph <= 1; ++ph) {
            for (size_t guard = 0; guard <= by_name.size(); ++guard) {
                bool progress = false;
                for (const auto& [key, decl] : by_name) {
                    if (emitted.count(key) || phase[key] != ph) continue;
                    bool ready = true;
                    for (const auto& [dep, by_value] : deps[key]) {
                        const std::string dep_tag = "tag:" + dep;
                        const std::string dep_ord = "ord:" + dep;
                        // Typedef name: must be declared first, unless it
                        // is a later phase (promoted above where the
                        // dependency is real; a remaining later-phase
                        // reference is a cycle C cannot express).
                        if (dep_ord != key && by_name.count(dep_ord) &&
                            phase[dep_ord] <= ph && !emitted.count(dep_ord))
                            ready = false;
                        // A by-value use of a tag-alias typedef
                        // (`PyObject ob_base;`) needs the aliased tag's
                        // complete definition, not just the alias.
                        if (by_value && by_name.count(dep_ord)) {
                            const std::string& under =
                                by_name[dep_ord].underlying;
                            for (const char* kw : {"struct ", "union "}) {
                                const size_t n =
                                    std::char_traits<char>::length(kw);
                                if (under.rfind(kw, 0) != 0 ||
                                    under.find('*') != std::string::npos)
                                    continue;
                                std::string tag = under.substr(n);
                                const size_t sp = tag.find_first_of(" [");
                                if (sp != std::string::npos) tag.erase(sp);
                                const std::string dep_alias_tag =
                                    "tag:" + tag;
                                if (dep_alias_tag != key &&
                                    by_name.count(dep_alias_tag) &&
                                    phase[dep_alias_tag] <= ph &&
                                    !emitted.count(dep_alias_tag))
                                    ready = false;
                            }
                        }
                        // Tag: only a by-value use needs the complete
                        // definition; a tag-alias typedef needs only the
                        // forward declaration.
                        const bool tag_alias =
                            decl.kind == DwarfTypeKind::Typedef &&
                            (decl.underlying.rfind("struct ", 0) == 0 ||
                             decl.underlying.rfind("union ", 0) == 0 ||
                             decl.underlying.rfind("enum ", 0) == 0) &&
                            decl.underlying.find('*') == std::string::npos &&
                            decl.underlying.find('[') == std::string::npos;
                        if (by_value && !tag_alias && dep_tag != key &&
                            by_name.count(dep_tag) && phase[dep_tag] <= ph &&
                            !emitted.count(dep_tag))
                            ready = false;
                    }
                    if (!ready) continue;
                    emitted.insert(key);
                    order.push_back(key);
                    progress = true;
                }
                if (!progress) break;
            }
            // Cycle leftovers keep name order and rely on the forward
            // declarations.
            for (const auto& [key, decl] : by_name)
                if (!emitted.count(key) && phase[key] == ph) {
                    emitted.insert(key);
                    order.push_back(key);
                }
        }
        for (const std::string& key : order)
            out_.types.push_back(std::move(by_name[key]));
    }

    mutable std::map<std::string, std::vector<size_t>> global_index_;

    // CU-level variables (globals, statics, namespace variables), with
    // address and type. Subprogram locals are collect()'s job.
    void collect_globals(const Die& die, int depth = 0) {
        if (depth > 12) return;
        for (size_t child_off : die.children) {
            const Die* child = die_at(child_off);
            if (!child) continue;
            if (child->tag == TAG_subprogram ||
                child->tag == TAG_inlined_subroutine)
                continue;
            if (child->tag == TAG_variable) {
                if (is_declaration(*child)) continue;
                DwarfVarInfo v;
                v.name = die_name(*child);
                if (v.name.empty()) continue;
                v.is_external = attr_u_or(*child, AT_external, 0) != 0;
                read_location(*child, v);
                fill_var_type(*child, v);
                // Dedupe across CUs: same name+address is one object;
                // keep the entry that knows its address/type.
                bool merged = false;
                for (size_t idx : global_index_[v.name]) {
                    DwarfVarInfo& g = out_.globals[idx];
                    if (g.has_address && v.has_address && g.address != v.address)
                        continue;
                    if (!g.has_address && v.has_address) g = v;
                    else if (g.type.empty() && !v.type.empty()) g = v;
                    merged = true;
                    break;
                }
                if (!merged) {
                    global_index_[v.name].push_back(out_.globals.size());
                    out_.globals.push_back(std::move(v));
                }
                continue;
            }
            collect_globals(*child, depth + 1);
        }
    }

    // ---- the function table ---------------------------------------------
    void resolve() {
        size_t subprograms = 0, with_pc = 0;
        for (const auto& [off, die] : dies_) {
            if (die.tag != TAG_subprogram) continue;
            ++subprograms;
            if (is_declaration(die)) continue;
            uint64_t low = 0;
            if (!attr_u(die, AT_low_pc, low) || low == 0)
                if (!attr_u(die, AT_entry_pc, low) || low == 0)
                    low = first_range_start(die);   // hot/cold-split function
            if (low == 0) continue;   // no code here
            ++with_pc;
            DwarfFuncInfo fn;
            fn.name = die_name(die);
            {
                TypePtr ret = referred_type(die, 0);
                fn.return_type = abstract_type(ret);
                fn.return_byte_size = ret->byte_size;
                TypePtr core = ret;
                while (core && (core->kind == DwarfTypeKind::Qualified ||
                                core->kind == DwarfTypeKind::Typedef))
                    core = core->child;
                if (core) {
                    fn.return_is_signed = core->is_signed;
                    fn.return_is_pointer =
                        core->kind == DwarfTypeKind::Pointer ||
                        core->kind == DwarfTypeKind::Reference;
                    fn.return_is_float = core->kind == DwarfTypeKind::Float;
                }
                for (size_t child_off : die.children) {
                    const Die* child = die_at(child_off);
                    if (child && child->tag == TAG_unspecified_parameters)
                        fn.is_variadic = true;
                }
            }
            collect(die, fn);
            auto ins = out_.by_entry.find(low);
            if (ins == out_.by_entry.end() || ins->second.vars.size() < fn.vars.size())
                out_.by_entry[low] = std::move(fn);
        }
        TR("resolve: %zu subprogram DIE(s), %zu with a code address", subprograms, with_pc);

        for (const auto& [off, die] : dies_) {
            if (die.tag != TAG_compile_unit) continue;
            const std::string producer = attr_str(die, AT_producer);
            if (!producer.empty()) out_.producer = producer;
            const std::string lang = language_name(die);
            if (!lang.empty()) out_.language = lang;
            collect_globals(die);
        }
        build_type_decls();
        TR("resolve: %zu global(s), %zu type definition(s)",
           out_.globals.size(), out_.types.size());
    }

    static std::string language_name(const Die& die) {
        const Attr* a = die.at(AT_language);
        if (!a || !a->has_u) return {};
        switch (a->u) {
            case 0x01: return "C89";
            case 0x02: return "C";
            case 0x0c: return "C99";
            case 0x1d: return "C11";
            case 0x2c: return "C17";
            case 0x04: return "C++";
            case 0x21: return "C++11";
            case 0x2a: return "C++14";
            case 0x2b: return "C++17";
            case 0x20: return "C++20";
            default: break;
        }
        char buf[16];
        snprintf(buf, sizeof(buf), "0x%llx", (unsigned long long)a->u);
        return buf;
    }

    // Walk a subprogram's descendants, collecting named parameters and locals.
    // Lexical blocks are descended into; nested functions are not.
    void collect(const Die& die, DwarfFuncInfo& fn, int depth = 0,
                 bool in_inline = false) const {
        if (depth > 8) return;
        for (size_t child : die.children) {
            auto it = dies_.find(child);
            if (it == dies_.end()) continue;
            const Die& d = it->second;
            switch (d.tag) {
                case TAG_subprogram:
                    continue;   // a nested function, not a local of this one
                case TAG_formal_parameter:
                case TAG_variable: {
                    if (is_declaration(d)) break;
                    DwarfVarInfo v;
                    v.name = die_name(d);
                    // A parameter of an inlined subroutine is not a
                    // parameter of this function: it must not pollute the
                    // signature list (position matching would name the
                    // wrong argument). With a frame slot it is still a
                    // useful named local; without one it is dropped.
                    v.is_param = d.tag == TAG_formal_parameter && !in_inline;
                    read_location(d, v);
                    fill_var_type(d, v);
                    if (in_inline && d.tag == TAG_formal_parameter &&
                        !v.has_fbreg && !v.has_address)
                        break;
                    if (!v.name.empty() || v.is_param)
                        fn.vars.push_back(std::move(v));
                    break;
                }
                default:
                    collect(d, fn, depth + 1,
                            in_inline || d.tag == TAG_inlined_subroutine);
                    break;
            }
        }
    }
};

}  // namespace

std::string DwarfInfo::c_declarations() const {
    if (types.empty()) return {};
    std::string out =
        "/* Type definitions recovered from DWARF debug information. */\n";
    for (const DwarfTypeDecl& decl : types) {
        if (decl.kind == DwarfTypeKind::Struct)
            out += "struct " + decl.name + ";\n";
        else if (decl.kind == DwarfTypeKind::Union)
            out += "union " + decl.name + ";\n";
    }
    for (const DwarfTypeDecl& decl : types)
        if (decl.has_definition) out += decl.c_definition + "\n";
    return out;
}

DwarfInfo read_dwarf(const Binary& bin) {
    Reader r(bin);
    return r.run();
}

}  // namespace binoryx
