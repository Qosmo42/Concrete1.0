"""Renderização de relatórios do torrscan (rich e JSON)."""

from __future__ import annotations

import json
import sys
from typing import TextIO
from urllib.parse import urlsplit

from rich import box
from rich.console import Console
from rich.panel import Panel
from rich.table import Table
from rich.text import Text

from torrscan import __version__
from torrscan.models import Finding, IntelReport, ScanReport, TorrentMeta

BORDER_GREEN = "#168A32"
TITLE_GREEN = "#39FF14"
ERROR_RED = "#FF3030"

RISK_BADGE_STYLES: dict[str, str] = {
    "SEGURO": f"bold {TITLE_GREEN}",
    "ATENÇÃO": f"bold {ERROR_RED}",
    "ALTO_RISCO": f"bold {ERROR_RED}",
}

RISK_TEXT_STYLES: dict[str, str] = {
    "SEGURO": f"bold {TITLE_GREEN}",
    "ATENÇÃO": f"bold {ERROR_RED}",
    "ALTO_RISCO": f"bold {ERROR_RED}",
}

RISK_ACCENT_STYLES: dict[str, str] = {
    "SEGURO": TITLE_GREEN,
    "ATENÇÃO": ERROR_RED,
    "ALTO_RISCO": ERROR_RED,
}

FINDING_STATES: dict[str, tuple[str, str]] = {
    "SEGURO": ("ok", f"bold {TITLE_GREEN}"),
    "ATENÇÃO": ("alerta", f"bold {ERROR_RED}"),
    "ALTO_RISCO": ("crítico", f"bold {ERROR_RED}"),
}

PATH_MAX_WIDTH = 34
HASH_MAX_WIDTH = 27
MIN_WIDE_WIDTH = 80
LABEL_WIDTH = 10

MODE_LABELS: dict[str, str] = {
    "offline": "offline",
    "strict-offline": "strict-offline",
    "vt": "vt",
}

MODE_STYLES: dict[str, tuple[str, str]] = {
    "offline": (f"bold {TITLE_GREEN}", f"bold {TITLE_GREEN}"),
    "strict-offline": (f"bold {TITLE_GREEN}", f"bold {TITLE_GREEN}"),
    "vt": ("bold white", "bold white"),
}

ENGINE_STYLES: dict[str, tuple[str, str]] = {
    "ok": (f"bold {TITLE_GREEN}", f"bold {TITLE_GREEN}"),
    "parcial": (f"bold {ERROR_RED}", f"bold {ERROR_RED}"),
    "erro": (f"bold {ERROR_RED}", f"bold {ERROR_RED}"),
}


def format_size(num_bytes: int) -> str:
    """Formata um tamanho em bytes de forma legível."""
    if num_bytes < 1024:
        return f"{num_bytes} B"
    value = float(num_bytes)
    for unit in ("KiB", "MiB", "GiB", "TiB", "PiB"):
        value /= 1024.0
        if value < 1024.0 or unit == "PiB":
            return f"{value:.1f} {unit}"
    return f"{num_bytes} B"


def truncate_path(path: str, max_length: int = PATH_MAX_WIDTH) -> str:
    """Encurta caminhos longos preservando o início e a extensão final."""
    if len(path) <= max_length:
        return path
    if max_length <= 3:
        return path[:max_length]

    basename = path.replace("\\", "/").rsplit("/", 1)[-1]
    if not basename:
        return f"{path[: max_length - 3]}..."

    budget = max_length - 3 - len(basename)
    if budget >= 1:
        return f"{path[:budget]}...{basename}"

    dot = basename.rfind(".")
    if 0 < dot < len(basename) - 1:
        extension = basename[dot:]
        stem = basename[:dot]
        keep = max_length - 3 - len(extension)
        if keep >= 1:
            return f"{stem[:keep]}...{extension}"
    return f"{basename[: max_length - 3]}..."


def truncate_hash(info_hash: str, max_length: int = HASH_MAX_WIDTH) -> str:
    """Encurta hashes preservando início e fim com reticências."""
    if len(info_hash) <= max_length:
        return info_hash
    if max_length <= 3:
        return info_hash[:max_length]
    available = max_length - 3
    head = (available + 1) // 2
    tail = available - head
    if tail <= 0:
        return f"{info_hash[:available]}..."
    return f"{info_hash[:head]}...{info_hash[-tail:]}"


