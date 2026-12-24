"""torrscan — analisador de segurança para arquivos .torrent."""

from __future__ import annotations

from torrscan.intel import audit_trackers, query_virustotal
from torrscan.models import (
    Finding,
    IntelReport,
    PathIssue,
    ScanReport,
    TorrentFileEntry,
    TorrentMeta,
    VTLookupResult,
)
from torrscan.parser import (
    DEFAULT_MAX_SIZE,
    TorrentParseError,
    parse_torrent_bytes,
    parse_torrent_file,
)
from torrscan.rules import report_from_findings, scan_meta

__all__ = [
    "DEFAULT_MAX_SIZE",
    "Finding",
    "IntelReport",
    "PathIssue",
    "ScanReport",
    "TorrentFileEntry",
    "TorrentMeta",
    "TorrentParseError",
    "VTLookupResult",
    "audit_trackers",
    "parse_torrent_bytes",
    "parse_torrent_file",
    "query_virustotal",
    "report_from_findings",
    "scan_meta",
]

__version__ = "0.3.0"
