"""Typed immutable data models for skill validation, IOCs, email triage, logs, and timelines."""
from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any


@dataclass(frozen=True)
class SkillMeta:
    name: str
    description: str
    category: str
    path: str
    frontmatter_tokens: int
    has_scripts: bool
    warnings: tuple[str, ...] = ()

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class IocBundle:
    ipv4: tuple[str, ...] = ()
    domains: tuple[str, ...] = ()
    urls: tuple[str, ...] = ()
    emails: tuple[str, ...] = ()
    sha256: tuple[str, ...] = ()
    md5: tuple[str, ...] = ()

    @property
    def total(self) -> int:
        return (
            len(self.ipv4)
            + len(self.domains)
            + len(self.urls)
            + len(self.emails)
            + len(self.sha256)
            + len(self.md5)
        )

    def to_dict(self) -> dict[str, Any]:
        return {"total": self.total, **asdict(self)}


@dataclass(frozen=True)
class AttachmentMeta:
    filename: str
    content_type: str
    size_bytes: int
    sha256: str


@dataclass(frozen=True)
class EmailVerdict:
    file_path: str
    subject: str
    sender: str
    reply_to: str
    return_path: str
    auth_spf: str
    auth_dkim: str
    auth_dmarc: str
    hop_count: int
    risk_score: int
    verdict: str  # "LOW" | "SUSPICIOUS" | "HIGH_RISK"
    signals: tuple[str, ...]
    attachments: tuple[AttachmentMeta, ...]
    iocs: IocBundle

    def to_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d["iocs"] = self.iocs.to_dict()
        return d


@dataclass(frozen=True)
class LogSummary:
    file_path: str
    total_events: int
    time_start: str
    time_end: str
    level_counts: dict[str, int]
    top_actors: tuple[tuple[str, int], ...]
    top_sources: tuple[tuple[str, int], ...]
    iocs: IocBundle

    def to_dict(self) -> dict[str, Any]:
        return {
            "file_path": self.file_path,
            "total_events": self.total_events,
            "time_start": self.time_start,
            "time_end": self.time_end,
            "level_counts": self.level_counts,
            "top_actors": [{"actor": k, "count": v} for k, v in self.top_actors],
            "top_sources": [{"source": k, "count": v} for k, v in self.top_sources],
            "iocs": self.iocs.to_dict(),
        }


@dataclass(frozen=True)
class TimelineEntry:
    timestamp: str
    source: str
    severity: str
    summary: str
