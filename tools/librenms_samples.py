"""Measure curated definitions against the versions in LibreNMS's recorded snmpsim test data."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import sys
import tarfile

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from tools.build_bundle import covers_hardware, select_mapping  # noqa: E402
from tools.patterns import extract_version, validate_pattern  # noqa: E402
from tools.verify_upstream import load_curated_definitions, load_librenms_yaml, load_product_names  # noqa: E402

_CPE_SEPARATOR = re.compile(r"(?<!\\):")
# Core can compare only dotted numbers with the version ranges in a CVE.
_COMPARABLE = re.compile(r"[0-9]+(?:\.[0-9]+)+")
_ANY = ("*", "-")
_SYS_DESCR = "1.3.6.1.2.1.1.1.0"

Catalogue = dict[tuple[str, str, str], set[tuple[str, str]]]
ProductNames = dict[tuple[str, str, str], list[dict]]


def compile_php(expression: str) -> re.Pattern[str]:
    """Convert a delimited PHP regex, as LibreNMS definitions use, to a Python pattern."""
    end = expression.rindex(expression[0])
    flags = 0
    for modifier in expression[end + 1:]:
        flags |= {"i": re.I, "m": re.M, "s": re.S}[modifier]
    return re.compile(re.sub(r"\(\?<([A-Za-z_]\w*)>", r"(?P<\1>", expression[1:end]), flags)


def read_sys_descr(recording: Path) -> str:
    """Return sysDescr from an snmpsim recording, or an empty string."""
    for line in recording.read_text(encoding="utf-8", errors="replace").splitlines():
        oid, _, rest = line.partition("|")
        if oid.strip().lstrip(".") == _SYS_DESCR:
            kind, _, value = rest.partition("|")
            return bytes.fromhex(value).decode("utf-8", errors="replace") if kind.endswith("x") else value
    return ""


def load_raw_samples(librenms_dir: Path) -> dict[str, set[tuple[str, str]]]:
    """Apply LibreNMS's sysDescr rules to every raw recording, including those without test data."""
    definitions = librenms_dir / "resources" / "definitions"
    known = {path.stem for path in (definitions / "os_detection").glob("*.yaml")}
    rules: dict[str, list[re.Pattern[str]]] = {}
    for path in (definitions / "os_discovery").glob("*.yaml"):
        modules = load_librenms_yaml(path.read_text(encoding="utf-8")).get("modules") or {}
        expressions = (modules.get("os") or {}).get("sysDescr_regex") or []
        rules[path.stem] = [compile_php(e) for e in ([expressions] if isinstance(expressions, str) else expressions)]

    samples: dict[str, set[tuple[str, str]]] = {}
    for recording in sorted((librenms_dir / "tests" / "snmpsim").glob("*.snmprec")):
        # Recordings are named after the OS, optionally followed by "_" and a variant.
        os_key = recording.stem
        while os_key not in known and "_" in os_key:
            os_key = os_key.rpartition("_")[0]
        found: dict[str, str] = {}
        if rules.get(os_key):
            description = read_sys_descr(recording)
            for rule in rules[os_key]:
                match = rule.search(description)
                for name, value in (match.groupdict() if match else {}).items():
                    if value:
                        found.setdefault(name, value.strip())
        if found.get("version"):
            samples.setdefault(os_key, set()).add((found["version"], found.get("hardware", "")))
    return samples


def load_samples(librenms_dir: Path) -> dict[str, set[tuple[str, str]]]:
    """Collect the (version, hardware) pairs LibreNMS derives from its snmpsim recordings, by OS."""
    data_dir = librenms_dir / "tests" / "data"
    if not data_dir.is_dir():
        raise ValueError(f"No LibreNMS test data in {data_dir}")
    samples = load_raw_samples(librenms_dir)
    recorded: dict[str, set[tuple[str, str]]] = {}
    for path in sorted(data_dir.glob("*.json")):
        os_module = json.loads(path.read_text(encoding="utf-8")).get("os")
        if not isinstance(os_module, dict):
            continue
        for phase in ("discovery", "poller"):
            tables = os_module.get(phase)
            # A phase can instead be a string naming the phase it matches.
            for row in tables.get("devices", []) if isinstance(tables, dict) else []:
                if row.get("os") and row.get("version"):
                    recorded.setdefault(row["os"], set()).add((row["version"], row.get("hardware") or ""))
    # Test data is what LibreNMS really reports, so a raw version only adds to it when it is new.
    for os_key, pairs in recorded.items():
        versions = {version for version, _ in pairs}
        samples[os_key] = pairs | {pair for pair in samples.get(os_key, set()) if pair[0] not in versions}
    # Core compares OS names in lower case (LibreNMS has polycomLens).
    return {os_key.lower(): pairs for os_key, pairs in samples.items()}


def load_catalogue(archive: Path, wanted: set[tuple[str, str, str]]) -> Catalogue:
    """Read the releases DashyNMS Core can select for the wanted products from NVD's CPE dictionary archive."""
    catalogue: Catalogue = {key: set() for key in wanted}
    with tarfile.open(archive) as tar:
        for member in tar:
            handle = tar.extractfile(member) if member.isfile() and member.name.endswith(".json") else None
            if handle is None:
                continue
            for product in json.load(handle)["products"]:
                cpe = product["cpe"]
                if cpe["deprecated"]:
                    continue
                fields = [f.replace("\\", "").lower() for f in _CPE_SEPARATOR.split(cpe["cpeName"])[2:]]
                releases = catalogue.get((fields[0], fields[1], fields[2]))
                # Core ignores entries without a version or limited to an edition, language or platform.
                if releases is not None and fields[3] not in _ANY and all(f == "*" for f in fields[5:]):
                    releases.add((fields[3], fields[4]))
    return catalogue


