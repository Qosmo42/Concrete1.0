#!/usr/bin/env python3
"""
verify_literature.py - V5.0 Reference Verification & Targeted Literature Search
Uses CrossRef, DataCite, and OpenAlex APIs to verify every existing V4 bibliography
entry and discover verified recent publications (2022-2026) in Measurement, IEEE TIM,
MSSP, RESS, IEEE TII, KBS, Sensors, Pattern Recognition, and EAAI.
"""
from __future__ import annotations

import json
import re
import time
from pathlib import Path
from typing import Any

import pandas as pd
import requests

V5_ROOT = Path(__file__).resolve().parents[2]
V4_BIB = V5_ROOT.parent / "01_MANUSCRIPT" / "references.bib"
OUT_VER = V5_ROOT / "06_REFERENCES" / "VERIFICATION"
OUT_LIT = V5_ROOT / "06_REFERENCES" / "LITERATURE_REVIEW"

HEADERS = {"User-Agent": "V5ScientificAudit/1.0 (mailto:research-verification@example.org)"}


def parse_bib_entries(bib_text: str) -> list[dict[str, str]]:
    entries = []
    chunks = re.split(r"(?=@\w+\s*\{)", bib_text)
    for ch in chunks:
        ch = ch.strip()
        if not ch.startswith("@"):
            continue
        m = re.match(r"@(\w+)\s*\{\s*([^,\s]+)\s*,", ch)
        if not m:
            continue
        etype, key = m.group(1), m.group(2)
        fields = {"type": etype, "key": key}
        for fm in re.finditer(r"(\w+)\s*=\s*(\{(?:[^{}]|\{[^{}]*\})*\}|\"[^\"]*\"|\d+)", ch, re.DOTALL):
            fk = fm.group(1).lower()
            fv = fm.group(2).strip()
            if fv.startswith("{") and fv.endswith("}"):
                fv = fv[1:-1]
            elif fv.startswith('"') and fv.endswith('"'):
                fv = fv[1:-1]
            fields[fk] = re.sub(r"\s+", " ", fv).strip()
        entries.append(fields)
    return entries


def query_crossref_doi(doi: str) -> dict[str, Any] | None:
    try:
        r = requests.get(f"https://api.crossref.org/works/{doi}", headers=HEADERS, timeout=20)
        if r.status_code == 200:
            return r.json().get("message", {})
    except Exception:
        pass
    return None


def query_datacite_doi(doi: str) -> dict[str, Any] | None:
    try:
        r = requests.get(f"https://api.datacite.org/dois/{doi}", headers=HEADERS, timeout=20)
        if r.status_code == 200:
            return r.json().get("data", {}).get("attributes", {})
    except Exception:
        pass
    return None


def query_openalex_doi(doi: str) -> dict[str, Any] | None:
    try:
        r = requests.get(f"https://api.openalex.org/works/https://doi.org/{doi}", headers=HEADERS, timeout=20)
        if r.status_code == 200:
            return r.json()
    except Exception:
        pass
    return None


def reconstruct_abstract(inv_idx: dict[str, list[int]] | None) -> str:
    if not inv_idx:
        return ""
    pos_word = {}
    for w, positions in inv_idx.items():
        for p in positions:
            pos_word[p] = w
    return " ".join(pos_word[i] for i in sorted(pos_word.keys()))