def truncate_target(target: str, max_length: int = PATH_MAX_WIDTH) -> str:
    """Encurta alvos preservando domínio/porta em URLs e extensão em caminhos."""
    if len(target) <= max_length:
        return target
    if max_length <= 3:
        return target[:max_length]
    if "://" in target:
        truncated_url = _truncate_url(target, max_length)
        if truncated_url is not None:
            return truncated_url
    return truncate_path(target, max_length)


def _truncate_url(url: str, max_length: int) -> str | None:
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        return None

    scheme = parts.scheme.lower()
    host = parts.hostname
    if not scheme or not host:
        return None

    host_part = f"[{host}]" if ":" in host and not host.startswith("[") else host
    netloc = f"{host_part}:{port}" if port is not None else host_part
    base = f"{scheme}://{netloc}"

    tail = parts.path or ""
    if parts.query:
        tail = f"{tail}?{parts.query}" if tail else f"?{parts.query}"

    if len(base) <= max_length:
        if not tail:
            return base
        room = max_length - len(base)
        if len(tail) <= room:
            return f"{base}{tail}"
        if room >= 4:
            return f"{base}..."
        return base

    if len(netloc) <= max_length:
        room = max_length - len(netloc)
        if room >= 4:
            return f"{netloc}..."
        return netloc

    suffix = netloc[-(max_length - 3) :].lstrip(".")
    return f"...{suffix}"


def risk_badge(risk_level: str) -> Text:
    """Cria o badge colorido do nível de risco."""
    style = RISK_BADGE_STYLES.get(risk_level, f"bold {ERROR_RED}")
    return Text(f" {risk_level} ", style=style)


def render_report(
    report: ScanReport,
    *,
    console: Console | None = None,
    mode: str = "strict-offline",
) -> None:
    """Renderiza o relatório em texto com layout compacto para 80-100 colunas."""
    output = console if console is not None else Console()
    if output.no_color:
        output = Console(
            file=output.file,
            width=output.width,
            force_terminal=False,
            color_system=None,
            no_color=True,
            legacy_windows=output.legacy_windows,
            highlight=False,
        )
    engine_state = _engine_state(report)

    if report.meta is None or report.error is not None:
        _render_error(report, output, mode, engine_state)
        return

    if _use_compact_layout(output):
        _render_compact_report(report, report.meta, output, mode, engine_state)
    else:
        _render_wide_report(report, report.meta, output, mode, engine_state)


def report_to_dict(report: ScanReport) -> dict[str, object]:
    """Converte o relatório para uma estrutura JSON determinística."""
    is_error = report.error is not None
    payload: dict[str, object] = {
        "tool": "torrscan",
        "version": __version__,
        "ok": not is_error,
        "torrent_path": report.torrent_path,
        "exit_code": int(report.exit_code),
        "risk_level": None if is_error else report.risk_level,
        "score": report.score,
        "error": report.error,
        "torrent": (
            None if is_error or report.meta is None else _meta_to_dict(report.meta)
        ),
        "findings": (
            []
            if is_error
            else [_finding_to_dict(finding) for finding in report.findings]
        ),
    }
    if not is_error and report.intel is not None:
        payload["intel"] = _intel_to_dict(report.intel)
    return payload


def report_to_json(report: ScanReport) -> str:
    """Serializa o relatório em JSON ordenado, estável e legível."""
    return json.dumps(
        report_to_dict(report),
        ensure_ascii=False,
        indent=2,
        sort_keys=True,
    )


def write_json(report: ScanReport, *, stream: TextIO | None = None) -> None:
    """Escreve o relatório JSON em um stream."""
    target = stream if stream is not None else sys.stdout
    target.write(report_to_json(report) + "\n")


def _meta_to_dict(meta: TorrentMeta) -> dict[str, object]:
    return {
        "name": meta.name,
        "info_hash": meta.info_hash,
        "info_hash_v2": meta.info_hash_v2,
        "total_size": meta.total_size,
        "piece_length": meta.piece_length,
        "pieces": meta.pieces,
        "file_count": meta.file_count,
        "multi_file": meta.is_multi_file,
        "meta_version": meta.meta_version,
        "is_hybrid": meta.is_hybrid,
        "private": meta.private,
        "comment": meta.comment,
        "created_by": meta.created_by,
        "creation_date": meta.creation_date,
        "announce_urls": list(meta.announce_urls),
        "path_issues": [
            {"path": issue.path, "reason": issue.reason} for issue in meta.path_issues
        ],
        "warnings": list(meta.warnings),
    }


