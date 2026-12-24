"""Cross-check LibreNMS os_detection definitions against NVD's CPE 2.0 dictionary."""
from __future__ import annotations

import argparse
import http.client
import json
import os
import re
from pathlib import Path
import time
import urllib.error
import urllib.parse
import urllib.request

import yaml

ROOT = Path(__file__).resolve().parents[1]
NVD_CPE_API = "https://services.nvd.nist.gov/rest/json/cpes/2.0"
NVD_CVE_API = "https://services.nvd.nist.gov/rest/json/cves/2.0"
GITHUB_API = "https://api.github.com"
RAW_GITHUB = "https://raw.githubusercontent.com"


def _https_get_json(url: str, headers: dict[str, str] | None = None, timeout: int = 30) -> dict:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or parsed.hostname not in {
        "services.nvd.nist.gov",
        "api.github.com",
        "raw.githubusercontent.com",
    }:
        raise ValueError(f"Disallowed URL: {url}")
    req_headers = {"User-Agent": "DashyNMS-VulnerabilityDefinitions/1.0", "Accept": "application/json"}
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, headers=req_headers)
    # Host and HTTPS scheme are validated against the allowlist above.
    with urllib.request.urlopen(req, timeout=timeout) as response:  # nosec B310
        return json.load(response)


def _https_get_text(url: str, timeout: int = 30) -> str:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or parsed.hostname != "raw.githubusercontent.com":
        raise ValueError(f"Disallowed raw URL: {url}")
    req = urllib.request.Request(url, headers={"User-Agent": "DashyNMS-VulnerabilityDefinitions/1.0"})
    # Host and HTTPS scheme are validated against the allowlist above.
    with urllib.request.urlopen(req, timeout=timeout) as response:  # nosec B310
        return response.read().decode("utf-8", errors="replace")


class _LibrenmsLoader(yaml.SafeLoader):
    """Safe loader that reads a bare "=", which LibreNMS uses as an operator, as text."""


_LibrenmsLoader.add_constructor("tag:yaml.org,2002:value", yaml.SafeLoader.construct_yaml_str)


def load_librenms_yaml(text: str) -> dict:
    """Safely load a LibreNMS definition file."""
    # _LibrenmsLoader only adds a string constructor to SafeLoader.
    data = yaml.load(text, Loader=_LibrenmsLoader)  # nosec B506
    return data if isinstance(data, dict) else {}


def parse_librenms_os_yaml(text: str) -> dict:
    """Safely parse a LibreNMS os_detection YAML file."""
    data = load_librenms_yaml(text)
    nvd = data.get("nvd")
    return {
        "os": str(data.get("os", "")).strip().lower(),
        "text": str(data.get("text", "")).strip(),
        "nvd": nvd if isinstance(nvd, (dict, list)) else None,
    }


def check_nvd_cpe(part: str, vendor: str, product: str, api_key: str | None = None) -> tuple[bool, int]:
    """Query NVD CPE 2.0 API to confirm versioned CPE entries exist for a product."""
    match_string = cpe_name(part, vendor, product) + ":*:*:*:*:*:*:*"
    query = urllib.parse.urlencode({"cpeMatchString": match_string, "resultsPerPage": "1"})
    headers = {"apiKey": api_key} if api_key else None
    data = _https_get_json(f"{NVD_CPE_API}?{query}", headers=headers)
    total = int(data.get("totalResults", 0))
    return total > 0, total


def cpe_name(part: str, vendor: str, product: str) -> str:
    """Return the CPE 2.3 prefix for a product, quoting punctuation as NVD does (e.g. purity\\/\\/fa)."""
    return "cpe:2.3:" + ":".join([part, *(re.sub(r"([^a-z0-9._-])", r"\\\1", field) for field in (vendor, product))])


def check_nvd_cves(part: str, vendor: str, product: str, api_key: str | None = None) -> tuple[bool, int]:
    """Query NVD's CVE 2.0 API for a product name that its CPE dictionary does not list."""
    query = urllib.parse.urlencode({"virtualMatchString": cpe_name(part, vendor, product), "resultsPerPage": 1})
    data = _https_get_json(f"{NVD_CVE_API}?{query}", headers={"apiKey": api_key} if api_key else None)
    total = int(data.get("totalResults", 0))
    return total > 0, total


def load_product_names(path: Path | None = None) -> dict[tuple[str, str, str], list[dict]]:
    """Read the other NVD names for each mapped product."""
    raw = yaml.safe_load((path or (ROOT / "product-names.yaml")).read_text(encoding="utf-8"))
    return {
        (item["product"]["part"], item["product"]["vendor"], item["product"]["product"]): item["alsoKnownAs"]
        for item in raw["productNames"]
    }


def load_curated_definitions(defs_dir: Path | None = None) -> dict[str, dict]:
    target = defs_dir or (ROOT / "definitions")
    curated: dict[str, dict] = {}
    for path in sorted(target.glob("*.yaml")):
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
        curated[raw["os"]] = raw
    return curated


