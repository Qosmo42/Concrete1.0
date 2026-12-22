# -*- coding: utf-8 -*-
"""Per-sheet grid measurement from corner-flush blank scans (sheet flush to the top-left corner
of the scanner glass, front side up, perforation right).
Writes work/sheets/sheet{N}.json
"""
import cv2, numpy as np, os, sys, json
from scipy.ndimage import gaussian_filter1d
from scipy.signal import find_peaks
ROOT = r"C:\Users\user\Documents\myproject\font_conspect"
OUTDIR = os.path.join(ROOT, "work", "sheets"); os.makedirs(OUTDIR, exist_ok=True)

SX, SY = 11.891, 11.839      # scan px per page mm (from probe tray3 calibration affine)
X0, Y0 = 1.51, 1.86          # page mm of scan origin (0,0) for flush-corner placement (probe estimate)
AX, AY = 200.83, 292.72      # front<->back 180-deg mirror constants (probe calibration)
Y_TRIM = 1.48                # empirical printer y-offset measured on sheet 1 front: content lands 1.48 mm lower -> shift commands UP
Y_BACK_TRIM = 1.27           # empirical back-side residual (sheet 1 back scan): still 1.27 mm low in feed frame -> shift back commands UP
TEXT_L, TEXT_R = 14.0, 185.0
LEFT_MARGIN_FROM_GRID = 2.6
RIGHT_MARGIN_TO_GRID = 4.0

def lattice(peaks, lo, hi):
    """fit y = a + step*k to peaks (robust); returns a, step, inlier mask."""
    peaks = np.asarray(sorted(peaks), float)
    diffs = np.diff(peaks); dd = diffs[(diffs >= lo) & (diffs <= hi)]
    step = float(np.median(dd))
    sel = np.ones(len(peaks), bool)
    a = peaks[0]
    for _ in range(6):
        pk = peaks[sel]
        k = np.round((pk - pk[0]) / step).astype(int)
        A = np.vstack([np.ones(len(k)), k]).T
        (a, step2), *_ = np.linalg.lstsq(A, pk, rcond=None)
        r = peaks - (a + step2 * np.round((peaks - a) / step2))
        sel = np.abs(r) < 3.5
        step = step2
    return float(a), float(step), sel

def detect(scan_name):
    img = cv2.imread(os.path.join(ROOT, "scans", scan_name), cv2.IMREAD_COLOR)
    B,G,R = img[...,0].astype(np.int16), img[...,1].astype(np.int16), img[...,2].astype(np.int16)
    blue = ((B - R) > 3) & (R < 248)
    H,W = blue.shape
    # blue mask excludes black/dark marks? make blue mask also require not-too-dark (grid lines are light blue ~lum 200+)
    # ---- horizontal candidates ----
    prof = blue[:, 500:2000].mean(axis=1); s = gaussian_filter1d(prof.astype(float), 1.2)
    pk,_ = find_peaks(s[5:H-5], distance=40, prominence=0.05)
    hl = list((pk + 5).astype(int))
    def longest_run(lines, lo=50, hi=66):
        best = []
        for st in range(len(lines)):
            run = [lines[st]]
            for j in range(st+1, len(lines)):
                if lo <= lines[j] - run[-1] <= hi: run.append(lines[j])
                else: break
            if len(run) > len(best): best = run
        return best
    hl = longest_run(hl, 50, 66)
    def hcenter(yl, x):
        yl = float(yl)
        for _ in range(2):
            i0 = int(round(yl))
            seg = blue[i0-8:i0+9, x-14:x+15].mean(axis=1)
            if seg.max() < 0.15: return None
            w = np.clip(seg - 0.35*seg.max(), 0, None)
            if w.sum() <= 0: return None
            yl = i0 - 8 + float((w*np.arange(len(seg))).sum()/w.sum())
        return yl
    hlines = []
    for yl in hl:
        pts = []
        for x in np.linspace(260, 2200, 12).astype(int):
            yc = hcenter(yl, x)
            if yc is not None and abs(yc - yl) < 10: pts.append((x, yc))
        if len(pts) >= 6:
            pts = np.array(pts); m, b = np.polyfit(pts[:,0], pts[:,1], 1)
            hlines.append(dict(y1160=float(m*1160+b), slope=float(m)))
    # ---- vertical candidates ----
    vprof = blue[300:3000, :].mean(axis=0); vs = gaussian_filter1d(vprof.astype(float), 1.2)
    pk2,_ = find_peaks(vs[5:W-5], distance=40, prominence=0.05)
    vl = longest_run(list((pk2 + 5).astype(int)), 48, 66)
    def vcenter(xl, y):
        xl = float(xl)
        for _ in range(2):
            i0 = int(round(xl))
            seg = blue[y-14:y+15, i0-8:i0+9].mean(axis=0)
            if seg.max() < 0.15: return None
            w = np.clip(seg - 0.35*seg.max(), 0, None)
            if w.sum() <= 0: return None
            xl = i0 - 8 + float((w*np.arange(len(seg))).sum()/w.sum())
        return xl
    vlines = []
    for xl in vl:
        pts = []
        for y in np.linspace(350, 3150, 14).astype(int):
            xc = vcenter(xl, y)
            if xc is not None and abs(xc - xl) < 10: pts.append((xc, y))
        if len(pts) >= 8:
            pts = np.array(pts); m, b = np.polyfit(pts[:,1], pts[:,0], 1)
            vlines.append(dict(x1650=float(m*1650+b), slope=float(m)))
    return hlines, vlines

