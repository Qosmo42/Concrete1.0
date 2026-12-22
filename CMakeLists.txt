cmake_minimum_required(VERSION 3.24)
# Set BEFORE enabling CUDA; the compiler's default device is generally older.
if(NOT DEFINED CMAKE_CUDA_ARCHITECTURES)
    set(CMAKE_CUDA_ARCHITECTURES 120)
endif()

project(can_runtime LANGUAGES CXX CUDA)

find_package(CUDAToolkit 12.8 REQUIRED)
find_package(nlohmann_json 3 REQUIRED)

find_path(TRT_INCLUDE NvInfer.h HINTS "$ENV{TensorRT_INCLUDE_DIR}" REQUIRED)
find_library(TRT_LIB nvinfer HINTS "$ENV{TensorRT_LIBRARY_DIR}" REQUIRED)

add_library(can_runtime STATIC csrc/runtime.cpp csrc/kernels.cu)
set_target_properties(can_runtime PROPERTIES
    POSITION_INDEPENDENT_CODE ON
    CXX_STANDARD 17 CXX_STANDARD_REQUIRED ON CXX_EXTENSIONS OFF
    CUDA_STANDARD 17 CUDA_STANDARD_REQUIRED ON CUDA_EXTENSIONS OFF)
target_include_directories(can_runtime PUBLIC csrc PRIVATE "${TRT_INCLUDE}")
target_link_libraries(can_runtime PRIVATE "${TRT_LIB}" CUDA::cudart CUDA::curand
                      nlohmann_json::nlohmann_json "${CMAKE_DL_LIBS}")
# DDIM/normalization use explicit rounding intrinsics. Keep nvcc's default
# FMA behavior for cuRAND so its normal draws match the PyTorch CUDA build.

option(CAN_BUILD_PYTHON "Build the NumPy bridge for validation and simulation" ON)
if(CAN_BUILD_PYTHON)
    set(PYBIND11_FINDPYTHON ON)
    find_package(Python 3.10 EXACT COMPONENTS Interpreter Development.Module REQUIRED)
    find_package(pybind11 CONFIG REQUIRED)
    pybind11_add_module(can_native MODULE NO_EXTRAS csrc/bindings.cpp)
    target_compile_features(can_native PRIVATE cxx_std_17)
    target_link_libraries(can_native PRIVATE can_runtime)
endif()

# Isolated glibc allocation diagnostics, built explicitly for the audit.
if(CMAKE_SYSTEM_NAME STREQUAL "Linux")
    add_library(can_malloc_audit SHARED EXCLUDE_FROM_ALL csrc/audit/malloc_audit.cpp)
    target_compile_features(can_malloc_audit PRIVATE cxx_std_17)
    target_link_libraries(can_malloc_audit PRIVATE "${CMAKE_DL_LIBS}")
    add_executable(can_alloc_probe EXCLUDE_FROM_ALL csrc/audit/can_alloc_probe.cpp)
    target_compile_features(can_alloc_probe PRIVATE cxx_std_17)
    target_link_libraries(can_alloc_probe PRIVATE can_runtime "${CMAKE_DL_LIBS}")
endif()

# Build explicitly for the Stage 5 custom TensorRT plugin experiments.
add_library(can_plugins SHARED EXCLUDE_FROM_ALL
    csrc/plugins/fused_gn_act_plugin.cpp
    csrc/plugins/fused_gn_act_kernel.cu)
set_target_properties(can_plugins PROPERTIES
    CXX_STANDARD 17 CXX_STANDARD_REQUIRED ON CXX_EXTENSIONS OFF
    CUDA_STANDARD 17 CUDA_STANDARD_REQUIRED ON CUDA_EXTENSIONS OFF)
target_include_directories(can_plugins PRIVATE "${TRT_INCLUDE}")
target_link_libraries(can_plugins PRIVATE "${TRT_LIB}" CUDA::cudart)

option(CAN_GN_LAYOUT_DIAGNOSTIC "Enable independent plugin activation layouts" OFF)
if(CAN_GN_LAYOUT_DIAGNOSTIC)
    target_compile_definitions(can_plugins PRIVATE CAN_GN_LAYOUT_DIAGNOSTIC)
endif()
