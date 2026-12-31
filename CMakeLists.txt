cmake_minimum_required(VERSION 3.20)
project(BINORYX VERSION 1.0.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)
if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release CACHE STRING "" FORCE)
endif()

option(BINORYX_BUILD_TESTS "Build the native test harness" ON)
option(BINORYX_BUILD_CLI "Build the binoryx CLI" ON)
option(BINORYX_USE_SYSTEM_CAPSTONE "Find Capstone via find_package instead of the pinned path" OFF)

# ---------------------------------------------------------------------------
# Legacy note: BINORYX_* CMake variables are kept as-is for build-script
# compatibility; BINORYX_* options above are the public names.
# Capstone (instruction decoding). The engine needs the C API only.
# ---------------------------------------------------------------------------
set(BINORYX_CAPSTONE_INCLUDE_DIR "" CACHE PATH "Capstone include dir (contains capstone/capstone.h)")
set(BINORYX_CAPSTONE_LIBRARY "" CACHE FILEPATH "Path to libcapstone")

if(BINORYX_USE_SYSTEM_CAPSTONE)
  find_package(Capstone REQUIRED)
  set(BINORYX_CAPSTONE_INCLUDE_DIR ${Capstone_INCLUDE_DIRS})
  set(BINORYX_CAPSTONE_LIBRARY ${Capstone_LIBRARIES})
endif()

# Explicit user paths (-DBINORYX_CAPSTONE_*) always win. Without them, prefer an
# explicit CAPSTONE_ROOT, then build Capstone from the vendored
# third_party/capstone sources (any platform, incl. Termux/Android;
# X86 + AArch64 + ARM backends, matching setup.py; the vendored tree is the
# complete Capstone 5.0.7 source, but only these three backends are compiled
# in), so a plain `cmake -S . -B build` works with no variables at all and no
# prebuilt binaries. A system Capstone is the last resort before giving up.
if(NOT BINORYX_CAPSTONE_INCLUDE_DIR AND DEFINED ENV{CAPSTONE_ROOT})
  find_path(BINORYX_CAPSTONE_INCLUDE_DIR capstone/capstone.h
    HINTS ENV CAPSTONE_ROOT
    PATH_SUFFIXES include)
endif()
if(NOT BINORYX_CAPSTONE_LIBRARY AND DEFINED ENV{CAPSTONE_ROOT})
  find_library(BINORYX_CAPSTONE_LIBRARY NAMES capstone
    HINTS ENV CAPSTONE_ROOT
    PATH_SUFFIXES lib lib64)
endif()

set(_binoryx_bundled_capstone "${CMAKE_CURRENT_SOURCE_DIR}/third_party/capstone")
if(NOT BINORYX_CAPSTONE_INCLUDE_DIR AND EXISTS "${_binoryx_bundled_capstone}/include/capstone/capstone.h")
  set(BINORYX_CAPSTONE_INCLUDE_DIR "${_binoryx_bundled_capstone}/include")
endif()

if(NOT BINORYX_CAPSTONE_LIBRARY AND EXISTS "${_binoryx_bundled_capstone}/src/cs.c")
  file(GLOB _binoryx_capstone_sources
    "${_binoryx_bundled_capstone}/src/*.c"
    "${_binoryx_bundled_capstone}/arch/X86/*.c"
    "${_binoryx_bundled_capstone}/arch/AArch64/*.c"
    "${_binoryx_bundled_capstone}/arch/ARM/*.c")
  add_library(capstone_bundled STATIC ${_binoryx_capstone_sources})
  target_include_directories(capstone_bundled
    PUBLIC "${_binoryx_bundled_capstone}/include"
    PRIVATE "${_binoryx_bundled_capstone}" "${_binoryx_bundled_capstone}/src"
            "${_binoryx_bundled_capstone}/arch/X86" "${_binoryx_bundled_capstone}/arch/AArch64"
            "${_binoryx_bundled_capstone}/arch/ARM")
  # Same defines setup.py uses; without SYS_DYN_MEM cs_open fails.
  target_compile_definitions(capstone_bundled PRIVATE
    CAPSTONE_USE_SYS_DYN_MEM CAPSTONE_HAS_X86 CAPSTONE_HAS_ARM64 CAPSTONE_HAS_ARM)
  target_compile_options(capstone_bundled PRIVATE -w)
  set(BINORYX_CAPSTONE_LIBRARY capstone_bundled)
  message(STATUS "Capstone: building bundled third_party/capstone sources (X86 + AArch64 + ARM)")
