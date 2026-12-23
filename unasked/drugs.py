"""Map free-text intervention names to RxNorm ingredients and ATC level-4 classes (RxNav, cached)."""
import json, re, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from .common import load_json, save_json, PLACEBO_RE

DRUG_TYPES = {"DRUG", "BIOLOGICAL", "COMBINATION_PRODUCT"}
STOP = {"mg", "mcg", "ug", "ml", "g", "kg", "iu", "tablet", "tablets", "capsule", "capsules", "oral", "injection",
        "solution", "dose", "doses", "low", "high", "daily", "once", "twice", "bid", "qd", "tid", "sc", "iv", "im",
        "extended", "release", "er", "xr", "sr", "film", "coated", "subcutaneous", "intravenous", "and", "with",
        "plus", "of", "the", "for", "inhaler", "cream", "gel", "ointment", "patch", "spray", "drops", "weekly",
        "hydrochloride", "hcl", "sodium", "potassium", "mesylate", "maleate", "sulfate", "acetate", "fumarate"}


def clean_name(s):
    s = s.lower()
    s = re.sub(r"[®™©]", "", s)
    s = re.sub(r"\d+(\.\d+)?\s*(mg|mcg|µg|ug|ml|g|%|iu|units?)\b", " ", s)
    s = re.sub(r"[^a-z0-9\- ]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def tokens(s):
    return {t for t in re.split(r"[\s\-/]+", clean_name(s)) if len(t) > 2 and t not in STOP}


def _get(url):
    for i in range(5):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "unasked-research/0.1"})
            return json.load(urllib.request.urlopen(req, timeout=60))
        except Exception:
            time.sleep(1 + 2 * i)
    return {}


def lookup(name):
    """Return {'in': [(rxcui, name)], 'cand': str} for a free-text name."""
    q = clean_name(name)
    if not q or PLACEBO_RE.search(q):
        return None
    d = _get("https://rxnav.nlm.nih.gov/REST/approximateTerm.json?maxEntries=3&option=1&term=" + urllib.parse.quote(q))
    cands = (d.get("approximateGroup") or {}).get("candidate") or []
    toks = tokens(q)
    for c in cands:
        rxcui = c.get("rxcui")
        if not rxcui:
            continue
        r = _get(f"https://rxnav.nlm.nih.gov/REST/rxcui/{rxcui}/related.json?tty=IN+PIN+MIN")
        ins, pins = [], []
        for g in (r.get("relatedGroup") or {}).get("conceptGroup") or []:
            for p in g.get("conceptProperties") or []:
                (ins if g.get("tty") == "IN" else pins).append((p["rxcui"], p["name"]))
        if not ins:
            p = _get(f"https://rxnav.nlm.nih.gov/REST/rxcui/{rxcui}/properties.json").get("properties") or {}
            if p.get("tty") == "IN":
                ins = [(p["rxcui"], p["name"])]
        if not ins:
            continue
        # guard against fuzzy junk: every ingredient must share a token with the query
        if all(tokens(n) & toks or any(t in q for t in tokens(n)) for _, n in ins):
            return {"in": sorted(set(ins)), "cand": c.get("name")}
    return None


def atc4(rxcui):
    d = _get(f"https://rxnav.nlm.nih.gov/REST/rxclass/class/byRxcui.json?relaSource=ATC&rxcui={rxcui}")
    out = set()
    for x in (d.get("rxclassDrugInfoList") or {}).get("rxclassDrugInfo") or []:
        if x["minConcept"]["rxcui"] == rxcui and x["rxclassMinConceptItem"]["classType"] == "ATC1-4":
            out.add((x["rxclassMinConceptItem"]["classId"], x["rxclassMinConceptItem"]["className"]))
    return sorted(out)


def resolve_all(names, cache_name="rxnorm_cache.json", workers=12):
    cache = load_json(cache_name, {})
    todo = sorted({n for n in names if n not in cache})
    print(f"rxnorm: {len(todo)} new names ({len(cache)} cached)", flush=True)
    with ThreadPoolExecutor(workers) as ex:
        for i, (n, r) in enumerate(zip(todo, ex.map(lookup, todo))):
            cache[n] = r
            if i % 2000 == 1999:
                print("  ", i + 1, flush=True); save_json(cache_name, cache)
    save_json(cache_name, cache)
    return cache


def resolve_atc(rxcuis, cache_name="atc_cache.json", workers=12):
    cache = load_json(cache_name, {})
    todo = sorted({r for r in rxcuis if r not in cache})
    print(f"atc: {len(todo)} new ingredients", flush=True)
    with ThreadPoolExecutor(workers) as ex:
        for r, res in zip(todo, ex.map(atc4, todo)):
            cache[r] = res
    save_json(cache_name, cache)
    return cache


class LocalRxNorm:
    """Ingredient matcher over the free RxNorm prescribable release (data/rxnorm/rrf)."""

    def __init__(self, rrf=None):
        import os
        from .common import DATA
        rrf = rrf or os.path.join(DATA, "rxnorm", "rrf")
        tty, names = {}, {}
        for line in open(os.path.join(rrf, "RXNCONSO.RRF"), encoding="utf-8"):
            f = line.split("|")
            cui, sab, t, s = f[0], f[11], f[12], f[14]
            if sab != "RXNORM":
                continue
            if t in ("IN", "PIN", "BN", "MIN"):
                tty[cui] = t
                names.setdefault(cui, s)
        to_in = {c: {c} for c, t in tty.items() if t == "IN"}
        for line in open(os.path.join(rrf, "RXNREL.RRF"), encoding="utf-8"):
            f = line.split("|")
            a, rela, b = f[0], f[7], f[4]
            if rela in ("has_form", "form_of", "has_tradename", "tradename_of"):
                if tty.get(a) == "IN" and tty.get(b) in ("PIN", "BN"):
                    to_in.setdefault(b, set()).add(a)
                elif tty.get(b) == "IN" and tty.get(a) in ("PIN", "BN"):
                    to_in.setdefault(a, set()).add(b)
        self.names = names
        self.dict = {}
        for c, ins in to_in.items():
            if tty.get(c) == "MIN":
                continue
            key = clean_name(names[c])
            if len(key) >= 4 and key not in STOP:
                self.dict.setdefault(key, set()).update(ins)
        self.maxlen = max(len(k.split()) for k in self.dict)

    def lookup(self, name):
        q = clean_name(name)
        if not q or PLACEBO_RE.search(q):
            return None
        toks = re.split(r"[\s\-/]+", q)
        hits = []
        for n in range(min(self.maxlen, len(toks)), 0, -1):
            for i in range(len(toks) - n + 1):
                k = " ".join(toks[i:i + n])
                if k in self.dict:
                    hits.append((i, i + n, k))
        chosen, used = [], set()
        for i, j, k in sorted(hits, key=lambda h: h[0] - h[1]):
            if not used & set(range(i, j)):
                chosen.append(k); used |= set(range(i, j))
        ins = set()
        for k in chosen:
            ins |= self.dict[k]
        if not ins:
            return None
        return {"in": sorted((c, self.names[c]) for c in ins), "cand": ",".join(chosen)}


def resolve_local(names):
    rx = LocalRxNorm()
    out = {n: rx.lookup(n) for n in names}
    print(f"rxnorm-local: {sum(1 for v in out.values() if v)}/{len(out)} names matched", flush=True)
    return out