def _finding_to_dict(finding: Finding) -> dict[str, object]:
    return {
        "rule_id": finding.rule_id,
        "risk_level": finding.risk_level,
        "score": finding.score,
        "path": finding.path,
        "reason": finding.reason,
        "details": finding.details,
    }


def _intel_to_dict(intel: IntelReport) -> dict[str, object]:
    return {
        "vt_enabled": intel.vt_enabled,
        "vt_status": intel.vt_status,
        "lookups": [
            {
                "hash": lookup.query_hash,
                "hash_kind": lookup.hash_kind,
                "status": lookup.status,
                "malicious": lookup.malicious,
                "suspicious": lookup.suspicious,
                "undetected": lookup.undetected,
                "harmless": lookup.harmless,
                "timeout": lookup.timeout,
                "detection_ratio": lookup.detection_ratio,
                "message": lookup.message,
            }
            for lookup in intel.lookups
        ],
        "warnings": list(intel.warnings),
    }


def _engine_state(report: ScanReport) -> str:
    if report.error is not None:
        return "erro"
    if report.intel is not None and report.intel.vt_status == "error":
        return "parcial"
    return "ok"


def _use_compact_layout(console: Console) -> bool:
    return console.width < MIN_WIDE_WIDTH


def _supports_unicode_box(console: Console) -> bool:
    if console.legacy_windows:
        return False
    encoding = getattr(console.file, "encoding", None) or "utf-8"
    try:
        "┌┐└┘─│█░".encode(encoding)
    except (LookupError, UnicodeEncodeError):
        return False
    return True


def _panel_box(console: Console) -> box.Box:
    return box.SQUARE if _supports_unicode_box(console) else box.ASCII


def _label(text: str, width: int = LABEL_WIDTH) -> Text:
    padding = " " * max(0, width - len(text))
    return Text(f"{text}{padding}", style="bold white")


def _kv_line(
    label: str,
    value: str,
    *,
    width: int = LABEL_WIDTH,
    value_style: str = "",
) -> Text:
    value_text = Text(value, style=value_style) if value_style else Text(value)
    return Text.assemble(_label(label, width), Text("  "), value_text)


def _join_lines(lines: list[Text]) -> Text:
    content = Text()
    for index, line in enumerate(lines):
        if index:
            content.append("\n")
        content.append_text(line)
    return content


def _score_bar(score: int, width: int = 10, *, blocks: bool = True) -> str:
    clamped = max(0, min(100, score))
    filled = (clamped * width + 50) // 100
    filled_char, empty_char = ("█", "░") if blocks else ("#", "-")
    return f"{filled_char * filled}{empty_char * (width - filled)}"


def _file_information_lines(
    meta: TorrentMeta,
    *,
    wrap_hash: bool = False,
    hash_max_width: int | None = None,
    stack_hash: bool = False,
) -> list[Text]:
    structure = (
        f"{meta.file_count} arquivo(s) (múltiplos)"
        if meta.is_multi_file
        else "1 arquivo (único)"
    )

    protocol = f"BitTorrent · meta v{meta.meta_version}"
    if meta.is_hybrid:
        protocol += " · híbrido"
    if meta.private:
        protocol += " · privado"

    size = f"{format_size(meta.total_size)} ({meta.total_size:,} bytes)"
    hash_value = (
        meta.info_hash
        if hash_max_width is None
        else truncate_hash(meta.info_hash, hash_max_width)
    )
    lines = [
        _kv_line("Nome", meta.name),
        _kv_line("Tamanho", size),
        _kv_line("Arquivos", structure),
    ]
    if stack_hash:
        lines.append(Text("Hash", style="bold white"))
        lines.append(Text(f"  {hash_value}", no_wrap=not wrap_hash))
    else:
        lines.append(
            Text.assemble(
                _label("Hash"),
                Text("  "),
                Text(hash_value, no_wrap=not wrap_hash),
            )
        )
    lines.append(_kv_line("Protocolo", protocol))
    return lines