def describes(release: tuple[str, str], version: str, update: str | None) -> bool:
    """Mirror CpeIdentity.Describes in DashyNMS Core."""
    name, name_update = release

    def reported(value: str) -> bool:
        return version in (value, "v" + value)

    if update:
        if reported(name) and name_update == update:
            return True
        joined = (version + update, f"{version}-{update}")
        return name_update in _ANY and (name in joined or "v" + name in joined)
    if name_update in _ANY:
        return reported(name)
    return reported(name + name_update) or reported(f"{name}-{name_update}")


def _releases(target: dict, extracted: tuple[str, str | None], catalogue: Catalogue) -> list[str]:
    key = (target["part"], target["vendor"], target["product"])
    return sorted(":".join((*key, *release)) for release in catalogue[key] if describes(release, *extracted))


def resolve(entry: dict, version: str, hardware: str, catalogue: Catalogue,
            product_names: ProductNames | None = None) -> tuple[str, list[str]]:
    """Return the outcome for one reported version and the CPE releases it selects."""
    if "productMappings" in entry:
        selected = select_mapping(entry["productMappings"], version, hardware)
        if selected is None:
            return ("not parsed" if covers_hardware(entry["productMappings"], hardware) else "unmapped hardware"), []
        products, extracted = [selected[0]["product"]], selected[1:]
        return _outcome(products, extracted, catalogue, product_names or {})
    model = hardware.strip().lower()
    override = next((o for o in entry.get("hardwareOverrides", [])
                     if model in (m.strip().lower() for m in o["match"])), None)
    products = override["products"] if override else entry["products"]
    if not products:
        return "unmapped hardware", []
    patterns = (override or {}).get("versionPatterns") or entry["versionPatterns"]
    extracted = extract_version([validate_pattern(p["pattern"]) for p in patterns], version)
    if extracted is None:
        return "not parsed", []
    return _outcome(products[:2], extracted, catalogue, product_names or {})


def _unlisted(extracted: tuple[str, str | None]) -> str:
    return "range comparison only" if _COMPARABLE.fullmatch(extracted[0]) else "release not in NVD"


def _outcome(products: list[dict], extracted: tuple[str, str | None], catalogue: Catalogue,
             product_names: ProductNames) -> tuple[str, list[str]]:
    first = products[0]
    other_names = product_names.get((first["part"], first["vendor"], first["product"]), [])
    if other_names:
        # Any one name that lists the release confirms it for the others.
        by_name = [_releases(target, extracted, catalogue) for target in [*products, *other_names]]
        confirmed = [found[0] for found in by_name if len(found) == 1]
        if confirmed:
            return "matched", confirmed
        return ("ambiguous in NVD" if any(by_name) else _unlisted(extracted)), [cpe for found in by_name for cpe in found]
    # Core looks up the first product and one alternate, and needs exactly one release between them.
    matches = sorted(cpe for target in products for cpe in _releases(target, extracted, catalogue))
    outcome = {0: _unlisted(extracted), 1: "matched"}.get(len(matches), "ambiguous in NVD")
    return outcome, matches


def build_report(samples: dict[str, set[tuple[str, str]]], curated: dict[str, dict], catalogue: Catalogue,
                 product_names: ProductNames | None = None) -> dict:
    results = []
    for os_key in sorted(set(samples) & set(curated)):
        for version, hardware in sorted(samples[os_key]):
            outcome, cpes = resolve(curated[os_key], version, hardware, catalogue, product_names)
            results.append({"os": os_key, "version": version, "hardware": hardware, "outcome": outcome, "cpes": cpes})
    return {
        "sampledOses": len(samples),
        "mappedOses": len(set(samples) & set(curated)),
        "unmappedOses": {key: sorted({version for version, _ in samples[key]}) for key in sorted(set(samples) - set(curated))},
        "results": results,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--librenms-dir", type=Path, required=True, help="LibreNMS checkout at the pinned revision")
    parser.add_argument("--cpe-dictionary", type=Path, required=True, help="NVD nvdcpe-2.0.tar.gz archive")
    parser.add_argument("--out", type=Path, required=True, help="Directory for samples-report.json")
    args = parser.parse_args()

    curated = load_curated_definitions()
    wanted = {
        (target["part"], target["vendor"], target["product"])
        for entry in curated.values()
        for source in [entry, *entry.get("hardwareOverrides", [])]
        for target in [*source.get("products", []), *(m["product"] for m in source.get("productMappings", []))]
    }
    product_names = load_product_names()
    wanted.update((name["part"], name["vendor"], name["product"]) for names in product_names.values() for name in names)
    report = build_report(load_samples(args.librenms_dir), curated, load_catalogue(args.cpe_dictionary, wanted), product_names)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "samples-report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")

    outcomes: dict[str, int] = {}
    for result in report["results"]:
        outcomes[result["outcome"]] = outcomes.get(result["outcome"], 0) + 1
    print(f"Mapped {report['mappedOses']} of {report['sampledOses']} OSes with a recorded version")
    for outcome, count in sorted(outcomes.items()):
        print(f"  {outcome}: {count}")


if __name__ == "__main__":
    main()
