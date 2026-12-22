"""Originele demonstratiemodellen voor kleding: broekje, trainingspak, shirt en varsity jacket.
Gebruik: python3 tools/build_apparel.py uitvoermap [shorts|tracksuit|shirt|varsity]
Assen: y omhoog, +z voorkant. Links en rechts zijn gezien vanuit de drager (+x = links)."""
import sys
import numpy as np, trimesh
from sdf import Grid, smin, smax, curve, tube, export

cat = trimesh.util.concatenate
T = 0.035  # stofdikte


def folds(g, amp, fx, fy, ph=0.0):
    a = np.arctan2(g.X, g.Z)
    return amp * (np.sin(a * fx + g.Y * fy + ph) * 0.6 + np.sin(a * (fx * 1.7) - g.Y * fy * 0.6 + ph * 2) * 0.4)


def shell(d, t=T):
    return smax(d, -(d + t), 0.01)


def shorts():
    g = Grid((-1.35, -1.45, -0.85), (1.35, 1.0, 0.85), 0.02)
    X, Y, Z = g.X, g.Y, g.Z
    body = g.oval(0, 0, curve(Y, [(-0.3, 0.90), (0.2, 0.86), (0.62, 0.70), (0.9, 0.66)]), curve(Y, [(-0.3, 0.50), (0.2, 0.49), (0.62, 0.42), (0.9, 0.41)]), 2.3)
    body = smax(body, -0.12 - Y, 0.10)
    legs = []
    for s in (-1, 1):
        cx = s * curve(Y, [(-1.25, 0.60), (0.2, 0.43)])
        legs.append(smax(g.oval(cx, 0, curve(Y, [(-1.25, 0.60), (-0.4, 0.52), (0.2, 0.44)]), curve(Y, [(-1.25, 0.55), (-0.4, 0.51), (0.2, 0.46)]), 2.2), Y - 0.2, 0.1))
    d = smin(body, np.minimum(*legs), 0.10)
    grow = np.clip((0.55 - Y) / 1.7, 0, 1)
    d = d + folds(g, 0.040, 7, 2.2) * grow + folds(g, 0.013, 23, 0.0) * np.clip((Y - 0.25) / 0.4, 0, 1) * (Y < 0.66)
    cut = smax(Y - 0.86, -1.20 - Y, 0.01)
    slit = np.maximum(np.abs(Z + 0.0) - (0.015 + np.clip(-0.86 - Y, 0, 1) * 0.28), Y + 0.86)  # zijsplit
    slit = np.maximum(slit, 0.62 - np.abs(X))
    cut = np.maximum(cut, -slit)
    full = smax(shell(d), cut, 0.012)
    WB = 0.60
    side = np.abs(Z) - (0.10 + 0.13 * np.clip((0.6 - Y) / 1.6, 0, 1))
    side = np.maximum(side, 0.45 - np.abs(X))
    e = 0.0015
    below = Y - WB + e
    hem = -1.11 - Y
    trim_r = np.minimum(Y + 1.11, np.maximum(slit - 0.055, Y + 0.80))  # band langs zoom en split
    R = 0.008
    p = {}
    p["waist"] = smax(smax(shell(d - 0.022, 0.07), np.abs(Y - 0.74) - 0.135, 0.03), -9 + 0 * Y, 0.01)
    main = smax(full, below, R)
    main = smax(main, -(trim_r - e), R)
    p["side"] = smax(main, side + e, R)
    rest = smax(main, -(side - e), R)
    p["front"] = smax(rest, -Z, 0.002)
    p["back"] = smax(rest, Z, 0.002)
    p["trim"] = smax(smax(full - 0.006, trim_r + e, R), -(slit - 0.004), 0.004)
    m = {k: g.mesh(v, dict(waist=5000, side=5000, front=9000, back=9000, trim=6000)[k]) for k, v in p.items()}
    st = []
    for y in (0.65, 0.70, 0.78, 0.83):
        st += g.stitches(g.ring(smax(d - 0.022, np.abs(Y - 0.74) - 0.135, 0.01), y), d - 0.022, pitch=0.06)
    for s in (-1, 1):
        for z in (-1, 1):
            path = []
            for y in np.linspace(0.56, -0.76, 60):
                w = 0.10 + 0.13 * (0.6 - y) / 1.6
                q = g.cast(d, [s * 1.3, y, z * (w + 0.03)], [-s, 0, 0])
                if q is not None: path.append(q)
            st += g.stitches(path, d)
    m["stitch"] = cat(st)
    dd = np.minimum(d, 9)
    m["zone_waist"] = g.patch(smax(d - 0.022, np.abs(Y - 0.74) - 0.135, 0.01), (0, 0.735, 0), (0, 0, 1), 0.62, 0.20, 40, 8)
    m["zone_leg"] = g.patch(dd, (0.50, -0.58, 0), (0.10, 0, 1), 0.52, 0.52)
    m["zone_legr"] = g.patch(dd, (-0.50, -0.58, 0), (-0.10, 0, 1), 0.52, 0.52)
    m["zone_back"] = g.patch(dd, (0, 0.28, 0), (0, 0, -1), 0.74, 0.46)
    return m


