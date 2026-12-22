from dataclasses import dataclass
from typing import Literal

Mode = Literal["whitelist", "allow_all", "blacklist"]
VALID_MODES = ("whitelist", "allow_all", "blacklist")


def _clean_ids(values) -> frozenset[str]:
    if not values:
        return frozenset()
    if isinstance(values, str):
        values = values.split(",")
    return frozenset(str(item).strip() for item in values if str(item).strip())


def _clean_mode(value: str | None, default: Mode = "whitelist") -> Mode:
    mode = str(value or default).strip().lower()
    if mode not in VALID_MODES:
        raise ValueError(f"invalid access mode: {mode}")
    return mode  # type: ignore[return-value]


@dataclass(frozen=True)
class AccessPolicy:
    """Immutable access-control policy supporting hot replacement without restart."""

    filehelper_sandbox: bool = False
    group_mode: Mode = "whitelist"
    private_mode: Mode = "whitelist"
    group_whitelist: frozenset[str] = frozenset()
    private_whitelist: frozenset[str] = frozenset()
    blacklist: frozenset[str] = frozenset()
    paused: bool = False

    @classmethod
    def allow_everything(cls) -> "AccessPolicy":
        return cls(filehelper_sandbox=False, group_mode="allow_all", private_mode="allow_all")

    @classmethod
    def from_legacy_allowed_threads(cls, allowed_threads: set[str] | frozenset[str]) -> "AccessPolicy":
        cleaned = _clean_ids(allowed_threads)
        if not cleaned:
            return cls.allow_everything()
        if cleaned == frozenset({"filehelper"}):
            return cls(
                filehelper_sandbox=True,
                group_mode="whitelist",
                private_mode="whitelist",
                private_whitelist=frozenset({"filehelper"}),
            )
        groups = frozenset(t for t in cleaned if t.endswith("@chatroom"))
        privates = frozenset(t for t in cleaned if not t.endswith("@chatroom"))
        return cls(
            filehelper_sandbox=False,
            group_mode="whitelist",
            private_mode="whitelist",
            group_whitelist=groups,
            private_whitelist=privates,
        )

    @classmethod
    def from_dict(cls, data: dict | None) -> "AccessPolicy":
        if not data:
            return cls(
                filehelper_sandbox=True,
                group_mode="whitelist",
                private_mode="whitelist",
                private_whitelist=frozenset({"filehelper"}),
            )
        return cls(
            filehelper_sandbox=bool(data.get("filehelper_sandbox", False)),
            group_mode=_clean_mode(data.get("group_mode"), "whitelist"),
            private_mode=_clean_mode(data.get("private_mode"), "whitelist"),
            group_whitelist=_clean_ids(data.get("group_whitelist")),
            private_whitelist=_clean_ids(data.get("private_whitelist")),
            blacklist=_clean_ids(data.get("blacklist")),
            paused=bool(data.get("paused", False)),
        )

    def to_dict(self) -> dict:
        return {
            "filehelper_sandbox": self.filehelper_sandbox,
            "group_mode": self.group_mode,
            "private_mode": self.private_mode,
            "group_whitelist": sorted(self.group_whitelist),
            "private_whitelist": sorted(self.private_whitelist),
            "blacklist": sorted(self.blacklist),
            "paused": self.paused,
        }


def decide_access(policy: AccessPolicy, thread_id: str) -> tuple[bool, str]:
    """Return (allowed, reason) with strict, unambiguous precedence."""
    if policy.paused:
        return False, "paused"
    tid = (thread_id or "").strip()
    if not tid:
        return False, "missing_thread"
    if tid in policy.blacklist:
        return False, "blacklist"
    if policy.filehelper_sandbox:
        if tid == "filehelper":
            return True, "filehelper_sandbox"
        return False, "sandbox_blocked"

    is_group = tid.endswith("@chatroom")
    mode = policy.group_mode if is_group else policy.private_mode
    whitelist = policy.group_whitelist if is_group else policy.private_whitelist

    if mode == "allow_all":
        return True, "allow_all"
    if mode == "blacklist":
        return True, "not_blacklisted"
    if tid in whitelist:
        return True, "group_whitelist" if is_group else "private_whitelist"
    return False, "not_in_group_whitelist" if is_group else "not_in_private_whitelist"
