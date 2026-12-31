"""BINORYX — binary to C decompiler.

    from binoryx import Decompiler

    engine = Decompiler()
    result = engine.decompile(input_file="input.exe", output_file="output.c")

The Python layer is a thin wrapper around the native engine's stable C ABI. It
uses ctypes (as required by the project specification) and never reimplements
any analysis in Python.

If the optional Cython extension is built, `binoryx._native` is imported and
used for the hot path (option marshalling and result decoding); otherwise the
package transparently falls back to the ctypes bindings.

SPDX-License-Identifier: MIT
"""

from .decompiler import (
    DecompileResult,
    Decompiler,
    Diagnostic,
    FunctionInfo,
    Stats,
)
from .exceptions import DecompileError, LibraryNotFound, OptionError, BINORYXError

__version__ = "1.0.0"

__all__ = [
    "Decompiler",
    "DecompileResult",
    "FunctionInfo",
    "Diagnostic",
    "Stats",
    "BINORYXError",
    "DecompileError",
    "LibraryNotFound",
    "OptionError",
    "__version__",
]