def verify_existing_bib() -> pd.DataFrame:
    entries = parse_bib_entries(V4_BIB.read_text(encoding="utf-8"))
    rows = []
    for e in entries:
        doi = e.get("doi", "").strip()
        source = "NONE"
        cr_title = ""
        cr_year = ""
        cr_journal = ""
        cr_vol = ""
        cr_pages = ""
        cr_authors = ""
        retracted = "unknown"
        preprint = "yes" if ("arxiv" in doi.lower() or e.get("archiveprefix", "").lower() == "arxiv") else "no"
        status = "MANUAL_CHECK_NO_DOI"

        if doi:
            cr = query_crossref_doi(doi)
            if cr:
                source = "CrossRef"
                cr_title = (cr.get("title") or [""])[0]
                dp = cr.get("published-print") or cr.get("published-online") or cr.get("issued") or {}
                parts = dp.get("date-parts", [[""]])
                cr_year = str(parts[0][0]) if parts and parts[0] else ""
                cr_journal = (cr.get("container-title") or [""])[0]
                cr_vol = str(cr.get("volume", ""))
                cr_pages = str(cr.get("page", "") or cr.get("article-number", ""))
                auths = cr.get("author", [])
                cr_authors = "; ".join(f"{a.get('family', '')}, {a.get('given', '')}" for a in auths[:6])
                upd = cr.get("update-to", []) or []
                retracted = "YES_CHECK" if any("retract" in str(u).lower() for u in upd) else "no"
                status = "VERIFIED_CROSSREF"
            else:
                dc = query_datacite_doi(doi)
                if dc:
                    source = "DataCite"
                    titles = dc.get("titles", [])
                    cr_title = titles[0].get("title", "") if titles else ""
                    cr_year = str(dc.get("publicationYear", ""))
                    cr_journal = str(dc.get("publisher", ""))
                    auths = dc.get("creators", [])
                    cr_authors = "; ".join(a.get("name", "") for a in auths[:6])
                    retracted = "no"
                    status = "VERIFIED_DATACITE"
                else:
                    status = "DOI_UNRESOLVED"
            time.sleep(0.1)

        rows.append(
            {
                "key": e["key"],
                "bib_type": e["type"],
                "bib_title": e.get("title", ""),
                "bib_year": e.get("year", ""),
                "bib_doi": doi,
                "verify_source": source,
                "verify_status": status,
                "api_title": cr_title,
                "api_year": cr_year,
                "api_journal": cr_journal,
                "api_volume": cr_vol,
                "api_pages": cr_pages,
                "api_authors_first6": cr_authors,
                "is_preprint": preprint,
                "retraction_flag": retracted,
            }
        )
    df = pd.DataFrame(rows)
    OUT_VER.mkdir(parents=True, exist_ok=True)
    df.to_csv(OUT_VER / "v4_existing_reference_audit.csv", index=False)
    print(f"[LIT] Audited {len(df)} existing V4 references: {df['verify_status'].value_counts().to_dict()}", flush=True)
    return df


