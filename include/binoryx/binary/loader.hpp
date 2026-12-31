// BINORYX — binary loading and format detection.
// SPDX-License-Identifier: MIT
#pragma once

#include <memory>
#include <string>

#include "binoryx/core/core.hpp"

namespace binoryx {

// Detect the container format from the first bytes without parsing.
BinFormat detect_format(const uint8_t* data, size_t size);

// Load and fully parse a binary. Returns nullptr (with an error diagnostic) on
// failure. The returned object owns the file image.
std::unique_ptr<Binary> load_binary(const std::string& path, DiagnosticSink& diag);

// Format-specific loaders, called by load_binary after detection. Each takes
// ownership of the already-mapped image. Defined in src/formats/pe_loader.cpp
// and src/formats/elf32_arm_loader.cpp respectively.
std::unique_ptr<Binary> load_pe_binary(const std::string& path, Image image,
                                       DiagnosticSink& diag);
std::unique_ptr<Binary> load_elf32_arm_binary(const std::string& path, Image image,
                                              DiagnosticSink& diag);

}  // namespace binoryx
