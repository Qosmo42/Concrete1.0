// BINORYX — type and naming recovery.
// SPDX-License-Identifier: MIT
//
// Types are inferred from evidence only: access widths, the signedness of the
// operations a value flows into, and (for globals) the initial bytes in the
// image. Where no evidence exists the variable is declared unsigned, which is
// the faithful choice: C arithmetic on unsigned types has defined wraparound,
// while signed overflow is undefined behaviour and could change semantics.
//
// C++ recovery (Itanium ABI) follows the same rule, strictly: a vtable, a
// class, a base-class edge or a union is claimed only when the image carries
// the evidence for it — relocation entries naming the slots, a type_info
// object whose own vptr relocation names a __cxxabiv1 type_info vtable, a
// mangled-name string that parses, header words (offset-to-top, RTTI
// pointer, vbase offsets) at the ABI offsets, and, for unions, overlapping
// accesses of incompatible widths at one base+offset in the SSA.  Every
// recovered fact records the evidence it rests on; absent evidence means no
// claim, never a guess.

#pragma once

#include <cstdint>
#include <memory>
#include <string>
#include <vector>

#include "binoryx/analysis/ssa.hpp"
#include "binoryx/binary/dwarf.hpp"

namespace binoryx {

struct TypeReport {
    int signed_vars = 0;
    int unsigned_vars = 0;
    int pointers = 0;
    int globals = 0;
    int params = 0;
    int locals = 0;
    // C++ recovery, counted for this function (image-wide totals are in
    // CppRecovery).  virtual_calls counts indirect calls proven to be
    // vtable slot dispatch (exact shape + a proven vtable with that slot
    // in the image); vtable_header_loads counts offset-to-top / RTTI /
    // vbase header loads through a loaded vptr.  union_overlaps counts
    // distinct base+offset sites with overlapping incompatible-width
    // accesses (union-like overlap, not a claimed union type).
    int cpp_vtables = 0;
    int cpp_classes = 0;
    int virtual_calls = 0;
    int vtable_header_loads = 0;
    int union_overlaps = 0;
};

TypeReport recover_types(SsaFunction& fn, const Binary& bin, DiagnosticSink& diag);

// Debug information for the image, parsed once and cached (the same
// mutex-guarded hand-off recover_types uses per function). The decompiler
// uses it to emit DwarfInfo::c_declarations() once per translation unit;
// recover_types adopts the matched names/types per function.
std::shared_ptr<const DwarfInfo> dwarf_info(const Binary& bin);

// ---------------------------------------------------------------------------
// C++ (Itanium ABI) recovery
// ---------------------------------------------------------------------------

// One virtual-function slot of a vtable address point.  `target` is the
// resolved address the slot's relocation names (0 when the slot is a null /
// pure-virtual placeholder whose relocation names __cxa_pure_virtual, or
// when no relocation proves the contents).  `symbol` is the relocation's
// symbol name when it has one (a thunk symbol such as _ZThn16_... is how a
// this-adjusting thunk is claimed — never from shape alone).
struct CppVtableSlot {
    uint64_t target = 0;
    std::string symbol;
    bool pure_virtual = false;
    bool is_thunk = false;       // symbol is _ZTh/_ZTv/_ZTc thunk
    int64_t thunk_adjust = 0;    // this-adjustment from the thunk symbol
};

// One vtable address point (the value stored in an object's vptr): the
// header words at negative offsets plus the function slots at non-negative
// offsets, exactly as the Itanium ABI lays them out.
struct CppVtable {
    uint64_t address_point = 0;  // vptr value
    uint64_t group_base = 0;     // start of the whole vtable group, if known
    int64_t offset_to_top = 0;   // header word at address_point-16
    uint64_t rtti = 0;           // header word at address_point-8 (type_info)
    // Virtual-base offsets, in ABI order: the word at address_point-24 is
    // the first vbase offset, -32 the second, and so on.  Empty when the
    // class has no virtual bases (proven by the RTTI kind / group layout,
    // not assumed).
    std::vector<int64_t> vbase_offsets;
    std::vector<CppVtableSlot> slots;
    std::string symbol;          // _ZTV... symbol naming the group, if any
    std::string class_name;      // demangled-lite name from RTTI, if proven
    std::vector<std::string> evidence;
};

// One base-class edge from a type_info object (__si_class_type_info: single
// non-virtual base at offset 0; __vmi_class_type_info: explicit offset and
// virtual flag per base).
struct CppBase {
    uint64_t base_rtti = 0;      // type_info address of the base class
    std::string base_name;       // demangled-lite, if the base RTTI parses
    // Subobject offset for a non-virtual base (0 for si).  For a virtual
    // base the ABI stores a vtable-relative offset instead; the raw field
    // is kept and is_virtual says which reading applies.
    int64_t offset = 0;
    bool is_virtual = false;
    bool is_public = false;
};

// One class proven by a type_info object in the image.
struct CppClass {
    uint64_t rtti = 0;           // type_info address
    std::string mangled_name;    // the name string the type_info points at
    std::string name;            // demangled-lite (empty if not simple)
    enum class Kind : uint8_t { Class, SingleInheritance, VirtualMultiple } kind =
        Kind::Class;
    std::vector<CppBase> bases;
    std::vector<uint64_t> vtable_address_points;  // APs whose RTTI is this
    std::vector<std::string> evidence;
};

struct CppRecovery {
    std::vector<CppVtable> vtables;   // one per proven address point
    std::vector<CppClass> classes;    // one per proven type_info
    // Candidates that looked vtable-like but lacked the evidence to claim,
    // counted by reason so the gap is named, not silent.
    int rejected_no_rtti = 0;
    int rejected_bad_header = 0;
    int rejected_no_slots = 0;
};

// Recover every C++ vtable address point and class the image proves.
// Cached per image (the same mutex-guarded hand-off the DWARF cache uses);
// the returned pointer stays valid for the process lifetime.
std::shared_ptr<const CppRecovery> recover_cpp_types(const Binary& bin);

}  // namespace binoryx
