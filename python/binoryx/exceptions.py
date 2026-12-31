"""BINORYX exceptions.

SPDX-License-Identifier: MIT
"""


class BINORYXError(Exception):
    """Base class for every error raised by the BINORYX Python package."""

    def __init__(self, message, code=""):
        super().__init__(message)
        self.code = code

    def __str__(self):
        if self.code:
            return "[%s] %s" % (self.code, super().__str__())
        return super().__str__()


class LibraryNotFound(BINORYXError):
    """The native engine library could not be located."""


class DecompileError(BINORYXError):
    """The engine reported a failure while decompiling."""


class OptionError(BINORYXError):
    """An invalid option was passed to the engine."""
