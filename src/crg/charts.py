"""Figures (PNG). Only aggregates and hashed identifiers are drawn."""
from __future__ import annotations

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import networkx as nx  # noqa: E402
import pandas as pd  # noqa: E402

INK, INK2, GRID = "#191919", "#666666", "#e6e6e6"
BLUE, ORANGE, GREY = "#257de0", "#f47230", "#bdbdbd"
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 10, "axes.edgecolor": GRID, "axes.labelcolor": INK2,
                     "xtick.color": INK2, "ytick.color": INK2, "axes.spines.top": False, "axes.spines.right": False,
                     "figure.dpi": 150, "savefig.bbox": "tight", "savefig.facecolor": "white", "text.parse_math": False})
SRC = dict(fontsize=8, color=INK2)


def n(v):
    return f"{v:,}".replace(",", ".")


def _title(fig, t, s):
    fig.text(0.01, 1.05, t, fontsize=14, weight="bold", color=INK)
    fig.text(0.01, 1.0, s, fontsize=10, color=INK2)


def funnel(sm: dict, out: Path):
    steps = [("Empresas sancionadas (CGU e Banco Central)", sm["sanctioned_bases"]),
             ("Encontradas no cadastro de sócios da Receita", sm["sanctioned_in_receita"]),
             ("Sócios dessas empresas", sm["partners_of_sanctioned"]),
             ("Outras empresas com sócio em comum", sm["linked_companies"]),
             ("…ligadas a 2 ou mais sancionadas", sm["linked_to_2plus"]),
             ("…ligadas a 5 ou mais sancionadas", sm["linked_to_5plus"])]
    fig, ax = plt.subplots(figsize=(9, 4.2))
    y = range(len(steps))[::-1]
    ax.barh(list(y), [v for _, v in steps], color=[ORANGE, ORANGE, GREY, BLUE, BLUE, BLUE], height=0.62)
    for yi, (lab, v) in zip(y, steps):
        ax.text(v * 1.12, yi, n(v), va="center", fontsize=10, weight="bold", color=INK)
        ax.text(1.05, yi + 0.38, lab, fontsize=8.5, color=INK, va="center")
    ax.set_xscale("log")
    ax.set_xlim(1, 3e5)
    ax.set_yticks([])
    ax.set_xticks([])
    ax.set_xticks([], minor=True)
    ax.spines["left"].set_visible(False)
    ax.spines["bottom"].set_visible(False)
    _title(fig, f"{n(sm['linked_companies'])} empresas estão a um sócio de distância de uma empresa sancionada",
           f"São {str(sm['share_linked_pct']).replace('.', ',')}% das {n(sm['total_companies_in_file'])} empresas com sócios no cadastro. Escala logarítmica.")
    fig.text(0.01, -0.04, "Fontes: CGU (CEIS, CNEP, acordos de leniência), Banco Central (processos sancionadores) e Receita Federal "
             "(quadro de sócios, dez/2026).", **SRC)
    fig.savefig(out)
    plt.close(fig)


def degree(per_company: pd.Series, out: Path):
    counts = per_company.value_counts().sort_index()
    bins = {"1": counts.loc[counts.index == 1].sum(), "2": counts.loc[counts.index == 2].sum(),
            "3–4": counts.loc[(counts.index >= 3) & (counts.index <= 4)].sum(),
            "5–9": counts.loc[(counts.index >= 5) & (counts.index <= 9)].sum(),
            "10 ou mais": counts.loc[counts.index >= 10].sum()}
    fig, ax = plt.subplots(figsize=(8, 3.8))
    ax.bar(list(bins), list(bins.values()), color=BLUE, width=0.6)
    for i, v in enumerate(bins.values()):
        ax.text(i, v * 1.15, n(int(v)), ha="center", fontsize=9, weight="bold", color=INK)
    ax.set_yscale("log")
    ax.set_yticks([10, 100, 1000, 10000, 100000])
    ax.set_yticklabels(["10", "100", "1.000", "10.000", "100.000"])
    ax.set_yticks([], minor=True)
    ax.set_ylabel("empresas (escala log)")
    ax.set_xlabel("quantas empresas sancionadas cada uma alcança por um sócio em comum")
    ax.yaxis.grid(True, color=GRID)
    ax.set_axisbelow(True)
    _title(fig, "A maioria toca uma sancionada só; poucas tocam muitas",
           "As do fim da cauda são as que merecem diligência reforçada primeiro")
    fig.savefig(out)
    plt.close(fig)


def ego(hop1: pd.DataFrame, edges: pd.DataFrame, sanctioned: set[str], out: Path):
    """The partner linked to the most sanctioned companies, drawn with hashed identifiers only."""
    hub = hop1[hop1.tipo == "2"].groupby("partner").seed.nunique().sort_values().index[-1]
    seeds = hop1[hop1.partner == hub].seed.unique()[:12]
    g = nx.Graph()
    g.add_node(hub, kind="pessoa")
    for s in seeds:
        g.add_node(s, kind="sancionada")
        g.add_edge(hub, s)
        others = edges[(edges.seed == s) & ~edges.linked.isin(sanctioned)].linked.unique()[:3]
        for o in others:
            g.add_node(o, kind="ligada")
            g.add_edge(s, o)
    pos = nx.spring_layout(g, seed=3, k=0.9)
    color = {"pessoa": INK, "sancionada": ORANGE, "ligada": BLUE}
    fig, ax = plt.subplots(figsize=(8, 6))
    nx.draw_networkx_edges(g, pos, ax=ax, edge_color=GREY, width=1)
    for kind, c in color.items():
        nodes = [x for x, d in g.nodes(data=True) if d["kind"] == kind]
        nx.draw_networkx_nodes(g, pos, nodelist=nodes, node_color=c, node_size=520 if kind == "pessoa" else 160,
                               ax=ax, edgecolors="white", linewidths=1.5)
    ax.text(*pos[hub], "", fontsize=8)
    ax.set_axis_off()
    for i, (lab, c) in enumerate([("pessoa sócia (identidade anonimizada)", INK), ("empresa sancionada", ORANGE),
                                  ("empresa com sócio em comum, sem sanção", BLUE)]):
        fig.text(0.02 + i * 0.34, 0.02, "●", color=c, fontsize=12)
        fig.text(0.045 + i * 0.34, 0.022, lab, fontsize=8.5, color=INK2)
    _title(fig, f"Uma única pessoa é sócia de {hop1[hop1.partner == hub].seed.nunique()} empresas sancionadas",
           "Desenhado sem nome nem documento. Pode ser um grupo familiar, um gestor profissional ou homônimo: é ponto de partida, não acusação.")
    fig.savefig(out)
    plt.close(fig)
