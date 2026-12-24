"""TUI do torrscan para selecionar um arquivo ``.torrent``."""

from __future__ import annotations

import os
import re
from collections.abc import Iterable
from pathlib import Path

from rich import box
from rich.panel import Panel
from rich.table import Table
from rich.text import Text
from textual import events
from textual.app import App, ComposeResult
from textual.binding import Binding
from textual.containers import Horizontal, Vertical, VerticalScroll
from textual.screen import Screen
from textual.widgets import Footer, Input, Label, ListItem, ListView, Static

from torrscan import DEFAULT_MAX_SIZE, reporter
from torrscan.intel import query_virustotal
from torrscan.models import ERROR_EXIT_CODE, ScanReport
from torrscan.parser import TorrentParseError, parse_torrent_file
from torrscan.rules import DISK_IMAGE_EXTENSIONS, report_from_findings, scan_meta

SLANT_BANNER = r"""████████╗ ██████╗ ██████╗ ██████╗ ███████╗ ██████╗ █████╗ ███╗   ██╗
╚══██╔══╝██╔═══██╗██╔══██╗██╔══██╗██╔════╝██╔════╝██╔══██╗████╗  ██║
   ██║   ██║   ██║██████╔╝██████╔╝███████╗██║     ███████║██╔██╗ ██║
   ██║   ██║   ██║██╔══██╗██╔══██╗╚════██║██║     ██╔══██║██║╚██╗██║
   ██║   ╚██████╔╝██║  ██║██║  ██║███████║╚██████╗██║  ██║██║ ╚████║
   ╚═╝    ╚═════╝ ╚═╝  ╚═╝╚═╝  ╚═╝╚══════╝ ╚═════╝╚═╝  ╚═╝╚═╝  ╚═══╝"""

COMPACT_BANNER = (
    "[#39FF14]TORRSCAN[/]\n"
    "[#758075]TORRENT SECURITY ANALYZER[/]\n"
    "[#39FF14][ OFFLINE READY - STRICT-OFFLINE ][/]"
)

BANNER_MIN_WIDTH = 100

RESULT_TEXT = "#D0D8D0"
RESULT_MUTED = "#758075"
RESULT_GREEN = "#39FF14"
RESULT_BORDER = "#168A32"
RESULT_RED = "#FF3030"

RESULT_RISK_ACCENTS: dict[str, str] = {
    "SEGURO": RESULT_GREEN,
    "ATENÇÃO": RESULT_RED,
    "ALTO_RISCO": RESULT_RED,
}

RESULT_RISK_TEXT_STYLES: dict[str, str] = {
    "SEGURO": f"bold {RESULT_GREEN}",
    "ATENÇÃO": f"bold {RESULT_RED}",
    "ALTO_RISCO": f"bold {RESULT_RED}",
}

RESULT_RISK_BADGE_STYLES: dict[str, str] = {
    "SEGURO": f"bold {RESULT_GREEN}",
    "ATENÇÃO": f"bold {RESULT_RED}",
    "ALTO_RISCO": f"bold {RESULT_RED}",
}

RESULT_FINDING_STATES: dict[str, tuple[str, str]] = {
    "SEGURO": ("ok", f"bold {RESULT_GREEN}"),
    "ATENÇÃO": ("alerta", f"bold {RESULT_RED}"),
    "ALTO_RISCO": ("crítico", f"bold {RESULT_RED}"),
}

