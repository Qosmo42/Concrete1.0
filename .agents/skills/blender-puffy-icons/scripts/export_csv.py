"""Upsert one row into the Adobe Stock bulk metadata CSV (Filename,Title,Keywords,Category,Releases)."""
import csv
import os

HEADER = ["Filename", "Title", "Keywords", "Category", "Releases"]


def upsert(csv_path, filename, meta):
    errs = []
    title = meta.get("title", "").strip()
    kws = [k.strip() for k in meta.get("keywords", []) if k.strip() and k.strip() != "..."]
    if not title or len(title) > 70:
        errs.append(f"title length {len(title)} (need 1-70)")
    if not 25 <= len(kws) <= 35:
        errs.append(f"keywords {len(kws)} (need 25-35)")
    if not meta.get("category"):
        errs.append("category code missing")
    rows = []
    if os.path.exists(csv_path):
        with open(csv_path, newline="", encoding="utf-8") as fh:
            rows = [r for r in csv.DictReader(fh) if r["Filename"] != filename]
    rows.append({"Filename": filename, "Title": title, "Keywords": ", ".join(kws),
                 "Category": meta.get("category", ""), "Releases": ""})
    os.makedirs(os.path.dirname(csv_path), exist_ok=True)
    with open(csv_path, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=HEADER)
        w.writeheader()
        w.writerows(rows)
    return errs