def jacket(g, kind, dy=0.0):
    """Gedeelde romp en mouwen voor trainingsjack en varsity jacket."""
    X, Y, Z = g.X, g.Y - dy, g.Z
    var = kind == "varsity"
    W0 = 0.93 if var else 0.86
    rx = W0 * curve(Y, [(-0.1, 0.76), (0.12, 0.86), (0.7, 0.86), (1.35, 0.87), (1.75, 0.80)])
    rz = (0.95 if var else 0.86) * curve(Y, [(-0.1, 0.43), (0.12, 0.49), (0.9, 0.50), (1.5, 0.45), (1.8, 0.36)])
    tor = g.oval(0, 0, rx, rz, 2.5)
    slope = (Y - 2.02 + 0.33 * np.abs(X) + 0.10 * (Z / 0.4) ** 2) * 0.93
    tor = smax(smax(tor, slope, 0.16), -0.02 - Y, 0.02)
    arms, ts = [], []
    for s in (-1, 1):
        a, b, c = ((s * 0.60, 1.58 + dy, 0), (s * 1.00, 0.86 + dy, 0.01), (s * 1.16, 0.06 + dy, 0.12)) if var else ((s * 0.55, 1.60 + dy, 0), (s * 0.94, 0.84 + dy, 0.01), (s * 1.08, -0.02 + dy, 0.12))
        u, t1 = g.capsule(a, b, *((0.285, 0.24) if var else (0.262, 0.215)))
        l, t2 = g.capsule(b, c, *((0.24, 0.175) if var else (0.215, 0.145)))
        arms.append(smin(u, l, 0.08)); ts.append((u, l, t2, np.array(b), np.array(c)))
    arm = np.minimum(*arms)
    d0 = smin(tor, arm, 0.10)
    ang = np.arctan2(Z, np.abs(X) - 1.1)
    d = d0 + folds(g, 0.016, 5, 3.4) * (np.abs(X) < 0.9) + 0.016 * np.sin(Y * 15 + 2.2 * np.sin(ang + np.abs(X) * 3)) * np.clip((np.abs(X) - 0.78) / 0.25, 0, 1) * np.clip(1.5 - Y, 0, 1)
    d = d + 0.028 * np.clip((0.42 - Y) / 0.3, 0, 1) * np.sin(np.arctan2(X, Z) * 17) * 0.35
    # openingen: hals, zoom, mouwuiteinden
    neck = g.oval(0, 0.05, np.full_like(X, 0.29), np.full_like(X, 0.25), 2.1)
    cuffs, cutc = [], []
    for s, (u, l, t, b, c) in zip((-1, 1), ts):
        ax = (c - b) / np.linalg.norm(c - b)
        along = (g.X - c[0]) * ax[0] + (g.Y - c[1]) * ax[1] + (g.Z - c[2]) * ax[2]
        near = np.where(np.sign(g.X) == s, 1, 0) * (np.abs(X) > 0.84)
        cuffs.append(np.where(near > 0, -(along + 0.02), 9)); cutc.append(np.where(near > 0, along - 0.16, -9))
    cuffr = np.minimum(*cuffs)      # <0 in de boord
    cutc = np.maximum(*cutc)
    op = np.maximum.reduce([np.where(arm < tor, -0.4 - Y, 0.0 - Y), cutc, -np.maximum(neck, 1.6 - Y)])
    full = smax(shell(d), op, 0.012)
    e, R = 0.0015, 0.008
    # mouwnaad: raglan voor het trainingsjack, rechte inzet voor varsity
    arm_r = (0.655 - np.abs(X) + 0.10 * (1.55 - Y) * (Y > 0.9)) if var else (0.70 - np.abs(X) - 0.48 * np.clip(Y - 1.22, 0, 1))
    arm_r = np.where(Y < 0.75, arm_r, arm_r)
    # onder de oksel volgt de naad het dichtstbijzijnde deel
    arm_r = np.where(Y < 1.18, np.minimum(0.5, arm - tor), arm_r)
    HB = 0.17
    hem_r = np.maximum(Y - HB, np.abs(X) - 1.0 + 0 * Y)
    hem_r = np.where(arm < tor, 9, hem_r)
    ribs = np.minimum(hem_r, cuffr)
    main = smax(full, -(ribs - e), R)
    p = {}
    sl = smax(main, arm_r + e, R)
    p["sleevel"] = np.maximum(sl, -X); p["sleever"] = np.maximum(sl, X)
    bod = smax(main, -(arm_r - e), R)
    zipw = 0.014 if not var else 0.004
    fr = np.maximum(smax(bod, -Z, 0.002), zipw - np.abs(X)); bk = smax(bod, Z, 0.002)
    rib3 = full - 0.004 - 0.006 * np.abs(np.sin(np.arctan2(X, Z) * 46)) * (np.abs(X) < 1.0)
    p["ribs"] = smax(rib3, ribs + e, R)
    # kraag
    ch = 0.20 if not var else 0.13
    base = 1.60
    col = g.oval(0, 0.05 - 0.10 * (Y - 1.7), np.full_like(X, 0.315) - 0.05 * (Y - 1.7), np.full_like(X, 0.275), 2.1)
    top = 1.97 + ch - 0.30 * np.clip(Z + 0.1, 0, 1) - (0.10 if var else 0)
    col = smax(shell(col, 0.055), np.maximum(Y - top, base - Y), 0.03)
    if not var: col = np.maximum(col, np.where(Z > 0, 0.016 - np.abs(X), -9))
    p["collar"] = col
    return dict(p=p, front=fr, back=bk, d=d, g=g, Y=Y, full=full, arm_r=arm_r, ts=ts, op=op, bod=bod, HB=HB, main=main, col=col, neck=neck)


