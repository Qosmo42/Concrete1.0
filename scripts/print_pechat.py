# -*- coding: utf-8 -*-
"""Print the conspect from the AUTOMATIC tray (source=7), A4 page.
Modes:
  Per-sheet (current): each physical notebook sheet N=1..4 was calibrated from its own blank scan:
     front = page 2N-1  (out/pechat/sheets/sheetN/print/page_XX.png)
     back  = page 2N    (already stored rotated 180 deg, aligned to that sheet's back grid)
     usage:  python print_pechat.py --sheet 1 --side front --print
  Batch (old, probe-sheet geometry): --job fronts|backs
     usage: python print_pechat.py --job fronts --print
Dry run (no --print) only lists pages and checks black coverage.
"""
import os, sys, argparse
ROOT = r"C:\Users\user\Documents\myproject\font_conspect"
sys.path.insert(0, os.path.join(ROOT, "tools"))
import printer_lib as pl

PRINT_DIR = os.path.join(ROOT, "out", "pechat", "print")
OFFSET_PX = (-112, -115)
A4_AUTO = dict(paper=9, source=7, paper_length=2970, paper_width=2100)

def sheet_page_path(sheet, side):
    pno = 2 * sheet - 1 if side == "front" else 2 * sheet
    return os.path.join(ROOT, "out", "pechat", "sheets", f"sheet{sheet}", "print", f"page_{pno:02d}.png"), pno

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--sheet", type=int, default=0)
    ap.add_argument("--side", choices=["front", "back"])
    ap.add_argument("--job", choices=["fronts", "backs"])
    ap.add_argument("--print", action="store_true", help="submit to the printer (only after the user confirmed the sheet is loaded)")
    args = ap.parse_args()
    if args.sheet:
        assert args.side, "--side required with --sheet"
        path, pno = sheet_page_path(args.sheet, args.side)
        job_list = [(path, "Konspekt sheet%d %s p%d" % (args.sheet, args.side, pno))]
    elif args.job:
        pages = [1, 3, 5, 7] if args.job == "fronts" else [8, 6, 4, 2]
        job_list = [(os.path.join(PRINT_DIR, "page_%02d.png" % n), "Konspekt %s p%s" % (args.job, pages))
                    for n in pages]
    else:
        raise SystemExit("specify --sheet N --side front|back (or --job fronts|backs)")
    paths = [p for p, _ in job_list]
    for p in paths:
        assert os.path.exists(p), p
    info = pl.describe(**A4_AUTO)
    ox, oy = -info["caps"]["PHYSICALOFFSETX"], -info["caps"]["PHYSICALOFFSETY"]
    print("offset", (ox, oy), "files:", [os.path.basename(p) for p in paths])
    pl.print_bitmaps(paths, preview_only=True, offset_px=(ox, oy), **A4_AUTO)
    if args.print:
        pl.print_bitmaps(paths, doc_name=job_list[0][1], offset_px=(ox, oy), max_black_fraction=0.15, **A4_AUTO)
        print("SUBMITTED:", job_list[0][1])
    else:
        print("dry run only; add --print after user confirmation")
