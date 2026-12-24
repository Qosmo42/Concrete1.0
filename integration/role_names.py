"""Public display names of the two roles, for text shown to the owner.

Provisional until final branding approval: change them here only. Internal identifiers stay "luna" (Guide) and "sol"
(Architect) everywhere: API values, database rows, grants, prompts' role ids, stored history and frozen configurations.
"""

GUIDE = "Guide"
ARCHITECT = "Architect"

ROLE_NAMES = {"luna": GUIDE, "sol": ARCHITECT}


def role_name(role: str) -> str:
    """Display name for a role id; unknown ids are returned as they are."""
    return ROLE_NAMES.get(role, role)
