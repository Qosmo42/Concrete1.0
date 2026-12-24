"""Deterministically compile curated definitions into a signed-hash JSON bundle."""
from __future__ import annotations

import argparse
from datetime import datetime
import hashlib
import json
from pathlib import Path
import re
import sys

import jsonschema
import referencing
import referencing.jsonschema
import yaml

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from tools.patterns import extract_version, validate_pattern  # noqa: E402

SEMVER_RE = re.compile(r"^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(\+[A-Za-z0-9.-]{1,32})?$")
DEFAULT_GENERATED_AT = "2026-12-20T00:00:00Z"


def _load_validator(schema_name: str) -> jsonschema.Draft202012Validator:
    schemas_dir = ROOT / "schemas"
    resources = []
    for path in sorted(schemas_dir.glob("*.schema.json")):
        doc = json.loads(path.read_text(encoding="utf-8"))
        resources.append((path.name, referencing.Resource.from_contents(doc, default_specification=referencing.jsonschema.DRAFT202012)))
    registry = referencing.Registry().with_resources(resources)
    schema = json.loads((schemas_dir / schema_name).read_text(encoding="utf-8"))
    return jsonschema.Draft202012Validator(schema, registry=registry)


def _cpe_key(target: dict) -> tuple[str, str, str]:
    return target["part"], target["vendor"], target["product"]


def _covers_hardware(mapping: dict, hardware: str) -> bool:
    prefixes = mapping.get("hardwarePrefixes")
    return not prefixes or hardware.strip().lower().startswith(tuple(prefix.strip().lower() for prefix in prefixes))


def covers_hardware(mappings: list[dict], hardware: str) -> bool:
    """Return whether any mapping accepts the hardware LibreNMS reports."""
    return any(_covers_hardware(mapping, hardware) for mapping in mappings)


def select_mapping(mappings: list[dict], raw_version: str, hardware: str = "") -> tuple[dict, str, str | None] | None:
    """Return the first product mapping whose hardware prefix and version pattern both match."""
    for mapping in mappings:
        if not _covers_hardware(mapping, hardware):
            continue
        patterns = mapping["versionPatterns"]
        extracted = extract_version([validate_pattern(item["pattern"], item.get("versionFormat")) for item in patterns],
                                    raw_version, [item.get("versionFormat") for item in patterns])
        if extracted is not None:
            return mapping, *extracted
    return None


def _validate_and_test_mappings(path: Path, data: dict) -> dict:
    mappings = data["productMappings"]
    # Check every pattern, including any that no fixture reaches.
    for item in (item for mapping in mappings for item in mapping["versionPatterns"]):
        validate_pattern(item["pattern"], item.get("versionFormat"))
    names = [mapping["name"] for mapping in mappings]
    if len(set(names)) != len(names):
        raise ValueError(f"{path.name}: mapping names must be unique")
    reached = set()
    for case in data["fixtures"]["matches"]:
        selected = select_mapping(mappings, case["input"], case.get("hardware", ""))
        got = (selected[0]["product"]["product"], *selected[1:]) if selected else None
        expected = (case.get("expectedProduct"), case["expectedVersion"], case.get("expectedUpdate"))
        if got != expected:
            raise ValueError(f"{path.name}: fixture {case['input']!r} selected {got!r}, expected {expected!r}")
        reached.add(selected[0]["name"])
    missing = [mapping["name"] for mapping in mappings if mapping["name"] not in reached]
    if missing:
        raise ValueError(f"{path.name}: no fixture selects {missing}")
    for ambiguous in data["fixtures"]["ambiguous"]:
        if select_mapping(mappings, ambiguous) is not None:
            raise ValueError(f"{path.name}: ambiguous fixture {ambiguous!r} unexpectedly matched")
    return {
        "displayName": data["displayName"],
        "manufacturer": data["manufacturer"],
        "mappings": [
            {**mapping, "hardwarePrefixes": sorted(prefix.strip().lower() for prefix in mapping["hardwarePrefixes"])}
            if "hardwarePrefixes" in mapping else mapping
            for mapping in mappings
        ],
    }