def seam(g, d, pts, frm, u):
    out = []
    for a in pts:
        q = g.cast(d, frm(a), u)
        if q is not None: out.append(q)
    return out


def tracksuit():
    g = Grid((-1.62, -3.05, -0.8), (1.62, 2.35, 0.8), 0.025)
    X, Z = g.X, g.Z
    J = jacket(g, "track"); Y = J["Y"]
    e, R = 0.0015, 0.008
    p = dict(J["p"])
    # kleurvlak in een boog, zoals bij The Tracksuit
    arc = np.sqrt((X - 0.95) ** 2 + (Y + 0.05) ** 2) - 1.22
    p["front"] = smax(J["front"], -(arc - e), R); acc1 = smax(J["front"], arc + e, R)
    arcb = np.sqrt((X + 0.95) ** 2 + (Y + 0.05) ** 2) - 1.22
    p["back"] = smax(J["back"], -(arcb - e), R); acc2 = smax(J["back"], arcb + e, R)
    # broek, met ruimte onder het jack zodat de tailleband zichtbaar is
    W = -0.22
    hip = g.oval(0, 0, curve(Y, [(-0.95, 0.80), (-0.55, 0.77), (W, 0.66)]), curve(Y, [(-0.95, 0.46), (-0.55, 0.45), (W, 0.39)]), 2.4)
    hip = smax(hip, -0.92 - Y, 0.12)
    legs = []
    for s in (-1, 1):
        cx = s * curve(Y, [(-3.0, 0.40), (-2.0, 0.40), (-0.6, 0.36)])
        r = curve(Y, [(-2.95, 0.185), (-2.75, 0.225), (-2.2, 0.30), (-1.5, 0.355), (-0.7, 0.40)])
        legs.append(smax(g.oval(cx, 0.02, r, r * 1.08, 2.2), Y + 0.62, 0.1))
    L = np.minimum(*legs)
    t = smin(hip, L, 0.09)
    la = np.arctan2(np.abs(X) - 0.4, Z)
    t = t + 0.017 * np.sin(Y * 9 + 2 * np.sin(la * 2)) * np.clip((-1.9 - Y) / 0.8, 0, 1) + 0.012 * np.sin(la * 4 + Y * 3) + 0.008 * np.sin(np.arctan2(X, Z) * 21) * np.clip((Y + 0.75) / 0.4, 0, 1)
    tf = smax(shell(t), np.maximum(Y - W, -2.92 - Y), 0.012)
    band = Y + 0.40
    ank = -2.74 - Y
    p["waist"] = smax(smax(shell(t - 0.012, 0.055), np.abs(Y + 0.30) - 0.095, 0.02), Y - W, 0.01)
    p["ribs"] = np.minimum(p["ribs"], smax(tf - 0.004, -(ank) + e, R))
    tm = smax(smax(tf, band + e, R), ank + e, R)
    sidep = np.maximum(np.abs(Z - 0.02) - 0.085, 0.42 - np.abs(X))
    p["side"] = smax(tm, sidep + e, R)
    tr = smax(tm, -(sidep - e), R)
    # kleurvlakken op de pijpen: links boven, rechts onder de knie
    k1 = np.where(X > 0, np.sqrt((X - 0.85) ** 2 + (Y + 0.75) ** 2) - 0.95, -(np.sqrt((X + 0.75) ** 2 + (Y + 1.05) ** 2) - 0.95))
    p["legs"] = smax(tr, -(k1 - e), R); acc3 = smax(tr, k1 + e, R)
    p["accent"] = np.minimum.reduce([acc1, acc2, acc3])
    B = dict(front=7000, back=7000, accent=16000, sleevel=7000, sleever=7000, collar=3500, ribs=9000, legs=12000, waist=3500, side=6000)
    m = {k: g.mesh(v, B[k]) for k, v in p.items()}
    d = J["d"]
    z = [g.cast(np.minimum(d, J["col"]), [0.0005, y, 1.3], [0, 0, -1]) for y in np.linspace(0.03, 1.93, 90)]
    z = [q for q in z if q is not None and q[2] > 0]
    m["zip"] = cat([tube([q + [0, 0, 0.004] for q in z], 0.017, 6)] + [trimesh.creation.box((0.035, 0.11, 0.02), trimesh.transformations.translation_matrix(z[-8] + [0, -0.03, 0.03]))])
    st = []
    tt = smax(t, np.maximum(Y - W, -2.92 - Y), 0.01)
    for y in (-0.36, -0.30, -0.24): st += g.stitches(g.ring(t - 0.012, y), t - 0.012, pitch=0.06)
    for s in (-1, 1):
        st += g.stitches(seam(g, d, np.linspace(0.24, 1.60, 60), lambda y: [s * 0.045, y, 1.3], [0, 0, -1]), d)
        st += g.stitches(seam(g, t, np.linspace(-0.46, -2.66, 80), lambda y: [s * 1.5, y, 0.13], [-s, 0, 0]), t)
        for zz in (1, -1): st += g.stitches(seam(g, d, np.linspace(1.24, 1.80, 30), lambda y: [s * (0.70 - 0.48 * (y - 1.22) - 0.035), y, zz * 1.3], [0, 0, -zz]), d)
    m["stitch"] = cat(st)
    m["zone_chest"] = g.patch(d, (0.36, 1.26, 0), (0, 0, 1), 0.40, 0.40)
    m["zone_back"] = g.patch(d, (0, 1.12, 0), (0, 0, -1), 0.86, 0.86)
    m["zone_leg"] = g.patch(t, (0.40, -1.05, 0), (0, 0, 1), 0.40, 0.40)
    return m