def process(n):
    scan_name = f"sheet{n}_blank.bmp"
    hlines, vlines = detect(scan_name)
    print(f"== sheet {n}: horizontal lines {len(hlines)} (spacing {np.mean(np.diff([h['y1160'] for h in hlines])):.3f} px) ; vertical lines {len(vlines)} (spacing {np.mean(np.diff([v['x1650'] for v in vlines])):.3f} px)")
    assert len(hlines) >= 56 and len(vlines) == 37, (len(hlines), len(vlines))
    # H lines: scan px -> page mm at x=97 page mm
    xref_page = X0 + 1160.0 / SX
    h_slope_page = [h["slope"] * (SX / SY) for h in hlines]
    mh = float(np.mean(h_slope_page))
    h_y_page = [Y0 + h["y1160"]/SY for h in hlines]
    # page y at x=97 for each line: y(97) = y(xref) - slope*(xref-97)  [slope = dy/dx]
    h_y97 = [y - mh*(xref_page - 97.0) for y in h_y_page]
    kk = np.arange(len(h_y97)); step_y, y0 = np.polyfit(kk, h_y97, 1)
    # V lines: scan px -> page mm at y=145
    yref_page = Y0 + 1650.0 / SY
    v_slope_page = [v["slope"] * (SY / SX) for v in vlines]
    mv = float(np.mean(v_slope_page))
    v_x_page = [X0 + v["x1650"]/SX for v in vlines]
    v_x145 = [x - mv*(yref_page - 145.0) for x in v_x_page]
    kkv = np.arange(len(v_x145)); step_x, x0 = np.polyfit(kkv, v_x145, 1)
    print("   page grid: horizontal y97(k) = %.3f + %.4f*k (n=%d, k=0..%d) slope %.5f | vertical x145(j) = %.3f + %.4f*j (n=%d) slope %.5f" % (
        y0, step_y, len(h_y97), len(h_y97)-1, mh, x0, step_x, len(v_x145), mv))
    rh = np.array(h_y97) - (y0 + step_y*kk); rv = np.array(v_x145) - (x0 + step_x*kkv)
    print("   residuals: h max %.3f mm, v max %.3f mm" % (np.abs(rh).max(), np.abs(rv).max()))
    bl_front = [float(y0 - Y_TRIM + step_y*(2*i+1)) for i in range(28)]
    v_front = [float(x0 + step_x*j) for j in range(37)]
    x_left_f = v_front[0] + LEFT_MARGIN_FROM_GRID
    x_right_f = v_front[36] - RIGHT_MARGIN_TO_GRID
    dx_front = float(x_left_f - TEXT_L)
    print("   front: baselines %.3f..%.3f ; vlines %.3f..%.3f ; grid text band %.2f..%.2f (width %.2f) -> dx_front=%.3f" % (
        bl_front[0], bl_front[-1], v_front[0], v_front[36], x_left_f, x_right_f, x_right_f-x_left_f, dx_front))
    bl_back = [float(AY - bl_front[27-i] - Y_BACK_TRIM) for i in range(28)]
    v_back = [float(AX - v_front[36-j]) for j in range(37)]
    x_left_b = v_back[0] + LEFT_MARGIN_FROM_GRID
    x_right_b = v_back[36] - RIGHT_MARGIN_TO_GRID
    dx_back = float(x_left_b - TEXT_L)
    print("   back : baselines %.3f..%.3f ; vlines %.3f..%.3f ; grid text band %.2f..%.2f (width %.2f) -> dx_back=%.3f" % (
        bl_back[0], bl_back[-1], v_back[0], v_back[36], x_left_b, x_right_b, x_right_b-x_left_b, dx_back))
    # full grid line lists (for previews):
    grid_front = dict(y97=[float(y0 - Y_TRIM + step_y*k) for k in range(len(h_y97))], y0=float(y0 - Y_TRIM), step_y=float(step_y), slope_h=mh,
                      x145=[float(x0 + step_x*j) for j in range(37)], x0=float(x0), step_x=float(step_x), slope_v=mv)
    out = dict(sheet=n, scan=scan_name, grid_front=grid_front, y_back_trim=float(Y_BACK_TRIM),
               baselines_front=bl_front, vlines_front=v_front, dx_front=dx_front,
               baselines_back=bl_back, vlines_back=v_back, dx_back=dx_back,
               text_band_front=[x_left_f, x_left_f + (TEXT_R-TEXT_L)],
               text_band_back=[x_left_b, x_left_b + (TEXT_R-TEXT_L)])
    json.dump(out, open(os.path.join(OUTDIR, f"sheet{n}.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)

if __name__ == "__main__":
    ns = [int(a) for a in sys.argv[1:]] if len(sys.argv) > 1 else [1,2,3,4]
    for n in ns:
        process(n)