VIDEO_EXTENSIONS = frozenset(
    {
        ".mkv",
        ".mp4",
        ".avi",
        ".mov",
        ".wmv",
        ".m4v",
        ".mpg",
        ".mpeg",
        ".webm",
        ".ts",
        ".m2ts",
        ".flv",
    }
)
AUDIO_EXTENSIONS = frozenset(
    {
        ".mp3",
        ".flac",
        ".wav",
        ".aac",
        ".ogg",
        ".opus",
        ".m4a",
        ".wma",
        ".alac",
        ".ape",
        ".aiff",
    }
)
GAME_EXTENSIONS = frozenset(
    {
        ".nsp",
        ".xci",
        ".cia",
        ".3ds",
        ".nds",
        ".gba",
        ".gbc",
        ".n64",
        ".psp",
        ".rom",
        ".wad",
    }
)
SOFTWARE_EXTENSIONS = frozenset(
    {
        ".exe",
        ".msi",
        ".dmg",
        ".pkg",
        ".deb",
        ".rpm",
        ".apk",
        ".appimage",
        ".jar",
        ".bat",
        ".cmd",
    }
)
GAME_KEYWORDS = (
    "repack",
    "fitgirl",
    "codex",
    "plaza",
    "skidrow",
    "elamigos",
    "game",
    "jogo",
    "switch",
    "ps4",
    "ps5",
    "xbox",
    "nintendo",
    "steam",
    "gog",
)
VIDEO_KEYWORDS = (
    "filme",
    "movie",
    "serie",
    "série",
    "series",
    "temporada",
    "season",
    "episodio",
    "episódio",
    "1080p",
    "720p",
    "2160p",
    "4k",
    "bluray",
    "web-dl",
    "hdrip",
    "dublado",
    "legendado",
)
AUDIO_KEYWORDS = (
    "album",
    "álbum",
    "discografia",
    "soundtrack",
    "trilha sonora",
    "ost",
    "single",
)
SOFTWARE_KEYWORDS = (
    "software",
    "programa",
    "aplicativo",
    "windows",
    "office",
    "adobe",
    "driver",
    "app",
    "portable",
    "instalador",
    "setup",
)
EPISODE_PATTERN = re.compile(r"\bs\d{1,2}e\d{1,2}\b")
SUSPICIOUS_EXECUTABLE_RULES = frozenset({"EXECUTABLE_FILE", "SCRIPT_FILE"})
VERDICT_LABEL_WIDTH = 19
EMPTY_DISCOVERY_MESSAGE = (
    "Nenhum .torrent encontrado na pasta atual nem em ~/Downloads.\n"
    "Cole ou informe um caminho no campo abaixo e pressione Enter, "
    "ou pressione r para atualizar."
)
EMPTY_FILTER_MESSAGE = (
    "Nenhum .torrent corresponde à busca.\n"
    "Pressione Esc para voltar à lista ou r para atualizar."
)


def _risk_badge(risk_level: str) -> Text:
    style = RESULT_RISK_BADGE_STYLES.get(
        risk_level,
        RESULT_RISK_BADGE_STYLES["ALTO_RISCO"],
    )
    return Text(risk_level, style=style)


def _finding_state(finding) -> tuple[str, str]:
    return RESULT_FINDING_STATES.get(
        finding.risk_level,
        ("alerta", f"bold {RESULT_RED}"),
    )


def _resolve_start_dir(start_dir: Path | None) -> Path:
    if start_dir is not None:
        return start_dir.expanduser()
    downloads = Path.home() / "Downloads"
    if downloads.is_dir():
        return downloads
    return Path.cwd()


def _path_identity(path: Path) -> str:
    try:
        resolved = path.resolve(strict=False)
    except OSError:
        resolved = path.absolute()
    return os.path.normcase(str(resolved))


def _discovery_roots(start_dir: Path | None = None) -> list[Path]:
    candidates: list[Path] = []
    if start_dir is not None:
        candidates.append(start_dir)
    candidates.extend([Path.cwd(), Path.home() / "Downloads"])
    return _unique_roots(candidates)


def _unique_roots(candidates: Iterable[Path]) -> list[Path]:
    roots: list[Path] = []
    seen: set[str] = set()
    for candidate in candidates:
        expanded = candidate.expanduser()
        identity = _path_identity(expanded)
        if identity in seen:
            continue
        seen.add(identity)
        roots.append(expanded)
    return roots


def discover_torrents(
    roots: Iterable[Path],
) -> list[tuple[Path, float, float]]:
    """Descobre ``.torrent`` em raízes rasas, ordenados do mais novo ao mais antigo."""
    entries: list[tuple[Path, float, float]] = []
    seen: set[str] = set()
    for root in roots:
        directory = root.expanduser()
        try:
            candidates = list(directory.iterdir())
        except OSError:
            continue
        for candidate in candidates:
            try:
                if not candidate.is_file() or candidate.suffix.lower() != ".torrent":
                    continue
                identity = _path_identity(candidate)
                if identity in seen:
                    continue
                stat = candidate.stat()
            except OSError:
                continue
            seen.add(identity)
            entries.append((candidate, stat.st_size / 1024, stat.st_mtime))
    entries.sort(key=lambda item: (-item[2], str(item[0]).lower()))
    return entries


