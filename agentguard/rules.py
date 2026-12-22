"""Rule loading and validation for Agentguard."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

import yaml

DecisionLevel = Literal["allow", "ask", "block"]
VALID_LEVELS: tuple[DecisionLevel, ...] = ("allow", "ask", "block")
LEVEL_PRIORITY: dict[DecisionLevel, int] = {"allow": 0, "ask": 1, "block": 2}


@dataclass(frozen=True)
class Rule:
    """A single compiled Agentguard rule."""

    id: str
    name: str
    level: DecisionLevel
    pattern: str
    reason: str
    suggestion: str = ""
    enabled: bool = True
    compiled: re.Pattern[str] = field(init=False, repr=False, compare=False)

    def __post_init__(self) -> None:
        if self.level not in VALID_LEVELS:
            raise ValueError(
                f"Invalid level '{self.level}' in rule '{self.id}'. "
                f"Expected one of: {', '.join(VALID_LEVELS)}."
            )
        if not self.id.strip():
            raise ValueError("Rule 'id' must not be empty.")
        if not self.pattern.strip():
            raise ValueError(f"Rule '{self.id}' must have a non-empty 'pattern'.")
        try:
            compiled = re.compile(self.pattern, re.IGNORECASE)
        except re.error as exc:
            raise ValueError(f"Invalid regex in rule '{self.id}': {exc}") from exc
        object.__setattr__(self, "compiled", compiled)


def default_rules_path() -> Path:
    """Return the path to the bundled default rules file."""
    return Path(__file__).resolve().parent.parent / "rules" / "default.yaml"


def load_rules(path: str | Path | None = None) -> list[Rule]:
    """Load and validate rules from a YAML file.

    Falls back to the bundled ``rules/default.yaml`` when ``path`` is None.
    """
    target = Path(path) if path is not None else default_rules_path()
    if not target.exists():
        raise FileNotFoundError(f"Rules file not found: {target}")

    raw = yaml.safe_load(target.read_text(encoding="utf-8"))
    if raw is None:
        return []
    if not isinstance(raw, dict) or "rules" not in raw:
        raise ValueError(f"Rules file '{target}' must contain a top-level 'rules' list.")

    raw_rules = raw["rules"]
    if not isinstance(raw_rules, list):
        raise ValueError(f"'rules' in '{target}' must be a list.")

    rules: list[Rule] = []
    seen_ids: set[str] = set()
    for idx, entry in enumerate(raw_rules):
        if not isinstance(entry, dict):
            raise ValueError(f"Rule at index {idx} in '{target}' must be a mapping.")
        rule_id = str(entry.get("id", "")).strip()
        if rule_id in seen_ids:
            raise ValueError(f"Duplicate rule id '{rule_id}' in '{target}'.")
        seen_ids.add(rule_id)

        rule = Rule(
            id=rule_id,
            name=str(entry.get("name", rule_id)),
            level=str(entry.get("level", "")).strip().lower(),  # type: ignore[arg-type]
            pattern=str(entry.get("pattern", "")),
            reason=str(entry.get("reason", "Matched Agentguard rule.")),
            suggestion=str(entry.get("suggestion", "")),
            enabled=bool(entry.get("enabled", True)),
        )
        if rule.enabled:
            rules.append(rule)

    return rules
