#!/usr/bin/env python3
"""100% read-only Polymarket NEX Wave 3 (Dec 29, 2026) & Protocol V2 preflight CLI."""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.request
from dataclasses import asdict, dataclass, field
from pathlib import Path

__version__ = "0.1.0"

PUSD_ADDR = "0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB"
SPENDERS: dict[str, str] = {
    "ExchangeV3": "0xe3333700cA9d93003F00f0F71f8515005F6c00Aa",
    "CTFExchange": "0x4bFb41d5B3570DeFd03C39a9A4D8dE6Bd8B8982E",
    "NegRiskExchange": "0xC5d563A36AE78145C45a50134d48a1215220f80a",
}
PUBLIC_CONTRACT_ADDRS: frozenset[str] = frozenset({PUSD_ADDR.lower(), *(a.lower() for a in SPENDERS.values())})
MAX_UINT256 = (1 << 256) - 1
DEFAULT_RPCS = (
    "https://1rpc.io/matic",
    "https://polygon-bor-rpc.publicnode.com",
    "https://polygon-rpc.com",
)
GAMMA_V2_URL = "https://gamma-api.polymarket.com/markets?version=v2&limit=2&active=true&closed=false"
CLOB_TIME_URL = "https://clob.polymarket.com/time"
CLOB_MARKETS_URL = "https://clob.polymarket.com/sampling-simplified-markets"

CODE_EXTS = {".py", ".ts", ".tsx", ".js", ".jsx", ".go", ".rs"}
MANIFEST_NAMES = {"pyproject.toml", "requirements.txt", "requirements-dev.txt", "package.json"}
SKIP_DIRS = {".git", "node_modules", ".venv", "venv", "dist", "build", "__pycache__", ".pytest_cache"}
STATUS_ORDER = {"PASS": 0, "WARN": 1, "FAIL": 2, "ERROR": 3}

RE_ADDR = re.compile(r"0x[a-fA-F0-9]{40}")
RE_PRIVKEY = re.compile(r"""(?:private_key|priv_key|secret_key|signer_key)\s*[:=]\s*["'](?:0x)?[a-fA-F0-9]{64}["']""", re.IGNORECASE)
RE_BOOK_CTX = re.compile(r"""(?:book|price_changes|price_change|orderbook)""", re.IGNORECASE)
RE_HASH_GUARD = re.compile(
    r"""(?:\b(?:if|elif|assert)\b[^\n]*?(?:["']hash["']|\.hash\b|\bhash\b)|"""
    r"""(?:\bhash\b|\[["']hash["']\]|\.get\(\s*["']hash["']\s*\))\s*(?:!=|==|is\s+None|is\s+not\s+None)|"""
    r"""\bnot\s+[a-zA-Z_][\w.]*hash\b)"""
)
RE_HASH_MENTION = re.compile(r"""["']hash["']|\.hash\b""")
RE_TRAILING_SLASH = re.compile(r"""https://clob\.polymarket\.com/[a-zA-Z0-9_/-]+/["'\s?]""")
RE_DATA_ORDERS_ASSET = re.compile(r"""/data/orders[^\n]*asset_id""", re.IGNORECASE)
RE_CCXT_POLY = re.compile(r"""ccxt[^\n]*polymarket|polymarket[^\n]*ccxt""", re.IGNORECASE)
RE_WS_RTDS = re.compile(r"""(?:ws-live-data|ws_live_data|RTDS|wss://ws-subscriptions-clob)""", re.IGNORECASE)
RE_WATCHDOG = re.compile(r"""(?:wait_for|timeout\s*=|ping_interval|heartbeat|watchdog|recv_timeout|last_msg_ts|stale)""", re.IGNORECASE)
RE_DEDUP_PAIR = re.compile(r"""trade_id[^\n]{0,60}order_id|order_id[^\n]{0,60}trade_id""", re.IGNORECASE)


@dataclass
class CheckResult:
    id: str
    name: str
    status: str  # PASS | WARN | FAIL | ERROR
    summary: str
    findings: list[str] = field(default_factory=list)


def mask_text(text: str, code_root: Path | None = None) -> str:
    def _mask_addr(m: re.Match[str]) -> str:
        addr = m.group(0)
        if addr.lower() in PUBLIC_CONTRACT_ADDRS:
            return addr
        return f"{addr[:6]}...{addr[-4:]}"

    out = RE_ADDR.sub(_mask_addr, text)
    if code_root is not None:
        root_str = str(code_root)
        out = out.replace(root_str, "<code_dir>").replace(root_str.replace("\\", "/"), "<code_dir>")
    return out