def scan_torrent(
    path: Path | str,
    *,
    mode: str = "strict-offline",
    max_bytes: int = DEFAULT_MAX_SIZE,
) -> ScanReport:
    """Executa a análise estática (e opcionalmente VT) de um ``.torrent``."""

    torrent_path = str(path)
    try:
        meta = parse_torrent_file(torrent_path, max_size=max_bytes)
        report = scan_meta(meta, torrent_path=torrent_path)
        if mode == "vt":
            vt_findings, intel_report = query_virustotal(meta)
            report = report_from_findings(
                [*report.findings, *vt_findings],
                meta,
                torrent_path=torrent_path,
                intel=intel_report,
            )
    except (TorrentParseError, OSError, ValueError) as exc:
        report = ScanReport(
            torrent_path=torrent_path,
            meta=None,
            error=str(exc),
            exit_code=ERROR_EXIT_CODE,
        )
    except Exception as exc:
        report = ScanReport(
            torrent_path=torrent_path,
            meta=None,
            error=f"erro inesperado: {exc}",
            exit_code=ERROR_EXIT_CODE,
        )
    return report


def _file_extension(path: str) -> str:
    name = path.replace("\\", "/").rsplit("/", 1)[-1].rstrip(" .")
    if "." not in name:
        return ""
    stem, extension = name.rsplit(".", 1)
    if not stem:
        return ""
    return f".{extension.lower()}"


def _infer_category(meta) -> str:
    paths = [entry.path for entry in meta.files] if meta.files else [meta.name]
    counts = {
        "filme/série": 0,
        "áudio": 0,
        "jogo": 0,
        "software": 0,
        "imagem / sistema": 0,
    }
    for path in paths:
        extension = _file_extension(path)
        if extension in DISK_IMAGE_EXTENSIONS:
            counts["imagem / sistema"] += 1
        elif extension in VIDEO_EXTENSIONS:
            counts["filme/série"] += 1
        elif extension in AUDIO_EXTENSIONS:
            counts["áudio"] += 1
        elif extension in GAME_EXTENSIONS:
            counts["jogo"] += 1
        elif extension in SOFTWARE_EXTENSIONS:
            counts["software"] += 1

    haystack = " ".join((meta.name, *paths)).lower()
    has_game_keyword = any(keyword in haystack for keyword in GAME_KEYWORDS)
    if has_game_keyword and counts["jogo"] == 0 and counts["software"] > 0:
        return "jogo"
    if any(counts.values()):
        return max(counts, key=lambda category: counts[category])
    if has_game_keyword:
        return "jogo"
    if any(keyword in haystack for keyword in VIDEO_KEYWORDS):
        return "filme/série"
    if EPISODE_PATTERN.search(haystack):
        return "filme/série"
    if any(keyword in haystack for keyword in AUDIO_KEYWORDS):
        return "áudio"
    if any(keyword in haystack for keyword in SOFTWARE_KEYWORDS):
        return "software"
    return "outro"


def _main_trackers(meta, *, limit: int = 3) -> str:
    unique: list[str] = []
    for url in meta.announce_urls:
        value = url.strip()
        if value and value not in unique:
            unique.append(value)
    if not unique:
        return "nenhum"
    shown = ", ".join(unique[:limit])
    remaining = len(unique) - limit
    if remaining > 0:
        shown += f" (+{remaining})"
    return shown


def _single_line(value: str) -> str:
    return " ".join(value.split())


def _verdict_badge(risk_level: str) -> Text:
    label = "PERIGO" if risk_level == "ALTO_RISCO" else risk_level
    style = RESULT_RISK_BADGE_STYLES.get(risk_level, f"bold {RESULT_RED}")
    if label not in {"SEGURO", "ATENÇÃO", "PERIGO"}:
        label = "PERIGO"
    return Text(f"[{label}]", style=style)


def _verdict_row(label: str, value: str | Text) -> Text:
    value_text = value if isinstance(value, Text) else Text(value)
    return Text.assemble(
        Text("  "),
        Text(f"{label:<{VERDICT_LABEL_WIDTH}}", style=f"bold {RESULT_GREEN}"),
        Text("  "),
        value_text,
    )


