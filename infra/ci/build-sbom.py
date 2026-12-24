#!/usr/bin/env python3
"""Generate a CycloneDX SBOM from the two locked dependency graphs."""
import datetime as dt
import json
import pathlib
import sys
from urllib.parse import quote

composer = json.loads(pathlib.Path("composer.lock").read_text())
npm = json.loads(pathlib.Path("package-lock.json").read_text())
packages = []
for group in ("packages", "packages-dev"):
    for item in composer.get(group, []):
        packages.append({"type": "library", "name": item["name"],
                         "version": item["version"],
                         "bom-ref": f"pkg:composer/{item['name']}@{quote(item['version'], safe='')}",
                         "purl": f"pkg:composer/{item['name']}@{quote(item['version'], safe='')}",
                         "properties": [{"name": "collectiva:scope", "value": "development" if group == "packages-dev" else "runtime"}]})
for path, item in npm.get("packages", {}).items():
    if path and item.get("version"):
        name = item.get("name") or path.split("node_modules/")[-1]
        purl = f"pkg:npm/{quote(name, safe='/')}@{quote(item['version'], safe='')}"
        packages.append({"type": "library", "name": name,
                         "version": item["version"], "bom-ref": purl, "purl": purl,
                         "properties": [{"name": "collectiva:scope", "value": "development" if item.get("dev") else "runtime"}]})
unique = {}
for package in packages:
    ref = package["bom-ref"]
    if ref in unique and package["properties"][0]["value"] == "runtime":
        unique[ref] = package
    elif ref not in unique:
        unique[ref] = package
result = {"bomFormat": "CycloneDX", "specVersion": "1.5", "version": 1,
          "metadata": {"timestamp": dt.datetime.now(dt.timezone.utc).isoformat(),
                       "component": {"type": "application", "name": "plai-collectiva", "version": sys.argv[2]}},
          "components": sorted(unique.values(), key=lambda p: p["bom-ref"])}
pathlib.Path(sys.argv[1]).write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
print(f"Recorded {len(unique)} locked package components")
