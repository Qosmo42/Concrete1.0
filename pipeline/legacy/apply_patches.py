#!/usr/bin/env python3
r"""
apply_patches.py - adds multi-year options to YOUR existing clean_fires.py and event_typology.py (backups: *.bak).

  python apply_patches.py            # run once in the folder that contains both scripts

Adds:
  clean_fires.py    --static-window all|fy   (fy = detect persistent "static" 1-km cells separately in each Oct-Sep fire-year)
  event_typology.py --recur-scope all|fy     (fy = recurrence counted only inside the same Oct-Sep fire-year) + years_active
Defaults keep the old behaviour, so earlier one-year runs are reproducible. Each patch is verified; nothing is written if an anchor is not found.
"""
import shutil, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent


def load(p):
    raw = p.read_bytes().decode("utf-8")
    crlf = "\r\n" in raw
    return raw.replace("\r\n", "\n"), crlf


def save(p, text, crlf):
    if crlf: text = text.replace("\n", "\r\n")
    p.write_bytes(text.encode("utf-8"))


def apply(fname, marker, edits):
    p = HERE / fname
    if not p.exists():
        print(f"[SKIP] {fname} not found next to apply_patches.py"); return False
    text, crlf = load(p)
    if marker in text:
        print(f"[OK]   {fname}: already patched"); return True
    new = text
    for old, rep in edits:
        n = new.count(old)
        if n != 1:
            print(f"[FAIL] {fname}: anchor found {n} times (expected 1):\n---\n{old[:200]}\n---\nNo changes written."); return False
        new = new.replace(old, rep)
    shutil.copyfile(p, p.with_suffix(p.suffix + ".bak"))
    save(p, new, crlf)
    print(f"[DONE] {fname}: patched ({len(edits)} edits), backup -> {p.name}.bak")
    return True


CLEAN = [
('ap.add_argument("--keep-low-confidence", action="store_true")',
 'ap.add_argument("--keep-low-confidence", action="store_true")\n'
 'ap.add_argument("--static-window", choices=["all", "fy"], default="all",\n'
 '                help="all = whole period (old); fy = per Oct-Sep fire-year (recommended for multi-year data)")'),
('''    days_per_cell = j.groupby("cell")["date"].nunique()
    min_days = max(args.min_static_days, int(args.static_frac * n_days))
    static_cells = set(days_per_cell[days_per_cell >= min_days].index)
    j["is_static"] = j["cell"].isin(static_cells)
''',
'''    j["fy"] = (j["date"] + pd.Timedelta(days=92)).dt.year
    if args.static_window == "fy":
        fy_days = j.groupby("fy")["date"].agg(lambda s: int((s.max() - s.min()).days + 1))
        dpc = j.groupby(["cell", "fy"])["date"].nunique().rename("d").reset_index()
        dpc["need"] = dpc["fy"].map(lambda y: max(args.min_static_days, int(args.static_frac * fy_days[y])))
        hit = dpc[dpc["d"] >= dpc["need"]]
        keyset = set(zip(hit["cell"], hit["fy"]))
        j["is_static"] = [k in keyset for k in zip(j["cell"], j["fy"])]
        static_cells = set(hit["cell"])
        min_days = int(dpc["need"].median()) if len(dpc) else args.min_static_days
        rep["static_window"] = "fy"
        rep["static_cell_years"] = int(len(keyset))
    else:
        days_per_cell = j.groupby("cell")["date"].nunique()
        min_days = max(args.min_static_days, int(args.static_frac * n_days))
        static_cells = set(days_per_cell[days_per_cell >= min_days].index)
        j["is_static"] = j["cell"].isin(static_cells)
        rep["static_window"] = "all"
'''),
]

TYPO = [
('ap.add_argument("--kmax", type=int, default=7)',
 'ap.add_argument("--kmax", type=int, default=7)\n'
 'ap.add_argument("--recur-scope", choices=["all", "fy"], default="all",\n'
 '                help="all = count neighbours over the whole period (old); fy = only inside the same Oct-Sep fire-year")'),
('''rec = []
for i, idx in enumerate(nbrs):
    gaps = np.abs((ev.start.values[idx] - ev.start.values[i]) / np.timedelta64(1, "D"))
    rec.append(int((gaps > a.recur_gap_days).sum()))
ev["recurrence"] = rec
''',
'''ev["fy"] = (ev.start + pd.Timedelta(days=92)).dt.year
fy_arr = ev.fy.values
rec, yrs = [], []
for i, idx in enumerate(nbrs):
    gaps = np.abs((ev.start.values[idx] - ev.start.values[i]) / np.timedelta64(1, "D"))
    ok = gaps > a.recur_gap_days
    if a.recur_scope == "fy":
        ok = ok & (fy_arr[idx] == fy_arr[i])
    rec.append(int(ok.sum()))
    yrs.append(int(len(set(fy_arr[idx]))))
ev["recurrence"] = rec
ev["years_active"] = yrs
print(f"recurrence scope = {a.recur_scope} | median recurrence = {np.median(rec):.1f} | events with recurrence>=2: {int((np.array(rec) >= 2).sum())} | "
      f"median years_active within {a.recur_km} km = {np.median(yrs):.0f}")
'''),
('    suspect_share=("suspect_site_flag", "mean"),',
 '    suspect_share=("suspect_site_flag", "mean"), years_active=("years_active", "median"),'),
]

ok1 = apply("clean_fires.py", "--static-window", CLEAN)
ok2 = apply("event_typology.py", "--recur-scope", TYPO)
sys.exit(0 if (ok1 and ok2) else 1)
