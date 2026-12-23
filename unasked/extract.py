"""Turn raw CT.gov records into placebo-controlled drug-vs-control adverse-event comparisons."""
import re, sys
from collections import defaultdict
from .common import iter_studies, load_json, save_json, PLACEBO_RE, TOTAL_RE, norm_term
from .drugs import DRUG_TYPES, clean_name, resolve_local, resolve_atc, tokens


def study_interventions(s):
    ai = s["protocolSection"].get("armsInterventionsModule", {})
    return ai.get("interventions", []), ai.get("armGroups", [])


def collect_names(studies):
    names = set()
    for s in studies:
        for iv in study_interventions(s)[0]:
            if iv.get("type") in DRUG_TYPES:
                for n in [iv.get("name", "")] + iv.get("otherNames", []):
                    if n and len(n) < 120:
                        names.add(n)
    return names


GENERIC = re.compile(r"\b(standard|usual|care|treatment|therapy|control|background|rescue|best supportive|no drug|soc)\b", re.I)


def canon(iv, rx):
    """Agent identity: RxNorm ingredient, ingredient combination, or investigational name."""
    multi = None
    for n in [iv.get("name", "")] + iv.get("otherNames", []):
        r = rx.get(n)
        if r and len(r["in"]) == 1:
            return r["in"][0]
        if r and multi is None:
            multi = r["in"]
    if multi:
        return ("+".join(c for c, _ in multi), " + ".join(n for _, n in multi))
    name = re.sub(r"\b\d+(\.\d+)?\b", " ", clean_name(iv.get("name", "")))
    name = re.sub(r"\s+", " ", name).strip()
    if len(name) < 3 or GENERIC.search(name):
        return None
    return ("X:" + name, iv.get("name", "").strip())


PERIOD_RE = re.compile(r"\b(lead[\s\-]?in|run[\s\-]?in|open[\s\-]?label|extension|washout|screening|follow[\s\-]?up period|pre[\s\-]?randomi[sz]ation)\b", re.I)
PL_FOR = re.compile(r"(placebo|vehicle|sham)[\s\-]*(matching|to match|for|of|matched to|equivalent to|identical to)\s+[a-z0-9\-]+|[a-z0-9\-]+[\s\-]+(matching[\s\-]+)?placebo")


def lab(s):
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


