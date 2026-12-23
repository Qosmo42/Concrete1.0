"""Code-level check after each tool call: did it really do what it claims?"""
import os


def verify_step(result):
    if not isinstance(result, dict) or not result.get("success"):
        return False
    path = result.get("file_path")
    if path and (not os.path.exists(path) or os.path.getsize(path) == 0):
        return False
    return True
