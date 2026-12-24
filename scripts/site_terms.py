"""Count how many public Gupy jobs cite each term of the website example, to show where they came from.

Reads site/areas.js, searches the public Gupy portal (no login) for each specialty, keeps the jobs whose
title matches the search, and writes docs/TERMOS_DO_SITE.md with the share of jobs that cite each term.

    uv run python scripts/site_terms.py
"""
from __future__ import annotations

import html
import json
import re
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

from vagaxcore.scoring.fit_engine import _in_text, _norm

ROOT = Path(__file__).resolve().parents[1]
API = "https://portal.gupy.io/api/job-search/jobs"
HEADERS = {"User-Agent": "Mozilla/5.0", "Accept": "application/json", "Referer": "https://portal.gupy.io/"}

# The searches for each specialty of the example. A job counts when its title has one of them.
SEARCHES: dict[str, tuple[str, ...]] = {
    "Análise e BI": ("analista de dados", "business intelligence", "power bi"),
    "Engenharia": ("engenheiro de dados", "engenharia de dados"),
    "Ciência": ("cientista de dados", "ciência de dados"),
    "IA generativa": ("inteligência artificial", "ia generativa", "engenheiro de ia"),
    "MLOps": ("mlops", "machine learning"),
    "UX/UI": ("ux", "product designer", "ui designer"),
    "Gráfico": ("designer gráfico", "design gráfico"),
    "Marca": ("branding", "diretor de arte"),
    "Motion": ("motion", "editor de vídeo", "videomaker", "3d"),
    "Redes sociais": ("social media", "redes sociais"),
    "Pesquisa UX": ("ux", "product designer", "ui designer", "designer de produto"),
    "DevOps": ("devops",),
    "Cloud": ("cloud", "aws", "azure"),
    "SRE": ("sre", "site reliability"),
    "Redes": ("analista de redes", "redes"),
    "Linux": (
        "infraestrutura de ti", "analista de infraestrutura", "sysadmin", "dba", "administrador de banco de dados",
    ),
    "DevSecOps": ("devsecops",),
    "Backend": ("backend", "back-end", "desenvolvedor java", "desenvolvedor python", ".net"),
    "Frontend": ("frontend", "front-end", "react"),
    "Fullstack": ("fullstack", "full stack"),
    "Mobile": ("mobile", "android", "flutter", "ios"),
    "SAP": ("abap", "sap"),
    "Testes": ("qa", "quality assurance", "analista de testes"),
    "Automação": ("automação de testes", "qa automation", "sdet"),
    "AppSec": ("appsec", "segurança de aplicações", "application security"),
    "Blue Team": ("soc", "blue team", "resposta a incidentes", "cyber security"),
    "Red Team": ("pentest", "red team", "segurança ofensiva"),
    "GRC": ("grc", "governança de segurança", "privacidade"),
    "Identidade": ("iam", "gestão de acessos", "gestão de identidade"),
}
# Few jobs are named after user research, so these count UX jobs whose text also has one of the expressions.
ALSO_IN_TEXT: dict[str, tuple[str, ...]] = {
    "Pesquisa UX": (
        "pesquisa com usuários", "pesquisas com usuários", "pesquisa de usuários", "pesquisa ux", "ux research",
        "user research", "entrevistas com usuários", "testes de usabilidade", "service design", "design de serviços",
    ),
}


def site_areas() -> dict[str, dict[str, list[str]]]:
    source = (ROOT / "site" / "areas.js").read_text(encoding="utf-8")
    return json.loads(source.split("AREAS = ", 1)[1].rstrip().removesuffix(";"))


def search(query: str) -> list[dict]:
    url = f"{API}?{urllib.parse.urlencode({'jobName': query, 'limit': 100, 'offset': 0})}"
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=20) as answer:  # noqa: S310
                return json.load(answer).get("data") or []
        except OSError:
            time.sleep(2 * (attempt + 1))
    return []


def main() -> None:
    areas = site_areas()
    queries = sorted({query for searches in SEARCHES.values() for query in searches})
    with ThreadPoolExecutor(3) as pool:
        found = dict(zip(queries, pool.map(search, queries), strict=True))

    lines = [
        "# De onde vêm os termos do exemplo do site",
        "",
        f"Contagem feita em {date.today():%d/%m/%Y} com `uv run python scripts/site_terms.py`, "
        "na busca pública do [portal da Gupy](https://portal.gupy.io/), sem login.",
        "",
        "Para cada especialidade, o script busca os nomes de cargo da coluna **Buscas**, lê até 100 vagas por busca "
        "e fica só com as que têm um desses nomes no título. Depois conta quantas citam cada termo, no título ou "
        "na descrição.",
        "",
        "Em **Pesquisa UX** quase não há vagas com esse cargo no título. Por isso a contagem usa as vagas de UX e produto "
        "cujo texto também cita pesquisa com usuários, testes de usabilidade ou design de serviços.",
        "",
        "Limites: é um retrato de um dia, só da Gupy, e as buscas trazem no máximo 100 vagas cada. Um termo citado "
        "não quer dizer que é obrigatório. Onde foram lidas menos de 15 vagas, o número é um sinal fraco. Serve para mostrar "
        "o que aparece com frequência, não para medir o mercado.",
        "",
    ]
    for area, specialties in areas.items():
        lines += [f"## {area}", "", "| Especialidade | Buscas | Vagas lidas | Quantas citam cada termo |", "| --- | --- | --- | --- |"]
        for specialty, terms in specialties.items():
            searches = SEARCHES[specialty]
            jobs: dict[str, str] = {}
            for query in searches:
                title_has = re.compile(rf"(?<![a-z0-9]){re.escape(_norm(query))}(?![a-z0-9])")
                for job in found[query]:
                    if title_has.search(_norm(job.get("name"))):
                        text = re.sub(r"<[^>]+>", " ", html.unescape(job.get("description") or ""))
                        text = _norm(f"{job.get('name')} {text}")
                        also = ALSO_IN_TEXT.get(specialty)
                        if not also or any(_norm(expression) in text for expression in also):
                            jobs[str(job["id"])] = text
            total = len(jobs)
            shares = ", ".join(
                f"{term} {round(100 * sum(_in_text(term, text) for text in jobs.values()) / total)}%"
                if total else f"{term} -"
                for term in terms
            )
            lines.append(f"| {specialty} | {', '.join(searches)} | {total} | {shares} |")
        lines.append("")
    (ROOT / "docs" / "TERMOS_DO_SITE.md").write_text("\n".join(lines), encoding="utf-8")
    print(f"docs/TERMOS_DO_SITE.md: {sum(map(len, found.values()))} vagas lidas em {len(queries)} buscas.")


if __name__ == "__main__":
    main()
