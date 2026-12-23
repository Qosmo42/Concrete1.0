"""Dataset discovery, validation, upload, and metadata utilities for DRISHTI.

All default paths anchor strictly to ``config.settings.PROJECT_ROOT`` so discovery
works regardless of the terminal's current working directory.
"""

from __future__ import annotations

import io
import json
import shutil
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from PIL import Image, UnidentifiedImageError

from config.settings import ANNOTATIONS_DIR, DATA_DIR, SAMPLE_VIDEOS_DIR, SUPPORTED_VIDEO_EXTENSIONS

SAMPLE_IMAGES_DIR: Path = DATA_DIR / "sample_images"
SUPPORTED_IMAGE_EXTENSIONS: tuple[str, ...] = (".jpg", ".jpeg", ".png", ".webp")
SAMPLE_METADATA_PATH: Path = ANNOTATIONS_DIR / "sample_events" / "sample_videos_metadata.json"
IMAGE_METADATA_PATH: Path = SAMPLE_IMAGES_DIR / "image_metadata.json"

VIDEO_CATEGORIES: tuple[str, ...] = (
    "indian_urban_traffic",
    "pedestrian_crossing",
    "motorcycle_traffic",
    "bus_obstruction",
    "mixed_traffic",
    "normal_traffic",
)

IMAGE_CATEGORIES: tuple[str, ...] = (
    "pedestrians",
    "motorcycles",
    "buses",
    "cars",
    "road_obstructions",
    "intersections",
    "extracted_frames",
)

IMAGE_CATEGORY_LABELS: dict[str, str] = {
    "pedestrians": "Pedestrians",
    "motorcycles": "Motorcycles",
    "buses": "Buses",
    "cars": "Cars",
    "road_obstructions": "Road Obstructions",
    "intersections": "Intersections",
    "extracted_frames": "Extracted Frames",
}


@dataclass(frozen=True)
class SampleMediaItem:
    """Represents a validated sample video or image file."""

    path: Path
    category: str
    filename: str
    relative_path: str
    size_bytes: int


def is_valid_image_file(file_path: Path) -> bool:
    """Return True if ``file_path`` is a non-empty, supported, readable image."""
    if not file_path.is_file():
        return False
    if file_path.name == ".gitkeep" or file_path.name.startswith("."):
        return False
    if file_path.suffix.lower() not in SUPPORTED_IMAGE_EXTENSIONS:
        return False
    try:
        if file_path.stat().st_size == 0:
            return False
        with Image.open(file_path) as img:
            img.verify()
        return True
    except (OSError, UnidentifiedImageError, ValueError):
        return False


def get_image_dimensions(file_path: Path) -> tuple[int, int] | None:
    """Return ``(width, height)`` for a readable image, or ``None`` if invalid."""
    try:
        with Image.open(file_path) as img:
            return (int(img.width), int(img.height))
    except (OSError, UnidentifiedImageError, ValueError):
        return None


def list_sample_videos(base_dir: Path | str = SAMPLE_VIDEOS_DIR) -> list[SampleMediaItem]:
    """Recursively discover non-empty supported video files under ``data/sample_videos/``."""
    root = Path(base_dir)
    if not root.exists():
        return []

    items: list[SampleMediaItem] = []
    for file_path in sorted(root.rglob("*")):
        if not file_path.is_file():
            continue
        if file_path.name == ".gitkeep" or file_path.name.startswith("."):
            continue
        if file_path.suffix.lower() not in SUPPORTED_VIDEO_EXTENSIONS:
            continue
        try:
            size_bytes = file_path.stat().st_size
        except OSError:
            continue
        if size_bytes <= 0:
            continue
        rel = file_path.relative_to(root)
        category = rel.parts[0] if len(rel.parts) > 1 else "uncategorized"
        items.append(
            SampleMediaItem(
                path=file_path,
                category=category,
                filename=file_path.name,
                relative_path=str(rel).replace("\\", "/"),
                size_bytes=size_bytes,
            )
        )
    return items