def _verdict_reason(report: ScanReport) -> Text:
    if report.findings:
        suspicious = [
            finding
            for finding in report.findings
            if finding.rule_id in SUSPICIOUS_EXECUTABLE_RULES
        ]
        if suspicious:
            targets: list[str] = []
            for finding in suspicious:
                target = reporter._display_target(finding) or finding.rule_id
                entry = f"{target} ({finding.rule_id})"
                if entry not in targets:
                    targets.append(entry)
            shown = ", ".join(targets[:3])
            if len(targets) > 3:
                shown += f" (+{len(targets) - 3})"
            label = (
                "Executável/script suspeito"
                if len(targets) == 1
                else "Executáveis/scripts suspeitos"
            )
            return Text(
                _single_line(f"{label}: {shown}"),
                style=f"bold {RESULT_RED}",
            )

        top = max(
            report.findings,
            key=lambda finding: (finding.score, finding.risk_level == "ALTO_RISCO"),
        )
        target = reporter._display_target(top)
        reason = _single_line(reporter._display_reason(top, target))
        return Text(f"{reason} ({top.rule_id})", style=f"bold {RESULT_RED}")

    return Text(
        "Nenhum indicador suspeito encontrado no metainfo.",
        style=f"bold {RESULT_GREEN}",
    )


def _build_verdict_renderable(report: ScanReport) -> Panel:
    heading_style = f"bold {RESULT_GREEN}"
    if report.meta is None or report.error is not None:
        lines = [
            Text("Conteúdo", style=heading_style),
            _verdict_row("Arquivo", report.torrent_path or "-"),
            _verdict_row(
                "Erro",
                Text(
                    _single_line(report.error or "metadados indisponíveis"),
                    style=f"bold {RESULT_RED}",
                ),
            ),
            Text(""),
            Text("Veredito", style=heading_style),
            _verdict_row(
                "Nível",
                Text("[ERRO]", style=f"bold {RESULT_RED}"),
            ),
            _verdict_row(
                "Motivo",
                Text(
                    "Não foi possível avaliar o torrent.",
                    style=f"bold {RESULT_RED}",
                ),
            ),
        ]
        return _panel(
            _join_lines(lines),
            "RESUMO + VEREDITO",
            border_style=RESULT_RED,
            title_style=f"bold {RESULT_RED}",
        )

    meta = report.meta
    category = _infer_category(meta)
    trackers = _main_trackers(meta)
    lines = [
        Text("Conteúdo", style=heading_style),
        _verdict_row("Nome", meta.name),
        _verdict_row("Tamanho", reporter.format_size(meta.total_size)),
        _verdict_row("Arquivos", f"{meta.file_count} arquivo(s)"),
        _verdict_row("Categoria", category),
        _verdict_row("Trackers principais", trackers),
        Text(""),
        Text("Veredito", style=heading_style),
        _verdict_row("Nível", _verdict_badge(report.risk_level)),
        _verdict_row("Motivo", _verdict_reason(report)),
    ]
    return _panel(_join_lines(lines), "RESUMO + VEREDITO")


def _join_lines(lines: list[Text]) -> Text:
    content = Text()
    for index, line in enumerate(lines):
        if index:
            content.append("\n")
        content.append_text(line)
    return content


def _panel(
    renderable: object,
    title: str,
    *,
    border_style: str = RESULT_BORDER,
    title_style: str | None = None,
) -> Panel:
    resolved_title_style = title_style or f"bold {RESULT_GREEN}"
    return Panel(
        renderable,
        title=Text(title, style=resolved_title_style),
        title_align="left",
        box=box.SQUARE,
        border_style=border_style,
        padding=(0, 1),
        expand=True,
    )


def _build_info_renderable(report: ScanReport) -> Panel:
    if report.meta is None or report.error is not None:
        lines = [
            reporter._kv_line("Arquivo", report.torrent_path or "-"),
            reporter._kv_line(
                "Erro",
                report.error or "metadados indisponíveis",
                value_style=f"bold {RESULT_RED}",
            ),
        ]
        return _panel(
            _join_lines(lines),
            "ERRO",
            border_style=RESULT_RED,
            title_style=f"bold {RESULT_RED}",
        )

    lines = reporter._file_information_lines(report.meta, wrap_hash=True)
    return _panel(_join_lines(lines), "INFORMAÇÕES")