def fetch_focal_papers_and_candidates() -> None:
    OUT_LIT.mkdir(parents=True, exist_ok=True)
    # 1. Focal papers & key methodological additions to verify directly by DOI
    focal_dois = [
        # Closest competitors (Section 15)
        "10.1016/j.measurement.2026.123176",   # Saxena et al. 2026 Measurement
        "10.1016/j.knosys.2026.116673",        # Semper et al. 2026 KBS
        # Hydraulic dataset primary paper (Helwig et al. 2015 IEEE I2MTC)
        "10.1109/I2MTC.2015.7151267",
        # SKAB dataset & benchmark
        "10.34740/KAGGLE/DSV/1693952",
        # Missing values & tree ensembles / imputation theory (GigaScience / JMLR / classical)
        "10.1093/gigascience/giac013",         # Perez-Lebel et al. 2022 benchmarking missing values
        "10.18637/jss.v045.i03",               # van Buuren & Groothuis-Oudshoorn 2011 mice
        # Calibration under shift / adaptive ECE
        "10.1109/CVPRW.2019.00050",            # Nixon et al. 2019 Measuring Calibration in Deep Learning (try)
        "10.1016/j.patcog.2019.107152",        # check if valid
        # GUM / Metrology
        "10.59161/JCGM100-2008E",              # JCGM 100:2008 GUM
        # Check Johansson 2023 arXiv vs published
        "10.48550/arXiv.2306.06642",
    ]
    focal_records = []
    for doi in focal_dois:
        cr = query_crossref_doi(doi)
        oa = query_openalex_doi(doi)
        dc = None if cr else query_datacite_doi(doi)
        abs_txt = reconstruct_abstract(oa.get("abstract_inverted_index")) if oa else ""
        title = ""
        year = ""
        journal = ""
        vol = ""
        pages = ""
        authors = ""
        if cr:
            title = (cr.get("title") or [""])[0]
            dp = cr.get("published-print") or cr.get("published-online") or cr.get("issued") or {}
            parts = dp.get("date-parts", [[""]])
            year = str(parts[0][0]) if parts and parts[0] else ""
            journal = (cr.get("container-title") or [""])[0]
            vol = str(cr.get("volume", ""))
            pages = str(cr.get("page", "") or cr.get("article-number", ""))
            authors = "; ".join(f"{a.get('family','')}, {a.get('given','')}" for a in cr.get("author", [])[:8])
        elif dc:
            titles = dc.get("titles", [])
            title = titles[0].get("title", "") if titles else ""
            year = str(dc.get("publicationYear", ""))
            journal = str(dc.get("publisher", ""))
            authors = "; ".join(a.get("name", "") for a in dc.get("creators", [])[:8])
        elif oa:
            title = oa.get("title", "")
            year = str(oa.get("publication_year", ""))
        focal_records.append(
            {
                "doi": doi,
                "found_cr": bool(cr),
                "found_oa": bool(oa),
                "found_dc": bool(dc),
                "title": title,
                "year": year,
                "journal": journal,
                "volume": vol,
                "pages": pages,
                "authors": authors,
                "abstract": abs_txt[:1500],
            }
        )
        time.sleep(0.15)
    pd.DataFrame(focal_records).to_csv(OUT_LIT / "focal_and_method_dois_verified.csv", index=False)

    # 2. Targeted OpenAlex searches (2023-2026) in target venues for fresh Measurement / IEEE TIM / MSSP / RESS / KBS literature
    queries = [
        ("sensor_degradation_measurement", "sensor degradation fault diagnosis measurement", "2023-01-01"),
        ("missing_sensor_imputation_pdm", "missing sensor data fault diagnosis predictive maintenance imputation", "2023-01-01"),
        ("calibration_shift_fault_diagnosis", "probability calibration distribution shift fault diagnosis industrial", "2022-01-01"),
        ("sensor_drift_robust_ml_measurement", "sensor drift robust fault classification measurement", "2024-01-01"),
        ("skab_benchmark_katser", "Skoltech Anomaly Benchmark SKAB water circulation", "2020-01-01"),
        ("operating_condition_shift_fault", "operating condition shift fault diagnosis domain generalization sensor", "2023-01-01"),
    ]
    found_rows = []
    for qname, qtxt, from_date in queries:
        try:
            url = "https://api.openalex.org/works"
            params = {
                "search": qtxt,
                "filter": f"from_publication_date:{from_date},type:article",
                "per-page": 10,
                "sort": "relevance_score:desc",
            }
            r = requests.get(url, params=params, headers=HEADERS, timeout=20)
            if r.status_code == 200:
                for w in r.json().get("results", []):
                    loc = w.get("primary_location") or {}
                    src = (loc.get("source") or {}).get("display_name", "")
                    doi_raw = (w.get("doi") or "").replace("https://doi.org/", "")
                    auths = "; ".join(
                        (a.get("author") or {}).get("display_name", "")
                        for a in (w.get("authorships") or [])[:5]
                    )
                    bib = w.get("biblio") or {}
                    found_rows.append(
                        {
                            "query": qname,
                            "doi": doi_raw,
                            "title": w.get("title", ""),
                            "year": w.get("publication_year", ""),
                            "journal": src,
                            "volume": bib.get("volume", ""),
                            "pages": f"{bib.get('first_page','')}-{bib.get('last_page','')}",
                            "cited_by": w.get("cited_by_count", 0),
                            "authors": auths,
                            "abstract": reconstruct_abstract(w.get("abstract_inverted_index"))[:600],
                        }
                    )
        except Exception as exc:
            print(f"  Query {qname} warning: {exc}", flush=True)
        time.sleep(0.2)

    df_found = pd.DataFrame(found_rows)
    df_found.to_csv(OUT_LIT / "fresh_literature_candidates_2023_2026.csv", index=False)
    print(f"[LIT] Retrieved {len(focal_records)} focal DOIs and {len(df_found)} fresh literature candidates.", flush=True)


if __name__ == "__main__":
    verify_existing_bib()
    fetch_focal_papers_and_candidates()
