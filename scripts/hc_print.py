#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""hc_print.py — safe printing of 1-bit page bitmaps using the print profile from the user store.

Dry run by default (checks black coverage, shows paper/source/offset). Actually submits ONLY when BOTH
--print and --confirm-inserted are passed — the agent must first show the preview and get the user's
explicit "печатай" after the right physical sheet is loaded.

CLI:
  python hc_print.py --file out/run/print/page_01.png [--store DIR] [--device ID] [--profile a4_auto]
                     [--doc-name "..."] [--print --confirm-inserted]
"""
import os
import sys
import argparse

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)
import hc_store  # noqa: E402


def main():
    ap = argparse.ArgumentParser(description="Safe print via store device profile")
    ap.add_argument("--file", action="append", required=True, help="1-bit bitmap(s) to print; repeatable (one job)")
    ap.add_argument("--store", default=None)
    ap.add_argument("--device", default=None)
    ap.add_argument("--profile", default="a4_auto")
    ap.add_argument("--printer", default=None, help="override printer windows name")
    ap.add_argument("--doc-name", default="Handwritten conspect")
    ap.add_argument("--max-black-fraction", type=float, default=0.15)
    ap.add_argument("--print", dest="do_print", action="store_true")
    ap.add_argument("--confirm-inserted", action="store_true")
    args = ap.parse_args()

    home = args.store or hc_store.default_home()
    prof = hc_store.load_profile(home)
    if prof is None:
        raise SystemExit("store not initialized: %s" % home)
    devs = prof.get("devices") or {}
    device_id = args.device or next(iter(devs), None)
    if not device_id or device_id not in devs:
        raise SystemExit("device %r not found in store; pass --device" % device_id)
    pr = devs[device_id].get("printer") or {}
    pf = (pr.get("profiles") or {}).get(args.profile)
    if not pf:
        raise SystemExit("print profile %r not found for device %s" % (args.profile, device_id))
    files = [os.path.abspath(f) for f in args.file]
    for f in files:
        if not os.path.exists(f):
            raise SystemExit("file not found: %s" % f)

    import printer_lib as pl
    pl.PRINTER_NAME = args.printer or pr.get("windows_name")
    kwargs = dict(paper=int(pf.get("paper", 9)), source=int(pf.get("source", 7)),
                  paper_length=int(pf.get("paper_length_dmm", 2970)),
                  paper_width=int(pf.get("paper_width_dmm", 2100)),
                  offset_px=tuple(pf.get("offset_px", [-112, -115])),
                  max_black_fraction=args.max_black_fraction)
    print("device=%s printer=%r profile=%s paper=%s source=%s offset=%s" % (
        device_id, pl.PRINTER_NAME, args.profile, kwargs["paper"], kwargs["source"], kwargs["offset_px"]))
    for f in files:
        print("  file:", os.path.basename(f))
    pl.print_bitmaps(files, doc_name=args.doc_name, preview_only=True, **kwargs)
    if not args.do_print:
        print("dry run only; add --print --confirm-inserted after the user confirmed the right sheet is loaded.")
        return
    if not args.confirm_inserted:
        raise SystemExit("REFUSED: --print requires --confirm-inserted (user must confirm the right sheet is loaded).")
    pl.print_bitmaps(files, doc_name=args.doc_name, preview_only=False, **kwargs)
    print("SUBMITTED:", args.doc_name)


if __name__ == "__main__":
    main()
