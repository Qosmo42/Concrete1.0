"""Compose the A4 report, check page clearances, and print to PDF."""

from html import escape
from pathlib import Path

from playwright.sync_api import sync_playwright

from tools.browser import browser_for

from .content import (
    author,
    bench,
    data,
    headers,
    method,
    models,
    out,
    profile,
    rows,
    sample,
    sections,
    source,
    student,
    timing,
    why,
)

css = Path(__file__).with_name("report.css").read_text()


def h(n):
    return f"<h2><b>{n:02}</b>{sections[n - 1]}</h2>"


def page(n, body):
    return f"<article><header><span>✦ ANIRANK　/　AID 411</span><span>BIG DATA　·　FALL 2026</span></header>{body}<footer><span>{escape(student)}</span><span>{n:02} / 05</span></footer></article>"


def report():
    dist = profile["distribution"]
    bars = "".join(
        f'<div><i style="height:{max(3, round(115 * dist.get(str(float(i)), 0) / max(dist.values())))}px"></i>{i}</div>'
        for i in range(1, 11)
    )
    grid = (
        "<table><tr>"
        + "".join(f"<th>{k}</th>" for k in headers)
        + "</tr>"
        + "".join(
            "<tr>" + "".join(f"<td>{v}</td>" for v in row) + "</tr>" for row in rows
        )
        + "</table>"
    )
    html = f'<!doctype html><meta charset="utf-8"><title>AniRank · AID 411</title><style>{css}</style>'
    html += page(
        1,
        f"""
    <h1>AniRank</h1><aside>Which ten anime should a fan try next?<br>Four recommendation models with Apache Spark</aside>
    <p>{escape(student)}</p>{h(1)}
    <p>A fan faces thousands of choices. Can personal taste outperform a simple popularity list? We hide part of each rating history and measure how well each method retrieves the titles the fan liked.</p>
    <figure>{why}</figure>{h(2)}
    <p>Cooper Union · Anime Recommendations Database on Kaggle<br><a href="{source}">{source}</a></p>
    <p><b>rating.csv</b> contains {profile["raw"]:,} user–anime interactions with a user ID, anime ID and rating. A score of −1 is treated as unrated.</p>
    <p><b>anime.csv</b> provides {profile["titles"]:,} titles with ID, name, genre, type, episodes, catalog rating and member count. Genres provide content features. Catalog rating and member count are excluded to prevent aggregate leakage.</p>
    <aside>{profile["clean"]:,} cleaned pairs　 /　 {profile["users"]:,} fans　 /　 {profile["mean"]} mean score</aside>""",
    )
    html += page(
        2,
        f"""{h(3)}
    <figure>01　CSV files　→　Spark DataFrames　→　Parquet<br>↓<br>
    02　Shared split　→　Train four models　→　Rank test pool<br>↓<br>
    03　Metrics + top tens　→　results.json<br>↓<br>
    04　Streamlit　→　React dashboard</figure>
    <p>The training.ipynb notebook reads both CSV files directly and runs Spark in local mode with four threads. It collects only small summaries and the top ten results per profile and method. The final cell replaces results.json atomically. A failed write preserves the last successful run.</p>
    {h(4)}
    <p>Read typed CSV columns, keep known anime IDs and positive user IDs, retain scores 1–10 and average repeated pairs. This removes {profile["unrated"]:,} unrated events and reduces the remaining total by {profile["raw"] - profile["clean"] - profile["unrated"]:,} further rows.</p>
    <div class="bar">{bars}</div>
    <p><b>Integer rating frequency.</b> Height shows count. Eight is the mode with {dist["8.0"]:,} pairs. Two fractional pair means are omitted from the bars. Scores of eight or more define likes.</p>
    <aside>{method}</aside><p>{sample}</p>""",
    )
    html += page(
        3,
        h(5)
        + "".join(f"<p><b>{m}.</b> {desc}</p>" for m, desc in models.items())
        + h(6)
        + grid
        + f"""
    <p>Precision divides hits by ten. Recall divides hits by the fan’s held-out likes. NDCG discounts each hit by 1/log₂(rank + 1) and divides by ideal discounted gain. We average over fans and count unjudged items as misses.</p>
    <p>Only ALS predicts numeric ratings. MAE averages absolute errors and RMSE takes the square root of mean squared error over {profile["judged"]:,} rated test pairs in the cohort.</p>
    <figure>{why}</figure>
    <p>Item CF relies on co-likes within a capped profile. Sparse overlap can leave tied scores. Genre counts lose distinctions between titles that share tags.</p>""",
    )
    html += page(
        4,
        f"""{h(7)}<aside>{timing}</aside>
    <p>{bench} The batch took {data["seconds"]} seconds from Spark startup through evaluation, excluding publication.</p>
    {h(8)}<section><img src="dashboard-1240.png"><img src="comparison.png"></section>
    <p><b>Left</b>　Choose a fan and a method to view ten recommendations. <b>Right</b>　Model lab compares all four methods on the shared evaluation pool.</p>
    <p>Profile and model changes read the published snapshot without retraining.</p>""",
    )
    html += page(
        5,
        f"""{h(9)}
    <aside>How far can we generalize the ranking?</aside>
    <p><b>Selection.</b> Training uses the full training partition. Evaluation covers fans with likes in both partitions. It cannot establish performance for new fans or for the entire catalog.</p>
    <p><b>Unobserved preferences.</b> A fan may enjoy an unrated title. Counting it as a miss understates some discoveries. With no event times the split also cannot simulate future releases.</p>
    <p><b>Scale.</b> Twelve likes cap the pair expansion at 132 directed pairs per training user. This saves memory while discarding part of long histories. A larger deployment could partition recommendations by user in Parquet.</p>
    <figure>Next experiment　/　Repeat evaluation with popularity-matched distractors and several seeds. Compare the NDCG gap against this run and measure warm and cold processing times separately.</figure>
    {h(10)}<p><b>{escape(student)}</b></p><p>{escape(author["contribution"])}</p>
    <p>AI assistance covered implementation, test execution and document preparation.</p>
    <aside>Reproduction　/　Run all cells in training.ipynb or use python -m tools.train. Start web/dashboard.py through Streamlit. The repository README gives the environment and verification commands.</aside>""",
    )
    path = out / "report.html"
    path.write_text(html)
    with sync_playwright() as p:
        browser = browser_for(p)
        tab = browser.new_page()
        tab.goto(path.resolve().as_uri())
        tab.evaluate("document.fonts.ready")
        gaps = tab.locator("footer").evaluate_all(
            "els=>els.map(e=>e.getBoundingClientRect().top-e.previousElementSibling.getBoundingClientRect().bottom)"
        )
        print("Footer clearances", gaps)
        assert min(gaps) > 0
        tab.pdf(
            path=out / "report.pdf", prefer_css_page_size=True, print_background=True
        )
        browser.close()
