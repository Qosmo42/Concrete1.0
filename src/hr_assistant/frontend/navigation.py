"""Role-based navigation and presentation helpers for the Streamlit HR portal."""

from __future__ import annotations

from typing import Any


COMMON_PAGES: tuple[tuple[str, str], ...] = (
    ("Dashboard", "⌂"),
    ("AI HR Assistant", "✦"),
    ("My Profile", "◉"),
    ("HR Handbook", "▤"),
    ("My Leave", "◷"),
    ("My Payslip", "▣"),
    ("Employee Directory", "⌕"),
)


def nav_for_role(role: str) -> list[tuple[str, str]]:
    """Return authorized UI navigation entries for display only (backend still enforces all access)."""
    pages = list(COMMON_PAGES)
    if role == "MANAGER":
        pages.insert(6, ("Team Reports", "▥"))
    elif role == "HR_ADMIN":
        pages.insert(6, ("HR Operations", "◈"))
    return pages


def can_view_page(role: str, page: str) -> bool:
    return page in {name for name, _ in nav_for_role(role)}


def pretty_label(value: str) -> str:
    return " ".join(part.capitalize() for part in value.replace("_", " ").split())


def format_display_value(value: Any) -> str:
    if isinstance(value, bool):
        return "Yes" if value else "No"
    if value is None:
        return "—"
    return str(value)