def list_sample_images(
    base_dir: Path | str = SAMPLE_IMAGES_DIR,
    category: str | None = None,
    validate_integrity: bool = False,
    include_metadata_tags: bool = True,
    metadata_path: Path | str = IMAGE_METADATA_PATH,
) -> list[SampleMediaItem]:
    """Recursively discover valid JPG/JPEG/PNG/WEBP image files under ``data/sample_images/``.

    When ``include_metadata_tags=True`` and a specific ``category`` is requested, images
    whose ``image_metadata.json`` entry lists that category are also surfaced (without
    requiring duplicate copies on disk).
    """
    root = Path(base_dir)
    if not root.exists():
        return []

    target_cat = category if category and category != "All" else None
    search_root = (root / target_cat) if target_cat else root

    items: list[SampleMediaItem] = []
    seen_paths: set[Path] = set()
    seen_names_in_cat: set[str] = set()

    if search_root.exists():
        for file_path in sorted(search_root.rglob("*")):
            if not file_path.is_file():
                continue
            if file_path.name == ".gitkeep" or file_path.name.startswith("."):
                continue
            if file_path.suffix.lower() not in SUPPORTED_IMAGE_EXTENSIONS:
                continue
            try:
                size_bytes = file_path.stat().st_size
            except OSError:
                continue
            if size_bytes <= 0:
                continue
            if validate_integrity and not is_valid_image_file(file_path):
                continue

            resolved = file_path.resolve()
            if resolved in seen_paths:
                continue
            seen_paths.add(resolved)
            rel = file_path.relative_to(root)
            cat = rel.parts[0] if len(rel.parts) > 1 else "uncategorized"
            items.append(
                SampleMediaItem(
                    path=file_path,
                    category=cat,
                    filename=file_path.name,
                    relative_path=str(rel).replace("\\", "/"),
                    size_bytes=size_bytes,
                )
            )
            seen_names_in_cat.add(file_path.name)

    # Also include images associated with ``target_cat`` via metadata (no duplicate copy needed).
    if include_metadata_tags and target_cat:
        meta_map = load_image_metadata(metadata_path)
        extracted_dir = root / "extracted_frames"
        for fname, entry in sorted(meta_map.items()):
            if fname in seen_names_in_cat:
                continue
            cats = entry.get("categories", [])
            if target_cat not in cats:
                continue
            candidate = extracted_dir / fname
            if not candidate.exists():
                rel_meta = entry.get("relative_path", "")
                if rel_meta:
                    maybe = root.parent.parent / rel_meta
                    if maybe.exists():
                        candidate = maybe
            if not candidate.exists() or not candidate.is_file():
                continue
            try:
                size_bytes = candidate.stat().st_size
            except OSError:
                continue
            if size_bytes <= 0:
                continue
            if validate_integrity and not is_valid_image_file(candidate):
                continue
            resolved = candidate.resolve()
            if resolved in seen_paths:
                continue
            seen_paths.add(resolved)
            seen_names_in_cat.add(fname)
            try:
                rel_str = str(candidate.relative_to(root)).replace("\\", "/")
            except ValueError:
                rel_str = candidate.name
            items.append(
                SampleMediaItem(
                    path=candidate,
                    category=target_cat,
                    filename=fname,
                    relative_path=rel_str,
                    size_bytes=size_bytes,
                )
            )

    return items


def load_sample_metadata(
    metadata_path: Path | str = SAMPLE_METADATA_PATH,
) -> dict[str, dict[str, Any]]:
    """Load sample video metadata indexed by ``filename``."""
    path = Path(metadata_path)
    if not path.exists():
        return {}
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}

    videos = payload.get("videos", []) if isinstance(payload, dict) else []
    indexed: dict[str, dict[str, Any]] = {}
    for entry in videos:
        if isinstance(entry, dict) and entry.get("filename"):
            indexed[str(entry["filename"])] = entry
    return indexed


def save_sample_metadata(
    entries: list[dict[str, Any]],
    metadata_path: Path | str = SAMPLE_METADATA_PATH,
) -> Path:
    """Persist updated sample video metadata JSON cleanly."""
    path = Path(metadata_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "schema_version": "1.0",
        "note": (
            "Metadata catalog for sample videos. Measured duration, resolution, and FPS "
            "are populated from actual OpenCV reads. Never fabricate detections, near-misses, "
            "or hidden pedestrians."
        ),
        "videos": entries,
    }
    path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return path


