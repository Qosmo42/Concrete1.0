"""Reference library: every exact KeyframeSequence reference measured with the SAME code as our clips, indexed by move type.

    python library.py build <dump_dir>            # measure every <Set>_<n>.json dump -> index.json + CATALOG.md (in the dump folder)
    python library.py find <category or words>    # e.g. "attack", "hit_reaction", "run", "dash forward"
    python library.py show <set>/<name>           # full measurement of one clip
    python library.py sheet <set>/<name> <dump_dir> <out.png>   # side / 3-4 / front contact sheet
    python library.py compare combo4 M1_Jab attack [hq_combat,combat]   # our clip vs the references of a category

    import library
    L = library.load()                            # list of entries (dicts)
    fr = library.frames(entry, dump_dir)          # generator-axes frames -> critic_tools.metrics / sheets

Dumps come from studio/export_keyframes.lua (or the Blender-receiver route), one file per rig, split into _1.._N parts.
Measurements: kfseq.summary (30 fps ranges/speeds) + critic_tools.metrics (sampled at 60 fps, speeds reported per 30 fps frame: peak/jerk/slide/torso) + timing of the
fastest limb (striker) for one-shots: when it peaks, how fast, how far it reaches, how long before/after.
"""
import glob
import json
import os
import re
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "critic")]
import kfseq  # noqa: E402

sys.path.insert(0, os.path.join(HERE, ".."))
import paths  # noqa: E402

INDEX = os.path.join(paths.STUDIO_DUMP, "index.json")       # the index and CATALOG.md live next to your dumps, not in the skill


def sources(dump_dir):
    """set label -> (file prefix, credit). Every '<Prefix>_<n>.json' dump in the folder is a set (label = prefix, lower case).
    Optional '<dump_dir>/sources.json' {"<label>": "<creator / where it came from>"} supplies credits."""
    try:
        credits = json.load(open(os.path.join(dump_dir, "sources.json")))
    except (OSError, ValueError):
        credits = {}
    out = {}
    for f in sorted(glob.glob(os.path.join(dump_dir, "*_[0-9]*.json"))):
        prefix = re.sub(r"\d+\.json$", "", os.path.basename(f))
        label = prefix.rstrip("_").lower()
        out.setdefault(label, (prefix, credits.get(label, "")))
    return out


SOURCES = {}

# set/name -> category where the clip name alone misleads ("M1" has no move word, "Blocked" is the defender's reaction).
# Add yours to <dump_dir>/categories.json: {"<set>/<clip>": "<category>"}.
CATEGORY_OVERRIDES = {}

# move type from the clip name (first match wins); metrics refine it below
CATS = [
    ("hit_reaction", r"hitreaction|blocked_?hit|blockinghit|blockhit|^hit_?(l|r|left|right|front|back)$|hurt|flinch|stagger|parryed|blockbroken|grip victim|knocked ?down|stun"),
    ("block", r"^block|guard"),
    ("clash", r"clash"),
    ("grab", r"^grip$|grab"),
    ("attack_heavy", r"m2|slam|uptilt|downslam|heavy|rskill|rightclick|skill"),
    ("attack", r"^hit[ _]?\d|combat\d|combo|punch|jab|cross|hook|uppercut|kick|slash|default_\d|attack"),
    ("dash", r"dash"),
    ("roll", r"roll"),
    ("wallrun", r"wall ?run"),
    ("ledge_climb", r"ledge|climb|vault"),
    ("slide", r"slide|난간"),
    ("transition", r"end\b|end_|stop|^to|foot_"),
    ("strafe", r"side|left|right|back"),
    ("sprint", r"sprint"),
    ("run", r"run"),
    ("walk", r"walk|move"),
    ("jump", r"jump"),
    ("fall", r"fall"),
    ("land", r"land"),
    ("crouch_prone", r"crouch|pron|hide|hiding"),
    ("swim", r"swim"),
    ("charge", r"charge"),
    ("equip", r"equip"),
    ("revive", r"revive"),
    ("emote", r"emote|clap|happy|silly|door|^\d$"),
    ("idle", r"idle|ldle|stance"),
]


def category(name, src=""):
    s = name.lower()
    for cat, rx in CATS:
        if re.search(rx, s):
            return cat
    s = (src or "").lower()
    for cat, rx in CATS:
        if re.search(rx, s):
            return cat
    return "misc"


def _sets(dump_dir):
    SOURCES.clear(); SOURCES.update(sources(dump_dir))
    try:
        CATEGORY_OVERRIDES.update(json.load(open(os.path.join(dump_dir, "categories.json"))))
    except (OSError, ValueError):
        pass
    for label, (prefix, credit) in SOURCES.items():
        files = sorted(glob.glob(os.path.join(dump_dir, prefix + "[0-9]*.json")),
                       key=lambda f: int(re.findall(r"_(\d+)\.json$", f)[0]))
        for f in files:
            yield label, credit, f


