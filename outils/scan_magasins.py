"""
scan_magasins.py — transforme un enregistrement d'écran (ou des captures) de la section
RevPoints > Magasins de l'appli Revolut en fichier offres.json pour MilesMax.

Usage :
  python3 scan_magasins.py ENREGISTREMENT.mov [--formule ultra] [--sortie offres.json]
  python3 scan_magasins.py capture1.png capture2.png ...

Étapes : images (2 par seconde pour une vidéo) → repérage des badges « N / €1 » par couleur
→ lecture du taux et du nom → fusion des doublons par vote majoritaire → adresses des sites
(table connue + marchands nouveaux signalés) → offres.json.
"""
import sys, os, re, json, glob, subprocess, tempfile, argparse, unicodedata
from collections import Counter, defaultdict
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cv2
from lecture_captures import find_badges, read_rate, read_name

BASE = {"standard": 0.1, "plus": 0.1, "premium": 0.25, "metal": 0.5, "ultra": 1.0}

def key(s):
    return re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower())

def frames(paths, tmp):
    out = []
    for p in paths:
        if p.lower().endswith((".mov", ".mp4", ".m4v")):
            subprocess.run(["ffmpeg", "-loglevel", "error", "-i", p, "-vf", "fps=2", f"{tmp}/f_%05d.png"], check=True)
            out += sorted(glob.glob(f"{tmp}/f_*.png"))
        else:
            out.append(p)
    return out

def scan(images):
    seen = defaultdict(lambda: {"rates": Counter(), "types": Counter(), "names": Counter(), "boost": 0})
    for p in images:
        img = cv2.imread(p)
        if img is None: continue
        h = img.shape[0]
        for y, x, bw, bh, kind in find_badges(img):
            if y + bh > h * 0.915: continue               # ligne coupée par la barre du bas : on attend l'image suivante
            rate = read_rate(img[y:y + bh, x:x + bw], kind)
            if rate is not None and rate > 20: rate = int(str(rate)[0])   # « 71 » lu pour « 7 / €1 »
            name, types = read_name(img, y, bh)
            if len(key(name)) < 2: continue
            e = seen[key(name)]
            e["names"][name] += 1
            if rate: e["rates"][rate] += 1
            for t in types: e["types"][t] += 1
            e["boost"] += kind == "violet"
    result = []
    for k, e in seen.items():
        if not e["rates"]: continue
        rate, votes = e["rates"].most_common(1)[0]
        result.append({"merchant": e["names"].most_common(1)[0][0], "rate": rate, "votes": votes,
                       "revolutPay": e["types"]["Revolut Pay"] > 0, "cardBooster": e["types"]["Card Booster"] > 0})
    return result

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("inputs", nargs="+")
    ap.add_argument("--formule", default="ultra", choices=BASE)
    ap.add_argument("--domaines", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "domaines.json"))
    ap.add_argument("--sortie", default="offres.json")
    ap.add_argument("--date", default=None)
    a = ap.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        found = scan(frames(a.inputs, tmp))
    domains = json.load(open(a.domaines)) if os.path.exists(a.domaines) else {}
    dk = {key(n): d for n, d in domains.items()}
    offers, unknown = [], []
    for f in sorted(found, key=lambda f: f["merchant"].lower()):
        k = key(f["merchant"])
        d = dk.get(k) or next((v for kk, v in dk.items() if len(kk) > 3 and (kk in k or k in kk)), None)
        if not d: unknown.append(f["merchant"]); continue
        mult = round(f["rate"] / BASE[a.formule], 2)       # taux vu ÷ taux de base de la formule = multiplicateur
        via = "app" if f["cardBooster"] else "revolut_pay" if f["revolutPay"] else "app"
        o = {"id": "rev-shops-" + re.sub(r"[^a-z0-9]+", "-", f["merchant"].lower()).strip("-"),
             "merchant": f["merchant"], "domains": d, "issuer": "revolut", "multiplier": mult, "via": via}
        if a.date: o["observedAt"] = a.date
        offers.append(o)
    json.dump({"version": 2, "updated": a.date, "offers": offers}, open(a.sortie, "w"), ensure_ascii=False, indent=1)
    print(f"{len(offers)} offres écrites dans {a.sortie}")
    if unknown:
        print(f"{len(unknown)} marchands sans adresse de site connue (à ajouter dans domaines.json) :")
        for u in unknown: print("  -", u)

if __name__ == "__main__":
    main()
