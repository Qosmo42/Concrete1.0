"""Summarise the finished marts: print headline numbers and save a small chart."""

from pathlib import Path

import duckdb
import matplotlib

matplotlib.use("Agg")  # draw to a file, no window needed
import matplotlib.pyplot as plt  # noqa: E402

from pipeline.config import DUCKDB_PATH, ROOT  # noqa: E402

BLUE, INK, MUTED, GRID, SURFACE = "#2a78d6", "#0b0b0b", "#52514e", "#e1e0d9", "#fcfcfb"


def headline_numbers(con: duckdb.DuckDBPyConnection) -> dict[str, float]:
    """Return the key business numbers from the fact table."""
    row = con.execute(
        """
        select count(*), sum(total_amount), avg(total_amount), avg(trip_distance_miles),
               median(duration_minutes),
               avg(tip_ratio) filter (where payment_type_id = 1)
        from main_marts.fct_trips
        """
    ).fetchone()
    assert row is not None
    keys = ["trips", "revenue_usd", "avg_total_usd", "avg_miles", "median_minutes",
            "avg_tip_ratio_card"]
    return dict(zip(keys, (float(v) for v in row), strict=True))


def borough_revenue(con: duckdb.DuckDBPyConnection) -> list[tuple[str, int, float]]:
    """Return (borough, trips, revenue) sorted by revenue, highest first."""
    return con.execute(
        """
        select borough, sum(trips)::int, round(sum(revenue), 0)
        from main_marts.mart_daily_borough_revenue
        group by borough order by 3 desc
        """
    ).fetchall()


def save_chart(rows: list[tuple[str, int, float]], dest: Path) -> Path:
    """Save a horizontal bar chart of revenue per pickup borough."""
    names = [r[0] for r in rows][::-1]
    revenue = [r[2] / 1e6 for r in rows][::-1]
    fig, ax = plt.subplots(figsize=(7, 3.2), facecolor=SURFACE)
    ax.set_facecolor(SURFACE)
    bars = ax.barh(names, revenue, color=BLUE, height=0.6)
    labels = [f"${v:.2f}M" if v >= 0.1 else f"${v * 1000:.1f}k" for v in revenue]
    ax.bar_label(bars, labels=labels, padding=4, color=INK, fontsize=9)
    ax.set_title("Green taxi revenue by pickup borough, Jan-Feb 2024", color=INK, loc="left")
    ax.set_xlabel("Revenue (million USD)", color=MUTED)
    ax.tick_params(colors=MUTED)
    ax.grid(axis="x", color=GRID, linewidth=0.8)
    ax.set_axisbelow(True)
    for side in ("top", "right", "left"):
        ax.spines[side].set_visible(False)
    ax.spines["bottom"].set_color(GRID)
    ax.set_xlim(0, max(revenue) * 1.18)
    fig.tight_layout()
    dest.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(dest, dpi=120)
    plt.close(fig)
    return dest


def main() -> None:
    """Print the numbers and write docs/revenue_by_borough.png."""
    con = duckdb.connect(str(DUCKDB_PATH), read_only=True)
    for key, value in headline_numbers(con).items():
        print(f"{key:>20}: {value:,.3f}")
    rows = borough_revenue(con)
    for borough, trips, revenue in rows:
        print(f"{borough:>15} {trips:>8,} trips  ${revenue:,.0f}")
    print("chart:", save_chart(rows, ROOT / "docs" / "revenue_by_borough.png"))
    print(con.execute(
        "select borough, count(*) filter (where revenue_rank_in_day = 1) as days_ranked_first "
        "from main_marts.mart_daily_borough_revenue group by 1 order by 2 desc limit 3"
    ).fetchall())
    print(con.execute(
        "select pickup_hour, count(*) from main_marts.fct_trips group by 1 order by 2 desc limit 1"
    ).fetchall())


if __name__ == "__main__":
    main()