def comparisons(s, rx):
    ps = s["protocolSection"]
    ae = s.get("resultsSection", {}).get("adverseEventsModule")
    if not ae or not ae.get("eventGroups"):
        return []
    ivs, arms = study_interventions(s)
    agents = []  # (agent_id, agent_name, match tokens, arm labels, is_placebo)
    for iv in ivs:
        is_pl = bool(PLACEBO_RE.search(iv.get("name", "")))
        c = canon(iv, rx) if iv.get("type") in DRUG_TYPES and not is_pl else None
        toks = set()
        for n in [iv.get("name", "")] + iv.get("otherNames", []):
            toks |= {clean_name(n)} if len(clean_name(n)) > 2 else set()
        if c:
            toks.add(c[1].lower())
        agents.append({"id": c[0] if c else None, "name": c[1] if c else iv.get("name"), "toks": toks,
                       "arms": {lab(a) for a in iv.get("armGroupLabels", [])}, "placebo": is_pl,
                       "drug": iv.get("type") in DRUG_TYPES or iv.get("type") == "BIOLOGICAL"})
    groups = []
    for g in ae["eventGroups"]:
        title, desc = g.get("title", ""), g.get("description", "") or ""
        if TOTAL_RE.search(title) or PERIOD_RE.search(title):
            continue
        L = lab(title)
        present = [a for a in agents if L and L in a["arms"]]
        if not present:
            t = " " + clean_name(PL_FOR.sub(" placebo ", title.lower())) + " "
            present = [a for a in agents if any(len(k) > 2 and re.search(r"(?<![a-z0-9])" + re.escape(k) + r"(?![a-z0-9])", t) for k in a["toks"])]
        t2 = " " + clean_name(PL_FOR.sub(" placebo ", title.lower())) + " "
        named = [a for a in agents if not a["placebo"] and any(len(k) > 2 and re.search(r"(?<![a-z0-9])" + re.escape(k) + r"(?![a-z0-9])", t2) for k in a["toks"])]
        present = present + [a for a in named if a not in present]
        pl = bool(PLACEBO_RE.search(title)) or any(a["placebo"] for a in present)
        ids = {a["id"] if a["id"] else "?" + a["name"].lower() for a in present if not a["placebo"]}
        groups.append({"id": g["id"], "title": title, "ids": ids, "placebo": pl,
                       "sAtRisk": g.get("seriousNumAtRisk"), "oAtRisk": g.get("otherNumAtRisk")})
    if len(groups) < 2:
        return []
    background = set.intersection(*[g["ids"] for g in groups])
    ctrl = [g for g in groups if g["placebo"] and not (g["ids"] - background)]
    if not ctrl:
        return []
    by_agent = defaultdict(list)
    names = {a["id"]: a["name"] for a in agents if a["id"]}
    for g in groups:
        act = g["ids"] - background
        if len(act) == 1:
            (d,) = act
            if not d.startswith("?"):
                by_agent[d].append(g)
    if not by_agent:
        return []
    out = []
    for d, dg in by_agent.items():
        ev = defaultdict(lambda: [0, 0, 0, 0, 0, 0, 0, 0])  # serious a n1 c n0, other a n1 c n0
        soc = {}
        for table, off in (("seriousEvents", 0), ("otherEvents", 4)):
            for e in ae.get(table, []) or []:
                st = {x["groupId"]: x for x in e.get("stats", [])}
                key = norm_term(e.get("term"))
                if not key:
                    continue
                row = ev[key]
                soc[key] = e.get("organSystem")
                ok = True
                for side, gs in ((0, dg), (2, ctrl)):
                    aff = rk = 0
                    for g in gs:
                        x = st.get(g["id"])
                        fallback = g["sAtRisk"] if off == 0 else g["oAtRisk"]
                        if x is None:
                            rk += fallback or 0
                            continue
                        if x.get("numAffected") is None:
                            ok = False
                        aff += x.get("numAffected") or 0
                        rk += x.get("numAtRisk") or fallback or 0
                    row[off + side], row[off + side + 1] = row[off + side] + aff, max(row[off + side + 1], rk)
                if not ok:
                    del ev[key]
        n1 = sum(g["sAtRisk"] or 0 for g in dg); n0 = sum(g["sAtRisk"] or 0 for g in ctrl)
        if n1 < 5 or n0 < 5:
            continue
        out.append({"nct": ps["identificationModule"]["nctId"], "agent": d, "agent_name": names.get(d, d),
                    "drug_groups": [g["title"] for g in dg], "ctrl_groups": [g["title"] for g in ctrl],
                    "n1": n1, "n0": n0, "posted": ps.get("statusModule", {}).get("resultsFirstPostDateStruct", {}).get("date"),
                    "sponsor_class": ps.get("sponsorCollaboratorsModule", {}).get("leadSponsor", {}).get("class"),
                    "conditions": ps.get("conditionsModule", {}).get("conditions", []),
                    "title": ps["identificationModule"].get("briefTitle"),
                    "events": {k: v for k, v in ev.items() if v[0] + v[2] + v[4] + v[6] > 0},
                    "soc": {k: soc.get(k) for k, v in ev.items() if v[0] + v[2] + v[4] + v[6] > 0}})
    return out


def main(raw_dir=None, out="comparisons.json.gz"):
    studies = list(iter_studies(raw_dir))
    print("studies", len(studies), flush=True)
    rx = resolve_local(collect_names(studies))
    comps = []
    for s in studies:
        comps.extend(comparisons(s, rx))
    atc = resolve_atc({c["agent"] for c in comps if c["agent"].isdigit()})
    for c in comps:
        c["atc4"] = atc.get(c["agent"], [])
    save_json(out, comps)
    print("comparisons", len(comps), "trials", len({c['nct'] for c in comps}), "agents", len({c['agent'] for c in comps}))


if __name__ == "__main__":
    main(*sys.argv[1:])