def varsity():
    g = Grid((-1.62, -0.35, -0.8), (1.62, 2.35, 0.8), 0.02)
    X, Z = g.X, g.Z
    J = jacket(g, "varsity"); Y = J["Y"]; d = J["d"]
    p = dict(J["p"]); p["front"], p["back"] = J["front"], J["back"]
    # witte strepen in de boorden
    e = 0.0015
    along = []
    for s, (u, l, t, b, c) in zip((-1, 1), J["ts"]):
        ax = (c - b) / np.linalg.norm(c - b)
        along.append(np.where((np.sign(X) == s) & (np.abs(X) > 0.84), (g.X - c[0]) * ax[0] + (g.Y - c[1]) * ax[1] + (g.Z - c[2]) * ax[2], 9))
    al = np.minimum(*along)
    coly = Y - (1.88 - 0.30 * np.clip(Z + 0.1, 0, 1))
    stripe = np.minimum.reduce([np.where(al < 5, np.minimum(np.abs(al - 0.045), np.abs(al - 0.105)) - 0.014, 9), np.where(al < 5, 9, np.where(Y < 0.4, np.minimum(np.abs(Y - 0.06), np.abs(Y - 0.115)) - 0.014, 9))])
    rib = p["ribs"]; p["ribs"] = np.maximum(rib, -(stripe - e)); p["stripe"] = np.maximum(rib - 0.002, stripe + e)
    cs = np.abs(coly) - 0.016
    p["stripe"] = np.minimum(p["stripe"], np.maximum(p["collar"] - 0.003, cs + e)); p["collar"] = np.maximum(p["collar"], -(cs - e))
    B = dict(front=11000, back=9000, sleevel=8000, sleever=8000, collar=3500, ribs=9000, stripe=6000)
    m = {k: g.mesh(v, B[k]) for k, v in p.items()}
    sn, st, pk = [], [], []
    for y in (0.085, 0.36, 0.66, 0.96, 1.26, 1.55):
        q = g.cast(d, [0.045, y, 1.3], [0, 0, -1]); n = g.grad(d, q)
        c = trimesh.creation.cylinder(0.034, 0.022, sections=20); c.apply_transform(trimesh.geometry.align_vectors([0, 0, 1], n)); c.apply_translation(q + n * 0.010); sn.append(c)
    m["snaps"] = cat(sn)
    for s in (-1, 1):
        pts = seam(g, d, np.linspace(0, 1, 24), lambda t: [s * (0.40 + 0.22 * t), 0.80 - 0.42 * t, 1.3], [0, 0, -1])
        v, f = [], []
        for i, q in enumerate(pts):
            for w in (-0.032, 0.032):
                r = g.cast(d, [q[0] + w * 0.88 * s, q[1] + w * 0.46, 1.3], [0, 0, -1]); v.append(r + g.grad(d, r) * 0.012)
            if i: f += [[2 * i - 2, 2 * i - 1, 2 * i], [2 * i - 1, 2 * i + 1, 2 * i]]
        k = trimesh.Trimesh(v, f, process=False)
        if k.face_normals[:, 2].mean() < 0: k.invert()
        pk.append(k)
        st += g.stitches(seam(g, d, np.linspace(0.24, 1.58, 60), lambda y: [0.045 + s * 0.065, y, 1.3], [0, 0, -1]), d)
    m["pockets"] = cat(pk); m["stitch"] = cat(st)
    m["zone_chest"] = g.patch(d, (0.38, 1.18, 0), (0, 0, 1), 0.46, 0.46)
    m["zone_chestr"] = g.patch(d, (-0.36, 1.18, 0), (0, 0, 1), 0.46, 0.46)
    m["zone_back"] = g.patch(d, (0, 1.06, 0), (0, 0, -1), 0.96, 0.96)
    return m