def load_image_metadata(
    metadata_path: Path | str = IMAGE_METADATA_PATH,
) -> dict[str, dict[str, Any]]:
    """Load extracted/sample image metadata indexed by ``filename``."""
    path = Path(metadata_path)
    if not path.exists():
        return {}
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}

    images = payload.get("images", []) if isinstance(payload, dict) else []
    indexed: dict[str, dict[str, Any]] = {}
    for entry in images:
        if isinstance(entry, dict) and entry.get("filename"):
            indexed[str(entry["filename"])] = entry
    return indexed


def save_image_metadata(
    entries: list[dict[str, Any]],
    metadata_path: Path | str = IMAGE_METADATA_PATH,
) -> Path:
    """Persist extracted/sample image metadata JSON cleanly."""
    path = Path(metadata_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "schema_version": "1.1",
        "note": (
            "Metadata for sample images. Extracted video frames are tagged with "
            "origin_type='extracted_video_frame'. Auto-categorized tags come from visible "
            "YOLO detections and require human review before treating as ground truth."
        ),
        "images": entries,
    }
    path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return path


def find_extracted_frames_for_video(
    video_name: str,
    extracted_dir: Path | str = SAMPLE_IMAGES_DIR / "extracted_frames",
    metadata_path: Path | str = IMAGE_METADATA_PATH,
) -> list[Path]:
    """Return extracted JPG/PNG/WEBP frame paths linked to ``video_name``."""
    root = Path(extracted_dir)
    if not root.exists():
        return []

    matches: list[Path] = []
    seen: set[Path] = set()

    meta_map = load_image_metadata(metadata_path)
    for fname, entry in sorted(meta_map.items()):
        if entry.get("source_video") == video_name:
            candidate = root / fname
            if candidate.exists() and candidate not in seen:
                matches.append(candidate)
                seen.add(candidate)

    stem = Path(video_name).stem.lower()
    clean_stem = "".join(ch if ch.isalnum() or ch in ("-", "_") else "_" for ch in stem).strip("_")
    if not matches and clean_stem:
        for file_path in sorted(root.rglob("*")):
            if (
                file_path.is_file()
                and file_path.suffix.lower() in SUPPORTED_IMAGE_EXTENSIONS
                and clean_stem in str(file_path.relative_to(root)).lower()
                and file_path not in seen
            ):
                matches.append(file_path)
                seen.add(file_path)

    return matches


def sanitize_filename(name: str, fallback: str = "image") -> str:
    """Return a safe single-segment filename preserving extension."""
    stem = Path(name).stem
    ext = Path(name).suffix.lower()
    safe_stem = "".join(ch if ch.isalnum() or ch in ("-", "_") else "_" for ch in stem).strip("_")
    return f"{safe_stem or fallback}{ext}"


