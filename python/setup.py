"""Build the optional Cython accelerator.

    python setup.py build_ext --inplace

The extension links against the same libbinoryx shared object the ctypes
bindings use. Set BINORYX_LIBRARY_DIR to point at the build directory and
BINORYX_INCLUDE_DIR at the repository's include/ directory.

SPDX-License-Identifier: MIT
"""

import os
import sys

from setuptools import Extension, setup

try:
    from Cython.Build import cythonize
except ImportError:  # pragma: no cover
    sys.exit("Cython is required: pip install cython")

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

include_dir = os.environ.get("BINORYX_INCLUDE_DIR", os.path.join(ROOT, "include"))
lib_dir = os.environ.get("BINORYX_LIBRARY_DIR", os.path.join(ROOT, "build"))

ext = Extension(
    "binoryx._native",
    sources=[os.path.join(HERE, "binoryx", "_native.pyx")],
    include_dirs=[include_dir],
    library_dirs=[lib_dir],
    libraries=["binoryx"],
    runtime_library_dirs=[lib_dir],
    extra_compile_args=["-O2"],
)

setup(
    name="binoryx-cython",
    version="0.5.0",
    ext_modules=cythonize([ext], compiler_directives={"language_level": "3"}),
)