def _compile_product_names(path: Path, mapped: set[tuple[str, str, str]]) -> list[dict]:
    raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    _load_validator("product-names.schema.json").validate(raw)
    compiled: dict[tuple[str, str, str], list[dict]] = {}
    for item in raw["productNames"]:
        key = _cpe_key(item["product"])
        names = [_cpe_key(target) for target in item["alsoKnownAs"]]
        if key in compiled:
            raise ValueError(f"{path.name}: {':'.join(key)} is listed twice")
        if key not in mapped:
            raise ValueError(f"{path.name}: no definition maps {':'.join(key)}")
        if key in names or len(set(names)) != len(names):
            raise ValueError(f"{path.name}: {':'.join(key)} repeats a name")
        compiled[key] = sorted(item["alsoKnownAs"], key=_cpe_key)
    return [
        {"product": dict(zip(("part", "vendor", "product"), key)), "alsoKnownAs": names}
        for key, names in sorted(compiled.items())
    ]


def _validate_and_test_entry(path: Path, data: dict) -> dict:
    targets = [*data["products"], *(p for item in data.get("hardwareOverrides", []) for p in item["products"])]
    if any(target["part"] == "a" for target in targets):
        # Apps released before productMappings skip application CPEs and would report "No known matches".
        raise ValueError(f"{path.name}: map application products (part a) with productMappings")
    if not data["products"] and not data.get("hardwareOverrides"):
        raise ValueError(f"{path.name}: entry must define at least one product or hardwareOverride")
    base_patterns = [validate_pattern(item["pattern"]) for item in data["versionPatterns"]]
    override_patterns: dict[str, list] = {}
    for override in data.get("hardwareOverrides", []):
        if "versionPatterns" in override:
            compiled = [validate_pattern(item["pattern"]) for item in override["versionPatterns"]]
            for hw in override["match"]:
                override_patterns[hw.strip().lower()] = compiled

    fixtures = data["fixtures"]
    for case in fixtures["matches"]:
        hw = (case.get("hardware") or "").strip().lower()
        active_patterns = override_patterns.get(hw, base_patterns)
        extracted = extract_version(active_patterns, case["input"])
        if extracted is None:
            raise ValueError(f"{path.name}: fixture {case['input']!r} failed to match any versionPattern")
        got_version, got_update = extracted
        if got_version != case["expectedVersion"]:
            raise ValueError(
                f"{path.name}: fixture {case['input']!r} extracted version {got_version!r}, expected {case['expectedVersion']!r}"
            )
        expected_update = case.get("expectedUpdate")
        if got_update != expected_update:
            raise ValueError(
                f"{path.name}: fixture {case['input']!r} extracted update {got_update!r}, expected {expected_update!r}"
            )

    for ambiguous in fixtures["ambiguous"]:
        extracted = extract_version(base_patterns, ambiguous)
        if extracted is not None:
            raise ValueError(
                f"{path.name}: ambiguous fixture {ambiguous!r} unexpectedly matched {extracted!r}"
            )

    compiled_entry: dict = {
        "displayName": data["displayName"],
        "manufacturer": data["manufacturer"],
        "products": data["products"],
        "versionPatterns": data["versionPatterns"],
    }
    if data.get("hardwareAliases"):
        compiled_entry["hardwareAliases"] = {
            k.strip().lower(): v for k, v in sorted(data["hardwareAliases"].items())
        }
    if data.get("hardwareOverrides"):
        compiled_entry["hardwareOverrides"] = [
            {
                **{k: v for k, v in item.items() if k != "match"},
                "match": sorted(m.strip().lower() for m in item["match"]),
            }
            for item in data["hardwareOverrides"]
        ]
    return compiled_entry


