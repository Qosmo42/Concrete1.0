// BINORYX — native unit tests (self-contained, no external framework).
// SPDX-License-Identifier: MIT
//
// usage: binoryx_native_tests [fixture.so ...]
// Fixtures are optional; tests that need one are skipped when none is given.

#include <cstdio>
#include <cstring>
#include <map>
#include <string>
#include <vector>

#include "binoryx/analysis/ssa.hpp"
#include "binoryx/binary/loader.hpp"
#include "binoryx/codegen/c_codegen.hpp"
#include "binoryx/decompiler/decompiler.hpp"
#include "binoryx/decompiler/decompiler.hpp"

namespace {

int g_pass = 0;
int g_fail = 0;
int g_skip = 0;
std::string g_current;

void check(bool cond, const std::string& what) {
    if (cond) {
        ++g_pass;
    } else {
        ++g_fail;
        std::printf("  FAIL [%s] %s\n", g_current.c_str(), what.c_str());
    }
}

void skip(const std::string& what) {
    ++g_skip;
    (void)what;
}

#define TEST(name)                 \
    g_current = (name);            \
    std::printf("- %s\n", g_current.c_str());

bool contains(const std::string& hay, const std::string& needle) {
    return hay.find(needle) != std::string::npos;
}

}  // namespace