def shirt():
    g = Grid((-1.15, -0.15, -0.75), (1.15, 2.45, 0.75), 0.02)
    X, Y, Z = g.X, g.Y, g.Z
    d = g.oval(0, 0, curve(Y, [(0, 0.80), (0.7, 0.755), (1.4, 0.80), (1.9, 0.76)]), curve(Y, [(0, 0.47), (0.7, 0.45), (1.4, 0.46), (1.8, 0.33), (2.1, 0.22)]), 2.4)
    d = smax(d, (Y - 2.22 + 0.22 * np.abs(X) + 0.25 * (Z / 0.4) ** 2) * 0.95, 0.14)
    d = d + folds(g, 0.020, 5, 2.6) + folds(g, 0.011, 11, 1.2, 1.0) * np.clip((0.9 - Y) / 0.9, 0, 1)
    hole = np.sqrt(((np.abs(X) - 0.86) / 0.30) ** 2 + ((Y - 1.72) / 0.50) ** 2) - 1; hole *= 0.30
    nf = np.where(Z > 0, 0.52, 0.24)
    neck = (np.sqrt((X / 0.30) ** 2 + ((Y - 2.24) / nf) ** 2) - 1) * 0.27
    full = smax(shell(d, 0.03), np.maximum(0.0 - Y, -np.minimum(hole, neck)), 0.01)
    e, R = 0.0015, 0.007
    tr = np.minimum.reduce([hole - 0.045, neck - 0.045, Y - 0.06])
    side = np.maximum(np.abs(Z) - (0.10 + 0.10 * np.clip(1.2 - Y, 0, 1.2)), 0.35 - np.abs(X)); side = np.maximum(side, Y - 1.4)
    main = smax(full, -(tr - e), R)
    p = dict(trim=smax(full - 0.006, tr + e, R), side=smax(main, side + e, R))
    rest = smax(main, -(side - e), R)
    p["front"], p["back"] = smax(rest, -Z, 0.002), smax(rest, Z, 0.002)
    m = {k: g.mesh(v, dict(trim=7000, side=4500, front=9000, back=9000)[k]) for k, v in p.items()}
    st = []
    for s in (-1, 1):
        for z in (-1, 1):
            st += g.stitches(seam(g, d, np.linspace(0.10, 1.16, 50), lambda y: [s * 1.1, y, z * (0.13 + 0.10 * max(0, 1.2 - y))], [-s, 0, 0]), d)
    m["stitch"] = cat(st)
    m["zone_chest"] = g.patch(d, (0, 1.12, 0), (0, 0, 1), 0.92, 0.92)
    m["zone_back"] = g.patch(d, (0, 1.22, 0), (0, 0, -1), 0.92, 0.92)
    return m


if __name__ == "__main__":
    out = sys.argv[1]
    for k in sys.argv[2:] or ["shorts", "tracksuit", "shirt", "varsity"]:
        export(globals()[k](), f"{out}/{k}.glb")
