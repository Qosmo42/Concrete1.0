"""Prevent standalone CLI runs and other daemons from taking over an active Portal."""

import errno
import os
import tempfile
from contextlib import ExitStack, contextmanager
from hashlib import sha256
from pathlib import Path

from .errors import DeviceOffline

if os.name == "nt":
    import msvcrt

    def _lock(fd: int):
        msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)
else:
    import fcntl

    def _lock(fd: int):
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)


@contextmanager
def claim_device(serial: str, port: int):
    # Never unlink a lock path while another process may hold its open file.
    # The OS releases both locks on close, including after abnormal termination.
    directory = Path(tempfile.gettempdir()) / "phone-agent-locks"
    directory.mkdir(exist_ok=True)
    device = sha256(serial.encode()).hexdigest()
    with ExitStack() as stack:
        for name in (f"device-{device}", f"forward-{port}"):
            handle = stack.enter_context((directory / name).open("a+b"))
            try:
                _lock(handle.fileno())
            except OSError as exc:
                if exc.errno not in {errno.EACCES, errno.EAGAIN}:
                    raise
                raise DeviceOffline(
                    f"Device {serial} or forwarding port {port} is already owned "
                    "by another PhoneAgent process"
                ) from exc
        yield
