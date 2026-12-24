"""Checks that a file or folder is private to this user, on every system.

POSIX: the exact mode (0o600 for files, 0o700 for folders). Windows has no such mode bits (Python reports 0o666 or
0o777 there); privacy is the protected access list instead, which only this user, SYSTEM and Administrators may use.
"""
import os
import stat
import unittest

from backend.platform_support.file_security import owner_only_problem


def assert_private(test: unittest.TestCase, path, posix_mode: int) -> None:
    if os.name == "nt":
        test.assertIsNone(owner_only_problem(path), f"{path} is not private to this user")
    else:
        test.assertEqual(oct(stat.S_IMODE(os.stat(path).st_mode)), oct(posix_mode), str(path))