def _tips(fr):
    import critic_tools as ct
    return {p: np.array([ct.tip(P, p) for P in fr]) for p in ("Left Arm", "Right Arm", "Left Leg", "Right Leg")}


def striker(fr):
    """fastest limb tip (torso-relative, so whole-body travel doesn't count) and its timing, 60 fps frames in."""
    tips = _tips(fr)
    tor = np.array([P["Torso"][0] for P in fr])
    best = None
    for p, t in tips.items():
        rel = t - tor
        v = np.linalg.norm(np.diff(rel, axis=0), axis=1) * 60  # studs/s
        if best is None or v.max() > best[1].max():
            best = (p, v, rel)
    p, v, rel = best
    k = int(v.argmax())
    reach = np.linalg.norm(rel - rel[0], axis=1)
    hit = k + int(reach[k:k + 9].argmax())  # contact estimate: max reach within 0.15 s after the speed peak
    n = len(fr) - 1
    return {"limb": p, "peak_tip_speed": round(float(v.max()), 1), "peak_s": round(k / 60, 3),
            "contact_s": round(hit / 60, 3), "contact_frac": round(hit / max(n, 1), 2),
            "before_s": round(hit / 60, 3), "after_s": round((n - hit) / 60, 3),
            "reach": round(float(reach[hit]), 2),
            "accel_into_contact": bool(hit >= 6 and v[max(hit - 3, 0):hit].mean() > v[max(hit - 6, 0):max(hit - 3, 1)].mean())}


def measure(S, name):
    import critic_tools as ct
    sm = kfseq.summary(S, name, fps=30)
    fr = kfseq.frames(S, name, fps=60)
    e = {"summary": sm}
    if len(fr) > 2:
        m, _, _ = ct.metrics(fr)
        e["metrics"] = {k: m[k] for k in ("peak_deg_per_frame", "jerk", "end_speed", "lowest_corner", "planted_slide", "torso_range") if k in m}
        if "roll_yaw_corr" in m:
            e["metrics"]["roll_yaw_corr"] = m["roll_yaw_corr"]
        e["striker"] = striker(fr)
    return e


def build(dump_dir):
    out = []
    for label, credit, f in _sets(dump_dir):
        S = kfseq.load(f)
        for name, A in S.anims.items():
            ks = A["keys"]
            if len(ks) < 2 or max(k["t"] for k in ks) <= 0:
                continue
            e = {"id": f"{label}/{name}", "set": label, "name": name, "src": A.get("src", ""), "credit": credit,
                 "file": os.path.basename(f), "category": CATEGORY_OVERRIDES.get(f"{label}/{name}") or category(name, A.get("src", "")),
                 "markers": sorted({m["name"] for k in ks for m in k.get("markers", [])})}
            try:
                e.update(measure(S, name))
            except Exception as ex:  # a broken clip shouldn't stop the library
                e["error"] = repr(ex)
            out.append(e)
            print(f"{e['id']:50s} {e['category']:14s} {e['summary']['length_s'] if 'summary' in e else '-'}", file=sys.stderr)
    os.makedirs(os.path.dirname(INDEX), exist_ok=True)
    json.dump(out, open(INDEX, "w"), indent=0)
    open(os.path.join(os.path.dirname(INDEX), "CATALOG.md"), "w", encoding="utf-8").write(catalog(out))
    return out


def load():
    if not os.path.isfile(INDEX):
        sys.exit(f"no reference index at {INDEX}: dump your KeyframeSequences with studio/export_keyframes.lua into "
                 f"{paths.STUDIO_DUMP}, then run: python library.py build {paths.STUDIO_DUMP}")
    return json.load(open(INDEX))


def frames(entry, dump_dir, fps=60):
    return kfseq.frames(kfseq.load(os.path.join(dump_dir, entry["file"])), entry["name"], fps)


def sheet(entry, dump_dir, path, n=10):
    """critic-style contact sheet (side / 3-4 / front) of a reference: n evenly spaced frames plus the contact frame."""
    import critic_tools as ct
    fr = frames(entry, dump_dir)
    st = entry.get("striker") or {}
    hit = int(round(st["contact_s"] * 60)) if st and not entry["summary"]["loop"] else None
    ks = sorted(set(np.linspace(0, len(fr) - 1, n).round().astype(int).tolist()) | ({hit} if hit is not None else set()))
    ct.contact_sheet(fr, ks, f"{entry['id']} [{entry['category']}] {entry['summary']['length_s']}s (60 fps frames)", path, hit)
    return path


