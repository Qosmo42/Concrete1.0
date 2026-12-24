"""Interface de linha de comando do torrscan."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path
from typing import NoReturn

from torrscan import DEFAULT_MAX_SIZE, __version__
from torrscan.intel import query_virustotal
from torrscan.models import ERROR_EXIT_CODE, ScanReport
from torrscan.parser import TorrentParseError, parse_torrent_file
from torrscan.reporter import render_report, write_json
from torrscan.rules import report_from_findings, scan_meta


class _ArgumentParser(argparse.ArgumentParser):
    def error(self, message: str) -> NoReturn:
        self.print_usage(sys.stderr)
        self.exit(int(ERROR_EXIT_CODE), f"{self.prog}: erro: {message}\n")


def _positive_int(value: str) -> int:
    try:
        number = int(value)
    except ValueError as exc:
        raise argparse.ArgumentTypeError("deve ser um número inteiro") from exc
    if number <= 0:
        raise argparse.ArgumentTypeError("deve ser maior que zero")
    return number


def build_parser() -> argparse.ArgumentParser:
    parser = _ArgumentParser(
        prog="torrscan",
        description=(
            "Análise estática e strict-offline por padrão de arquivos .torrent "
            "(consulta VirusTotal apenas com --vt)."
        ),
    )
    parser.add_argument(
        "path",
        nargs="?",
        help="caminho do arquivo .torrent",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        dest="json_output",
        help="emite o relatório em JSON determinístico",
    )
    parser.add_argument(
        "--tui",
        action="store_true",
        help=(
            "abre a interface interativa para escolher um .torrent "
            "(padrão quando nenhum caminho é informado; requer terminal "
            "interativo)"
        ),
    )
    parser.add_argument(
        "--cli",
        "--no-tui",
        action="store_true",
        dest="no_tui",
        help=(
            "força o modo CLI clássico, sem abrir a TUI "
            "(útil sem terminal interativo)"
        ),
    )
    parser.add_argument(
        "--max-bytes",
        type=_positive_int,
        default=DEFAULT_MAX_SIZE,
        metavar="N",
        help=f"tamanho máximo do .torrent em bytes (padrão: {DEFAULT_MAX_SIZE})",
    )
    network_group = parser.add_mutually_exclusive_group()
    network_group.add_argument(
        "--vt",
        action="store_true",
        help=(
            "consulta opcional de reputação no VirusTotal usando apenas os hashes "
            "(requer VT_API_KEY; implica acesso à rede)"
        ),
    )
    network_group.add_argument(
        "--strict-offline",
        action="store_true",
        dest="strict_offline",
        help="mantido por compatibilidade; strict-offline já é o padrão",
    )
    parser.add_argument(
        "--version",
        action="version",
        version=f"%(prog)s {__version__}",
    )
    return parser


def _system_exit_code(exc: SystemExit) -> int:
    if exc.code is None:
        return 0
    if isinstance(exc.code, int):
        return exc.code
    return int(ERROR_EXIT_CODE)


def _execution_mode(args: argparse.Namespace) -> str:
    if args.vt:
        return "vt"
    return "strict-offline"


def _is_interactive_tty() -> bool:
    stdin_tty = getattr(sys.stdin, "isatty", lambda: False)()
    stdout_tty = getattr(sys.stdout, "isatty", lambda: False)()
    return bool(stdin_tty and stdout_tty)


def _launch_tui(
    start_dir: Path | None,
    *,
    mode: str = "strict-offline",
    max_bytes: int = DEFAULT_MAX_SIZE,
) -> int:
    if not _is_interactive_tty():
        raise RuntimeError(
            "TUI indisponível: requer um terminal interativo (TTY)."
        )
    try:
        from torrscan.tui import run_tui
    except ImportError as exc:
        raise RuntimeError(
            "TUI indisponível: pacote 'textual' não instalado "
            "(instale com: pip install torrscan)."
        ) from exc
    return run_tui(start_dir, mode=mode, max_bytes=max_bytes)


def _missing_path_error(parser: argparse.ArgumentParser) -> int:
    parser.print_usage(sys.stderr)
    print(
        f"{parser.prog}: erro: informe um caminho .torrent ou execute em um "
        "terminal interativo para usar a TUI",
        file=sys.stderr,
    )
    return int(ERROR_EXIT_CODE)


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    try:
        args = parser.parse_args(argv)
    except SystemExit as exc:
        return _system_exit_code(exc)

    mode = _execution_mode(args)

    wants_tui = (
        not args.json_output
        and not args.no_tui
        and (args.tui or args.path is None)
    )

    if wants_tui:
        start_dir: Path | None = None
        if args.path:
            candidate = Path(args.path)
            start_dir = candidate if candidate.is_dir() else candidate.parent
        try:
            tui_exit_code = _launch_tui(
                start_dir,
                mode=mode,
                max_bytes=args.max_bytes,
            )
        except RuntimeError as exc:
            if args.path is None:
                print(f"{parser.prog}: {exc}", file=sys.stderr)
                return _missing_path_error(parser)
            print(
                f"{parser.prog}: {exc} Usando análise CLI para {args.path}.",
                file=sys.stderr,
            )
        else:
            return int(tui_exit_code)

    if args.path is None:
        return _missing_path_error(parser)

    selected_path = args.path
    try:
        meta = parse_torrent_file(selected_path, max_size=args.max_bytes)
        report = scan_meta(meta, torrent_path=selected_path)
        if args.vt:
            vt_findings, intel_report = query_virustotal(meta)
            report = report_from_findings(
                [*report.findings, *vt_findings],
                meta,
                torrent_path=selected_path,
                intel=intel_report,
            )
    except (TorrentParseError, OSError, ValueError) as exc:
        report = ScanReport(
            torrent_path=selected_path,
            meta=None,
            error=str(exc),
            exit_code=ERROR_EXIT_CODE,
        )
    except Exception as exc:
        report = ScanReport(
            torrent_path=selected_path,
            meta=None,
            error=f"erro inesperado: {exc}",
            exit_code=ERROR_EXIT_CODE,
        )

    if args.json_output:
        write_json(report)
    else:
        render_report(report, mode=mode)

    return int(report.exit_code)


if __name__ == "__main__":
    raise SystemExit(main())
