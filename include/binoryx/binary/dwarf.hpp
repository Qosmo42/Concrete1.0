// BINORYX — DWARF type/name recovery.
// SPDX-License-Identifier: MIT
//
// When a binary carries debug information, the names and types in it are facts,
// not inferences: a stack slot called `counter` of type `score_t` is called
// that because the producer said so. This reader extracts, per function, the
// parameters and locals with their DWARF frame offsets and their real C
// types, the function's return type, the compilation-unit globals with
// their addresses, and every struct/union/enum/typedef definition those
// types reach — so naming and typing can prefer evidence over heuristic
// classification, and codegen can emit the producer's own type definitions.
//
// Type spellings are abstract C declarator types ("int", "const char *",
// "struct point *", "enum color", "score_t", "int[12]",
// "long (*)(long, long)"): the same spelling Var::ctype carries, so a
// matched variable can adopt it directly when byte_size fits its storage.
// DwarfVarInfo::declaration is the ready-made declaration with the
// variable's own name (correct array/function-pointer placement).
//
// Only what is needed is parsed: .debug_info, .debug_abbrev and the string /
// range / location sections, the DW_TAG_subprogram / variable /
// formal_parameter chain, DW_AT_location in DW_OP_fbreg / DW_OP_addr form,
// and the type DIE graph reachable from those variables. With no debug
// information the result is empty (present == false) and callers keep their
// inferred names/types: a clean fallback, never an error.

#pragma once

#include <cstdint>
#include <map>
#include <string>
#include <vector>

#include "binoryx/core/core.hpp"

namespace binoryx {

enum class DwarfTypeKind : uint8_t {
    Unknown = 0,
    Void,
    Bool,
    Int,
    Float,
    Pointer,
    Reference,   // C++ reference, spelled as a pointer for C output
    Array,
    Struct,
    Union,
    Enum,
    Typedef,
    Function,
    Qualified,   // const/volatile/restrict/_Atomic wrapper
};

struct DwarfVarInfo {
    std::string name;
    std::string type;         // abstract C spelling; empty when unknown
    std::string declaration;  // "score_t total", "int values[12]", ...
    int64_t fbreg = 0;        // offset from the frame base
    bool has_fbreg = false;
    bool is_param = false;
    // Type facts for adoption checks (byte_size == IR var width, etc.).
    DwarfTypeKind kind = DwarfTypeKind::Unknown;
    uint64_t byte_size = 0;   // 0 when unknown / void / unsized array
    bool is_signed = false;
    bool is_pointer = false;
    bool is_float = false;
    bool is_aggregate = false;  // struct/union (by value)
    bool is_array = false;
    bool is_const = false;
    // Globals and statics: the object's address in the image.
    uint64_t address = 0;
    bool has_address = false;
    bool is_external = false;
};

struct DwarfFuncInfo {
    std::string name;
    std::string return_type;  // "void" when the producer recorded none
    uint64_t return_byte_size = 0;
    bool return_is_signed = false;
    bool return_is_pointer = false;
    bool return_is_float = false;
    bool is_variadic = false;
    std::vector<DwarfVarInfo> vars;  // params first, declaration order
};

struct DwarfFieldInfo {
    std::string name;         // empty for anonymous bitfield padding
    std::string type;         // abstract C spelling
    std::string declaration;  // "int x", "unsigned flags : 5", ...
    uint64_t offset = 0;      // byte offset within the aggregate
    bool is_bitfield = false;
    uint64_t bit_size = 0;
    int64_t bit_offset = -1;  // DW_AT_data_bit_offset when recorded
};

struct DwarfEnumeratorInfo {
    std::string name;
    int64_t value = 0;
};

struct DwarfTypeDecl {
    DwarfTypeKind kind = DwarfTypeKind::Unknown;  // Struct/Union/Enum/Typedef
    std::string name;           // tag or typedef name as emitted in C
    std::string c_definition;   // full definition; empty = forward only
    uint64_t byte_size = 0;
    bool has_definition = false;
    std::vector<DwarfFieldInfo> fields;              // struct/union
    std::vector<DwarfEnumeratorInfo> enumerators;    // enum
    std::string underlying;     // typedef target / enum underlying spelling
};

struct DwarfInfo {
    bool present = false;
    std::string producer;
    std::string language;
    std::map<uint64_t, DwarfFuncInfo> by_entry;   // low_pc -> function
    std::vector<DwarfVarInfo> globals;            // CU-level variables
    std::vector<DwarfTypeDecl> types;             // reachable type definitions

    // All reachable type definitions as one C text block: forward
    // declarations first, then definitions in dependency order. Safe to
    // emit after #include <stdint.h> / <stddef.h> (typedefs those headers
    // already provide are not re-emitted). Empty when no DWARF types.
    std::string c_declarations() const;
};

// Parse debug information from the binary. Returns an empty DwarfInfo (present
// false) when the binary carries none — never an error.
DwarfInfo read_dwarf(const Binary& bin);

}  // namespace binoryx
