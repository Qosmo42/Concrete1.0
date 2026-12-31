// BINORYX — .eh_frame reader.
// SPDX-License-Identifier: MIT

#include "binoryx/binary/eh_frame.hpp"

#include <algorithm>
#include <cstring>

namespace binoryx {
namespace {

// DW_EH_PE encodings, only the ones that occur for pc_begin/pc_range.
enum : uint8_t {
    PE_absptr = 0x00,
    PE_uleb128 = 0x01,
    PE_udata2 = 0x02,
    PE_udata4 = 0x03,
    PE_udata8 = 0x04,
    PE_sleb128 = 0x09,
    PE_sdata2 = 0x0a,
    PE_sdata4 = 0x0b,
    PE_sdata8 = 0x0c,
    PE_omit = 0xff,
    PE_pcrel = 0x10,
    PE_indirect = 0x80,
};

struct Cursor {
    const uint8_t* d;
    size_t p;
    size_t end;
    bool ok() const { return p <= end; }
    uint8_t u8() {
        if (p >= end) { p = end + 1; return 0; }
        return d[p++];
    }
    uint32_t u32() {
        if (p + 4 > end) { p = end + 1; return 0; }
        const uint32_t v = uint32_t(d[p]) | (uint32_t(d[p + 1]) << 8) | (uint32_t(d[p + 2]) << 16) |
                           (uint32_t(d[p + 3]) << 24);
        p += 4;
        return v;
    }
    uint64_t u64() {
        if (p + 8 > end) { p = end + 1; return 0; }
        uint64_t v = 0;
        for (int i = 0; i < 8; ++i) v |= uint64_t(d[p + size_t(i)]) << (8 * i);
        p += 8;
        return v;
    }
    uint64_t uleb() {
        uint64_t v = 0;
        int sh = 0;
        while (p < end && sh < 64) {
            const uint8_t c = d[p++];
            v |= uint64_t(c & 0x7f) << sh;
            if (!(c & 0x80)) break;
            sh += 7;
        }
        return v;
    }
    int64_t sleb() {
        int64_t v = 0;
        int sh = 0;
        uint8_t c = 0;
        while (p < end && sh < 64) {
            c = d[p++];
            v |= int64_t(c & 0x7f) << sh;
            sh += 7;
            if (!(c & 0x80)) break;
        }
        if (sh < 64 && (c & 0x40)) v |= -(int64_t(1) << sh);
        return v;
    }
    void skip(size_t n) { p = std::min(p + n, end); }
};

// Read one encoded pointer. `field_addr` is the virtual address of the field
// itself, needed for pcrel encodings.
uint64_t read_encoded(Cursor& c, uint8_t enc, uint64_t field_addr, bool& ok) {
    if (enc == PE_omit) { ok = true; return 0; }
    const uint8_t fmt = enc & 0x0f;
    const bool pcrel = (enc & PE_pcrel) != 0;
    uint64_t value = 0;
    switch (fmt) {
        case PE_absptr: value = c.u64(); break;
        case PE_uleb128: value = c.uleb(); break;
        case PE_udata2: value = uint64_t(c.u8()) | (uint64_t(c.u8()) << 8); break;
        case PE_udata4: value = c.u32(); break;
        case PE_udata8: value = c.u64(); break;
        case PE_sleb128: value = uint64_t(c.sleb()); break;
        case PE_sdata2: {
            const uint64_t raw = uint64_t(c.u8()) | (uint64_t(c.u8()) << 8);
            value = uint64_t(int64_t(int16_t(uint16_t(raw))));
            break;
        }
        case PE_sdata4: value = uint64_t(int64_t(int32_t(c.u32()))); break;
        case PE_sdata8: value = c.u64(); break;
        default: ok = false; return 0;
    }
    ok = c.ok();
    if (pcrel) value += field_addr;
    return value;
}

struct Cie {
    bool valid = false;
    uint8_t fde_encoding = PE_absptr;
    bool has_z = false;
};

}  // namespace

std::vector<UnwindRange> read_eh_frame(const Binary& bin) {
    std::vector<UnwindRange> out;
    const Section* sec = nullptr;
    for (const auto& s : bin.sections)
        if (s.name == ".eh_frame") sec = &s;
    if (!sec || sec->size < 8 || sec->type == 8) return out;
    const uint8_t* base = bin.vaddr_to_ptr(sec->addr, 1);
    if (!base) return out;

    size_t limit = sec->size;
    if (sec->offset < bin.image_size())
        limit = std::min(limit, bin.image_size() - size_t(sec->offset));
    else
        return out;

    std::vector<std::pair<uint64_t, Cie>> cies;   // offset within the section -> CIE
    size_t pos = 0;
    while (pos + 4 <= limit) {
        const size_t rec_start = pos;
        Cursor len_c{base, pos, limit};
        const uint32_t length = len_c.u32();
        if (!len_c.ok() || length == 0) break;
        const size_t body = len_c.p;
        if (body + length > limit) break;
        Cursor c{base, body, body + length};
        const uint32_t id = c.u32();
        if (!c.ok()) break;

        if (id == 0) {
            // A CIE: record its FDE encoding for the FDEs that point back at it.
            Cie cie;
            const uint8_t version = c.u8();
            (void)version;
            std::string aug;
            while (c.p < c.end && c.d[c.p]) aug.push_back(char(c.d[c.p++]));
            ++c.p;
            cie.has_z = !aug.empty() && aug[0] == 'z';
            (void)c.uleb();   // code alignment
            (void)c.sleb();   // data alignment
            if (version == 1) {
                (void)c.u8();  // return address register
            } else {
                (void)c.uleb();
            }
            if (cie.has_z) {
                const uint64_t aug_len = c.uleb();
                const size_t aug_end = std::min(c.p + size_t(aug_len), c.end);
                // Walk the augmentation characters that carry data.
                Cursor a{base, c.p, aug_end};
                for (size_t k = 1; k < aug.size(); ++k) {
                    if (aug[k] == 'R') {
                        cie.fde_encoding = a.u8();
                    } else if (aug[k] == 'P') {
                        (void)a.u8();     // personality encoding
                        const uint64_t field_addr = sec->addr + a.p;
                        bool ok = true;
                        (void)read_encoded(a, 0x1b, field_addr, ok);
                    } else if (aug[k] == 'L') {
                        (void)a.u8();
                    } else if (aug[k] == 'S') {
                        // signal frame marker: no data
                    } else {
                        break;   // unknown: stop rather than misparse
                    }
                }
                c.p = aug_end;
            }
            cie.valid = true;
            cies.emplace_back(rec_start, cie);
        } else {
            // An FDE: the id is the distance back to its CIE.
            const size_t cie_off = (rec_start + 4) - uint64_t(id);
            const Cie* cie = nullptr;
            for (const auto& [off, k] : cies)
                if (off == cie_off) { cie = &k; break; }
            if (!cie || !cie->valid) break;
            const uint64_t field_addr = sec->addr + c.p;
            bool ok = true;
            const uint64_t pc_begin = read_encoded(c, cie->fde_encoding, field_addr, ok);
            if (!ok) break;
            const uint64_t pc_range =
                read_encoded(c, uint8_t(cie->fde_encoding & 0x0f), sec->addr + c.p, ok);
            if (!ok) break;
            if (pc_begin != 0 && pc_range != 0 && pc_range < (1u << 24)) {
                UnwindRange r;
                r.start = pc_begin;
                r.size = pc_range;
                out.push_back(r);
            }
        }
        pos = body + length;
        if (pos <= rec_start) break;   // no forward progress
    }
    std::sort(out.begin(), out.end(),
              [](const UnwindRange& a, const UnwindRange& b) { return a.start < b.start; });
    out.erase(std::unique(out.begin(), out.end(),
                          [](const UnwindRange& a, const UnwindRange& b) {
                              return a.start == b.start && a.size == b.size;
                          }),
              out.end());
    return out;
}

}  // namespace binoryx
