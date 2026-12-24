"""Refresh the README figures and captions from one PostgreSQL snapshot."""
import re
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd
import seaborn as sns

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from src.database import connect

CHARTS = Path("docs/assets/charts")
BG, PANEL, BLUE, GREEN = "#0D1117", "#161B22", "#58A6FF", "#3FB950"
GOLD, RED, TEXT = "#D29922", "#F85149", "#E6EDF3"
sns.set_theme(style="ticks", rc={
    "figure.facecolor": BG, "axes.facecolor": PANEL, "text.color": TEXT,
    "axes.labelcolor": TEXT, "xtick.color": TEXT, "ytick.color": TEXT,
    "axes.edgecolor": PANEL, "font.size": 12, "svg.hashsalt": "ecommerce",
    "svg.fonttype": "none", "legend.frameon": False,
})


def plot(title, height=3.6):
    fig, ax = plt.subplots(figsize=(7, height), layout="constrained")
    ax.set_title(title, loc="left", weight="bold", pad=14)
    sns.despine(ax=ax)
    ax.set_axisbelow(True)
    ax.grid(axis="y", alpha=.12)
    return fig, ax


def quality(db):
    row = db.execute("""SELECT accepted,rejected,duplicates FROM pipeline_logs
        WHERE status='success' ORDER BY ended_at DESC LIMIT 1""").fetchone()
    if not row:
        return
    accepted, rejected, dup = row
    fig, ax = plot("Source row outcomes", 2.9)
    bars = ax.barh(["Accepted", "Other rejections", "Duplicate IDs"],
                   [accepted, rejected-dup, dup], color=[GREEN, RED, GOLD])
    ax.invert_yaxis()
    ax.set_xlabel("Rows · symmetric log scale (linear through 1)")
    ax.set_xscale("symlog", linthresh=1)
    ax.margins(x=.2)
    ax.bar_label(bars, labels=[f"{b.get_width():,.0f}" for b in bars], padding=4)
    return fig, (f"The latest successful run accepted {accepted:,} rows and quarantined "
                 f"{rejected:,}. Duplicate IDs accounted for {dup:,} of the rejected rows.")


def revenue(db):
    rows = db.execute("""SELECT date_trunc('month',ordered_on)::date,sum(revenue)
        FROM order_sales GROUP BY 1 ORDER BY 1""").fetchall()
    if not rows:
        return
    series = pd.Series({pd.Timestamp(m): float(v)/1e7 for m, v in rows}).asfreq("MS", fill_value=0)
    fig, ax = plot("Completed-order merchandise revenue")
    ax.plot(series.index, series, color=BLUE, marker="o")
    ax.set_ylabel("INR crore")
    fig.autofmt_xdate()
    peak, amount = max(rows, key=lambda r: r[1])
    return fig, f"{peak:%B %Y} led the synthetic dataset with INR {amount:,.2f} in completed-order sales."


def products(db):
    rows = db.execute("""SELECT p.name,p.id,sum(s.quantity) AS units FROM sales_lines s
        JOIN products p ON p.id=s.product_id GROUP BY p.id ORDER BY units DESC,p.id LIMIT 10""").fetchall()
    if not rows:
        return
    fig, ax = plot("Best-selling products by units", 4.2)
    bars = ax.barh(range(len(rows)), [v for _, _, v in rows], color=BLUE)
    ax.set_yticks(range(len(rows)), [name for name, _, _ in rows])
    ax.invert_yaxis()
    ax.bar_label(bars, padding=4)
    ax.margins(x=.13)
    ax.set_xlabel("Units on completed orders")
    return fig, f"{rows[0][0]} topped the unit ranking with {rows[0][2]:,} units sold."


def payments(db):
    rows = db.execute("""SELECT method,count(*) AS n FROM payments
        GROUP BY method ORDER BY n DESC,method""").fetchall()
    if not rows:
        return
    fig, ax = plot("Payment attempts by method")
    total = sum(n for _, n in rows)
    wedges, _ = ax.pie([n for _, n in rows], colors=[BLUE,GREEN,GOLD,RED,"#BC8CFF"],
                       startangle=90, wedgeprops={"width": .33, "edgecolor": BG})
    ax.text(0, 0, f"{total:,}\nattempts", ha="center", va="center", weight="bold")
    ax.legend(wedges, [f"{m}   {n/total:.1%}" for m,n in rows],
              loc="center left", bbox_to_anchor=(.94,.5))
    method, n = rows[0]
    return fig, f"{method} accounted for {n:,} of {total:,} attempts ({n/total:.1%}), including all payment statuses."


