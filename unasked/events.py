"""Map MedDRA-style adverse event terms onto MeSH descriptors (uniform, no hand-curated synonyms)."""
import re
from .common import load_json, norm_term

STRIP = re.compile(r"\b(aggravated|worsening|exacerbation of|exacerbated|acute|chronic|recurrent|nos)\b")


class Mesh:
    def __init__(self):
        desc = load_json("mesh_desc.json")
        self.desc = desc
        self.by_term = {}
        self.tree2ui = {}
        for ui, d in desc.items():
            for t in d["terms"] + [d["name"]]:
                self.by_term.setdefault(norm_term(t), ui)
            for tr in d["trees"]:
                self.tree2ui[tr] = ui
        self.cache = {}

    def map(self, term):
        n = norm_term(term)
        if n in self.cache:
            return self.cache[n]
        ui = self.by_term.get(n)
        if not ui:
            m = re.sub(r"\s+", " ", STRIP.sub(" ", n)).strip()
            ui = self.by_term.get(m)
            if not ui and m.endswith("s"):
                ui = self.by_term.get(m[:-1])
            if not ui:
                ui = self.by_term.get(m + "s")
        self.cache[n] = ui
        return ui

    def ancestors(self, ui):
        out = set()
        for tr in self.desc.get(ui, {}).get("trees", []):
            parts = tr.split(".")
            for k in range(1, len(parts)):
                a = self.tree2ui.get(".".join(parts[:k]))
                if a:
                    out.add(a)
        return out

    def depth3_prefixes(self, ui):
        return {".".join(tr.split(".")[:3]) for tr in self.desc.get(ui, {}).get("trees", []) if tr.count(".") >= 2}

    def name(self, ui):
        return self.desc.get(ui, {}).get("name", ui)