def _build_security_renderable(report: ScanReport) -> Panel:
    if report.meta is None or report.error is not None:
        return _panel(
            Text("Análise indisponível.", style=f"bold {RESULT_RED}"),
            "AVALIAÇÃO DE SEGURANÇA",
        )

    risk_style = RESULT_RISK_ACCENTS.get(report.risk_level, RESULT_RED)
    lines = [
        reporter._kv_line(
            "Score", f"{report.score} / 100", value_style=f"bold {risk_style}"
        ),
        Text.assemble(
            reporter._label("Barra"),
            Text("  "),
            Text(
                f"[{reporter._score_bar(report.score, blocks=True)}]",
                style=f"bold {risk_style}",
            ),
        ),
        Text.assemble(
            reporter._label("Nível"),
            Text("  "),
            _risk_badge(report.risk_level),
        ),
        reporter._kv_line(
            "Exit", str(report.exit_code), value_style=f"bold {RESULT_TEXT}"
        ),
    ]
    return _panel(_join_lines(lines), "AVALIAÇÃO DE SEGURANÇA")


def _build_findings_renderable(report: ScanReport) -> Panel:
    if report.meta is None or report.error is not None:
        return _panel(
            Text("Nenhum achado.", style=RESULT_MUTED),
            "ACHADOS",
        )

    if not report.findings:
        return _panel(
            Text("Nenhum achado suspeito.", style=f"bold {RESULT_GREEN}"),
            "ACHADOS",
        )

    targets = [reporter._display_target(finding) for finding in report.findings]
    show_target = any(target is not None for target in targets)
    table = Table(
        box=box.SIMPLE_HEAD,
        show_edge=False,
        pad_edge=False,
        expand=True,
        padding=(0, 1),
        header_style=f"bold {RESULT_GREEN}",
    )
    table.add_column("Risco", no_wrap=True)
    table.add_column("Regra", no_wrap=True, overflow="ellipsis")
    if show_target:
        table.add_column(
            "Alvo",
            no_wrap=True,
            overflow="ellipsis",
            max_width=reporter.PATH_MAX_WIDTH,
        )
    table.add_column("Motivo", overflow="fold")
    table.add_column("Estado", no_wrap=True)

    for finding, target in zip(report.findings, targets, strict=True):
        risk_style = RESULT_RISK_TEXT_STYLES.get(
            finding.risk_level,
            f"bold {RESULT_RED}",
        )
        state_label, state_style = _finding_state(finding)
        row: list[Text] = [
            Text(
                f"{finding.risk_level} {finding.score}",
                style=risk_style,
                no_wrap=True,
            ),
            Text(
                finding.rule_id,
                style=f"bold {RESULT_TEXT}",
                no_wrap=True,
                overflow="ellipsis",
            ),
        ]
        if show_target:
            display = (
                reporter.truncate_target(target, reporter.PATH_MAX_WIDTH)
                if target is not None
                else "—"
            )
            row.append(
                Text(
                    display,
                    style=RESULT_TEXT,
                    no_wrap=True,
                    overflow="ellipsis",
                )
            )
        row.append(
            Text(
                reporter._display_reason(finding, target),
                style=RESULT_TEXT,
                overflow="fold",
            )
        )
        row.append(Text(state_label, style=state_style, no_wrap=True))
        table.add_row(*row)

    return _panel(table, "ACHADOS")


def _build_summary_renderable(report: ScanReport) -> Panel:
    if report.meta is None or report.error is not None:
        summary = f"erro · exit {report.exit_code}"
        summary_style = f"bold {RESULT_RED}"
    else:
        summary = reporter._summary_text(report)
        summary_style = RESULT_TEXT
    return _panel(Text(summary, style=summary_style), "RESUMO")


class TorrentListItem(ListItem):
    """Item da lista que carrega o caminho do ``.torrent`` associado."""

    def __init__(self, path: Path, size_kb: float) -> None:
        super().__init__(
            Horizontal(
                Label(path.name, classes="item-name", markup=False),
                Label(f"{size_kb:.1f} KB", classes="item-size", markup=False),
                classes="item-row",
            )
        )
        self.path = path
        self.size_kb = size_kb