def frequency(db):
    rows = db.execute("""WITH monthly AS (
        SELECT date_trunc('month',ordered_on)::date AS month, customer_id,count(*) AS purchases
        FROM order_sales GROUP BY 1,2)
        SELECT month,least(purchases,3),count(*) FROM monthly GROUP BY 1,2 ORDER BY 1,2""").fetchall()
    if not rows:
        return
    frame = pd.DataFrame(rows, columns=["month","purchases","buyers"])
    matrix = frame.pivot(index="month",columns="purchases",values="buyers").reindex(columns=[1,2,3])
    matrix.index = pd.to_datetime(matrix.index)
    matrix = matrix.asfreq("MS").tail(12).fillna(0).astype(int)
    matrix.columns = ["1 order","2 orders","3+ orders"]
    matrix.index = matrix.index.strftime("%b %Y")
    fig, ax = plot("Monthly buyers by purchase frequency", 5.2)
    sns.heatmap(matrix, ax=ax, annot=True, fmt=",d", cmap=sns.blend_palette([PANEL,BLUE],as_cmap=True),
                cbar=False, linewidths=1, linecolor=BG, annot_kws={"fontsize":11})
    ax.set(xlabel="Completed orders per buyer", ylabel="")
    ax.tick_params(axis="y", labelrotation=0)
    repeat = matrix.iloc[:,1:].sum(axis=1)
    return fig, (f"{repeat.idxmax()} had the most repeat buyers in the displayed period. "
                 f"{repeat.max():,} customers placed at least two completed orders that month.")


def performance(db):
    rows = db.execute("""SELECT started_at,extract(epoch FROM ended_at-started_at),
        extracted,inserted,updated FROM pipeline_logs WHERE status='success'
        ORDER BY started_at DESC LIMIT 8""").fetchall()[::-1]
    if not rows:
        return
    fig, ax = plot("Elapsed time per successful run")
    labels = [f"{d:%d %b}\n{d:%H:%M:%S}" for d,*_ in rows]
    bars = ax.bar(range(len(rows)), [float(s) for _,s,*_ in rows],color=GREEN,width=.55)
    ax.set_xticks(range(len(rows)), labels, rotation=30 if len(rows)>4 else 0)
    ax.set_ylabel("Seconds")
    ax.bar_label(bars,fmt="%.2f s",padding=4)
    ax.margins(y=.18)
    _, seconds, extracted, inserted, updated = rows[-1]
    return fig, (f"The latest run processed {extracted:,} source rows in {seconds:.2f} seconds. "
                 f"It inserted {inserted:,} business rows and updated {updated:,}.")


def benchmark(_db):
    # Historical measurements stay tied to their original benchmark dataset.
    source = ROOT / "docs/performance.md"
    if not source.exists():
        return
    rows = re.findall(r"^\| ([^|]+?) \| \d+ \| ([\d.]+) ms,[^|]+\| ([\d.]+) ms,",
                      source.read_text(encoding="utf-8"), re.M)
    if not rows:
        return
    fig, ax = plot("Secondary index lookup cost", 3.3)
    for i, (label,color) in enumerate([("Without index",GOLD),("With index",BLUE)]):
        bars = ax.barh([j + (i-.5)*.35 for j in range(len(rows))],
                       [float(r[i+1]) for r in rows],height=.32,color=color,label=label)
        ax.bar_label(bars,fmt="%.3f",padding=3)
    ax.set_yticks(range(len(rows)), [r[0].replace(" for ","\nfor ") for r in rows])
    ax.invert_yaxis()
    ax.set_xlabel("Server execution time (ms)")
    ax.margins(x=.18)
    fig.legend(loc="outside lower center", ncols=2)
    name, before, after = rows[-1]
    return fig, (f"{name} took {before} ms without the secondary index and {after} ms with it. "
                 "These are single executions on the documented benchmark dataset.")


def main():
    readme = ROOT / "README.md"
    original = readme.read_text(encoding="utf-8")
    markdown = original
    destination = ROOT / CHARTS
    destination.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=destination) as tmp, connect() as db, db.transaction():
        db.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        missing = []
        for chart in (quality,revenue,products,payments,frequency,performance,benchmark):
            name = chart.__name__
            pattern = rf"(<!-- {name}:start -->).*?(<!-- {name}:end -->)"
            match = re.search(pattern, markdown, re.S)
            if not match:
                raise ValueError(f"Missing README insertion point for {name}")
            result = chart(db)
            body = "No measurements available."
            if result:
                fig, caption = result
                file = Path(tmp) / f"{name}.svg"
                fig.savefig(file, metadata={"Date": None}, bbox_inches="tight", pad_inches=.2)
                plt.close(fig)
                title = fig.axes[0].get_title(loc="left")
                body = f"![{title}]({CHARTS.as_posix()}/{file.name})\n\n{caption}"
            else:
                missing.append(name)
            markdown = markdown[:match.start()] + f"{match[1]}\n{body}\n{match[2]}" + markdown[match.end():]
        for file in Path(tmp).glob("*.svg"):
            file.replace(destination / file.name)
        if markdown != original:
            readme.write_text(markdown, encoding="utf-8")
        for name in missing:
            (destination / f"{name}.svg").unlink(missing_ok=True)


if __name__ == "__main__":
    main()
