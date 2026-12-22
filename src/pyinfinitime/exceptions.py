"""Exceptions raised by pyinfinitime."""


class InfiniTimeError(Exception):
    """Base class for all pyinfinitime errors."""


class InfiniTimeConnectionError(InfiniTimeError):
    """Raised when connecting to or communicating with the watch fails."""


class InfiniTimeNotConnectedError(InfiniTimeError):
    """Raised when an operation is attempted while not connected."""
