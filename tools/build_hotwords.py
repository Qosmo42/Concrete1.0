"""Generate ``packs/<pack>/hotwords.txt`` from active pack entities, rules, and cards."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent.parent
if str(APP_DIR) not in sys.path:
    sys.path.insert(0, str(APP_DIR))

from occi.asr.hotwords import (  # noqa: E402
    DEFAULT_BOOST_SCORE,
    DEFAULT_HOTWORD_CAP,
    build_pack_hotwords,
    format_hotwords_lines,
)
from occi.packs.loader import load_all_packs  # noqa: E402


def generate_pack_hotword_files(
    packs_dir: Path = APP_DIR / "packs",
    *,
    default_boost: float = DEFAULT_BOOST_SCORE,
    max_entries: int = DEFAULT_HOTWORD_CAP,
) -> dict[str, int]:
    """Build and write ``hotwords.txt`` for every valid knowledge pack."""
    res = load_all_packs(packs_dir)
    counts: dict[str, int] = {}
    for pack_id, pack in sorted(res.packs.items()):
        if pack.folder is None:
            continue
        hotwords = build_pack_hotwords(
            pack,
            default_boost=default_boost,
            max_entries=max_entries,
        )
        out_path = pack.folder / "hotwords.txt"
        out_path.write_text(format_hotwords_lines(hotwords), encoding="utf-8")
        counts[pack_id] = len(hotwords)
    return counts


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Build per-pack ASR hotwords.txt files (<=300 entries per pack)."
    )
    parser.add_argument("--packs-dir", type=Path, default=APP_DIR / "packs")
    parser.add_argument("--boost", type=float, default=DEFAULT_BOOST_SCORE)
    parser.add_argument("--max-entries", type=int, default=DEFAULT_HOTWORD_CAP)
    args = parser.parse_args()

    counts = generate_pack_hotword_files(
        args.packs_dir,
        default_boost=args.boost,
        max_entries=args.max_entries,
    )
    for pack_id, cnt in counts.items():
        print(f"  {pack_id}: {cnt} hotwords -> packs/{pack_id}/hotwords.txt")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
