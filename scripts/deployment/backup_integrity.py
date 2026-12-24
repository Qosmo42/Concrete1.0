"""Verify backup files against checksums from a trusted backup manifest."""

import hashlib
import os
import stat


def verify_backup(directory, checksums):
    if set(checksums) != {'database.dump', 'private-storage.tar'}:
        raise ValueError('Backup manifest must contain both database and private storage')
    for name, expected in checksums.items():
        if not isinstance(expected, str) or len(expected) != 64 or any(c not in '0123456789abcdef' for c in expected):
            raise ValueError('Invalid backup checksum')
        fd = os.open(os.path.join(directory, name), os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC | os.O_NONBLOCK)
        with os.fdopen(fd, 'rb') as backup:
            if not stat.S_ISREG(os.fstat(backup.fileno()).st_mode):
                raise ValueError('Backup must be a regular file')
            actual = hashlib.file_digest(backup, 'sha256').hexdigest()
        if actual != expected:
            raise ValueError(f'Backup checksum mismatch: {name}')
