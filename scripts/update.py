#!/usr/bin/env python3
"""Refresh the recipe from the latest official stable GitHub release."""

import json
import re
import subprocess
import urllib.request
from pathlib import Path

API = "https://api.github.com/repos/alan-null/keepasshttp/releases/latest"
BASE = "https://github.com/alan-null/keepasshttp/releases/download"


def updated_recipe(recipe: str, release: dict) -> str:
    tag = release.get("tag_name", "")
    if (
        release.get("draft") is not False
        or release.get("prerelease") is not False
        or not re.fullmatch(r"v[0-9]+(?:\.[0-9]+)+", tag)
    ):
        raise ValueError("Expected a stable versioned KeePassHTTP release")
    version = tag[1:]
    assets = [
        asset
        for asset in release.get("assets", [])
        if asset.get("name") == "KeePassHttp.plgx"
    ]
    if len(assets) != 1:
        raise ValueError("Expected one KeePassHttp.plgx release asset")
    asset = assets[0]
    if asset.get("browser_download_url") != f"{BASE}/{tag}/KeePassHttp.plgx":
        raise ValueError("Unexpected upstream asset URL")
    digest = asset.get("digest") or ""
    if not re.fullmatch(r"sha256:[0-9a-f]{64}", digest):
        raise ValueError("The release asset must have a SHA-256 digest")
    checksum = digest.removeprefix("sha256:")
    current = re.search(r"^pkgver=([0-9.]+)$", recipe, re.MULTILINE)
    current_sum = re.search(r"^sha256sums=\('([0-9a-f]{64})'\)$", recipe, re.MULTILINE)
    if current is None or current_sum is None:
        raise ValueError("Unexpected PKGBUILD format")
    comparison = int(
        subprocess.check_output(
            ["vercmp", version, current.group(1)], text=True
        ).strip()
    )
    if comparison < 0:
        raise ValueError(
            "The latest upstream release is older than the packaged version"
        )
    if comparison == 0:
        if checksum != current_sum.group(1):
            raise ValueError("Upstream replaced an asset without changing its version")
        return recipe
    result = re.sub(
        r"^pkgver=[0-9.]+$", f"pkgver={version}", recipe, count=1, flags=re.MULTILINE
    )
    result = re.sub(r"^pkgrel=[0-9]+$", "pkgrel=1", result, count=1, flags=re.MULTILINE)
    return re.sub(
        r"^sha256sums=\('[0-9a-f]{64}'\)$",
        f"sha256sums=('{checksum}')",
        result,
        count=1,
        flags=re.MULTILINE,
    )


def main() -> None:
    with urllib.request.urlopen(API, timeout=30) as response:
        release = json.load(response)
    path = Path("PKGBUILD")
    before = path.read_text()
    after = updated_recipe(before, release)
    if before == after:
        print("Already at the latest upstream version.")
        return
    path.write_text(after)
    print(f"Updated recipe to {release['tag_name']}.")


if __name__ == "__main__":
    main()
