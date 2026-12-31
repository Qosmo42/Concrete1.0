"""High level decompiler API.

    from binoryx import Decompiler

    engine = Decompiler()
    result = engine.decompile(input_file="input.exe", output_file="output.c")

SPDX-License-Identifier: MIT
"""

from __future__ import annotations

import dataclasses
import os
import time
from typing import Any, Dict, List, Optional

from .bindings import get_engine
from .exceptions import DecompileError


@dataclasses.dataclass
class FunctionInfo:
    """One recovered function."""

    name: str
    address: int
    size: int
    instructions: int
    complete: bool
    note: str
    signature: str
    blocks: int
    params: int
    locals: int

    @classmethod
    def from_dict(cls, d: Dict[str, Any]) -> "FunctionInfo":
        return cls(
            name=d.get("name", ""),
            address=int(d.get("address", 0)),
            size=int(d.get("size", 0)),
            instructions=int(d.get("instructions", 0)),
            complete=bool(d.get("complete", False)),
            note=d.get("note", ""),
            signature=d.get("signature", ""),
            blocks=int(d.get("blocks", 0)),
            params=int(d.get("params", 0)),
            locals=int(d.get("locals", 0)),
        )


@dataclasses.dataclass
class Diagnostic:
    severity: int
    code: str
    message: str
    address: int

    @property
    def level(self) -> str:
        return {0: "info", 1: "warning", 2: "error"}.get(self.severity, "unknown")


@dataclasses.dataclass
class Stats:
    elapsed_ms: float = 0.0
    functions_total: int = 0
    functions_complete: int = 0
    instructions_total: int = 0
    warnings: int = 0
    errors: int = 0
    coverage: float = 0.0
    mean_confidence: float = 0.0


@dataclasses.dataclass
class DecompileResult:
    """Structured outcome of one decompilation."""

    ok: bool
    source: str
    arch: str
    format: str
    output_file: Optional[str]
    stats: Stats
    functions: List[FunctionInfo]
    diagnostics: List[Diagnostic]
    error_code: str = ""
    error_message: str = ""

    @property
    def confidence(self) -> float:
        """Fraction of recovered functions that were reconstructed completely."""
        return self.stats.mean_confidence

    def function(self, name: str) -> Optional[FunctionInfo]:
        for f in self.functions:
            if f.name == name:
                return f
        return None

    def __str__(self) -> str:
        return (
            "<DecompileResult %s %s: %d/%d functions, %.1f ms>"
            % (
                self.arch,
                self.format,
                self.stats.functions_complete,
                self.stats.functions_total,
                self.stats.elapsed_ms,
            )
        )


class Decompiler:
    """A reusable decompiler context.

    Options may be given as constructor keywords or set later through
    :meth:`set_option`. Recognised options: ``arch``, ``format``,
    ``optimization``, ``symbols``, ``jobs``, ``annotate``, ``verify``.
    """

    _OPTIONS = ("arch", "format", "optimization", "symbols", "jobs", "annotate", "verify")

    def __init__(self, library: Optional[str] = None, **options: Any):
        self._engine = get_engine(library)
        self._options: Dict[str, Any] = {}
        for key, value in options.items():
            self.set_option(key, value)

    # -- configuration ---------------------------------------------------
    def set_option(self, key: str, value: Any) -> "Decompiler":
        if key not in self._OPTIONS:
            raise ValueError("unknown option %r (known: %s)" % (key, ", ".join(self._OPTIONS)))
        if isinstance(value, bool):
            value = "1" if value else "0"
        self._engine.set_option(key, value)
        self._options[key] = value
        return self

    @property
    def options(self) -> Dict[str, Any]:
        return dict(self._options)

    def set_progress(self, callback) -> bool:
        """Register callback(done, total) in function-passes, or None to clear.

        Returns False when the active engine has no progress support.
        """
        setter = getattr(self._engine, "set_progress", None)
        if setter is None:
            return False
        return bool(setter(callback))

    @property
    def version(self) -> str:
        return self._engine.version

    @property
    def backend(self) -> str:
        """'cython' when the compiled accelerator is in use, else 'ctypes'."""
        return type(self._engine).__name__

    def capabilities(self) -> List[Dict[str, str]]:
        return self._engine.capabilities()

    # -- work ------------------------------------------------------------
    def decompile(
        self,
        input_file: str,
        output_file: Optional[str] = None,
        raise_on_error: bool = False,
    ) -> DecompileResult:
        """Decompile ``input_file``.

        Writes the reconstructed C to ``output_file`` when given, and always
        returns the source in the result object.
        """
        if not os.path.exists(input_file):
            raise FileNotFoundError(input_file)
        payload = self._engine.decompile(input_file, output_file)
        report = payload.get("report") or {}
        stats = Stats(
            elapsed_ms=payload["elapsed_ms"],
            functions_total=payload["functions_total"],
            functions_complete=payload["functions_complete"],
            instructions_total=payload["instructions_total"],
            warnings=payload["warnings"],
            errors=payload["errors"],
            coverage=payload["coverage"],
            mean_confidence=payload["mean_confidence"],
        )
        result = DecompileResult(
            ok=payload["ok"],
            source=payload["c_source"],
            arch=payload["arch"],
            format=payload["format"],
            output_file=output_file,
            stats=stats,
            functions=[FunctionInfo.from_dict(f) for f in report.get("functions", [])],
            diagnostics=[
                Diagnostic(
                    severity=int(d.get("severity", 0)),
                    code=d.get("code", ""),
                    message=d.get("message", ""),
                    address=int(d.get("address", 0)),
                )
                for d in report.get("diagnostics", [])
            ],
            error_code=payload["error_code"],
            error_message=payload["error_message"],
        )
        if raise_on_error and not result.ok:
            raise DecompileError(result.error_message, code=result.error_code)
        return result

    def decompile_to_string(self, input_file: str) -> str:
        """Convenience: return only the reconstructed C."""
        return self.decompile(input_file).source

    def close(self) -> None:
        self._engine.close()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()
        return False