def _iter_files(root: Path) -> tuple[list[Path], list[Path]]:
    code_files: list[Path] = []
    manifest_files: list[Path] = []
    if root.is_file():
        if root.suffix in CODE_EXTS:
            code_files.append(root)
        elif root.name in MANIFEST_NAMES:
            manifest_files.append(root)
        return code_files, manifest_files
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        base = Path(dirpath)
        for fn in filenames:
            p = base / fn
            if p.suffix in CODE_EXTS:
                code_files.append(p)
            elif fn in MANIFEST_NAMES or (fn.startswith("requirements") and fn.endswith(".txt")):
                manifest_files.append(p)
    return code_files, manifest_files


def _read_lines(path: Path) -> list[str]:
    try:
        if path.stat().st_size > 2_000_000:
            return []
        return path.read_text(encoding="utf-8", errors="ignore").splitlines()
    except OSError:
        return []


def _rel(path: Path, root: Path) -> str:
    try:
        return path.relative_to(root).as_posix() if root.is_dir() else path.name
    except ValueError:
        return path.name


def check_wave3_ws_hash(code_root: Path) -> CheckResult:
    """Check 1 (Dec 29 Wave 3): WS book/price_changes hash == '' guard."""
    code_files, _ = _iter_files(code_root)
    fails: list[str] = []
    warns: list[str] = []
    for path in code_files:
        lines = _read_lines(path)
        if not lines:
            continue
        has_book_ctx = any(RE_BOOK_CTX.search(ln) for ln in lines)
        for idx, line in enumerate(lines, 1):
            if line.lstrip().startswith(("#", "//")):
                continue
            if RE_HASH_GUARD.search(line) and (has_book_ctx or "orderbook" in path.name.lower() or "book" in line.lower()):
                fails.append(f"{_rel(path, code_root)}:{idx}: strict WS hash check (fails Dec 29 when hash becomes '')")
            elif has_book_ctx and RE_HASH_MENTION.search(line):
                warns.append(f"{_rel(path, code_root)}:{idx}: references 'hash' near orderbook handler; verify empty-string safety")
    if fails:
        return CheckResult("wave3_ws_hash", "Wave 3 WS Hash Guard (Dec 29)", "FAIL", f"{len(fails)} strict hash check(s) risk REST resync loops on Dec 29", fails[:10])
    if warns:
        return CheckResult("wave3_ws_hash", "Wave 3 WS Hash Guard (Dec 29)", "WARN", f"{len(warns)} orderbook hash reference(s) found; verify Dec 29 compatibility", warns[:10])
    return CheckResult("wave3_ws_hash", "Wave 3 WS Hash Guard (Dec 29)", "PASS", f"Scanned {len(code_files)} file(s); no fragile WS hash checks found")


def _http_request(url: str, data: bytes | None = None, headers: dict[str, str] | None = None, timeout: float = 10.0) -> tuple[int, str]:
    if not url.startswith("https://"):
        raise ValueError(f"Refusing non-HTTPS URL: {url}")
    hdrs = {"User-Agent": f"polyaudit-nex-preflight/{__version__}"}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, data=data, headers=hdrs)  # noqa: S310
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310
            return int(resp.status), resp.read(5_000_000).decode("utf-8", errors="ignore")
    except urllib.error.HTTPError as exc:
        return int(exc.code), exc.read(50_000).decode("utf-8", errors="ignore")


def _rpc_allowance(rpc_url: str, owner: str, spender: str, timeout: float = 8.0) -> int:
    calldata = "0xdd62ed3e" + owner.lower().removeprefix("0x").rjust(64, "0") + spender.lower().removeprefix("0x").rjust(64, "0")
    payload = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "eth_call", "params": [{"to": PUSD_ADDR, "data": calldata}, "latest"]}).encode()
    status, body = _http_request(rpc_url, data=payload, headers={"Content-Type": "application/json"}, timeout=timeout)
    if status != 200:
        raise RuntimeError(f"RPC HTTP {status}")
    res = json.loads(body)
    if "error" in res:
        raise RuntimeError(str(res["error"]))
    hex_val = str(res.get("result") or "0x0")
    return int(hex_val, 16)


