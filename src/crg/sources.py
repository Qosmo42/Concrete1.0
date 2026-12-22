"""Download and read the public sources.

- CGU (Portal da Transparência): CEIS (companies barred from public contracts), CNEP (punished under the
  Anti-Corruption Law 12.846) and leniency agreements. Daily zipped CSVs, latin-1, ';'.
- BCB: administrative sanction proceedings (PAS) of the Central Bank, OData JSON, ODbL.
- Receita Federal: open CNPJ data, partners file (Sócios), monthly, ~1 GB zipped in 10 parts.
Only legal entities (companies) are used as seeds. Individuals that appear as partners are kept only as
salted hashes and are never written in clear text to any output.
"""
from __future__ import annotations

import json
import re
import urllib.request
from datetime import date
from pathlib import Path

import pandas as pd

CGU = "https://portaldatransparencia.gov.br/download-de-dados/{name}/{ymd}"
PAS = ("https://olinda.bcb.gov.br/olinda/servico/Gepad_QuadroPenalidades/versao/v1/odata/"
       "QuadroGeralProcessoAdministrativoSancionador?$format=json")
RECEITA = "https://arquivos.receitafederal.gov.br/public.php/webdav/Dados/Cadastros/CNPJ/{ym}/Socios{i}.zip"
RECEITA_SHARE = "gn672Ad4CF8N6TK"   # public share id; used as WebDAV username with an empty password


def latest_cgu_date(name: str) -> str:
    page = urllib.request.urlopen(f"https://portaldatransparencia.gov.br/download-de-dados/{name}", timeout=60).read().decode()
    m = re.findall(r'"ano"\s*:\s*"(\d{4})",\s*"mes"\s*:\s*"(\d{2})",\s*"dia"\s*:\s*"(\d{2})"', page)
    y, mo, d = max(m)
    return f"{y}{mo}{d}"


def digits(s) -> str:
    return re.sub(r"\D", "", str(s or ""))


def read_cgu(path: Path, cadastro: str) -> pd.DataFrame:
    """Companies (pessoa jurídica) in a CEIS/CNEP csv, one row per sanction."""
    df = pd.read_csv(path, sep=";", dtype=str, encoding="latin1")
    df.columns = [c.strip().upper() for c in df.columns]
    pj = df[df["TIPO DE PESSOA"] == "J"].copy()
    pj["cnpj"] = pj["CPF OU CNPJ DO SANCIONADO"].map(digits)
    pj = pj[pj.cnpj.str.len() == 14]
    end = pd.to_datetime(pj["DATA FINAL SANÇÃO"], format="%d/%m/%Y", errors="coerce")
    pj["active"] = end.isna() | (end >= pd.Timestamp(date.today()))
    return pd.DataFrame({"cnpj": pj.cnpj, "base": pj.cnpj.str[:8], "source": cadastro,
                         "name": pj["RAZÃO SOCIAL - CADASTRO RECEITA"].fillna(pj["NOME DO SANCIONADO"]),
                         "category": pj["CATEGORIA DA SANÇÃO"], "active": pj.active})


def read_leniency(path: Path) -> pd.DataFrame:
    df = pd.read_csv(path, sep=";", dtype=str, encoding="latin1")
    df.columns = [" ".join(c.split()).upper() for c in df.columns]
    cnpj = df["CNPJ DO SANCIONADO"].map(digits)
    ok = cnpj.str.len() == 14
    return pd.DataFrame({"cnpj": cnpj[ok], "base": cnpj[ok].str[:8], "source": "LENIENCIA",
                         "name": df.loc[ok, df.columns[2]], "category": "Acordo de leniência",
                         "active": True})


def read_pas(path: Path) -> pd.DataFrame:
    rows = json.loads(Path(path).read_text())["value"]
    df = pd.DataFrame(rows)
    df["cnpj"] = df["CPF_CNPJ"].map(digits)
    pj = df[df.cnpj.str.len() == 14]
    return pd.DataFrame({"cnpj": pj.cnpj, "base": pj.cnpj.str[:8], "source": "BCB_PAS", "name": pj["Nome"],
                         "category": pj["Tipo_penalidade_1_instancia"].fillna("PAS"), "active": True})


def seeds(raw: Path) -> pd.DataFrame:
    parts = []
    for name, cad in (("ceis", "CEIS"), ("cnep", "CNEP")):
        f = next((raw / name).glob("*.csv"))
        parts.append(read_cgu(f, cad))
    parts.append(read_leniency(next((raw / "acordos-leniencia").glob("*Acordos.csv"))))
    parts.append(read_pas(raw / "pas.json"))
    return pd.concat(parts, ignore_index=True)
