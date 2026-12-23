import gzip, json, os, re, glob

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")

PLACEBO_RE = re.compile(r"\b(placebo|placebos|vehicle|sham|dummy|matching tablet|matching capsule)\b", re.I)
TOTAL_RE = re.compile(r"^\s*(total|overall|all (participants|subjects|patients|randomi[sz]ed))\b", re.I)

US = [("anaemi", "anemi"), ("haem", "hem"), ("oedem", "edem"), ("oesoph", "esoph"), ("diarrhoea", "diarrhea"),
      ("faec", "fec"), ("leukaem", "leukem"), ("tumour", "tumor"), ("oestr", "estr"), ("paediatr", "pediatr"),
      ("ischaem", "ischem"), ("haemorrh", "hemorrh"), ("orthopaed", "orthoped"), ("dyspnoea", "dyspnea"),
      ("apnoea", "apnea"), ("coeli", "celi"), ("caes", "ces"), ("aemia", "emia"), ("gynaec", "gynec"),
      ("foetal", "fetal"), ("glycaem", "glycem"), ("kalaem", "kalem"), ("natraem", "natrem"), ("calcaem", "calcem"),
      ("lipidaem", "lipidem"), ("uricaem", "uricem"), ("ae", "e")]


def norm_term(t):
    t = (t or "").lower().strip()
    t = re.sub(r"[\(\)\[\],;:]", " ", t)
    for a, b in US[:-1]:
        t = t.replace(a, b)
    t = re.sub(r"\b(nos|nec)\b", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def iter_studies(raw_dir=None):
    raw_dir = raw_dir or os.path.join(DATA, "raw")
    for p in sorted(glob.glob(os.path.join(raw_dir, "*.json.gz"))):
        with gzip.open(p, "rt") as f:
            for s in json.load(f):
                yield s


def load_json(name, default=None):
    p = os.path.join(DATA, name)
    if not os.path.exists(p):
        return default
    op = gzip.open if p.endswith(".gz") else open
    with op(p, "rt") as f:
        return json.load(f)


def save_json(name, obj):
    p = os.path.join(DATA, name)
    op = gzip.open if p.endswith(".gz") else open
    with op(p, "wt") as f:
        json.dump(obj, f)