def check_wave3_pusd_approval(wallet: str, rpc_urls: tuple[str, ...] = DEFAULT_RPCS) -> CheckResult:
    """Check 2 (Dec 29 Wave 3): Read-only Polygon pUSD max allowance(owner, spender)."""
    if not re.fullmatch(r"0x[a-fA-F0-9]{40}", wallet):
        return CheckResult("wave3_pusd_approval", "Wave 3 pUSD Max Approval (Dec 29)", "ERROR", f"Invalid wallet address: {wallet}")
    findings: list[str] = []
    allowances: dict[str, int] = {}
    used_rpc = ""
    last_err = ""
    for rpc in rpc_urls:
        try:
            for label, spender in SPENDERS.items():
                allowances[label] = _rpc_allowance(rpc, wallet, spender)
            used_rpc = rpc
            break
        except (OSError, ValueError, RuntimeError, urllib.error.URLError, json.JSONDecodeError) as exc:
            last_err = f"{rpc}: {exc}"
            allowances.clear()
    if not used_rpc:
        return CheckResult("wave3_pusd_approval", "Wave 3 pUSD Max Approval (Dec 29)", "ERROR", f"Polygon RPC check failed ({last_err})")

    for label, val in allowances.items():
        tag = "MAX (2^256-1)" if val == MAX_UINT256 else ("ZERO" if val == 0 else f"PARTIAL ({val / 1e6:,.2f} pUSD)")
        findings.append(f"{wallet} -> {label} ({SPENDERS[label]}): {tag}")
    ex_v3 = allowances.get("ExchangeV3", 0)
    if ex_v3 == MAX_UINT256:
        return CheckResult("wave3_pusd_approval", "Wave 3 pUSD Max Approval (Dec 29)", "PASS", f"ExchangeV3 pUSD max approval is set (via {used_rpc})", findings)
    return CheckResult("wave3_pusd_approval", "Wave 3 pUSD Max Approval (Dec 29)", "FAIL", "ExchangeV3 pUSD max approval (2^256-1) missing — Wave 3 orders will fail", findings)


def check_wave12_nex_sdk(code_root: Path) -> CheckResult:
    """Check 3 (Wave 1/2 NEX + Protocol V2): SDK & API deprecations scanner."""
    code_files, manifests = _iter_files(code_root)
    fails: list[str] = []
    warns: list[str] = []
    for mpath in manifests:
        for idx, line in enumerate(_read_lines(mpath), 1):
            if "py-clob-client" in line or "@polymarket/clob-client" in line:
                fails.append(f"{_rel(mpath, code_root)}:{idx}: archived clob-client dependency (upgrade to py-sdk>=0.21.0)")
    for path in code_files:
        lines = _read_lines(path)
        joined = "\n".join(lines)
        has_cursor = "next_cursor" in joined
        has_lte = "LTE=" in joined
        if has_cursor and not has_lte:
            warns.append(f"{_rel(path, code_root)}: uses next_cursor without checking next_cursor == 'LTE='")
        for idx, line in enumerate(lines, 1):
            if line.lstrip().startswith(("#", "//")):
                continue
            r = _rel(path, code_root)
            if "py_clob_client" in line or "py-clob-client" in line or "@polymarket/clob-client" in line:
                fails.append(f"{r}:{idx}: archived clob-client import (use py-sdk>=0.21.0)")
            if "associate_trades" in line:
                fails.append(f"{r}:{idx}: deprecated associate_trades removed in NEX Wave 1")
            if re.search(r"""["']MINED["']""", line):
                fails.append(f"{r}:{idx}: deprecated status 'MINED' (final status is 'CONFIRMED')")
            if "data-api.polymarket.com/v1/" in line:
                fails.append(f"{r}:{idx}: Data API v1 returns HTTP 410 Gone")
            if RE_DATA_ORDERS_ASSET.search(line) and "market" not in line.lower():
                fails.append(f"{r}:{idx}: GET /data/orders with asset_id without market causes HTTP 400")
            if RE_CCXT_POLY.search(line):
                fails.append(f"{r}:{idx}: ccxt Polymarket order endpoints affected by NEX /data/orders HTTP 400")
            if RE_TRAILING_SLASH.search(line):
                fails.append(f"{r}:{idx}: trailing '/' on CLOB URL triggers HTTP 404")
            if re.search(r"""\b(?:fee_rate_bps|base_fee)\b""", line):
                warns.append(f"{r}:{idx}: legacy fee_rate_bps/base_fee (Protocol V2 uses feesEnabled/feeSchedule)")
    if fails:
        return CheckResult("wave12_nex_sdk", "Wave 1/2 NEX & SDK Deprecations", "FAIL", f"{len(fails)} breaking NEX/SDK issue(s), {len(warns)} warning(s)", (fails + warns)[:12])
    if warns:
        return CheckResult("wave12_nex_sdk", "Wave 1/2 NEX & SDK Deprecations", "WARN", f"{len(warns)} deprecation warning(s) found", warns[:10])
    return CheckResult("wave12_nex_sdk", "Wave 1/2 NEX & SDK Deprecations", "PASS", f"Scanned {len(code_files) + len(manifests)} file(s); no NEX Wave 1/2 regressions found")