def _feat(length, m, st):
    tr = m["torso_range"]
    f = {"length_s": length, "twist_span": tr["yaw"][1] - tr["yaw"][0], "pitch_max": tr["pitch"][1],
         "drop": -tr["y"][0] + 3 if tr["y"][0] > 1 else -tr["y"][0],  # torso sink below rest (generator y=3, refs y=0)
         "peak_deg": max(v[0] for v in m["peak_deg_per_frame"].values())}
    if st:
        f.update(contact_s=st["contact_s"], contact_frac=st["contact_frac"], after_s=st["after_s"],
                 tip_speed=st["peak_tip_speed"], reach=st["reach"])
    return f


def compare(fr, category, sets=None):
    """our clip (generator frames, 60 fps) next to every reference of a category: median and range per feature."""
    import critic_tools as ct
    m, _, _ = ct.metrics(fr)
    ours = _feat(round((len(fr) - 1) / 60, 3), m, striker(fr))
    refs = [_feat(e["summary"]["length_s"], e["metrics"], e.get("striker")) for e in load()
            if e["category"] == category and "metrics" in e and not e["summary"]["loop"] and (not sets or e["set"] in sets)]
    rows = [f"{'feature':13s} {'ours':>8s}   refs median [min..max]  (n={len(refs)} {category})"]
    for k, v in ours.items():
        r = np.array([x[k] for x in refs if k in x], float)
        if len(r):
            rows.append(f"{k:13s} {v:8.2f}   {np.median(r):7.2f} [{r.min():.2f}..{r.max():.2f}]")
    return "\n".join(rows)


def line(e):
    s = e.get("summary", {})
    if not s:
        return f"{e['id']}: {e.get('error', 'no data')}"
    t = s["torso"]
    pk = max(s.get("max_deg_per_frame@30", {"-": 0}).values())
    txt = (f"{e['id']} [{e['category']}] {s['length_s']}s{' loop' if s['loop'] else ''} {s['keys']}k | "
           f"pitch {t['pitch']} yaw {t['yaw']} roll {t['roll']} | y {s['torso_pos']['y']} | peak {pk}°/f@30")
    st = e.get("striker")
    if st and not s["loop"]:
        txt += (f" | {st['limb']} peak {st['peak_tip_speed']} st/s @{st['peak_s']}s, contact {st['contact_s']}s"
                f" ({st['contact_frac']:.0%}), reach {st['reach']}")
    return txt


def find(query, top=12):
    L = load()
    q = query.lower().split()
    cats = {c for c, _ in CATS} | {"misc"}
    hits = [e for e in L if (q[0] in cats and e["category"] == q[0]) or all(w in (e["id"] + " " + e["src"] + " " + e["category"]).lower() for w in q)]
    return hits[:top] if top else hits


def catalog(L):
    by = {}
    for e in L:
        by.setdefault(e["category"], []).append(e)
    out = ["# Reference library catalog", "", f"{len(L)} clips from {len({e['set'] for e in L})} sets. Generated by `library.py build`; "
           "numbers: torso pitch/yaw/roll range (deg), torso height range, peak part speed (deg per 30 fps frame); "
           "one-shots add the fastest limb tip (torso-relative), when it peaks and when it reaches furthest (contact).", ""]
    for cat in sorted(by):
        out += [f"## {cat} ({len(by[cat])})", ""] + [f"- {line(e)}" for e in sorted(by[cat], key=lambda e: e["id"])] + [""]
    out += ["## Sources", ""] + [f"- `{k}`: {c}" for k, (_, c) in SOURCES.items()]
    return "\n".join(out) + "\n"


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "find"
    if cmd == "build":
        L = build(sys.argv[2])
        print(f"{len(L)} clips -> {INDEX}")
    elif cmd == "sheet":  # python library.py sheet <set>/<name> <dump_dir> <out.png>
        print(sheet(next(e for e in load() if e["id"] == sys.argv[2]), sys.argv[3], sys.argv[4]))
    elif cmd == "compare":  # python library.py compare <gen module> <clip> <category> [set,set]
        import critic_tools as ct
        fr = ct.frames_of(ct.load(sys.argv[2]), sys.argv[3])
        print(compare(fr, sys.argv[4], sys.argv[5].split(",") if len(sys.argv) > 5 else None))
    elif cmd == "show":
        e = next(e for e in load() if e["id"] == sys.argv[2])
        print(json.dumps(e, indent=1, ensure_ascii=False))
    else:
        for e in find(" ".join(sys.argv[2:]), top=0):
            print(line(e))
