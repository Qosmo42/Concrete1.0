"""Exclusive deployment lock and emergency-stop check for a trusted host."""

import contextlib
import fcntl
import os
import stat


@contextlib.contextmanager
def release_lock(lock_path, disable_path):
    if os.path.lexists(disable_path):
        raise RuntimeError('Deployment is disabled')
    fd = os.open(lock_path, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW | os.O_CLOEXEC, 0o600)
    try:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise RuntimeError('Deployment lock is not a regular file')
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as error:
            raise RuntimeError('Another deployment holds the lock') from error
        if os.path.lexists(disable_path):
            raise RuntimeError('Deployment is disabled')
        yield
    finally:
        os.close(fd)