def check_live_nex_v2_probe() -> CheckResult:
    """Check 4 (--live): Read-only Gamma V2 & CLOB NEX endpoint probe."""
    findings: list[str] = []
    warns: list[str] = []
    try:
        g_st, g_body = _http_request(GAMMA_V2_URL)
        if g_st != 200:
            return CheckResult("live_nex_v2_probe", "Live NEX / Protocol V2 Probe", "ERROR", f"Gamma V2 returned HTTP {g_st}")
        g_data = json.loads(g_body)
        if not isinstance(g_data, list) or not g_data:
            warns.append("Gamma V2 returned empty market list")
        else:
            m0 = g_data[0]
            has_pos = "positionIds" in m0
            has_fee = "feeSchedule" in m0 or "feesEnabled" in m0
            findings.append(f"Gamma V2 HTTP 200: positionIds={has_pos}, feeSchedule/feesEnabled={has_fee}")
            if not (has_pos and has_fee):
                warns.append("Gamma V2 missing positionIds or feeSchedule/feesEnabled")

        c_st, c_body = _http_request(CLOB_MARKETS_URL)
        if c_st != 200:
            return CheckResult("live_nex_v2_probe", "Live NEX / Protocol V2 Probe", "ERROR", f"CLOB sampling-simplified-markets returned HTTP {c_st}")
        c_data = json.loads(c_body)
        cursor_ok = isinstance(c_data, dict) and "next_cursor" in c_data and isinstance(c_data.get("data"), list)
        findings.append(f"CLOB markets HTTP 200: pagination_cursor={cursor_ok}")
        if not cursor_ok:
            warns.append("CLOB sampling-simplified-markets missing next_cursor/data")

        t_ok_st, _ = _http_request(CLOB_TIME_URL)
        t_slash_st, _ = _http_request(CLOB_TIME_URL + "/")
        findings.append(f"CLOB trailing-slash check: /time={t_ok_st}, /time/={t_slash_st}")
        if t_ok_st != 200:
            warns.append(f"CLOB /time returned HTTP {t_ok_st}")
    except (OSError, ValueError, RuntimeError, urllib.error.URLError, json.JSONDecodeError) as exc:
        return CheckResult("live_nex_v2_probe", "Live NEX / Protocol V2 Probe", "ERROR", f"Live API probe failed: {exc}")

    if warns:
        return CheckResult("live_nex_v2_probe", "Live NEX / Protocol V2 Probe", "WARN", "; ".join(warns), findings + warns)
    return CheckResult("live_nex_v2_probe", "Live NEX / Protocol V2 Probe", "PASS", "Gamma V2 (positionIds/feeSchedule) & CLOB NEX endpoints healthy", findings)


