"""Create and verify C's private photo/video inventory. Never adds photos to the repo.
Expected layout (outside Git):
  C_collection/
    photos/calibration/C01_paper_01_f1.jpg ... _f3.jpg
    photos/test/C01_paper_01_f1.jpg ... _f3.jpg
    videos/train_extra/C01_plastic_container_01.mp4
Use: python scripts/build_collection_manifest.py /absolute/path/to/C_collection
     python scripts/build_collection_manifest.py /absolute/path/to/C_collection --verify
Creates collection_manifest.json and collection_checklist.csv INSIDE that private folder.
Expects exactly 90 distinct objects/photos? 30 objects * 3 photos: 90 photos total,
including 9 calibration objects (27 photos), 21 test objects (63 photos), plus 28 videos.
Filename class is provisional; it MUST match the independently recorded label sheet.
SHA-256 and byte length make missing, duplicate and modified files visible.
This is an inventory check, not benchmark model evaluation or consent evidence.
"""
import argparse
import csv
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from collections import Counter

C_ALLOCATION = {
    "paper": (2, 1), "cardboard": (2, 1), "carton_composite": (1, 0),
    "glass": (2, 1), "metal_can": (2, 1), "plastic_bottle": (2, 1),
    "plastic_container": (1, 0), "plastic_film_bag": (2, 1), "food_waste": (2, 1),
    "battery": (2, 1), "textile_shoes": (1, 0), "other_non_recyclable": (2, 1),
}
VIDEO_CLASSES = ["carton_composite", "plastic_bottle", "plastic_container", "plastic_film_bag"]
parser = argparse.ArgumentParser()
parser.add_argument("folder", type=Path)
parser.add_argument("--verify", action="store_true", help="Check existing inventory hashes, without editing files.")
args = parser.parse_args()
root = args.folder.expanduser().resolve()
repo = Path(__file__).resolve().parents[1].resolve()
if root == repo or repo in root.parents:
    raise SystemExit("Refuse to write private collection data inside the public Git repository.")
if not root.is_dir():
    raise SystemExit(f"Collection folder does not exist: {root}")
manifest_path = root / "collection_manifest.json"
files = sorted(path for path in root.rglob("*") if path.is_file() and path.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp", ".mp4", ".mov"} and "__MACOSX" not in path.parts)
photos = [path for path in files if path.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}]
videos = [path for path in files if path.suffix.lower() in {".mp4", ".mov"}]
warnings = []
for path in files:
    relative = path.relative_to(root)
    if "photos" not in relative.parts and "videos" not in relative.parts:
        warnings.append(f"Unexpected asset outside photos/ or videos/: {relative}")
records = []
for path in files:
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    records.append({"relative_path": str(path.relative_to(root)), "sha256": digest, "bytes": path.stat().st_size})
hashes = Counter(record["sha256"] for record in records)
for digest, count in hashes.items():
    if count > 1:
        warnings.append(f"Duplicate asset bytes ({count} files, hash {digest[:12]}…). Do not copy the same photo as another object.")
expected_photos = sum(test + calibration for test, calibration in C_ALLOCATION.values()) * 3
if len(photos) != expected_photos:
    warnings.append(f"Photo inventory: {len(photos)} / {expected_photos} expected (30 objects × 3 photos).")
calibration = [path for path in photos if "calibration" in path.parts]
tests = [path for path in photos if "test" in path.parts]
if len(calibration) != 27:
    warnings.append(f"Calibration photos: {len(calibration)} / 27 expected (9 objects × 3).")
if len(tests) != 63:
    warnings.append(f"Test photos: {len(tests)} / 63 expected (21 objects × 3).")
for cls, (test_count, calibration_count) in C_ALLOCATION.items():
    for split, count in [("test", test_count), ("calibration", calibration_count)]:
        found = len([path for path in photos if split in path.parts and f"_{cls}_" in path.name])
        if found != count * 3:
            warnings.append(f"{cls} / {split}: {found} photos; expected {count * 3} from table 0.9.")
if len(videos) != 28:
    warnings.append(f"Training videos: {len(videos)} / 28 expected (7 × 4 rare classes).")
for cls in VIDEO_CLASSES:
    found = len([path for path in videos if f"_{cls}_" in path.name])
    if found != 7:
        warnings.append(f"Video class {cls}: {found} / 7 expected.")
manifest = {"owner": "C", "created_at_utc": datetime.now(timezone.utc).isoformat(),
            "scope": "Private collection inventory; labels verified separately; not a training/test split by itself.",
            "counts": {"photos": len(photos), "calibration_photos": len(calibration), "test_photos": len(tests), "videos": len(videos)},
            "c_allocation": C_ALLOCATION, "assets": records, "warnings": warnings}
if args.verify:
    previous = json.loads(manifest_path.read_text()) if manifest_path.exists() else None
    if previous is None:
        print("No previous manifest to verify. Run without --verify first.")
        raise SystemExit(1)
    old = {record["relative_path"]: record for record in previous["assets"]}
    current = {record["relative_path"]: record for record in records}
    problems = [f"Missing: {name}" for name in old.keys() - current.keys()]
    problems += [f"Changed: {name}" for name in old.keys() & current.keys() if old[name]["sha256"] != current[name]["sha256"]]
    problems += [f"New, unrecorded: {name}" for name in current.keys() - old.keys()]
    print("\n".join(problems) if problems else f"Verified {len(records)} unchanged assets.")
    for warning in warnings:
        print(f"INVENTORY: {warning}")
    raise SystemExit(1 if problems else 0)
manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")
with (root / "collection_checklist.csv").open("w", newline="", encoding="utf-8") as handle:
    writer = csv.writer(handle)
    writer.writerow(["owner", "class", "test_objects", "calibration_objects", "photos", "rare_class_videos", "label_verified_by_human", "source_document_checked_by_human", "collected_date", "notes"])
    for cls, (test_count, calibration_count) in C_ALLOCATION.items():
        writer.writerow(["C", cls, test_count, calibration_count, (test_count + calibration_count) * 3, 7 if cls in VIDEO_CLASSES else 0, "", "", "", ""])
print(json.dumps(manifest["counts"], indent=2))
for warning in warnings:
    print(f"INVENTORY: {warning}")
print(f"Private manifest: {manifest_path}")