def save_uploaded_dataset_image(
    raw_bytes: bytes,
    original_name: str,
    category: str,
    base_dir: Path | str = SAMPLE_IMAGES_DIR,
    metadata_path: Path | str = IMAGE_METADATA_PATH,
) -> Path:
    """Validate uploaded image bytes, save safely into ``category``, and record metadata."""
    if category not in IMAGE_CATEGORIES:
        raise ValueError(f"Unsupported category '{category}'. Allowed: {IMAGE_CATEGORIES}")
    if not raw_bytes:
        raise ValueError("Uploaded image file is empty.")

    ext = Path(original_name).suffix.lower()
    if ext not in SUPPORTED_IMAGE_EXTENSIONS:
        raise ValueError(
            f"Unsupported image format '{ext}'. Supported: {', '.join(SUPPORTED_IMAGE_EXTENSIONS)}"
        )

    # Validate actual image bytes and read true dimensions.
    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            img.verify()
        with Image.open(io.BytesIO(raw_bytes)) as img:
            width, height = int(img.width), int(img.height)
    except (OSError, UnidentifiedImageError, ValueError) as exc:
        raise ValueError(f"Uploaded file is not a valid image: {exc}") from exc

    root = Path(base_dir)
    dest_dir = root / category
    dest_dir.mkdir(parents=True, exist_ok=True)
    safe_name = sanitize_filename(original_name, fallback="uploaded_image")
    dest_path = dest_dir / safe_name

    # Avoid silent overwrite with a timestamp suffix if filename already exists.
    if dest_path.exists():
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
        dest_path = dest_dir / f"{Path(safe_name).stem}_{stamp}{ext}"

    dest_path.write_bytes(raw_bytes)

    meta_map = load_image_metadata(metadata_path)
    rel_path = f"data/sample_images/{category}/{dest_path.name}"
    meta_map[dest_path.name] = {
        "filename": dest_path.name,
        "relative_path": rel_path,
        "category": category,
        "categories": [category],
        "source_video": None,
        "timestamp_s": None,
        "origin_type": "user_uploaded_photo",
        "extraction_method": "manual_dashboard_upload",
        "width": width,
        "height": height,
        "detected_objects": [],
        "detection_labels": [],
        "classification_method": "manual_upload_category",
        "classification_uncertainty": "Assigned by user at upload time.",
    }
    save_image_metadata(list(meta_map.values()), metadata_path)
    return dest_path


def assign_image_category(
    filename: str,
    image_path: Path,
    new_category: str,
    copy_file: bool = False,
    base_dir: Path | str = SAMPLE_IMAGES_DIR,
    metadata_path: Path | str = IMAGE_METADATA_PATH,
) -> dict[str, Any]:
    """Manually associate an existing dataset image with an additional category."""
    if new_category not in IMAGE_CATEGORIES:
        raise ValueError(f"Unsupported category '{new_category}'.")

    root = Path(base_dir)
    meta_map = load_image_metadata(metadata_path)
    entry = dict(meta_map.get(filename, {}))
    cats = list(entry.get("categories", []))
    if new_category not in cats:
        cats.append(new_category)

    dims = get_image_dimensions(image_path)
    entry.setdefault("filename", filename)
    entry.setdefault("relative_path", f"data/sample_images/extracted_frames/{filename}")
    entry["category"] = cats[0] if cats else new_category
    entry["categories"] = cats
    if dims and not entry.get("width"):
        entry["width"], entry["height"] = dims
    entry["classification_method"] = (
        f"{entry.get('classification_method', 'manual')}+manual_tag"
    )
    entry["classification_uncertainty"] = (
        f"Manually assigned to '{new_category}' by user review."
    )

    if copy_file and image_path.exists():
        dest_dir = root / new_category
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest = dest_dir / filename
        if not dest.exists() and dest.resolve() != image_path.resolve():
            shutil.copy2(image_path, dest)

    meta_map[filename] = entry
    save_image_metadata(list(meta_map.values()), metadata_path)
    return entry


def get_gallery_summary(
    base_dir: Path | str = SAMPLE_IMAGES_DIR,
    videos_dir: Path | str = SAMPLE_VIDEOS_DIR,
    metadata_path: Path | str = IMAGE_METADATA_PATH,
) -> dict[str, Any]:
    """Compute exact real dataset counts for the Road Scene Intelligence Gallery."""
    videos = list_sample_videos(videos_dir)
    all_items = list_sample_images(base_dir, category="All", include_metadata_tags=False)
    unique_filenames = {item.filename for item in all_items}

    per_category: dict[str, int] = {}
    populated = 0
    for cat in IMAGE_CATEGORIES:
        cat_list = list_sample_images(
            base_dir,
            category=cat,
            include_metadata_tags=True,
            metadata_path=metadata_path,
        )
        per_category[cat] = len(cat_list)
        if len(cat_list) > 0:
            populated += 1

    return {
        "total_unique_images": len(unique_filenames),
        "total_files": len(all_items),
        "source_videos": len(videos),
        "categories_populated": populated,
        "total_categories": len(IMAGE_CATEGORIES),
        "per_category": per_category,
    }
