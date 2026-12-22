"""Build the company–partner graph around sanctioned companies, with DuckDB over the Receita partner files.

Graph: companies (CNPJ base, 8 digits) and partners. Two companies are linked when they share a partner.
- A partner that is a company is identified by its CNPJ base.
- A partner that is a person is identified by name + the 6 visible digits of the masked CPF, then
  replaced by a salted SHA-256 hash. Names and CPF fragments never leave this module.
Hop 0: the sanctioned company. Hop 1: its partners. Hop 2: other companies of those partners.

Limits: the Receita file lists current partners only (no history), names can collide, and sharing a
partner says nothing about wrongdoing. The output is a list of links to look at, not a list of suspects.
"""
from __future__ import annotations

import hashlib
import os
from pathlib import Path

import duckdb
import pandas as pd

COLS = ["cnpj_basico", "tipo", "nome", "doc", "qualificacao", "data_entrada", "pais", "rep_doc", "rep_nome",
        "rep_qualificacao", "faixa_etaria"]
SALT = os.environ.get("CRG_SALT", "troque-este-sal-em-producao")


def _hash(key: str) -> str:
    return hashlib.sha256((SALT + key).encode()).hexdigest()[:16]


def connect(csv_glob: str) -> duckdb.DuckDBPyConnection:
    con = duckdb.connect()
    con.execute(f"""
        CREATE VIEW socios AS
        SELECT * FROM read_csv('{csv_glob}', delim=';', header=false, quote='"', encoding='latin-1',
                               columns={{{", ".join(f"'{c}': 'VARCHAR'" for c in COLS)}}})""")
    # partner key: company partners by CNPJ base, people by name + visible CPF digits
    con.execute("""
        CREATE VIEW links AS
        SELECT cnpj_basico AS company,
               CASE WHEN tipo = '1' THEN 'PJ:' || substr(regexp_replace(doc, '\\D', '', 'g'), 1, 8)
                    WHEN tipo = '2' THEN 'PF:' || nome || '|' || doc
                    ELSE 'EX:' || nome END AS partner,
               tipo
        FROM socios""")
    return con


def build(con, seed_bases: set[str]) -> dict[str, pd.DataFrame]:
    con.execute("CREATE TEMP TABLE seeds(base VARCHAR)")
    con.executemany("INSERT INTO seeds VALUES (?)", [(b,) for b in sorted(seed_bases)])
    con.execute("CREATE TEMP TABLE l AS SELECT * FROM links")          # materialise once
    hop1 = con.execute("""SELECT DISTINCT l.company AS seed, l.partner, l.tipo FROM l JOIN seeds s ON l.company = s.base""").df()
    con.register("hop1_df", hop1)
    # a company partner of a seed is itself a neighbour (ownership link)
    hop2 = con.execute("""
        SELECT DISTINCT h.seed, l.company AS linked, h.tipo AS via
        FROM hop1_df h JOIN l ON l.partner = h.partner
        WHERE l.company <> h.seed""").df()
    # ownership in both directions: companies that own the seed, and companies the seed owns
    owners = hop1[hop1.tipo == "1"].assign(linked=lambda d: d.partner.str[3:])[["seed", "linked"]].assign(via="dono")
    owned = con.execute("""SELECT DISTINCT s.base AS seed, l.company AS linked, 'participada' AS via
                           FROM l JOIN seeds s ON l.partner = 'PJ:' || s.base""").df()
    edges = pd.concat([hop2, owners, owned], ignore_index=True).drop_duplicates(["seed", "linked"])
    hop1 = hop1.assign(partner=hop1.partner.map(_hash))
    total_companies = con.execute("SELECT count(DISTINCT company) FROM l").fetchone()[0]
    return {"hop1": hop1, "edges": edges, "total_companies": total_companies}


def summarise(res: dict, seeds: pd.DataFrame) -> dict:
    hop1, edges = res["hop1"], res["edges"]
    sanctioned = set(seeds.base)
    linked = edges[~edges.linked.isin(sanctioned)]
    per_company = linked.groupby("linked").seed.nunique()
    partner_deg = hop1.groupby("partner").seed.nunique()
    seed_with_partners = hop1.seed.nunique()
    return {
        "sanctioned_bases": len(sanctioned),
        "sanctioned_in_receita": seed_with_partners,
        "partners_of_sanctioned": int(hop1.partner.nunique()),
        "people_partners": int(hop1[hop1.tipo == "2"].partner.nunique()),
        "company_partners": int(hop1[hop1.tipo == "1"].partner.nunique()),
        "linked_companies": int(linked.linked.nunique()),
        "linked_to_2plus": int((per_company >= 2).sum()),
        "linked_to_5plus": int((per_company >= 5).sum()),
        "sanctioned_linked_to_other_sanctioned": int(edges[edges.linked.isin(sanctioned)].seed.nunique()),
        "partners_in_3plus_sanctioned": int((partner_deg >= 3).sum()),
        "total_companies_in_file": int(res["total_companies"]),
        "share_linked_pct": round(100 * linked.linked.nunique() / res["total_companies"], 3),
    }