endif()

if(NOT BINORYX_CAPSTONE_INCLUDE_DIR OR NOT BINORYX_CAPSTONE_LIBRARY)
  find_path(BINORYX_CAPSTONE_INCLUDE_DIR capstone/capstone.h PATH_SUFFIXES include)
  find_library(BINORYX_CAPSTONE_LIBRARY NAMES capstone PATH_SUFFIXES lib lib64)
endif()
if(NOT BINORYX_CAPSTONE_INCLUDE_DIR OR NOT BINORYX_CAPSTONE_LIBRARY)
  message(FATAL_ERROR "Capstone not found: no vendored third_party/capstone and no system Capstone. Set -DBINORYX_CAPSTONE_INCLUDE_DIR and -DBINORYX_CAPSTONE_LIBRARY, or restore the vendored third_party/capstone tree")
endif()
message(STATUS "Capstone include: ${BINORYX_CAPSTONE_INCLUDE_DIR}")
message(STATUS "Capstone library: ${BINORYX_CAPSTONE_LIBRARY}")

# ---------------------------------------------------------------------------
# Engine sources
# ---------------------------------------------------------------------------
set(BINORYX_CORE_SOURCES
  src/core/image.cpp
  src/formats/elf_loader.cpp
  src/formats/pe_loader.cpp
  src/formats/elf32_arm_loader.cpp
  src/formats/dwarf.cpp
  src/formats/eh_frame.cpp
  src/decoder/decoder.cpp
  src/architectures/arch.cpp
  src/lifters/lifter_x86_64.cpp
  src/lifters/lifter_aarch64.cpp
  src/lifters/lifter_arm32.cpp
  src/lifters/lifter_x86_32.cpp
  src/control_flow/cfg_builder.cpp
  src/analyses/ssa.cpp
  src/analyses/naming.cpp
  src/analyses/call_graph.cpp
  src/analyses/string_evidence.cpp
  src/control_flow/structurize.cpp
  src/ast/ast.cpp
  src/ast/passes.cpp
  src/ast/c_printer.cpp
  src/ast/bridge.cpp
  src/type_recovery/type_recovery.cpp
  src/codegen/c_codegen.cpp
  src/codegen/intrinsic_helpers.cpp
  src/decompiler/decompiler.cpp
  src/decompiler/discovery.cpp
)

add_library(binoryx_core STATIC ${BINORYX_CORE_SOURCES})
target_include_directories(binoryx_core
  PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/include
  PRIVATE ${BINORYX_CAPSTONE_INCLUDE_DIR})
target_link_libraries(binoryx_core PRIVATE ${BINORYX_CAPSTONE_LIBRARY})
target_compile_options(binoryx_core PRIVATE -Wall -Wextra -Wno-unused-parameter)

# Stable C ABI shared library (the only artefact the Python layer talks to).
add_library(binoryx SHARED src/c_api/binoryx_c.cpp)
target_link_libraries(binoryx PRIVATE binoryx_core ${BINORYX_CAPSTONE_LIBRARY})
set_target_properties(binoryx PROPERTIES OUTPUT_NAME binoryx)
set_target_properties(binoryx PROPERTIES BUILD_RPATH "$ORIGIN")
target_include_directories(binoryx PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/include)

if(BINORYX_BUILD_CLI)
  add_executable(binoryx_cli src/cli/main.cpp)
  set_target_properties(binoryx_cli PROPERTIES OUTPUT_NAME binoryx)
  # The CLI also calls core analyses directly (--call-graph); those live
  # in the static core and are not pulled into the shared C-ABI library,
  # so link the core as well or the CLI fails to link.
  target_link_libraries(binoryx_cli PRIVATE binoryx binoryx_core)
endif()

if(BINORYX_BUILD_TESTS)
  add_executable(binoryx_native_tests tests/unit/native_tests.cpp)
  target_link_libraries(binoryx_native_tests PRIVATE binoryx_core)
  foreach(unit_test scalability_tests codegen_copyprop_tests
                    format_elf32_pe_tests strings_decoder_test ast_tests)
    add_executable(binoryx_${unit_test} tests/unit/${unit_test}.cpp)
    target_link_libraries(binoryx_${unit_test} PRIVATE binoryx_core)
  endforeach()
endif()

install(TARGETS binoryx RUNTIME DESTINATION bin LIBRARY DESTINATION lib)