int main(int argc, char** argv) {
    std::vector<std::string> fixtures;
    for (int i = 1; i < argc; ++i) fixtures.push_back(argv[i]);

    std::printf("BINORYX native tests (engine %s)\n", BINORYX_VERSION);

    TEST("version_is_non_empty") { check(std::strlen(BINORYX_VERSION) > 0, "version string"); }

    TEST("capabilities_matrix_well_formed") {
        auto rows = binoryx::capability_matrix();
        check(rows.size() > 10, "capability rows present");
        bool has_aarch64 = false, has_lifting = false;
        for (const auto& r : rows) {
            if (!r.aarch64.empty()) has_aarch64 = true;
            if (r.stage.find("lifting") != std::string::npos) has_lifting = true;
            check(!r.stage.empty(), "row has a stage name");
        }
        check(has_aarch64, "aarch64 column filled");
        check(has_lifting, "lifting row present");
    }

    TEST("loader_rejects_missing_file") {
        binoryx::DiagnosticSink diag;
        auto bin = binoryx::load_binary("/nonexistent/does-not-exist", diag);
        check(bin == nullptr, "load fails");
        check(diag.has_errors(), "reports an error");
    }

    TEST("loader_rejects_non_elf") {
        binoryx::DiagnosticSink diag;
        auto bin = binoryx::load_binary("/etc/hostname", diag);
        check(bin == nullptr, "load fails for a text file");
    }

    TEST("detect_format_elf_magic") {
        const uint8_t elf[4] = {0x7f, 'E', 'L', 'F'};
        check(binoryx::detect_format(elf, 4) == binoryx::BinFormat::ELF, "ELF magic detected");
        const uint8_t other[4] = {'M', 'Z', 0, 0};
        check(binoryx::detect_format(other, 4) == binoryx::BinFormat::PE, "MZ detected as PE");
    }

    TEST("elf_dynamic_recovery_without_section_headers") {
        // Synthetic ELF64 with e_shoff = 0: dynsym/relocations exist only
        // behind PT_DYNAMIC, plus a RELR table (explicit + bitmap slots).
        std::vector<uint8_t> f(0x600, 0);
        auto put16 = [&](size_t at, uint16_t v) { std::memcpy(&f[at], &v, 2); };
        auto put32 = [&](size_t at, uint32_t v) { std::memcpy(&f[at], &v, 4); };
        auto put64 = [&](size_t at, uint64_t v) { std::memcpy(&f[at], &v, 8); };
        const uint64_t base = 0x400000;
        f[0] = 0x7f; f[1] = 'E'; f[2] = 'L'; f[3] = 'F';
        f[4] = 2; f[5] = 1; f[6] = 1;              // ELF64, little-endian
        put16(16, 3);                              // ET_DYN
        put16(18, 62);                             // EM_X86_64
        put32(20, 1);
        put64(24, base + 0x500);                   // entry
        put64(32, 0x40);                           // e_phoff
        put64(40, 0);                              // e_shoff: no sections
        put16(52, 64); put16(54, 56); put16(56, 2);
        auto phdr = [&](size_t at, uint32_t type, uint32_t flags, uint64_t off,
                        uint64_t filesz) {
            put32(at, type); put32(at + 4, flags);
            put64(at + 8, off); put64(at + 16, base + off); put64(at + 24, base + off);
            put64(at + 32, filesz); put64(at + 40, filesz); put64(at + 48, 0x1000);
        };
        phdr(0x40, 1, 5, 0, 0x600);                // PT_LOAD
        phdr(0x78, 2, 4, 0xb0, 16 * 16);           // PT_DYNAMIC
        const char* dynstr = "\0puts\0myfunc\0libc.so.6\0libx.so\0";
        std::memcpy(&f[0x320], dynstr, 31);
        size_t d = 0xb0;
        auto dyn = [&](int64_t tag, uint64_t val) {
            put64(d, uint64_t(tag)); put64(d + 8, val); d += 16;
        };
        dyn(1, 13);                                // NEEDED libc.so.6
        dyn(14, 23);                               // SONAME libx.so
        dyn(4, base + 0x300);                      // HASH
        dyn(5, base + 0x320);                      // STRTAB
        dyn(10, 31);                               // STRSZ
        dyn(6, base + 0x380);                      // SYMTAB
        dyn(11, 24);                               // SYMENT
        dyn(7, base + 0x3d0);                      // RELA
        dyn(8, 24); dyn(9, 24);                    // RELASZ/RELAENT
        dyn(36, base + 0x3f0);                     // RELR
        dyn(35, 16); dyn(37, 8);                   // RELRSZ/RELRENT
        dyn(25, base + 0x410); dyn(27, 8);         // INIT_ARRAY(+SZ)
        dyn(0, 0);
        put32(0x300, 1); put32(0x304, 3);          // hash nbucket/nchain
        auto sym = [&](size_t at, uint32_t name, uint16_t shndx, uint64_t value,
                       uint64_t size) {
            put32(at, name); f[at + 4] = 0x12;     // GLOBAL FUNC
            put16(at + 6, shndx); put64(at + 8, value); put64(at + 16, size);
        };
        sym(0x380 + 24, 1, 0, 0, 0);               // puts (undefined)
        sym(0x380 + 48, 6, 1, base + 0x500, 16);    // myfunc
        put64(0x3d0, base + 0x580);                // rela: JUMP_SLOT puts
        put64(0x3d8, (uint64_t(1) << 32) | 7);
        put64(0x3e0, 0);
        put64(0x3f0, base + 0x588);                // RELR explicit slot
        put64(0x3f8, 0xb);                         // bitmap: +0 and +16
        put64(0x410, base + 0x500);                // .init_array[0]
        f[0x500] = 0xc3;
        const char* path = "/tmp/binoryx_test_nosec.elf";
        if (FILE* out = std::fopen(path, "wb")) {
            std::fwrite(f.data(), 1, f.size(), out);
            std::fclose(out);
        }
        binoryx::DiagnosticSink diag;
        auto bin = binoryx::load_binary(path, diag);
        check(bin != nullptr, "sectionless ELF loads");
        if (bin) {
            check(bin->symbols.size() == 2, "dynsym recovered from PT_DYNAMIC");
            check(bin->needed_libraries.size() == 1 &&
                      bin->needed_libraries[0] == "libc.so.6",
                  "DT_NEEDED recovered");
            check(bin->soname == "libx.so", "DT_SONAME recovered");
            // 1 RELA + 1 explicit RELR + 2 bitmap RELR slots.
            check(bin->relocations.size() == 4, "RELA + RELR relocations recovered");
            bool jump_slot = false;
            for (const auto& r : bin->relocations)
                if (r.type == 7 && r.symbol == "puts") jump_slot = true;
            check(jump_slot, "JUMP_SLOT names its import");
            check(bin->section_by_name(".init_array") != nullptr,
                  "synthetic .init_array for discovery seeds");
        }
    }

    TEST("decompile_rejects_missing_input") {
        binoryx::DecompileOptions opt;
        opt.input_file = "/nonexistent/input.so";
        auto r = binoryx::decompile(opt);
        check(!r.ok, "decompile fails");
        check(!r.error_code.empty(), "error code set");
        check(!r.error_message.empty(), "error message set");
    }

    TEST("diagnostics_are_addressable") {
        binoryx::DiagnosticSink diag;
        diag.warn("test.code", "a warning", 0x1000);
        diag.error("test.err", "an error", 0x2000);
        check(diag.items().size() == 2, "two diagnostics recorded");
        check(diag.has_errors(), "has_errors() true");
        check(diag.items()[0].address == 0x1000, "address preserved");
    }

    TEST("stack_frame_object_extent_and_aliasing") {
        // `char buf[48]; int seed; fill(buf); use(seed);` at frame offsets
        // buf=-72, seed=-12 (entry-SP relative), plus an interior address
        // &buf[28]. The escaped frame must materialise as one byte object
        // with extent to the argument area, direct slot accesses must be
        // memory accesses into it (so a callee writing through &buf aliases
        // them), and no scalar variable may remain for the seed slot.
        binoryx::RawFunction raw;
        raw.name = "frame_object";
        raw.arch = binoryx::Arch::X86_64;
        binoryx::RawBlock block;
        block.id = 0;
        block.term = binoryx::TermKind::Return;
        auto compute = [&](binoryx::Op op, binoryx::Location dst, uint8_t width, uint64_t imm,
                           std::vector<binoryx::Operand> srcs) {
            binoryx::RawStmt st;
            st.kind = binoryx::RawStmt::Kind::Compute;
            st.op = op;
            st.dst = dst;
            st.width = width;
            st.imm = imm;
            st.srcs = std::move(srcs);
            block.stmts.push_back(std::move(st));
        };
        compute(binoryx::Op::AddrOf, binoryx::Location::reg_loc(7, 8), 8, uint64_t(int64_t(-72)), {});
        compute(binoryx::Op::AddrOf, binoryx::Location::reg_loc(6, 8), 8, uint64_t(int64_t(-44)), {});
        compute(binoryx::Op::Copy, binoryx::Location::stack_loc(-12, 4), 4, 0,
                {binoryx::Operand::make_imm(7, 4)});
        {
            binoryx::RawStmt call;
            call.kind = binoryx::RawStmt::Kind::Call;
            call.dst = binoryx::Location::reg_loc(0, 8);
            call.callee_addr = 0x1234;
            call.srcs = {binoryx::Operand::make_loc(binoryx::Location::reg_loc(7, 8))};
            block.stmts.push_back(call);
        }
        compute(binoryx::Op::Copy, binoryx::Location::reg_loc(0, 4), 4, 0,
                {binoryx::Operand::make_loc(binoryx::Location::stack_loc(-12, 4))});
        {
            binoryx::RawStmt ret;
            ret.kind = binoryx::RawStmt::Kind::Ret;
            ret.srcs = {binoryx::Operand::make_loc(binoryx::Location::reg_loc(0, 4))};
            block.stmts.push_back(ret);
        }
        raw.blocks.push_back(std::move(block));
        binoryx::DiagnosticSink diag;
        auto fn = binoryx::build_ssa(raw, diag);
        check(fn != nullptr, "ssa built");
        int objects = 0;
        bool scalar_seed = false;
        for (const auto& v : fn->vars) {
            if (v.extent > 0) {
                ++objects;
                check(v.stack_off == -72, "frame object at lowest escaped offset");
                check(v.extent == 80, "extent reaches the argument area");
            }
            if (v.storage == binoryx::Var::Storage::Stack && v.stack_off == -12 &&
                v.extent == 0)
                scalar_seed = true;
        }
        check(objects == 1, "exactly one frame object");
        check(!scalar_seed, "no scalar variable for a coalesced slot");
        bool store_to_frame = false, load_from_frame = false, stray_addrof = false;
        for (const auto& b : fn->blocks)
            for (const auto& st : b.stmts)
                if (st.kind == binoryx::SsaStmt::Kind::Store) store_to_frame = true;
        for (const auto& v : fn->values) {
            if (v.op == binoryx::Op::Load && v.extra == 1) load_from_frame = true;
            if (v.op == binoryx::Op::AddrOf && int64_t(v.extra) != -72) stray_addrof = true;
        }
        check(store_to_frame, "direct slot write is a memory store");
        check(load_from_frame, "direct slot read after the call is a memory load");
        check(!stray_addrof, "interior address rewritten into the frame object");
    }

    TEST("stack_overlapping_field_load_materialises_object") {
        // struct pt {int x; int y;} built in the frame and returned in rax:
        // two 4-byte field stores, one 8-byte load. No address escapes, but
        // the wide load overlaps both fields, so the frame must still become
        // a memory object; resolving the load to the low field alone would
        // return only x.
        binoryx::RawFunction raw;
        raw.name = "overlap_load";
        raw.arch = binoryx::Arch::X86_64;
        binoryx::RawBlock block;
        block.id = 0;
        block.term = binoryx::TermKind::Return;
        auto compute = [&](binoryx::Op op, binoryx::Location dst, uint8_t width,
                           std::vector<binoryx::Operand> srcs) {
            binoryx::RawStmt st;
            st.kind = binoryx::RawStmt::Kind::Compute;
            st.op = op;
            st.dst = dst;
            st.width = width;
            st.srcs = std::move(srcs);
            block.stmts.push_back(std::move(st));
        };
        compute(binoryx::Op::Copy, binoryx::Location::stack_loc(-16, 4), 4,
                {binoryx::Operand::make_imm(11, 4)});
        compute(binoryx::Op::Copy, binoryx::Location::stack_loc(-12, 4), 4,
                {binoryx::Operand::make_imm(22, 4)});
        compute(binoryx::Op::Copy, binoryx::Location::reg_loc(0, 8), 8,
                {binoryx::Operand::make_loc(binoryx::Location::stack_loc(-16, 8))});
        binoryx::RawStmt ret;
        ret.kind = binoryx::RawStmt::Kind::Ret;
        ret.srcs = {binoryx::Operand::make_loc(binoryx::Location::reg_loc(0, 8))};
        block.stmts.push_back(ret);
        raw.blocks.push_back(std::move(block));
        binoryx::DiagnosticSink diag;
        auto fn = binoryx::build_ssa(raw, diag);
        check(fn != nullptr, "ssa built");
        int objects = 0;
        bool wide_load = false;
        for (const auto& v : fn->vars)
            if (v.extent > 0) {
                ++objects;
                check(v.stack_off == -16, "object at the struct base");
            }
        for (const auto& v : fn->values)
            if (v.op == binoryx::Op::Load && v.extra == 1 && v.width == 8) wide_load = true;
        check(objects == 1, "exactly one frame object");
        check(wide_load, "8-byte load reads both fields from memory");
    }

    TEST("parameter_snapshot_survives_register_reuse") {
        // The first argument register is reused as a scratch cell after the
        // parameter is read. The parameter must be a snapshot variable
        // distinct from the mutable register cell, or later expansions of
        // the parameter would read the scratch value.
        binoryx::RawFunction raw;
        raw.name = "param_reuse";
        raw.arch = binoryx::Arch::X86_64;
        binoryx::RawBlock block;
        block.id = 0;
        block.term = binoryx::TermKind::Return;
        auto compute = [&](binoryx::Op op, binoryx::Location dst, uint8_t width,
                           std::vector<binoryx::Operand> srcs) {
            binoryx::RawStmt st;
            st.kind = binoryx::RawStmt::Kind::Compute;
            st.op = op;
            st.dst = dst;
            st.width = width;
            st.srcs = std::move(srcs);
            block.stmts.push_back(std::move(st));
        };
        compute(binoryx::Op::Add, binoryx::Location::reg_loc(0, 8), 8,
                {binoryx::Operand::make_loc(binoryx::Location::reg_loc(7, 8)),
                 binoryx::Operand::make_imm(1, 8)});
        compute(binoryx::Op::Copy, binoryx::Location::reg_loc(7, 8), 8,
                {binoryx::Operand::make_imm(99, 8)});
        compute(binoryx::Op::Add, binoryx::Location::reg_loc(0, 8), 8,
                {binoryx::Operand::make_loc(binoryx::Location::reg_loc(0, 8)),
                 binoryx::Operand::make_loc(binoryx::Location::reg_loc(7, 8))});
        binoryx::RawStmt ret;
        ret.kind = binoryx::RawStmt::Kind::Ret;
        ret.srcs = {binoryx::Operand::make_loc(binoryx::Location::reg_loc(0, 8))};
        block.stmts.push_back(ret);
        raw.blocks.push_back(std::move(block));
        binoryx::DiagnosticSink diag;
        auto fn = binoryx::build_ssa(raw, diag);
        check(fn != nullptr, "ssa built");
        check(fn->params.size() == 1, "one parameter recovered");
        if (fn->params.size() == 1) {
            const auto& snap = fn->vars[fn->params[0]];
            check(snap.storage == binoryx::Var::Storage::Param, "parameter is a snapshot");
            bool cell_linked = false;
            for (const auto& v : fn->vars)
                if (v.storage == binoryx::Var::Storage::Register &&
                    v.param_snapshot == fn->params[0])
                    cell_linked = true;
            check(cell_linked, "register cell links to its parameter snapshot");
        }
    }

    TEST("immediate_is_not_a_data_symbol") {
        // A bare immediate whose value falls inside a data section is an
        // integer, not an address: `a * 1000`, `a & 0x3ff` and `a + 1000`
        // must stay numeric even though recovered objects exist at 1000 and
        // 0x3ff, while a dereferenced table base, a string passed to a call
        // and an interior string pointer keep their symbols, and an offset
        // from a proven pointer stays an offset.
        std::map<uint64_t, binoryx::RecoveredString> recovered;
        auto object = [&](uint64_t addr, const char* name, int len, bool is_string) {
            binoryx::RecoveredString rs;
            rs.addr = addr;
            rs.name = name;
            rs.len = len;
            rs.is_string = is_string;
            recovered[addr] = rs;
        };
        object(0x372, "data_372", 16, false);   // a digits table
        object(0x3e8, "data_3e8", 64, false);   // created by the integer 1000
        object(0x3ff, "data_3ff", 32, false);   // created by the mask 0x3ff
        object(0x400, "data_400", 64, false);   // created by the offset 0x400
        object(0x500, "str_500", 6, true);      // a recovered string

        auto make_fn = [](const char* name) {
            binoryx::SsaFunction fn;
            fn.name = name;
            fn.arch = binoryx::Arch::AArch64;
            fn.ret_width = 8;
            binoryx::Var a;
            a.storage = binoryx::Var::Storage::Param;
            a.width = 8;
            a.is_param = true;
            a.param_index = 0;
            a.name = "a";
            a.ctype = "uint64_t";
            fn.add_var(a);
            fn.params = {0};
            return fn;
        };
        auto val = [](binoryx::Op op, uint8_t w, std::vector<binoryx::ValueId> args = {},
                      uint64_t imm = 0) {
            binoryx::Value v;
            v.op = op;
            v.width = w;
            v.args = std::move(args);
            v.imm = imm;
            return v;
        };
        auto render = [&](binoryx::SsaFunction& fn, binoryx::ValueId ret) {
            binoryx::StructuredFunction sf;
            auto st = binoryx::Stmt::make(binoryx::Stmt::Kind::Return);
            st->has_return = true;
            st->ret = ret;
            sf.body.push_back(std::move(st));
            binoryx::SsaBlock block;
            binoryx::SsaStmt rs;
            rs.kind = binoryx::SsaStmt::Kind::Ret;
            rs.ret = ret;
            block.stmts.push_back(rs);
            fn.blocks.push_back(block);
            binoryx::CodegenOptions opt;
            opt.recovered = &recovered;
            return binoryx::generate_c(fn, sf, opt).body;
        };

        {
            // return a * 1000 + data_372[a & 15];
            auto fn = make_fn("mul_and_table");
            auto a = fn.add_value(val(binoryx::Op::Var, 8));
            auto mul = fn.add_value(
                val(binoryx::Op::Mul, 8, {a, fn.add_value(val(binoryx::Op::Const, 8, {}, 1000))}));
            auto idx = fn.add_value(
                val(binoryx::Op::And, 8, {a, fn.add_value(val(binoryx::Op::Const, 8, {}, 15))}));
            auto addr = fn.add_value(
                val(binoryx::Op::Add, 8, {fn.add_value(val(binoryx::Op::Const, 8, {}, 0x372)), idx}));
            auto load = fn.add_value(val(binoryx::Op::Load, 1, {addr}));
            auto sum = fn.add_value(val(binoryx::Op::Add, 8, {mul, load}));
            const std::string body = render(fn, sum);
            check(contains(body, "* 1000"), "multiplier stays numeric");
            check(!contains(body, "data_3e8"), "multiplier is not a data symbol");
            check(contains(body, "data_372["), "table base stays a symbol");
        }
        {
            // return (a + 1000) & 0x3ff;
            auto fn = make_fn("add_and_mask");
            auto a = fn.add_value(val(binoryx::Op::Var, 8));
            auto sum = fn.add_value(
                val(binoryx::Op::Add, 8, {a, fn.add_value(val(binoryx::Op::Const, 8, {}, 1000))}));
            auto masked = fn.add_value(
                val(binoryx::Op::And, 8, {sum, fn.add_value(val(binoryx::Op::Const, 8, {}, 0x3ff))}));
            const std::string body = render(fn, masked);
            check(contains(body, "+ 1000"), "addend stays numeric");
            check(contains(body, "1023"), "mask stays numeric");
            check(!contains(body, "data_3e8") && !contains(body, "data_3ff"),
                  "addend and mask are not data symbols");
        }
        {
            // return ext_fn(str_500, 1000);
            auto fn = make_fn("call_string_and_int");
            binoryx::Value call;
            call.op = binoryx::Op::Call;
            call.width = 8;
            call.name = "ext_fn";
            call.args = {fn.add_value(val(binoryx::Op::Const, 8, {}, 0x500)),
                         fn.add_value(val(binoryx::Op::Const, 8, {}, 1000))};
            const std::string body = render(fn, fn.add_value(call));
            check(contains(body, "str_500"), "string argument stays a symbol");
            check(contains(body, "1000") && !contains(body, "data_3e8"),
                  "integer argument stays numeric");
        }
        {
            // return *a + *(a + 0x400);  -- a is a proven pointer
            auto fn = make_fn("pointer_offset");
            auto a = fn.add_value(val(binoryx::Op::Var, 8));
            auto first = fn.add_value(val(binoryx::Op::Load, 8, {a}));
            auto addr = fn.add_value(
                val(binoryx::Op::Add, 8, {a, fn.add_value(val(binoryx::Op::Const, 8, {}, 0x400))}));
            auto second = fn.add_value(val(binoryx::Op::Load, 8, {addr}));
            auto sum = fn.add_value(val(binoryx::Op::Add, 8, {first, second}));
            const std::string body = render(fn, sum);
            check(contains(body, "1024"), "pointer offset stays numeric");
            check(!contains(body, "data_400"), "pointer offset is not a data symbol");
        }
        {
            // return str_500 + 2 + 2;  -- an interior string pointer
            auto fn = make_fn("string_interior");
            auto addr = fn.add_value(val(
                binoryx::Op::Add, 8,
                {fn.add_value(val(binoryx::Op::Const, 8, {}, 0x502)),
                 fn.add_value(val(binoryx::Op::Const, 8, {}, 2))}));
            const std::string body = render(fn, addr);
            check(contains(body, "str_500 + 2"), "interior string pointer stays a symbol");
        }
    }

    TEST("elf_versions_notes_ifunc") {
        // /bin/ls on any glibc system carries versioned imports and a
        // build-id note; skip cleanly where it does not exist.
        binoryx::DiagnosticSink diag;
        auto bin = binoryx::load_binary("/bin/ls", diag);
        if (!bin) {
            skip("elf_versions_notes_ifunc (no /bin/ls)");
        } else {
            size_t versioned = 0;
            for (const auto& sym : bin->symbols) {
                if (!sym.version.empty()) {
                    ++versioned;
                    check(sym.name.find('@') == std::string::npos,
                          "symbol name stays version-free");
                }
                check(!sym.ifunc || sym.kind == binoryx::SymbolKind::Function,
                      "IFUNC symbols are functions");
            }
            check(versioned > 0, "GNU symbol versions attached");
            check(!bin->build_id.empty(), "build-id parsed from PT_NOTE");
        }
    }

    if (!fixtures.empty()) {
        for (const auto& f : fixtures) {
            TEST("decompile_" + f) {
                binoryx::DecompileOptions opt;
                opt.input_file = f;
                opt.jobs = 1;
                auto r = binoryx::decompile(opt);
                check(r.ok, "decompile succeeds");
                check(!r.c_source.empty(), "source emitted");
                check(contains(r.c_source, "#include <stdint.h>"), "includes stdint.h");
                check(r.stats.functions_total > 0, "found at least one function");
                for (const auto& fn : r.functions)
                    check(!fn.name.empty(), "function has a name");
            }
        }
    } else {
        skip("decompile fixtures (none provided)");
    }

    std::printf("\n%d passed, %d failed, %d skipped\n", g_pass, g_fail, g_skip);
    return g_fail == 0 ? 0 : 1;
}
