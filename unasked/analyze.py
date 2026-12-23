"""Build drug x event signal tables from placebo-controlled comparisons."""
import re
import numpy as np
import pandas as pd
from .common import load_json
from .events import Mesh
from .stats import bh, norm_sf

MIN_EVENTS = 10
ADMIN = re.compile(r"\b(site|infusion|injection|instillation|application|vaccination|catheter|device|procedural|implant)\b")
WORD = re.compile(r"[a-z]{5,}")
GENERIC_WORDS = {"disease", "disorder", "disorders", "syndrome", "infection", "infections", "chronic", "acute",
                 "patients", "subjects", "healthy", "volunteers", "severe", "moderate", "primary", "secondary",
                 "advanced", "metastatic", "failure", "related", "associated", "induced", "treatment", "therapy"}


def content_words(s):
    return {w for w in WORD.findall((s or "").lower()) if w not in GENERIC_WORDS}


def build_rows(comps, cond, mesh):
    recs = []
    for i, c in enumerate(comps):
        cm = cond.get(c["nct"], [])
        cself = {x for x in cm if not x.startswith("A:")}
        canc = {x[2:] for x in cm if x.startswith("A:")}
        cpref = set().union(*[mesh.depth3_prefixes(u) for u in cself]) if cself else set()
        per = {}
        cwords = set().union(*[content_words(x) for x in c["conditions"]]) if c["conditions"] else set()
        socs = c.get("soc", {})
        for term, v in c["events"].items():
            if ADMIN.search(term) or (socs.get(term) or "").startswith("Injury"):
                continue
            ui = mesh.map(term)
            concept = ui or "T:" + term
            a = max(v[0], v[4]); n1 = max(v[1], v[5]) or c["n1"]
            cc = max(v[2], v[6]); n0 = max(v[3], v[7]) or c["n0"]
            sev = v[0] + v[2] > 0
            tw = bool(content_words(term) & cwords)
            old = per.get(concept)
            if old:
                old[0] = max(old[0], a); old[2] = max(old[2], cc); old[4] |= sev; old[6] |= tw
            else:
                per[concept] = [a, n1, cc, n0, sev, ui, tw]
        for concept, (a, n1, cc, n0, sev, ui, tw) in per.items():
            if tw:
                on = True
            elif ui:
                anc = mesh.ancestors(ui)
                on = ui in cself or ui in canc or bool(cself & anc) or bool(mesh.depth3_prefixes(ui) & cpref)
            else:
                t = concept[2:]
                on = any(t in x.lower() or x.lower() in t for x in c["conditions"])
            keys = [("IN:" + c["agent"], c["agent_name"])] + [("ATC:" + k, n) for k, n in c.get("atc4", [])]
            for k, kn in keys:
                recs.append((i, c["nct"], c["posted"] or "", k, kn, c["agent"], concept, a, n1, cc, n0, on, sev))
    df = pd.DataFrame(recs, columns=["comp", "nct", "posted", "key", "key_name", "agent", "concept", "a", "n1", "c", "n0",
                                     "on_ind", "serious"])
    df["a"] = np.minimum(df.a, df.n1); df["c"] = np.minimum(df.c, df.n0)
    return df


def pool(df):
    """Vectorised Mantel-Haenszel over (key, concept)."""
    d = df[(df.a + df.c) > 0].copy()
    N = d.n1 + d.n0
    m1 = d.a + d.c
    d["R"] = d.a * d.n0 / N
    d["S"] = d.c * d.n1 / N
    d["P"] = (d.n1 * d.n0 * m1 - d.a * d.c * N) / N ** 2
    d["OE"] = d.a - d.n1 * m1 / N
    d["V"] = d.n1 * d.n0 * m1 * (N - m1) / (N ** 2 * (N - 1).clip(lower=1))
    g = d.groupby(["key", "concept"]).agg(key_name=("key_name", "first"), k=("nct", "nunique"), a=("a", "sum"),
                                          c=("c", "sum"), n1=("n1", "sum"), n0=("n0", "sum"), R=("R", "sum"),
                                          S=("S", "sum"), P=("P", "sum"), OE=("OE", "sum"), V=("V", "sum"),
                                          trials=("nct", lambda s: ",".join(sorted(set(s))[:50])),
                                          agents=("agent", lambda s: ",".join(sorted(set(s)))))
    g = g.reset_index()
    g["z"] = np.where(g.V > 0, g.OE / np.sqrt(g.V.where(g.V > 0, 1)), 0.0)
    g["p"] = [2 * norm_sf(abs(z)) for z in g.z]
    Rr, Ss = g.R.where(g.R > 0, np.nan), g.S.where(g.S > 0, np.nan)
    g["rr"] = np.where((g.R > 0) & (g.S > 0), Rr / Ss, (g.R + 0.5) / (g.S + 0.5))
    se = np.sqrt(g.P.clip(lower=1e-12) / (Rr * Ss))
    g["lo"] = g.rr * np.exp(-1.96 * se); g["hi"] = g.rr * np.exp(1.96 * se)
    return g.drop(columns=["R", "S", "P", "OE", "V"])


def signals(df, mesh, min_events=MIN_EVENTS):
    off = df[~df.on_ind]
    g = pool(off)
    g = g[(g.a + g.c) >= min_events].copy()
    g["q"] = bh(g.p.values)
    g["concept_name"] = [mesh.name(c) if not c.startswith("T:") else c[2:] for c in g.concept]
    g["direction"] = np.where(g.z < 0, "protective", "harmful")
    return g.sort_values("p")


def load(cfile="comparisons.json.gz"):
    comps = load_json(cfile)
    cond = load_json("cond/cond_mesh.json.gz", {})
    mesh = Mesh()
    return comps, cond, mesh


def key_context(df, comps, cond, mesh):
    """Everything each agent/class has ever been trialed FOR (in df): condition MeSH, depth-3 branches, words."""
    ctx = {}
    pairs = df[["key", "comp"]].drop_duplicates()
    for key, comp in zip(pairs.key, pairs.comp):
        c = comps[comp]
        e = ctx.setdefault(key, [set(), set(), set()])
        cm = cond.get(c["nct"], [])
        for x in cm:
            if not x.startswith("A:"):
                e[0].add(x); e[1] |= mesh.depth3_prefixes(x)
        for x in c["conditions"]:
            e[2] |= content_words(x)
    return ctx


def mark_novel(sig, ctx, mesh):
    """A signal is 'unasked' only if the event is outside every indication the agent/class was ever trialed for."""
    out = []
    for key, concept in zip(sig.key, sig.concept):
        uis, pref, words = ctx.get(key, (set(), set(), set()))
        if concept.startswith("T:"):
            out.append(not (content_words(concept[2:]) & words))
        else:
            anc = mesh.ancestors(concept) | {concept}
            out.append(not (anc & uis) and not (mesh.depth3_prefixes(concept) & pref)
                       and not (content_words(mesh.name(concept)) & words))
    sig = sig.copy()
    sig["novel"] = out
    return sig
