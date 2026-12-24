"""Database connection and repository exports."""

from hr_assistant.database.connection import connect, connect_audit, resolve_db_path
from hr_assistant.database.repository import HRRepository

__all__ = [
    "HRRepository",
    "connect",
    "connect_audit",
    "resolve_db_path",
]
