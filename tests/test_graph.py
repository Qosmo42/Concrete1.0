"""Graph logic on a tiny fake partner file, plus checks on the committed aggregates."""
import json
from pathlib import Path

import pandas as pd

from crg import graph

ROWS = [  # cnpj_basico; tipo; nome; doc; ... (Receita layout, 11 columns)
    ("11111111", "2", "MARIA SOUZA", "***123456**"),   # Maria: partner of sanctioned 111 and of 222
    ("22222222", "2", "MARIA SOUZA", "***123456**"),
    ("22222222", "2", "JOSE LIMA", "***654321**"),
    ("33333333", "2", "JOSE LIMA", "***654321**"),     # 333 is two shared partners away: not linked
    ("44444444", "1", "HOLDING X", "11111111000199"),  # sanctioned 111 owns part of 444 -> linked
    ("11111111", "2", "MARIA SOUZA", "***999999**"),   # same name, different CPF digits: another person
    ("55555555", "2", "MARIA SOUZA", "***999999**"),
]


def _write(tmp: Path) -> str:
    f = tmp / "X.SOCIOCSV"
    with open(f, "w", encoding="latin-1") as h:
        for c, t, n, d in ROWS:
            h.write(";".join(f'"{v}"' for v in (c, t, n, d, "49", "20200101", "", "", "", "00", "4")) + "\n")
    return str(tmp / "*.SOCIOCSV")


def test_hops_and_ownership(tmp_path):
    con = graph.connect(_write(tmp_path))
    res = graph.build(con, {"11111111"})
    linked = set(res["edges"].linked)
    assert {"22222222", "44444444", "55555555"} <= linked
    assert "33333333" not in linked          # only one hop of shared partners
    assert res["hop1"].partner.nunique() == 2  # two different Marias


def test_no_names_or_cpf_in_outputs(tmp_path):
    con = graph.connect(_write(tmp_path))
    res = graph.build(con, {"11111111"})
    dump = res["hop1"].to_csv() + res["edges"].to_csv()
    assert "MARIA" not in dump and "123456" not in dump


def test_summary_counts(tmp_path):
    con = graph.connect(_write(tmp_path))
    res = graph.build(con, {"11111111"})
    seeds = pd.DataFrame({"base": ["11111111"]})
    sm = graph.summarise(res, seeds)
    assert sm["linked_companies"] == 3 and sm["sanctioned_in_receita"] == 1


def test_committed_aggregates_are_consistent():
    sm = json.loads((Path(__file__).resolve().parents[1] / "data/processed/summary.json").read_text())
    assert sm["sanctioned_in_receita"] <= sm["sanctioned_bases"]
    assert sm["linked_to_5plus"] <= sm["linked_to_2plus"] <= sm["linked_companies"]
    d = pd.read_csv(Path(__file__).resolve().parents[1] / "data/processed/distribuicao_ligacoes.csv")
    assert d.empresas.sum() == sm["linked_companies"]