def _security_assessment_lines(
    report: ScanReport,
    console: Console,
    *,
    blocks: bool = True,
) -> list[Text]:
    risk_style = RISK_ACCENT_STYLES.get(report.risk_level, ERROR_RED)
    use_blocks = blocks and _supports_unicode_box(console)
    return [
        _kv_line("Score", f"{report.score} / 100", value_style=risk_style),
        Text.assemble(
            _label("Barra"),
            Text("  "),
            Text(f"[{_score_bar(report.score, blocks=use_blocks)}]", style=risk_style),
        ),
        Text.assemble(_label("Nível"), Text("  "), risk_badge(report.risk_level)),
        _kv_line("Exit", str(report.exit_code)),
    ]


def _summary_text(report: ScanReport) -> str:
    count = len(report.findings)
    return " · ".join(
        [
            f"{count} achado(s)",
            f"risco {report.risk_level}",
            f"score {report.score}/100",
            f"exit {report.exit_code}",
        ]
    )


def _render_wide_report(
    report: ScanReport,
    meta: TorrentMeta,
    console: Console,
    mode: str,
    engine_state: str,
) -> None:
    _render_header(console, mode, engine_state)
    _render_panels(report, meta, console)

    if report.intel is not None:
        console.print()
        _render_intel(report.intel, console, compact=False)

    console.print()
    _render_findings(report.findings, console, compact=False)

    console.print()
    _render_summary_panel(report, console)


def _render_compact_report(
    report: ScanReport,
    meta: TorrentMeta,
    console: Console,
    mode: str,
    engine_state: str,
) -> None:
    _render_compact_header(console, mode, engine_state)

    console.print()
    console.print(Text("[ INFORMAÇÕES ]", style=f"bold {TITLE_GREEN}"))
    hash_length = len(meta.info_hash)
    if hash_length <= console.width - (LABEL_WIDTH + 2):
        file_lines = _file_information_lines(meta, wrap_hash=True)
    elif hash_length <= console.width - 2:
        file_lines = _file_information_lines(meta, wrap_hash=True, stack_hash=True)
    else:
        file_lines = _file_information_lines(
            meta,
            wrap_hash=True,
            hash_max_width=max(12, console.width - 2),
        )
    for line in file_lines:
        console.print(line)

    console.print()
    console.print(Text("[ AVALIAÇÃO DE SEGURANÇA ]", style=f"bold {TITLE_GREEN}"))
    for line in _security_assessment_lines(report, console, blocks=True):
        console.print(line)

    if report.intel is not None:
        console.print()
        _render_intel(report.intel, console, compact=True)

    console.print()
    _render_findings(report.findings, console, compact=True)

    console.print()
    console.print(Text("[ RESUMO ]", style=f"bold {TITLE_GREEN}"))
    console.print(Text(_summary_text(report)))


def _status_line(
    label: str,
    value: str,
    *,
    label_style: str,
    value_style: str,
) -> Text:
    return Text.assemble(
        Text(label, style=label_style),
        Text(" "),
        Text(value, style=value_style),
    )


def _render_header(console: Console, mode: str, engine_state: str) -> None:
    mode_label = MODE_LABELS.get(mode, mode)
    mode_label_style, mode_value_style = MODE_STYLES.get(
        mode, ("bold white", "bold white")
    )
    engine_label_style, engine_value_style = ENGINE_STYLES.get(
        engine_state, ENGINE_STYLES["ok"]
    )

    banner = Text.assemble(
        Text("torrscan", style=f"bold {TITLE_GREEN}"),
        Text(" "),
        Text(f"v{__version__}", style=f"bold {TITLE_GREEN}"),
    )
    status = Text.assemble(
        _status_line(
            "modo",
            mode_label,
            label_style=mode_label_style,
            value_style=mode_value_style,
        ),
        Text("   "),
        _status_line(
            "motor", "estático", label_style="bold white", value_style="bold white"
        ),
        Text("   "),
        _status_line(
            "estado",
            engine_state,
            label_style=engine_label_style,
            value_style=engine_value_style,
        ),
    )

    console.print(banner)
    console.print(status)
    console.print(Text("-" * console.width, style="dim"))
    console.print()


def _render_compact_header(console: Console, mode: str, engine_state: str) -> None:
    mode_label = MODE_LABELS.get(mode, mode)
    console.print(
        Text.assemble(
            Text("torrscan", style=f"bold {TITLE_GREEN}"),
            Text(f" v{__version__}", style=f"bold {TITLE_GREEN}"),
        )
    )
    console.print(
        Text(
            f"modo {mode_label} · motor estático · estado {engine_state}",
            style="dim",
        )
    )


