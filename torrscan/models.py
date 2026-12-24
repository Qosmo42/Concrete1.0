"""Modelos de dados do torrscan."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

RiskLevel = Literal["SEGURO", "ATENÇÃO", "ALTO_RISCO"]
ExitCode = Literal[0, 1, 2, 3]

RISK_EXIT_CODES: dict[str, ExitCode] = {
    "SEGURO": 0,
    "ATENÇÃO": 1,
    "ALTO_RISCO": 2,
}

ERROR_EXIT_CODE: ExitCode = 3


def exit_code_for(risk_level: RiskLevel) -> ExitCode:
    """Retorna o código de saída associado ao nível de risco."""
    return RISK_EXIT_CODES[risk_level]


@dataclass(frozen=True, slots=True)
class TorrentFileEntry:
    """Um arquivo individual listado no metainfo do torrent."""

    path: str
    length: int
    offset: int = 0
    attributes: tuple[str, ...] = ()
    md5sum: str | None = None


@dataclass(frozen=True, slots=True)
class PathIssue:
    """Caminho potencialmente perigoso encontrado no metainfo."""

    path: str
    reason: str


@dataclass(frozen=True, slots=True)
class TorrentMeta:
    """Metadados extraídos e normalizados de um arquivo .torrent."""

    name: str
    info_hash: str
    total_size: int
    piece_length: int
    pieces: int = 0
    files: tuple[TorrentFileEntry, ...] = ()
    announce_urls: tuple[str, ...] = ()
    comment: str | None = None
    created_by: str | None = None
    creation_date: int | None = None
    private: bool = False
    info_hash_v2: str | None = None
    meta_version: int = 1
    is_hybrid: bool = False
    path_issues: tuple[PathIssue, ...] = ()
    warnings: tuple[str, ...] = ()

    @property
    def file_count(self) -> int:
        return len(self.files) if self.is_multi_file else 1

    @property
    def is_multi_file(self) -> bool:
        return bool(self.files)


@dataclass(frozen=True, slots=True)
class Finding:
    """Uma descoberta isolada produzida durante a varredura."""

    code: str
    message: str
    risk_level: RiskLevel
    score: int
    file_path: str | None = None
    details: dict[str, object] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if not 0 <= self.score <= 100:
            raise ValueError("score deve estar entre 0 e 100")

    @property
    def rule_id(self) -> str:
        return self.code

    @property
    def path(self) -> str | None:
        return self.file_path

    @property
    def reason(self) -> str:
        return self.message


@dataclass(frozen=True, slots=True)
class VTLookupResult:
    """Resultado de uma consulta opcional de hash no VirusTotal."""

    query_hash: str
    hash_kind: str
    status: str
    cached: bool = False
    malicious: int = 0
    suspicious: int = 0
    undetected: int = 0
    harmless: int = 0
    timeout: int = 0
    message: str | None = None

    @property
    def total(self) -> int:
        return self.malicious + self.suspicious + self.undetected + self.harmless + self.timeout

    @property
    def detection_ratio(self) -> str:
        return f"{self.malicious + self.suspicious}/{self.total}"


@dataclass(frozen=True, slots=True)
class IntelReport:
    """Resumo de inteligência externa opcional (VirusTotal)."""

    vt_enabled: bool = False
    vt_status: str = "disabled"
    lookups: tuple[VTLookupResult, ...] = ()
    warnings: tuple[str, ...] = ()


@dataclass(frozen=True, slots=True)
class ScanReport:
    """Resultado agregado de uma varredura de torrent."""

    torrent_path: str
    meta: TorrentMeta | None
    findings: tuple[Finding, ...] = ()
    risk_level: RiskLevel = "SEGURO"
    score: int = 0
    exit_code: ExitCode = 0
    error: str | None = None
    intel: IntelReport | None = None

    def __post_init__(self) -> None:
        if not 0 <= self.score <= 100:
            raise ValueError("score deve estar entre 0 e 100")

    @property
    def is_safe(self) -> bool:
        return self.risk_level == "SEGURO"

    @property
    def has_findings(self) -> bool:
        return bool(self.findings)

    @property
    def succeeded(self) -> bool:
        return self.error is None and self.exit_code != ERROR_EXIT_CODE
