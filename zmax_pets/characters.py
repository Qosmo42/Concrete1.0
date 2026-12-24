"""Character discovery, categorization (Anime / Cats / Custom), and import."""
from __future__ import annotations

import re
import shutil
from dataclasses import dataclass
from pathlib import Path

CAT_KEYWORDS = (
    "cat", "neko", "nyan", "kitty", "kitten", "pusheen",
    "gatomon", "mew", "meow", "garfield", "felix",
)

# Extra non-anime franchise exclusions so Anime section stays focused on anime/manga/vocaloid/genshin
NON_ANIME_PREFIXES = (
    "adventure_time", "apex_legends", "assassins_creed", "bbc_sherlock",
    "bendy_and", "bioshock", "blobs_", "bts_", "creepypasta", "disney_",
    "dream_smp", "eddsworld", "five_nights", "homestuck", "mario_",
    "minecraft", "miraculous", "pusheen_", "sonic_", "steven_universe",
    "undertale", "voltron", "x_men", "kingdom_hearts",
)

# Characters that contain cat keywords by coincidence (not actually cats)
CAT_FALSE_POSITIVES = (
    "ciel_phantomhive", "tenko_shimura", "tomura_shigaraki", "eddsworld_tom",
)


@dataclass
class CharacterInfo:
    id: str
    display_name: str
    category: str  # "anime", "cats", "custom"
    folder: Path
    icon_path: Path
    frame_count: int


def prettify_name(folder_name: str) -> str:
    name = folder_name.replace("_", " ").replace("-", " ").strip()
    name = re.sub(r"\s+", " ", name)
    return name


def classify_character(folder_name: str, custom_set: set[str]) -> str:
    if folder_name in custom_set:
        return "custom"
    low = folder_name.lower()
    if any(kw in low for kw in CAT_KEYWORDS) and not any(fp in low for fp in CAT_FALSE_POSITIVES):
        return "cats"
    if any(low.startswith(prefix) for prefix in NON_ANIME_PREFIXES):
        return "anime"  # Keep accessible in the library under anime/companions
    return "anime"


def scan_characters(app_root: Path, custom_names: list[str] | None = None) -> list[CharacterInfo]:
    chars_dir = app_root / "characters"
    if not chars_dir.is_dir():
        return []
    custom_set = set(custom_names or [])
    result: list[CharacterInfo] = []
    for entry in sorted(chars_dir.iterdir(), key=lambda p: p.name.lower()):
        if not entry.is_dir():
            continue
        first_frame = entry / "shime1.png"
        if not first_frame.exists():
            continue
        frame_count = sum(1 for f in entry.glob("shime*.png"))
        cat = classify_character(entry.name, custom_set)
        result.append(
            CharacterInfo(
                id=entry.name,
                display_name=prettify_name(entry.name),
                category=cat,
                folder=entry,
                icon_path=first_frame,
                frame_count=frame_count,
            )
        )
    return result


def get_preview_frames(folder: Path) -> list[Path]:
    """Return ordered list of key animation frames for smooth preview."""
    preferred = [1, 2, 3, 1, 2, 3, 11, 26, 27, 28, 29, 30, 15, 16, 17, 18, 19, 20]
    frames: list[Path] = []
    for idx in preferred:
        candidate = folder / f"shime{idx}.png"
        if candidate.exists():
            frames.append(candidate)
    if not frames:
        all_frames = sorted(
            folder.glob("shime*.png"),
            key=lambda p: int(m.group(1)) if (m := re.search(r"(\d+)", p.stem)) else 999,
        )
        frames = all_frames[:16]
    return frames


def import_custom_character(app_root: Path, source_folder: Path, char_name: str) -> tuple[bool, str]:
    """Import a user character folder containing shime*.png (or PNG files) into characters/."""
    safe_name = re.sub(r"[^a-zA-Z0-9_\-\u0600-\u06FF ]+", "_", char_name).strip().replace(" ", "_")
    if not safe_name:
        safe_name = "Custom_Pet"

    pngs = sorted(source_folder.glob("*.png"))
    if not pngs:
        return False, "No PNG files found"

    dest = app_root / "characters" / safe_name
    counter = 1
    while dest.exists():
        candidate = f"{safe_name}_{counter}"
        dest = app_root / "characters" / candidate
        counter += 1
    dest.mkdir(parents=True, exist_ok=True)

    has_shime1 = (source_folder / "shime1.png").exists()
    if has_shime1:
        for f in source_folder.glob("shime*.png"):
            shutil.copy2(f, dest / f.name)
    else:
        # Map arbitrary user PNGs cleanly onto shime1..shime46
        for i in range(1, 47):
            src = pngs[(i - 1) % len(pngs)]
            shutil.copy2(src, dest / f"shime{i}.png")

    return True, dest.name