def verify_curated(curated: dict[str, dict], api_key: str | None = None,
                   delay_seconds: float | None = None,
                   checker=check_nvd_cpe,
                   product_names: dict[tuple[str, str, str], list[dict]] | None = None,
                   name_checker=check_nvd_cves) -> dict:
    """Verify every curated product CPE and its other NVD names, and return a reviewable report."""
    wait = delay_seconds if delay_seconds is not None else (0.7 if api_key else 6.2)
    verified = []
    unverified = []
    first = True
    for os_key, entry in sorted(curated.items()):
        targets = list(entry.get("products", []))
        targets.extend(entry.get("hardwareAliases", {}).values())
        for override in entry.get("hardwareOverrides", []):
            targets.extend(override.get("products", []))
            if override.get("hardware"):
                targets.append(override["hardware"])
        firmware = {(target["part"], target["vendor"], target["product"]) for target in targets}
        targets.extend(mapping["product"] for mapping in entry.get("productMappings", []))
        mapped = {(target["part"], target["vendor"], target["product"]) for target in targets}
        other_names = [name for key in sorted(mapped) for name in (product_names or {}).get(key, [])]
        targets.extend(other_names)
        seen_cpes: set[tuple[str, str, str]] = set()
        for target in targets:
            key = (target["part"], target["vendor"], target["product"])
            if key in seen_cpes:
                continue
            seen_cpes.add(key)
            if not first and wait > 0:
                time.sleep(wait)
            first = False
            try:
                ok, count = checker(target["part"], target["vendor"], target["product"], api_key)
                if not ok and key not in firmware:
                    # NVD can file CVEs under a name that has no release in its CPE dictionary.
                    if wait > 0:
                        time.sleep(wait)
                    ok, count = name_checker(target["part"], target["vendor"], target["product"], api_key)
            except (urllib.error.URLError, http.client.HTTPException, ValueError, OSError) as exc:
                unverified.append({
                    "os": os_key,
                    "cpe": f"cpe:2.3:{target['part']}:{target['vendor']}:{target['product']}",
                    "error": str(exc),
                })
                continue
            record = {
                "os": os_key,
                "cpe": f"cpe:2.3:{target['part']}:{target['vendor']}:{target['product']}",
                "nvdMatches": count,
            }
            if ok:
                verified.append(record)
            else:
                unverified.append(record)
    return {"verified": verified, "unverified": unverified}


def discover_librenms_candidates(librenms_dir: Path | None, curated_os: set[str]) -> dict:
    """Scan LibreNMS os_detection YAML files for unmapped OSes with nvd blocks."""
    candidates = []
    unmapped_count = 0
    if librenms_dir is None:
        return {"scanned": 0, "unmappedCount": 0, "nvdCandidates": []}
    os_dir = librenms_dir / "resources" / "definitions" / "os_detection"
    if not os_dir.is_dir():
        return {"scanned": 0, "unmappedCount": 0, "nvdCandidates": []}
    files = sorted(os_dir.glob("*.yaml"))
    for path in files:
        parsed = parse_librenms_os_yaml(path.read_text(encoding="utf-8", errors="replace"))
        os_key = parsed.get("os")
        if not os_key or os_key in curated_os:
            continue
        unmapped_count += 1
        if parsed.get("nvd"):
            candidates.append({"os": os_key, "text": parsed.get("text", ""), "nvd": parsed["nvd"]})
    return {"scanned": len(files), "unmappedCount": unmapped_count, "nvdCandidates": candidates}


def write_report(out_dir: Path, report: dict) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "verification-report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    lines = [
        "# Vulnerability definitions verification report",
        "",
        f"- Verified CPE targets: {len(report['curated']['verified'])}",
        f"- Unverified or errored CPE targets: {len(report['curated']['unverified'])}",
        f"- LibreNMS OS files scanned: {report['librenms']['scanned']}",
        f"- Unmapped LibreNMS OSes with NVD hints: {len(report['librenms']['nvdCandidates'])}",
        "",
        "## Verified mappings",
        "",
        "| OS | CPE target | NVD entries |",
        "| --- | --- | ---: |",
    ]
    for item in report["curated"]["verified"]:
        lines.append(f"| `{item['os']}` | `{item['cpe']}` | {item['nvdMatches']} |")
    if report["curated"]["unverified"]:
        lines += ["", "## Unverified / errored mappings", ""]
        for item in report["curated"]["unverified"]:
            lines.append(f"- `{item['os']}` `{item['cpe']}`: {item.get('error', '0 NVD matches')}")
    (out_dir / "verification-report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True, help="Directory for verification report outputs")
    parser.add_argument("--librenms-dir", type=Path, default=None, help="Optional local LibreNMS checkout directory")
    parser.add_argument("--offline", action="store_true", help="Skip live NVD API queries (local scan only)")
    args = parser.parse_args()

    curated = load_curated_definitions()
    api_key = os.environ.get("NVD_API_KEY")
    curated_report = (
        {"verified": [], "unverified": []}
        if args.offline
        else verify_curated(curated, api_key=api_key, product_names=load_product_names())
    )
    librenms_report = discover_librenms_candidates(args.librenms_dir, set(curated))
    report = {"curated": curated_report, "librenms": librenms_report}
    write_report(args.out, report)
    print(f"Wrote verification report to {args.out}")
    if not args.offline and curated_report["unverified"]:
        raise SystemExit(f"{len(curated_report['unverified'])} curated CPE target(s) failed NVD verification.")


if __name__ == "__main__":
    main()