def build_bundle(version: str, out_dir: Path, generated_at: str = DEFAULT_GENERATED_AT,
                 definitions_dir: Path | None = None, product_names: Path | None = None) -> dict:
    """Compile definitions into out_dir/data and out_dir/feeds/v1/stable.json."""
    if not SEMVER_RE.fullmatch(version):
        raise ValueError(f"Invalid feed version {version!r}")
    try:
        parsed_ts = datetime.fromisoformat(generated_at.replace("Z", "+00:00"))
    except ValueError as exc:
        raise ValueError(f"Invalid RFC3339 generatedAt timestamp {generated_at!r}") from exc
    if parsed_ts.tzinfo is None:
        raise ValueError(f"generatedAt timestamp must include timezone offset: {generated_at!r}")

    source_validator = _load_validator("source-definition.schema.json")
    bundle_validator = _load_validator("vulnerability-definitions-v1.schema.json")
    index_validator = _load_validator("index-v1.schema.json")

    source_meta = json.loads((ROOT / "sources/librenms.json").read_text(encoding="utf-8"))
    defs_dir = definitions_dir or (ROOT / "definitions")
    entries: dict[str, dict] = {}
    mappings: dict[str, dict] = {}
    mapped: set[tuple[str, str, str]] = set()
    for path in sorted(defs_dir.glob("*.yaml")):
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
        source_validator.validate(raw)
        os_key = raw["os"]
        if os_key in entries or os_key in mappings:
            raise ValueError(f"Duplicate OS definition {os_key!r} in {path.name}")
        if "productMappings" in raw:
            mappings[os_key] = _validate_and_test_mappings(path, raw)
            mapped.update(_cpe_key(mapping["product"]) for mapping in raw["productMappings"])
        else:
            entries[os_key] = _validate_and_test_entry(path, raw)
            for source in (raw, *raw.get("hardwareOverrides", [])):
                mapped.update(_cpe_key(target) for target in source["products"][:1])

    if not entries and not mappings:
        raise ValueError("No OS definitions found.")

    bundle = {
        "schemaVersion": 1,
        "feedVersion": version,
        "generatedAt": generated_at,
        "source": {
            "repository": source_meta["repository"],
            "revision": source_meta["revision"],
            "release": source_meta["release"],
        },
        "entries": dict(sorted(entries.items())),
        "productMappings": dict(sorted(mappings.items())),
        "productNames": _compile_product_names(product_names or (ROOT / "product-names.yaml"), mapped),
    }
    bundle_validator.validate(bundle)

    bundle_bytes = (json.dumps(bundle, indent=2, sort_keys=False) + "\n").encode("utf-8")
    notices_text = (
        (ROOT / "NOTICES.md").read_text(encoding="utf-8").strip()
        + "\n\n"
        + f"Feed version: {version}\n"
        + f"LibreNMS reference: {source_meta['repository']} @ {source_meta['revision']} ({source_meta['release']})\n"
    )
    notices_bytes = notices_text.encode("utf-8")

    data_dir = out_dir / "data"
    feeds_dir = out_dir / "feeds" / "v1"
    data_dir.mkdir(parents=True, exist_ok=True)
    feeds_dir.mkdir(parents=True, exist_ok=True)

    bundle_path = data_dir / "vulnerability-definitions.json"
    notices_path = data_dir / "notices.txt"
    bundle_path.write_bytes(bundle_bytes)
    notices_path.write_bytes(notices_bytes)

    index = {
        "schemaVersion": 1,
        "feedVersion": version,
        "bundle": {
            "path": "vulnerability-definitions.json",
            "sha256": hashlib.sha256(bundle_bytes).hexdigest(),
            "downloadBytes": len(bundle_bytes),
        },
        "notices": {
            "path": "notices.txt",
            "sha256": hashlib.sha256(notices_bytes).hexdigest(),
            "downloadBytes": len(notices_bytes),
        },
    }
    index_validator.validate(index)

    index_bytes = (json.dumps(index, indent=2) + "\n").encode("utf-8")
    (feeds_dir / "stable.json").write_bytes(index_bytes)
    return index


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", required=True, help="Semantic version for the compiled feed bundle")
    parser.add_argument("--out", type=Path, required=True, help="Output directory for data/ and feeds/v1/stable.json")
    parser.add_argument("--generated-at", default=DEFAULT_GENERATED_AT, help="Deterministic RFC3339 timestamp")
    args = parser.parse_args()
    index = build_bundle(args.version, args.out, generated_at=args.generated_at)
    print(f"Built vulnerability-definitions {index['feedVersion']} ({index['bundle']['downloadBytes']} bytes, sha256={index['bundle']['sha256'][:12]})")


if __name__ == "__main__":
    main()
