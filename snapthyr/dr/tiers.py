"""Recovery tiers (Table 3.8) and RPO/RTO compliance checks."""

from __future__ import annotations

from dataclasses import dataclass

from ..constants import TIERS
from ..util import human_minutes


@dataclass
class TierSpec:
    tier: int
    name: str
    frequency_min: int
    rpo_min: int
    rto_min: int
    strategy: str

    @property
    def label(self) -> str:
        return {
            "pilot_light": "Pilot light",
            "backup_restore": "Backup and restore",
            "backup_restore_archive": "Backup and restore (archive)",
        }[self.strategy]


def tier_specs() -> list[TierSpec]:
    return [TierSpec(t, **{k: v for k, v in d.items()}) for t, d in sorted(TIERS.items())]


def install_default_policies(catalog) -> dict[int, int]:
    """Create the three tier policies of Table 3.8. Returns tier -> policy id."""
    ids = {}
    for s in tier_specs():
        ids[s.tier] = catalog.add_policy(
            f"tier{s.tier}",
            s.tier,
            s.frequency_min,
            s.rpo_min,
            s.rto_min,
            s.strategy,
            retention_days=2555,
            full_every_days=7 if s.tier != 3 else 30,
        )
    return ids


def compliance(tier: int, observed_rpo_min: float | None, observed_rto_min: float | None) -> dict:
    t = TIERS[tier]
    rpo_ok = observed_rpo_min is not None and observed_rpo_min <= t["rpo_min"]
    rto_ok = observed_rto_min is not None and observed_rto_min <= t["rto_min"]
    return {
        "tier": tier,
        "target_rpo_min": t["rpo_min"],
        "observed_rpo_min": observed_rpo_min,
        "rpo_met": rpo_ok,
        "target_rto_min": t["rto_min"],
        "observed_rto_min": observed_rto_min,
        "rto_met": rto_ok,
        "met": rpo_ok and rto_ok,
        "margin_rto": None
        if observed_rto_min is None
        else human_minutes(t["rto_min"] - observed_rto_min),
    }


def worst_case_rpo_min(
    frequency_min: float, backup_duration_min: float, replication_min: float
) -> float:
    """Worst-case RPO = backup interval + time to complete the backup + time to replicate it (3.4.5)."""
    return frequency_min + backup_duration_min + replication_min
