// BINORYX — semantic helpers for lifted instructions without a C operator.
// SPDX-License-Identifier: MIT
//
// Some machine instructions compute a value that no single C operator expresses
// (SIMD lane arithmetic is the main case). The lifters model those instructions
// as calls to a named helper, so the IR keeps the exact data flow — operands in,
// result out — while the arithmetic itself lives in one reviewed place instead
// of being inlined as a wall of shifts and masks at every use.
//
// The helpers are emitted into the reconstructed translation unit as `static`
// functions, so the output stays self-contained: it needs no header, no library
// and no compiler builtin to compile and run.

#pragma once

#include <string>

namespace binoryx {

// True for a name owned by this module (the `binoryx_` intrinsic namespace).
bool is_intrinsic_helper(const std::string& name);

// The C definition (prototype included) of the named helper, or nullptr when the
// name is not one of ours. Callers emit each definition once per translation
// unit, before any function that uses it.
const char* intrinsic_helper_definition(const std::string& name);

}  // namespace binoryx
