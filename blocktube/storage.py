from __future__ import annotations

import json
import shutil
from pathlib import Path
from typing import List

from .models import BlockTubeSettings, YouTubeVideoItem


APP_SUPPORT_DIR = Path.home() / "Library" / "Application Support" / "BlockTube"
CACHE_DIR = Path.home() / "Library" / "Caches" / "BlockTube"


class SettingsStore:
    """macOS ~/Library/Application Support/BlockTube/settings.json 영구 저장소."""

    def __init__(self, base_dir: Path = APP_SUPPORT_DIR):
        self.base_dir = base_dir
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self.path = self.base_dir / "settings.json"
        self.settings: BlockTubeSettings = self._load()

    def _load(self) -> BlockTubeSettings:
        if not self.path.exists():
            return BlockTubeSettings()
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return BlockTubeSettings.from_dict(data)
        except Exception:
            pass
        return BlockTubeSettings()

    def save(self) -> None:
        try:
            self.path.write_text(
                json.dumps(self.settings.to_dict(), ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
        except Exception:
            pass


class LibraryStore:
    """즐겨찾기 및 최근 시청 기록 영구 저장소 (Android FavoritesDataStore 대응)."""

    def __init__(self, base_dir: Path = APP_SUPPORT_DIR):
        self.base_dir = base_dir
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self.path = self.base_dir / "library.json"
        self.favorites: List[YouTubeVideoItem] = []
        self.history: List[YouTubeVideoItem] = []
        self._load()

    def _load(self) -> None:
        if not self.path.exists():
            return
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                self.favorites = [
                    item
                    for raw in data.get("favorites", [])
                    if isinstance(raw, dict) and (item := YouTubeVideoItem.from_dict(raw)) is not None
                ]
                self.history = [
                    item
                    for raw in data.get("history", [])
                    if isinstance(raw, dict) and (item := YouTubeVideoItem.from_dict(raw)) is not None
                ]
        except Exception:
            self.favorites = []
            self.history = []

    def _save(self) -> None:
        try:
            payload = {
                "favorites": [v.to_dict() for v in self.favorites[:100]],
                "history": [v.to_dict() for v in self.history[:50]],
            }
            self.path.write_text(
                json.dumps(payload, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
        except Exception:
            pass

    def is_favorite(self, video_id: str) -> bool:
        return any(v.video_id == video_id for v in self.favorites)

    def toggle_favorite(self, video: YouTubeVideoItem) -> bool:
        for idx, item in enumerate(self.favorites):
            if item.video_id == video.video_id:
                self.favorites.pop(idx)
                self._save()
                return False
        self.favorites.insert(0, video)
        self.favorites = self.favorites[:100]
        self._save()
        return True

    def add_to_history(self, video: YouTubeVideoItem) -> None:
        self.history = [v for v in self.history if v.video_id != video.video_id]
        self.history.insert(0, video)
        self.history = self.history[:50]
        self._save()

    def clear_history(self) -> None:
        self.history = []
        self._save()


def clear_disk_cache() -> int:
    """썸네일 디스크 캐시를 비우고 삭제된 파일 수를 반환합니다."""
    if not CACHE_DIR.exists():
        return 0
    count = 0
    for item in CACHE_DIR.iterdir():
        try:
            if item.is_file():
                item.unlink()
                count += 1
            elif item.is_dir():
                shutil.rmtree(item)
                count += 1
        except Exception:
            pass
    return count
