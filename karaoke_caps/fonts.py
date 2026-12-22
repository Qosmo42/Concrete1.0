"""Font helpers: list bundled-by-name Google fonts and download them on demand."""

from __future__ import annotations

import os
import urllib.request

GOOGLE_FONTS = {
    "Patrick Hand": "https://raw.githubusercontent.com/google/fonts/main/ofl/patrickhand/PatrickHand-Regular.ttf",
    "Caveat": "https://raw.githubusercontent.com/google/fonts/main/ofl/caveat/Caveat%5Bwght%5D.ttf",
    "Kalam": "https://raw.githubusercontent.com/google/fonts/main/ofl/kalam/Kalam-Regular.ttf",
    "Permanent Marker": "https://raw.githubusercontent.com/google/fonts/main/ofl/permanentmarker/PermanentMarker-Regular.ttf",
    "Inter": "https://raw.githubusercontent.com/google/fonts/main/ofl/inter/Inter%5Bopsz%2Cwght%5D.ttf",
    "Anton": "https://raw.githubusercontent.com/google/fonts/main/ofl/anton/Anton-Regular.ttf",
}

CACHE_DIR = os.path.join(
    os.environ.get("XDG_CACHE_HOME", os.path.expanduser("~/.cache")),
    "karaoke-captions", "fonts",
)


def known_fonts() -> list[str]:
    return sorted(GOOGLE_FONTS)


def font_path(name: str) -> str | None:
    """Local path for a cached font, or None."""
    p = os.path.join(CACHE_DIR, name.replace(" ", "") + ".ttf")
    return p if os.path.exists(p) else None


def install_font(name: str) -> str:
    if name not in GOOGLE_FONTS:
        raise KeyError(f"font not in the known list: {name}")
    os.makedirs(CACHE_DIR, exist_ok=True)
    dest = os.path.join(CACHE_DIR, name.replace(" ", "") + ".ttf")
    if not os.path.exists(dest):
        urllib.request.urlretrieve(GOOGLE_FONTS[name], dest)
    return dest
