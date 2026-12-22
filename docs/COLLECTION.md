# C's personal data collection — 30 objects, 90 photos, 28 videos

**No collection has been claimed or fabricated.** This is a ready-to-execute protocol and inventory tool. The user has not supplied the real C photos/videos or the shared team Drive. Actual collection must be performed by the named teammate and uploaded to the private team dataset, not to this public repository.

## Exact allocation from table 0.9

Each cell is `test objects / calibration objects`. Every object requires **three different photos** (90 photos total), including 27 calibration photos and 63 test photos. A photo is not another object.

| Class | Test / calibration objects | Total C objects | C photos |
| --- | ---: | ---: | ---: |
| paper | 2 / 1 | 3 | 9 |
| cardboard | 2 / 1 | 3 | 9 |
| carton_composite | 1 / 0 | 1 | 3 |
| glass | 2 / 1 | 3 | 9 |
| metal_can | 2 / 1 | 3 | 9 |
| plastic_bottle | 2 / 1 | 3 | 9 |
| plastic_container | 1 / 0 | 1 | 3 |
| plastic_film_bag | 2 / 1 | 3 | 9 |
| food_waste | 2 / 1 | 3 | 9 |
| battery | 2 / 1 | 3 | 9 |
| textile_shoes | 1 / 0 | 1 | 3 |
| other_non_recyclable | 2 / 1 | 3 | 9 |
| **Total** | **21 / 9** | **30** | **90** |

Additionally record **28 training-extra videos**, 20–30 seconds each: 7 each for `carton_composite`, `plastic_bottle`, `plastic_container` and `plastic_film_bag`. These use different objects, not the benchmark objects. They are not a replacement for three still photos per benchmark object.

## Capture protocol

Use a real phone, daylight or ordinary indoor light, no editing. Hold the object alone on a plain neutral surface. Take front, side and a different angle/close-up. No people, faces, personal addresses, vehicle plates, private documents or household identifiers. Cover brands if needed. Do not use stock, AI-generated photographs, screenshots or duplicate files. Record object class and soiled/cap/glass state honestly from the item itself; do not infer labels from a model's prediction.

The frozen city rules are not a substitute for photo labels. Benchmark labels are human decisions recorded in the shared label sheet owned by D. For training-extra videos, record the object moving slowly and include front, side and relevant detail. A video should show the material clearly, not an identifying person. Trim only obvious dead frames; preserve class realism. B owns training ingestion; D owns benchmark split and consent/study material.

## Folder and manifest

Keep the private folder outside this repository:

```text
C_collection/
  photos/calibration/C01_paper_01_f1.jpg
  photos/calibration/C01_paper_01_f2.jpg
  photos/calibration/C01_paper_01_f3.jpg
  photos/test/C02_glass_01_f1.jpg
  ...
  videos/train_extra/C01_plastic_container_01.mp4
  collection_manifest.json
  collection_checklist.csv
```

Filenames are provisional. The object ID must never change between its photos; the authoritative split/label is the shared sheet, not this filename. Use stable object IDs and the actual class spelling from `rules/taxonomy.yaml`. Example naming above is illustrative.

Run the inventory tool:

```bash
python scripts/build_collection_manifest.py /absolute/path/to/C_collection
```

This creates only the private manifest and checklist, never copies the assets. It checks counts, per-class allocation, duplicate bytes and SHA-256 fingerprints. Later:

```bash
python scripts/build_collection_manifest.py /absolute/path/to/C_collection --verify
```

Verification must say **all assets unchanged** before delivery. Investigate missing, modified or new files. It is an inventory check, not a trained/test evaluation, a legal consent record or proof that labels are accurate. The inventory script requires Pillow only for the original demo generator; manifest generation uses the standard library.

## Handoff deadlines and message

Upload photos and videos to the private team dataset in the folders D specifies. Notify D and B with object IDs, counts, capture date and manifest path. The guide's deadlines are video Tuesday 15 December 10:00, calibration Wednesday 16 December 12:00, and test Wednesday 16 December 18:00. These dates have passed in the supplied task timeline, so actual delivery is now a documented late handoff, not an on-time claim.

A complete handoff message is:

> C collection inventory verified: 30 distinct objects / 90 photos (27 calibration, 63 test), 28 training-extra videos. Files are in the private team dataset; manifest fingerprint and per-class allocation passed. Human label sheet completed. These are not model evaluation results.

Only send that message after actually completing the work. Until then, the accurate status is **not collected / not supplied**.
