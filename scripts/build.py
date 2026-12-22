"""Download (if missing), build the graph and write aggregates and figures.

    python scripts/build.py --raw /caminho/para/dados_brutos
The raw folder needs ceis/, cnep/, acordos-leniencia/, pas.json and csv/*SOCIOCSV (see README).
"""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from crg import charts, graph, sources  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default=str(ROOT / "data" / "raw"))
    a = ap.parse_args()
    raw = Path(a.raw)
    seeds = sources.seeds(raw)
    con = graph.connect(str(raw / "csv" / "*SOCIOCSV"))
    res = graph.build(con, set(seeds.base))
    sm = graph.summarise(res, seeds)
    sanctioned = set(seeds.base)
    linked = res["edges"][~res["edges"].linked.isin(sanctioned)]
    per_company = linked.groupby("linked").seed.nunique()
    out = ROOT / "data" / "processed"
    out.mkdir(parents=True, exist_ok=True)
    sm["by_source"] = seeds.drop_duplicates(["base", "source"]).groupby("source").base.nunique().to_dict()
    (out / "summary.json").write_text(json.dumps(sm, indent=2, ensure_ascii=False))
    per_company.value_counts().sort_index().rename("empresas").rename_axis("sancionadas_alcancadas").to_csv(
        out / "distribuicao_ligacoes.csv")
    fig = ROOT / "docs" / "figures"
    fig.mkdir(parents=True, exist_ok=True)
    charts.funnel(sm, fig / "01_funil.png")
    charts.degree(per_company, fig / "02_distribuicao.png")
    charts.ego(res["hop1"], res["edges"], sanctioned, fig / "03_exemplo_anonimizado.png")
    print(json.dumps(sm, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
