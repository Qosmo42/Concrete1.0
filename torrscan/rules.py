"""Triagem estática e determinística sobre metadados de torrent."""

from __future__ import annotations

from torrscan.intel import audit_trackers
from torrscan.models import (
    Finding,
    IntelReport,
    RiskLevel,
    ScanReport,
    TorrentMeta,
    exit_code_for,
)

EXECUTABLE_EXTENSIONS = frozenset({".exe", ".msi", ".scr", ".lnk", ".jar"})
SCRIPT_EXTENSIONS = frozenset({".bat", ".cmd", ".ps1", ".vbs"})
DISK_IMAGE_EXTENSIONS = frozenset({".iso", ".img"})
DANGEROUS_EXTENSIONS = EXECUTABLE_EXTENSIONS | SCRIPT_EXTENSIONS | DISK_IMAGE_EXTENSIONS
MEDIA_EXTENSIONS = frozenset({".mkv", ".mp4", ".mp3", ".flac", ".epub", ".pdf"})

RTLO = "\u202e"
BIDI_CONTROLS = frozenset(
    {
        "\u061c",
        "\u200e",
        "\u200f",
        "\u202a",
        "\u202b",
        "\u202c",
        "\u202d",
        "\u202e",
        "\u2066",
        "\u2067",
        "\u2068",
        "\u2069",
    }
)

EXECUTABLE_SCORE = 55
DISK_IMAGE_SCORE = 30
DISK_IMAGE_SINGLE_SCORE = 15
DOUBLE_EXTENSION_SCORE = 35
RTLO_SCORE = 60
BIDI_SCORE = 50
TRAILING_SCORE = 30
MEDIA_CONTEXT_SCORE = 30

ALTO_RISCO_THRESHOLD = 50


def scan_meta(meta: TorrentMeta, *, torrent_path: str = "<memory>") -> ScanReport:
    """Executa as regras estáticas sobre os metadados e devolve o relatório."""
    paths = [entry.path for entry in meta.files] if meta.files else [meta.name]

    single_file = not meta.is_multi_file
    has_embedded_executables = any(
        _extension(path) in EXECUTABLE_EXTENSIONS | SCRIPT_EXTENSIONS for path in paths
    )
    disk_image_score = (
        DISK_IMAGE_SINGLE_SCORE
        if single_file and not has_embedded_executables
        else DISK_IMAGE_SCORE
    )

    findings: list[Finding] = []
    for path in paths:
        findings.extend(_findings_for_path(path, disk_image_score=disk_image_score))

    media_paths = [path for path in paths if _extension(path) in MEDIA_EXTENSIONS]
    executable_paths = [
        path
        for path in paths
        if _extension(path) in EXECUTABLE_EXTENSIONS | SCRIPT_EXTENSIONS
    ]
    if media_paths and executable_paths:
        findings.append(
            Finding(
                code="MEDIA_WITH_EXECUTABLE",
                message=(
                    f"mídia {media_paths[0]!r} acompanhada de executável/script "
                    f"{executable_paths[0]!r}"
                ),
                risk_level="ALTO_RISCO",
                score=MEDIA_CONTEXT_SCORE,
                file_path=executable_paths[0],
                details={
                    "media": media_paths[0],
                    "executable": executable_paths[0],
                },
            )
        )

    findings.extend(audit_trackers(meta.announce_urls))

    return report_from_findings(findings, meta, torrent_path=torrent_path)


def report_from_findings(
    findings: list[Finding] | tuple[Finding, ...],
    meta: TorrentMeta,
    *,
    torrent_path: str = "<memory>",
    intel: IntelReport | None = None,
) -> ScanReport:
    """Consolida achados em um ScanReport com score, risco e exit code."""
    materialized = list(findings)
    score = min(100, sum(finding.score for finding in materialized))
    risk_level = _risk_level(score, materialized)
    return ScanReport(
        torrent_path=torrent_path,
        meta=meta,
        findings=tuple(materialized),
        risk_level=risk_level,
        score=score,
        exit_code=exit_code_for(risk_level),
        intel=intel,
    )