class TorrentListView(ListView):
    """ListView com ``Enter`` visível no rodapé."""

    BINDINGS = [Binding("enter", "select_cursor", "Selecionar", key_display="Enter")]


class SearchInput(Input):
    """Input com ``Enter`` visível no rodapé."""

    BINDINGS = [Binding("enter", "submit", "Selecionar", key_display="Enter")]


class PathInput(Input):
    """Campo rápido para colar/informar o caminho de um ``.torrent``."""

    BINDINGS = [Binding("enter", "submit", "Abrir", key_display="Enter")]


class SelectorScreen(Screen[None]):
    """Tela inicial: escolhe um ``.torrent`` e abre a tela de resultado."""

    BINDINGS = [
        Binding("r", "refresh", "Atualizar"),
        Binding("d", "downloads", "Downloads"),
        Binding("c", "current", "Pasta atual"),
        Binding("p", "focus_path", "Caminho"),
        Binding("slash", "focus_search", "Pesquisar", key_display="/"),
        Binding("enter", "select", "Selecionar", key_display="Enter"),
        Binding("escape", "blur_search", "Voltar", show=False),
        Binding("q", "quit", "Sair"),
    ]

    def __init__(
        self,
        start_dir: Path,
        *,
        discovery_roots: Iterable[Path] | None = None,
        mode: str = "strict-offline",
        max_bytes: int = DEFAULT_MAX_SIZE,
    ) -> None:
        super().__init__()
        self._directory = start_dir
        self._roots = _unique_roots(
            discovery_roots
            if discovery_roots is not None
            else _discovery_roots(start_dir)
        )
        self._mode = mode
        self._max_bytes = max_bytes
        self._entries: list[tuple[Path, float, float]] = []

    def compose(self) -> ComposeResult:
        with Vertical(id="main"):
            yield Static(SLANT_BANNER, id="banner")
            with Horizontal(id="header-bar"):
                yield Static(
                    self._directory_title(),
                    id="directory",
                    markup=False,
                )
                yield Static("0 .torrent", id="count", markup=False)
            with Horizontal(id="search-bar"):
                yield Static(">", id="search-prompt", markup=False)
                yield SearchInput(placeholder="find file torrent", id="search")
            with Horizontal(id="path-bar"):
                yield Static("Caminho", id="path-prompt", markup=False)
                yield PathInput(
                    placeholder="Cole ou informe um caminho .torrent e pressione Enter",
                    id="path-input",
                )
            yield Static("", id="path-feedback", classes="hidden", markup=False)
            yield TorrentListView(id="file-list")
            yield Static("", id="empty-state", classes="hidden", markup=False)
            with Horizontal(id="cards"):
                with Vertical(id="selected-card", classes="card"):
                    yield Static("SELECTED FILE", classes="card-title", markup=False)
                    yield Static(
                        "No file selected",
                        id="selected-value",
                        classes="card-body empty",
                        markup=False,
                    )
                with Vertical(id="engine-card", classes="card"):
                    yield Static("SCAN ENGINE", classes="card-title", markup=False)
                    yield Static(
                        "TORRSCAN CORE\nSTRICT-OFFLINE",
                        id="engine-value",
                        classes="card-body",
                        markup=False,
                    )
        yield Footer(show_command_palette=False)

    async def on_mount(self) -> None:
        self._update_banner()
        await self._populate()
        self._focus_preferred()

    def on_resize(self, event: events.Resize) -> None:
        if self.is_mounted:
            self._update_banner()

    async def on_input_changed(self, event: Input.Changed) -> None:
        if event.input.id == "search":
            await self._populate(event.value)

    async def on_input_submitted(self, event: Input.Submitted) -> None:
        if event.input.id == "search":
            self._select_current()
        elif event.input.id == "path-input":
            await self._submit_path(event.value)

    def on_list_view_selected(self, event: ListView.Selected) -> None:
        if isinstance(event.item, TorrentListItem):
            self._open_result(event.item.path)

    def on_list_view_highlighted(self, event: ListView.Highlighted) -> None:
        self._update_selected_card(event.item)

    async def action_refresh(self) -> None:
        await self._populate()

    async def action_downloads(self) -> None:
        downloads = Path.home() / "Downloads"
        if not downloads.is_dir():
            self._set_path_feedback("Pasta ~/Downloads não encontrada.")
            return
        await self._change_directory(downloads)

    async def action_current(self) -> None:
        await self._change_directory(Path.cwd())

    def action_focus_search(self) -> None:
        self.query_one("#search", Input).focus()

    def action_focus_path(self) -> None:
        self.query_one("#path-input", PathInput).focus()

    def action_blur_search(self) -> None:
        self.query_one("#file-list", ListView).focus()

    def action_select(self) -> None:
        self._select_current()

    def action_quit(self) -> None:
        self.app.exit(0)

    def _focus_preferred(self) -> None:
        if self._entries:
            self.query_one("#file-list", ListView).focus()
        else:
            self.query_one("#path-input", PathInput).focus()

    def _directory_title(self) -> str:
        if len(self._roots) > 1:
            return "DISCOVERY - PASTA ATUAL + DOWNLOADS"
        name = self._directory.name or str(self._directory)
        return f"FILE EXPLORER - {name.upper()}"

    def _update_banner(self) -> None:
        banner = self.query_one("#banner", Static)
        if self.app.size.width >= BANNER_MIN_WIDTH:
            banner.update(SLANT_BANNER)
        else:
            banner.update(COMPACT_BANNER)

    def _scan_directory(self) -> list[tuple[Path, float, float]]:
        return discover_torrents(self._roots)

    async def _populate(self, query: str | None = None) -> None:
        if query is None:
            query = self.query_one("#search", Input).value
        needle = query.strip().lower()
        self._entries = self._scan_directory()

        list_view = self.query_one("#file-list", ListView)
        await list_view.clear()
        shown = 0
        for path, size_kb, _mtime in self._entries:
            if needle and needle not in path.name.lower():
                continue
            await list_view.append(TorrentListItem(path, size_kb))
            shown += 1
        list_view.index = 0 if shown else None
        self._update_header(shown)
        self._update_selected_card(list_view.highlighted_child)
        self._update_empty_state(shown)

    def _update_empty_state(self, shown: int) -> None:
        empty_state = self.query_one("#empty-state", Static)
        if shown:
            empty_state.add_class("hidden")
            return
        message = EMPTY_FILTER_MESSAGE if self._entries else EMPTY_DISCOVERY_MESSAGE
        empty_state.update(Text(message, style=f"bold {RESULT_MUTED}"))
        empty_state.remove_class("hidden")

    def _set_path_feedback(self, message: str) -> None:
        feedback = self.query_one("#path-feedback", Static)
        if not message:
            feedback.update("")
            feedback.add_class("hidden")
            return
        feedback.update(Text(message, style=f"bold {RESULT_RED}"))
        feedback.remove_class("hidden")

    async def _submit_path(self, value: str) -> None:
        raw = value.strip()
        if len(raw) >= 2 and raw[0] == raw[-1] and raw[0] in {'"', "'"}:
            raw = raw[1:-1].strip()
        if not raw:
            self._set_path_feedback("Informe o caminho de um arquivo .torrent.")
            return

        candidate = Path(raw).expanduser()
        try:
            is_file = candidate.is_file()
            is_dir = candidate.is_dir()
        except OSError:
            is_file = False
            is_dir = False

        if is_file:
            self._set_path_feedback("")
            self._open_result(candidate)
            return
        if is_dir:
            self._set_path_feedback("")
            self.query_one("#path-input", Input).value = ""
            await self._change_directory(candidate)
            return
        self._set_path_feedback(f"Caminho não encontrado: {raw}")

    def _update_header(self, shown: int) -> None:
        directory_label = self.query_one("#directory", Static)
        count_label = self.query_one("#count", Static)
        total = len(self._entries)
        directory_label.update(self._directory_title())
        if shown == total:
            count_label.update(f"{shown} .torrent")
        else:
            count_label.update(f"{shown}/{total} .torrent")

    def _update_selected_card(self, item: ListItem | None) -> None:
        selected_label = self.query_one("#selected-value", Static)
        if isinstance(item, TorrentListItem):
            selected_label.remove_class("empty")
            selected_label.update(f"{item.path.name}\n{item.size_kb:.1f} KB")
        else:
            selected_label.add_class("empty")
            selected_label.update("No file selected")

    def _select_current(self) -> None:
        list_view = self.query_one("#file-list", ListView)
        children = list_view.children
        if not children:
            return
        index = list_view.index if list_view.index is not None else 0
        if 0 <= index < len(children):
            item = children[index]
            if isinstance(item, TorrentListItem):
                self._open_result(item.path)

    def _open_result(self, path: Path) -> None:
        if self.app.screen is not self:
            return
        report = scan_torrent(path, mode=self._mode, max_bytes=self._max_bytes)
        self.app.push_screen(
            ResultScreen(
                path,
                report,
                mode=self._mode,
                max_bytes=self._max_bytes,
            )
        )

    async def _change_directory(self, directory: Path) -> None:
        if not directory.is_dir():
            return
        self._directory = directory
        self._roots = [directory]
        self.query_one("#search", Input).value = ""
        await self._populate("")
        self._focus_preferred()