def check_rtds_ws_hygiene(code_root: Path) -> CheckResult:
    """Check 5: RTDS watchdog, (trade_id, order_id) dedup, and key/.env hygiene."""
    code_files, _ = _iter_files(code_root)
    fails: list[str] = []
    warns: list[str] = []
    for path in code_files:
        lines = _read_lines(path)
        joined = "\n".join(lines)
        r = _rel(path, code_root)
        if RE_WS_RTDS.search(joined) and not RE_WATCHDOG.search(joined):
            warns.append(f"{r}: WebSocket/RTDS feed without explicit staleness watchdog/timeout (15-30s recommended)")
        if "MATCHED" in joined and "tx_hash" in joined and not RE_DEDUP_PAIR.search(joined):
            warns.append(f"{r}: handles MATCHED/tx_hash without (trade_id, order_id) dedup")
        for idx, line in enumerate(lines, 1):
            if RE_PRIVKEY.search(line):
                fails.append(f"{r}:{idx}: hardcoded 64-hex private key literal detected")

    if code_root.is_dir():
        env_exists = any((code_root / n).exists() for n in (".env", ".env.local", ".env.prod"))
        gi = code_root / ".gitignore"
        if not gi.exists():
            (fails if env_exists else warns).append(".gitignore missing" + (" while .env exists" if env_exists else " (verify .env isolation)"))
        elif env_exists and ".env" not in gi.read_text(encoding="utf-8", errors="ignore"):
            fails.append(".env exists but '.env' is missing from .gitignore")

    if fails:
        return CheckResult("rtds_ws_hygiene", "RTDS Resilience & Key Hygiene", "FAIL", f"{len(fails)} critical hygiene issue(s)", (fails + warns)[:10])
    if warns:
        return CheckResult("rtds_ws_hygiene", "RTDS Resilience & Key Hygiene", "WARN", f"{len(warns)} resilience/hygiene warning(s)", warns[:10])
    return CheckResult("rtds_ws_hygiene", "RTDS Resilience & Key Hygiene", "PASS", "RTDS watchdog, dedup, and key/.env hygiene checks passed")


def run_preflight(
    code_path: Path | None = None,
    wallet: str | None = None,
    rpc_url: str | None = None,
    live: bool = False,
    mask: bool = False,
) -> tuple[list[CheckResult], int]:
    results: list[CheckResult] = []
    if code_path is not None:
        if not code_path.exists():
            results.append(CheckResult("code_path", "Code Path", "ERROR", f"Path not found: {code_path}"))
        else:
            results.append(check_wave3_ws_hash(code_path))
            results.append(check_wave12_nex_sdk(code_path))
            results.append(check_rtds_ws_hygiene(code_path))
    if wallet is not None:
        rpcs = (rpc_url,) if rpc_url else DEFAULT_RPCS
        results.append(check_wave3_pusd_approval(wallet, rpc_urls=rpcs))
    if live:
        results.append(check_live_nex_v2_probe())

    if mask:
        for r in results:
            r.summary = mask_text(r.summary, code_path)
            r.findings = [mask_text(f, code_path) for f in r.findings]

    worst = max((STATUS_ORDER.get(r.status, 3) for r in results), default=3)
    return results, worst


def format_output(results: list[CheckResult], exit_code: int, compact: bool = False, as_json: bool = False) -> str:
    if as_json:
        return json.dumps({"version": __version__, "exit_code": exit_code, "checks": [asdict(r) for r in results]}, indent=2)
    lines: list[str] = []
    for r in results:
        if compact:
            lines.append(f"[{r.status:<5}] {r.id}: {r.summary}")
        else:
            lines.append(f"[{r.status}] {r.name} — {r.summary}")
            for f in r.findings:
                lines.append(f"  - {f}")
    label = {0: "PASS", 1: "WARN", 2: "FAIL", 3: "ERROR"}.get(exit_code, "ERROR")
    lines.append(f"Summary: {label} (exit={exit_code}, checks={len(results)})")
    return "\n".join(lines)


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="polyaudit-nex-preflight", description="100% read-only Polymarket NEX Wave 3 (Dec 29) & Protocol V2 preflight CLI.")
    p.add_argument("--code", type=Path, default=None, help="Path to bot source directory or file to scan statically")
    p.add_argument("--wallet", type=str, default=None, help="Polygon wallet 0x... to check read-only pUSD max approval")
    p.add_argument("--rpc", type=str, default=None, help="Custom Polygon HTTPS JSON-RPC URL")
    p.add_argument("--live", action="store_true", help="Run read-only live Gamma V2 & CLOB NEX API probe")
    p.add_argument("--compact", action="store_true", help="Compact 1-line-per-check output")
    p.add_argument("--json", action="store_true", help="Machine-readable JSON output")
    p.add_argument("--mask", action="store_true", help="Mask 0x addresses and local paths for safe sharing")
    p.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.code is None and args.wallet is None and not args.live:
        print("Error: specify at least one of --code <path>, --wallet <0x...>, or --live (run with -h for help).", file=sys.stderr)
        return 3
    results, exit_code = run_preflight(code_path=args.code, wallet=args.wallet, rpc_url=args.rpc, live=args.live, mask=args.mask)
    print(format_output(results, exit_code, compact=args.compact, as_json=args.json))
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
