# -*- coding: utf-8 -*-
"""Create calibration test page (Oficio 216x343 mm canvas at 600 dpi) and print it on the Pantum via manual feed.
Marks are placed at known positions relative to the ASSUMED physical sheet inside the Oficio page:
  sheet occupies page x in [7.0, 209.0] mm (centered 202 mm), y in [0, 332] mm from leading edge.
"""
import os, sys, json, math, time
from PIL import Image, ImageDraw, ImageFont
ROOT = r"C:\Users\user\Documents\myproject\font_conspect"
sys.path.insert(0, os.path.join(ROOT, "tools"))
import printer_lib as pl

DPI = 600.0
PXMM = DPI / 25.4
PAGE_W_MM, PAGE_H_MM = 216.0, 343.0
PAGE_W = int(round(PAGE_W_MM * PXMM))   # 5102
PAGE_H = int(round(PAGE_H_MM * PXMM))   # 8102
SHEET_X0_MM = 7.0               # assumed sheet left in page coords (centered in 216 mm)
SHEET_W_MM, SHEET_H_MM = 202.0, 332.0

def mmx(x): return x * PXMM
def mmy(y): return y * PXMM

def build_bitmap(out_png, out_preview):
    im = Image.new("L", (PAGE_W, PAGE_H), 255)
    d = ImageDraw.Draw(im)
    try:
        f_small = ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf", int(round(3.4 * PXMM)))
        f_big = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", int(round(5.0 * PXMM)))
    except Exception:
        f_small = ImageFont.load_default(); f_big = f_small
    xs_list = [16, 101, 186]
    ys_list = [18, 70, 128, 204, 258, 312]
    lw = max(2, int(round(0.55 * PXMM)))     # line width px
    half = 6.0 * PXMM                        # cross half-length px
    for xs in xs_list:
        for ys in ys_list:
            cx = mmx(SHEET_X0_MM + xs); cy = mmy(ys)
            # cross
            d.line([(cx - half, cy), (cx + half, cy)], fill=0, width=lw)
            d.line([(cx, cy - half), (cx, cy + half)], fill=0, width=lw)
            # small open square around the cross center (helps find exact center)
            r = 2.0 * PXMM
            d.rectangle([cx - r, cy - r, cx + r, cy + r], outline=0, width=max(1, int(round(0.28 * PXMM))))
            # label: for the right column put it to the LEFT of the cross so it stays inside the sheet
            label = f"x={xs} y={ys}"
            if xs > 150:
                d.text((cx - 8.0 * PXMM, cy - 2.0 * PXMM), label, fill=0, font=f_small, anchor="ra")
            else:
                d.text((cx + 8.0 * PXMM, cy - 2.0 * PXMM), label, fill=0, font=f_small, anchor="la")
    # Title along the leading part of the assumed sheet (kept inside safe area)
    d.text((mmx(SHEET_X0_MM + 16), mmy(7.0)), "ПРОБНАЯ ПЕЧАТЬ / CALIBRATION", fill=0, font=f_big)
    # convert to 1-bit
    bw = im.point(lambda p: 255 if p >= 128 else 0, mode="1")
    bw.save(out_png)
    # preview
    w = 700; h = int(bw.height * w / bw.width)
    bw.convert("L").resize((w, h), Image.LANCZOS).save(out_preview, quality=90)
    return bw

if __name__ == "__main__":
    outdir = os.path.join(ROOT, "work", "calibration"); os.makedirs(outdir, exist_ok=True)
    png = os.path.join(outdir, "calibration_page.png")
    prev = os.path.join(outdir, "calibration_preview.jpg")
    build_bitmap(png, prev)
    info = pl.describe(paper=pl.PAPER_OFICIO, source=pl.BIN_MANUAL)
    ox, oy = -info['caps']['PHYSICALOFFSETX'], -info['caps']['PHYSICALOFFSETY']
    print("caps:", json.dumps(info['caps']))
    meta = dict(page_px=[PAGE_W, PAGE_H], dpi=DPI, sheet_x0_mm=SHEET_X0_MM, sheet_wh_mm=[SHEET_W_MM, SHEET_H_MM],
                xs=xs_list if False else [16, 101, 186], ys=[18, 70, 128, 204, 258, 312],
                offset_px=[ox, oy])
    if "--no-print" not in sys.argv:
        res = pl.print_bitmap(png, paper=pl.PAPER_OFICIO, source=pl.BIN_MANUAL, offset_px=(ox, oy), doc_name="Calibration test")
        print("print_bitmap submitted; caps:", json.dumps(res['caps']))
    else:
        print("bitmap built; not printed")