class ResultScreen(Screen[None]):
    """Exibe o relatório da análise dentro da TUI."""

    BINDINGS = [
        Binding("escape", "back", "Voltar", key_display="Esc"),
        Binding("b", "back", "Voltar"),
        Binding("r", "rescan", "Re-escanear"),
        Binding("q", "quit", "Sair"),
    ]

    def __init__(
        self,
        path: Path,
        report: ScanReport,
        *,
        mode: str = "strict-offline",
        max_bytes: int = DEFAULT_MAX_SIZE,
    ) -> None:
        super().__init__()
        self.path = path
        self.report = report
        self._mode = mode
        self._max_bytes = max_bytes

    def compose(self) -> ComposeResult:
        with VerticalScroll(id="result-scroll"):
            yield Static(
                _build_verdict_renderable(self.report),
                id="result-verdict",
                markup=False,
            )
            yield Static(
                _build_info_renderable(self.report),
                id="result-info",
                markup=False,
            )
            yield Static(
                _build_security_renderable(self.report),
                id="result-security",
                markup=False,
            )
            yield Static(
                _build_findings_renderable(self.report),
                id="result-findings",
                markup=False,
            )
            yield Static(
                _build_summary_renderable(self.report),
                id="result-summary",
                markup=False,
            )
        yield Footer(show_command_palette=False)

    def _refresh_widgets(self) -> None:
        self.query_one("#result-verdict", Static).update(
            _build_verdict_renderable(self.report)
        )
        self.query_one("#result-info", Static).update(
            _build_info_renderable(self.report)
        )
        self.query_one("#result-security", Static).update(
            _build_security_renderable(self.report)
        )
        self.query_one("#result-findings", Static).update(
            _build_findings_renderable(self.report)
        )
        self.query_one("#result-summary", Static).update(
            _build_summary_renderable(self.report)
        )

    def action_back(self) -> None:
        self.app.pop_screen()

    def action_rescan(self) -> None:
        self.report = scan_torrent(
            self.path,
            mode=self._mode,
            max_bytes=self._max_bytes,
        )
        self._refresh_widgets()

    def action_quit(self) -> None:
        self.app.exit(int(self.report.exit_code))