def _findings_for_path(
    path: str,
    *,
    disk_image_score: int = DISK_IMAGE_SCORE,
) -> list[Finding]:
    findings: list[Finding] = []
    base = _basename(path)
    clean = base.rstrip(" .")
    extension = _extension_from_name(clean)

    if extension in EXECUTABLE_EXTENSIONS:
        findings.append(
            Finding(
                code="EXECUTABLE_FILE",
                message=f"extensão executável perigosa: {extension}",
                risk_level="ALTO_RISCO",
                score=EXECUTABLE_SCORE,
                file_path=path,
                details={"extension": extension},
            )
        )
    elif extension in SCRIPT_EXTENSIONS:
        findings.append(
            Finding(
                code="SCRIPT_FILE",
                message=f"extensão de script perigosa: {extension}",
                risk_level="ALTO_RISCO",
                score=EXECUTABLE_SCORE,
                file_path=path,
                details={"extension": extension},
            )
        )
    elif extension in DISK_IMAGE_EXTENSIONS:
        findings.append(
            Finding(
                code="DISK_IMAGE",
                message=f"imagem de disco: {extension}",
                risk_level="ATENÇÃO",
                score=disk_image_score,
                file_path=path,
                details={"extension": extension},
            )
        )

    double_extensions = _double_extensions(clean)
    if double_extensions:
        findings.append(
            Finding(
                code="DOUBLE_EXTENSION",
                message=f"extensão dupla suspeita: {', '.join(double_extensions)}",
                risk_level="ATENÇÃO",
                score=DOUBLE_EXTENSION_SCORE,
                file_path=path,
                details={"extensions": tuple(double_extensions)},
            )
        )

    if RTLO in path:
        findings.append(
            Finding(
                code="RTLO",
                message="caractere U+202E (RTLO) detectado",
                risk_level="ALTO_RISCO",
                score=RTLO_SCORE,
                file_path=path,
                details={"codepoint": "U+202E"},
            )
        )

    other_bidi = sorted({char for char in path if char in BIDI_CONTROLS and char != RTLO})
    if other_bidi:
        labels = ", ".join(f"U+{ord(char):04X}" for char in other_bidi)
        findings.append(
            Finding(
                code="BIDI_CONTROL",
                message=f"controle bidi suspeito: {labels}",
                risk_level="ALTO_RISCO",
                score=BIDI_SCORE,
                file_path=path,
                details={"codepoints": tuple(f"U+{ord(char):04X}" for char in other_bidi)},
            )
        )

    if base and base[-1] in " .":
        findings.append(
            Finding(
                code="TRAILING_DOT_SPACE",
                message="nome termina com espaço ou ponto",
                risk_level="ATENÇÃO",
                score=TRAILING_SCORE,
                file_path=path,
                details={"suffix": base[len(base.rstrip(" .")) :]},
            )
        )

    return findings


def _risk_level(score: int, findings: list[Finding]) -> RiskLevel:
    if any(finding.risk_level == "ALTO_RISCO" for finding in findings):
        return "ALTO_RISCO"
    if score >= ALTO_RISCO_THRESHOLD:
        return "ALTO_RISCO"
    if findings:
        return "ATENÇÃO"
    return "SEGURO"


def _basename(path: str) -> str:
    return path.replace("\\", "/").rsplit("/", 1)[-1]


def _extension(path: str) -> str:
    return _extension_from_name(_basename(path).rstrip(" ."))


def _extension_from_name(name: str) -> str:
    if "." not in name:
        return ""
    return f".{name.rsplit('.', 1)[1].lower()}"


def _double_extensions(clean_name: str) -> list[str]:
    parts = clean_name.split(".")
    if len(parts) < 3:
        return []
    hidden = [f".{part.lower()}" for part in parts[1:-1]]
    return [
        extension
        for extension in hidden
        if extension in DANGEROUS_EXTENSIONS or extension in MEDIA_EXTENSIONS
    ]
