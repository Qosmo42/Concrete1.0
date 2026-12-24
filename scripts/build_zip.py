"""Packs the extension into dist/click-recorder-v<version>.zip (Chrome, Edge) and
dist/click-recorder-firefox-v<version>.zip (Firefox): python scripts/build_zip.py

Only the files the browser needs go in (no tests, docs or MCP server), so the zip can be
loaded unpacked or uploaded to an extension store as is.
"""
import json
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILES = ["manifest.json", "background.js", "content.js", "main.js", "format.js", "popup.html", "popup.js",
         "import.html", "import.js", "style.css", "FORMAT.md", "LICENSE",
         "icons/icon16.png", "icons/icon32.png", "icons/icon48.png", "icons/icon128.png"]


def firefox(m):
    """Firefox reads the same code but wants a few manifest keys its own way."""
    m = json.loads(json.dumps(m))
    m["background"] = {"scripts": [m["background"]["service_worker"]]}  # no service workers in Firefox
    m["sidebar_action"] = {"default_panel": m.pop("side_panel")["default_path"], "default_title": m["action"]["default_title"],
                           "default_icon": m["action"]["default_icon"], "open_at_install": False}
    m["permissions"] = [p for p in m["permissions"] if p != "sidePanel"]
    m["browser_specific_settings"] = {"gecko": {
        "id": "click-recorder@nourddinak",
        "strict_min_version": "140.0",  # needs 128+ for main.js in the page's world, 140+ for data_collection_permissions
        "data_collection_permissions": {"required": ["none"]},
    }, "gecko_android": {"strict_min_version": "142.0"}}
    return m


def build():
    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    # Every file the manifest points at must be packed, or the zip won't load
    used = {manifest["background"]["service_worker"], manifest["action"]["default_popup"], manifest["side_panel"]["default_path"]}
    used |= set(manifest["icons"].values())
    for cs in manifest["content_scripts"]:
        used |= set(cs["js"])
    missing = used - set(FILES)
    assert not missing, f"manifest uses files not in FILES: {missing}"

    out = ROOT / "dist" / f"click-recorder-v{manifest['version']}.zip"
    out.parent.mkdir(exist_ok=True)
    ff = out.with_name(f"click-recorder-firefox-v{manifest['version']}.zip")
    for path, mf in [(out, manifest), (ff, firefox(manifest))]:
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
            for f in FILES:
                if f == "manifest.json":
                    z.writestr(f, json.dumps(mf, indent=2, ensure_ascii=False))
                else:
                    z.write(ROOT / f, f)
        print(path)
    return out, ff


if __name__ == "__main__":
    build()
