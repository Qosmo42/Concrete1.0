"""Lit les captures de la section Magasins de Revolut : repère chaque badge « N / €1 »
par sa couleur (gris ou violet), lit le taux dans le badge et le nom du marchand sur la même ligne."""
import sys, re, json, cv2, numpy as np, pytesseract

def badge_mask(img):
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    gray = cv2.inRange(hsv, (0, 0, 150), (180, 30, 225))          # pastille grise claire
    purple = cv2.inRange(hsv, (125, 80, 120), (160, 255, 255))     # pastille violette
    return gray, purple

def find_badges(img):
    h, w = img.shape[:2]
    out = []
    for kind, m in zip(("gris", "violet"), badge_mask(img)):
        m[:, : int(w * 0.70)] = 0                                    # badges à droite uniquement
        m[: int(h * 0.17)] = 0; m[int(h * 0.90):] = 0               # ni en-tête ni barre du bas
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
        n, _, stats, _ = cv2.connectedComponentsWithStats(m)
        for i in range(1, n):
            x, y, bw, bh, area = stats[i]
            if 120 < bw < 260 and 40 < bh < 90 and area > 0.6 * bw * bh:
                out.append((y, x, bw, bh, kind))
    return sorted(out)

def ocr(img, cfg):
    return pytesseract.image_to_string(img, config=cfg).strip()

def read_rate(crop, kind):
    g = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
    # texte sombre sur gris, ou blanc sur violet → toujours texte noir sur fond blanc
    t = cv2.threshold(g, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1]
    if kind == "violet": t = 255 - t
    # on enlève l'icône RevPoints : on coupe juste après la dernière colonne de l'icône (zone à gauche du 1er espace)
    cols = (t < 128).sum(axis=0)
    start = int(t.shape[1] * 0.12)
    # sauter l'icône : avancer jusqu'à une colonne vide qui suit des colonnes pleines
    i = start
    while i < t.shape[1] and cols[i] == 0: i += 1          # début de l'icône
    while i < t.shape[1] and cols[i] > 0: i += 1           # fin de l'icône
    t = t[:, i + 2:]
    t = cv2.copyMakeBorder(t, 20, 20, 20, 20, cv2.BORDER_CONSTANT, value=255)
    s = ocr(t, "--psm 7 -c tessedit_char_whitelist=0123456789/€")
    m = re.match(r"\s*(\d{1,2})\s*/", s) or re.match(r"\s*(\d{1,2})", s)
    return int(m.group(1)) if m else None

def read_name(img, y, bh):
    h, w = img.shape[:2]
    cy = y + bh // 2
    band = img[max(0, cy - 90): cy + 90, int(w * 0.19): int(w * 0.76)]
    g = cv2.cvtColor(band, cv2.COLOR_BGR2GRAY)
    t = 255 - cv2.threshold(g, 110, 255, cv2.THRESH_BINARY)[1]
    lines = [l.strip() for l in ocr(t, "--psm 6").splitlines() if l.strip()]
    types = [k for k in ("Card Booster", "Revolut Pay", "Gift Cards") if any(k.lower() in l.lower() for l in lines)]
    names = [l for l in lines if not re.search(r"booster|revolut pay|gift|cards?$", l, re.I)]
    name = max(names, key=len) if names else (lines[0] if lines else "?")
    return re.sub(r"[^\w&'.+\- éèàçÉ]", "", name).strip(), types

if __name__ == "__main__":
  items = []
  for p in sys.argv[1:]:
      img = cv2.imread(p)
      for y, x, bw, bh, kind in find_badges(img):
          rate = read_rate(img[y:y + bh, x:x + bw], kind)
          name, types = read_name(img, y, bh)
          items.append({"merchant": name, "rate": rate, "types": types, "boost": kind == "violet", "file": p.split("/")[-1]})
  json.dump(items, open("ocr_result.json", "w"), ensure_ascii=False, indent=1)
  print(len(items), "lignes avec taux")