def _render_panels(report: ScanReport, meta: TorrentMeta, console: Console) -> None:
    box_style = _panel_box(console)
    left_width = max(20, (console.width - 1) * 3 // 5)
    content_width = max(12, left_width - 4)
    inline_hash_width = content_width - (LABEL_WIDTH + 2)
    hash_length = len(meta.info_hash)
    if hash_length <= inline_hash_width:
        file_lines = _file_information_lines(meta)
    elif hash_length <= content_width - 2:
        file_lines = _file_information_lines(meta, stack_hash=True)
    else:
        file_lines = _file_information_lines(
            meta,
            hash_max_width=max(12, content_width - 2),
        )
    file_panel = Panel(
        _join_lines(file_lines),
        title=Text("INFORMAÇÕES", style=f"bold {TITLE_GREEN}"),
        title_align="left",
        box=box_style,
        border_style=BORDER_GREEN,
        padding=(0, 1),
        expand=True,
    )

    security_lines = _security_assessment_lines(report, console, blocks=True)
    security_panel = Panel(
        _join_lines(security_lines),
        title=Text("AVALIAÇÃO DE SEGURANÇA", style=f"bold {TITLE_GREEN}"),
        title_align="left",
        box=box_style,
        border_style=BORDER_GREEN,
        padding=(0, 1),
        expand=True,
    )

    console.print(file_panel)
    console.print()
    console.print(security_panel)


def _render_intel(intel: IntelReport, console: Console, *, compact: bool) -> None:
    lines: list[Text] = [_kv_line("VirusTotal", intel.vt_status)]
    for lookup in intel.lookups:
        short_hash = f"{lookup.hash_kind} {lookup.query_hash[:12]}..."
        if lookup.status == "found":
            detail = (
                f"{short_hash} · {lookup.status} · {lookup.detection_ratio} "
                f"({lookup.malicious} maliciosos, {lookup.suspicious} suspeitos)"
            )
        else:
            detail = f"{short_hash} · {lookup.status}"
        lines.append(Text(f"  {detail}"))
    for warning in intel.warnings:
        lines.append(Text(f"  aviso: {warning}", style="bold red"))

    if compact:
        console.print(Text("[ INTEL EXTERNA ]", style=f"bold {TITLE_GREEN}"))
        for line in lines:
            console.print(line)
        return

    console.print(
        Panel(
            _join_lines(lines),
            title=Text("INTEL EXTERNA", style=f"bold {TITLE_GREEN}"),
            title_align="left",
            box=_panel_box(console),
            border_style=BORDER_GREEN,
            padding=(0, 1),
            expand=True,
        )
    )


def _render_findings(
    findings: tuple[Finding, ...],
    console: Console,
    *,
    compact: bool,
) -> None:
    if compact:
        _render_findings_compact(findings, console)
        return

    box_style = _panel_box(console)
    if not findings:
        console.print(
            Panel(
                Text("Nenhum achado suspeito.", style=f"bold {TITLE_GREEN}"),
                title=Text("ACHADOS", style=f"bold {TITLE_GREEN}"),
                title_align="left",
                box=box_style,
                border_style=BORDER_GREEN,
                padding=(0, 1),
                expand=True,
            )
        )
        return

    targets = [_display_target(finding) for finding in findings]
    show_target = any(target is not None for target in targets)
    show_state = console.width >= 100
    target_max = PATH_MAX_WIDTH

    table = Table(
        box=box.SIMPLE_HEAD,
        show_edge=False,
        pad_edge=False,
        expand=True,
        padding=(0, 1),
        header_style=f"bold {TITLE_GREEN}",
    )
    table.add_column("Risco", no_wrap=True)
    table.add_column("Regra", no_wrap=True, overflow="ellipsis")
    if show_target:
        table.add_column(
            "Alvo",
            no_wrap=True,
            overflow="ellipsis",
            max_width=target_max,
        )
    table.add_column("Motivo", overflow="fold")
    if show_state:
        table.add_column("Estado", no_wrap=True)

    for finding, target in zip(findings, targets, strict=True):
        risk_style = RISK_TEXT_STYLES.get(finding.risk_level, "bold red")
        state_label, state_style = _finding_state(finding)
        row: list[Text] = [
            Text(
                f"{finding.risk_level} {finding.score}", style=risk_style, no_wrap=True
            ),
            Text(finding.rule_id, no_wrap=True, overflow="ellipsis"),
        ]
        if show_target:
            display = truncate_target(target, target_max) if target is not None else "—"
            row.append(Text(display, no_wrap=True, overflow="ellipsis"))
        row.append(Text(_display_reason(finding, target), overflow="fold"))
        if show_state:
            row.append(Text(state_label, style=state_style, no_wrap=True))
        table.add_row(*row)

    console.print(
        Panel(
            table,
            title=Text("ACHADOS", style=f"bold {TITLE_GREEN}"),
            title_align="left",
            box=box_style,
            border_style=BORDER_GREEN,
            padding=(0, 1),
            expand=True,
        )
    )


def _render_findings_compact(
    findings: tuple[Finding, ...],
    console: Console,
) -> None:
    console.print(Text("[ ACHADOS ]", style=f"bold {TITLE_GREEN}"))
    if not findings:
        console.print(Text("  Nenhum achado suspeito.", style=f"bold {TITLE_GREEN}"))
        return

    target_max = max(12, console.width - 10)
    for finding in findings:
        risk_style = RISK_TEXT_STYLES.get(finding.risk_level, "bold red")
        state_label, state_style = _finding_state(finding)
        target = _display_target(finding)

        console.print(
            Text.assemble(
                Text(f"  {finding.risk_level} {finding.score}", style=risk_style),
                Text(f" · {finding.rule_id}", style="bold"),
                Text(" · estado ", style="dim"),
                Text(state_label, style=state_style),
            )
        )
        if target is not None:
            console.print(
                Text.assemble(
                    Text("    Alvo: ", style="dim"),
                    Text(truncate_target(target, target_max)),
                )
            )
        console.print(
            Text.assemble(
                Text("    Motivo: ", style="dim"),
                Text(_display_reason(finding, target)),
            )
        )


def _finding_state(finding: Finding) -> tuple[str, str]:
    return _state_for_risk(finding.risk_level)


def _state_for_risk(risk_level: str) -> tuple[str, str]:
    return FINDING_STATES.get(risk_level, ("alerta", "bold red"))


def _display_target(finding: Finding) -> str | None:
    if finding.file_path:
        return finding.file_path
    for key in ("url", "hash", "media", "executable"):
        value = finding.details.get(key)
        if isinstance(value, str) and value:
            return value
    return None


def _display_reason(finding: Finding, target: str | None) -> str:
    reason = finding.reason
    if target and target != finding.file_path:
        suffix = f": {target}"
        if reason.endswith(suffix):
            return reason[: -len(suffix)]
    return reason


def _render_summary_panel(report: ScanReport, console: Console) -> None:
    console.print(
        Panel(
            Text(_summary_text(report)),
            title=Text("RESUMO", style=f"bold {TITLE_GREEN}"),
            title_align="left",
            box=_panel_box(console),
            border_style=BORDER_GREEN,
            padding=(0, 1),
            expand=True,
        )
    )


def _render_error(
    report: ScanReport,
    console: Console,
    mode: str,
    engine_state: str,
) -> None:
    if _use_compact_layout(console):
        _render_compact_header(console, mode, engine_state)
        console.print()
        console.print(Text("[ ERRO ]", style=f"bold {ERROR_RED}"))
        console.print(_kv_line("Arquivo", report.torrent_path or "-"))
        console.print(
            _kv_line(
                "Erro",
                report.error or "metadados indisponíveis",
                value_style=f"bold {ERROR_RED}",
            )
        )
    else:
        _render_header(console, mode, engine_state)
        lines = [
            _kv_line("Arquivo", report.torrent_path or "-"),
            _kv_line(
                "Erro",
                report.error or "metadados indisponíveis",
                value_style=f"bold {ERROR_RED}",
            ),
        ]
        console.print(
            Panel(
                _join_lines(lines),
                title=Text("ERRO", style=f"bold {ERROR_RED}"),
                title_align="left",
                box=_panel_box(console),
                border_style=ERROR_RED,
                padding=(0, 1),
                expand=True,
            )
        )

    console.print(
        Text.assemble(
            Text(" ERRO ", style=f"bold {ERROR_RED}"),
            "  ",
            Text(f"exit {report.exit_code}", style="dim"),
        )
    )