class TorrscanApp(App[int]):
    """Aplicação Textual que abre direto na tela de seleção."""

    CSS_PATH = "styles/main.tcss"
    TITLE = "torrscan"

    def __init__(
        self,
        start_dir: Path | None = None,
        *,
        mode: str = "strict-offline",
        max_bytes: int = DEFAULT_MAX_SIZE,
    ) -> None:
        super().__init__(ansi_color=True)
        self._start_dir = _resolve_start_dir(start_dir)
        self._discovery_roots = (
            _unique_roots([self._start_dir])
            if start_dir is not None
            else _discovery_roots(None)
        )
        self._mode = mode
        self._max_bytes = max_bytes

    def on_mount(self) -> None:
        self.push_screen(
            SelectorScreen(
                self._start_dir,
                discovery_roots=self._discovery_roots,
                mode=self._mode,
                max_bytes=self._max_bytes,
            )
        )


def run_tui(
    start_dir: Path | None = None,
    *,
    mode: str = "strict-offline",
    max_bytes: int = DEFAULT_MAX_SIZE,
) -> int:
    """Executa a TUI e retorna o exit code real da análise (0-3)."""

    result = TorrscanApp(
        start_dir,
        mode=mode,
        max_bytes=max_bytes,
    ).run()
    if isinstance(result, int):
        return result
    return 0
