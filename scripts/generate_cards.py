#!/usr/bin/env python3
"""Build red-and-black analytics SVGs from the GitHub GraphQL API (stdlib only)."""
import datetime as dt
import json
import os
import urllib.request
from html import escape

USER = os.environ.get("PROFILE_USER", "AshwinPonnusamy")
OUT = os.environ.get("OUT_DIR", "dist")
BG, PRI, ACC, WHITE, GREY = "#050505", "#990000", "#E50914", "#FFFFFF", "#777777"
FONT = "'Segoe UI',Helvetica,Arial,sans-serif"


def graphql(query, **variables):
    request = urllib.request.Request(
        "https://api.github.com/graphql",
        data=json.dumps({"query": query, "variables": variables}).encode(),
        headers={"Authorization": f"bearer {os.environ['GITHUB_TOKEN']}",
                 "User-Agent": USER},
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        body = json.load(response)
    if body.get("errors"):
        raise SystemExit(f"GraphQL error: {body['errors']}")
    return body["data"]["user"]


def fetch():
    repos, cursor = [], None
    while True:
        user = graphql("""
        query($login:String!, $cursor:String) { user(login:$login) {
          createdAt
          followers { totalCount }
          pullRequests { totalCount }
          issues { totalCount }
          repositories(first:100, after:$cursor, ownerAffiliations:OWNER,
                       isFork:false, privacy:PUBLIC) {
            totalCount
            pageInfo { hasNextPage endCursor }
            nodes {
              stargazerCount
              languages(first:10, orderBy:{field:SIZE, direction:DESC}) {
                edges { size node { name } }
              }
            }
          }
        } }""", login=USER, cursor=cursor)
        repos += user["repositories"]["nodes"]
        page = user["repositories"]["pageInfo"]
        if not page["hasNextPage"]:
            break
        cursor = page["endCursor"]

    today = dt.datetime.now(dt.timezone.utc).date()
    days = {}
    for year in range(int(user["createdAt"][:4]), today.year + 1):
        data = graphql("""
        query($login:String!, $from:DateTime!, $to:DateTime!) { user(login:$login) {
          contributionsCollection(from:$from, to:$to) {
            contributionCalendar { weeks { contributionDays { date contributionCount } } }
          }
        } }""", login=USER, **{"from": f"{year}-01-01T00:00:00Z", "to": f"{year}-12-31T23:59:59Z"})
        for week in data["contributionsCollection"]["contributionCalendar"]["weeks"]:
            for day in week["contributionDays"]:
                date = dt.date.fromisoformat(day["date"])
                if date <= today:
                    days[date] = day["contributionCount"]

    languages = {}
    for repo in repos:
        for edge in repo["languages"]["edges"]:
            name = edge["node"]["name"]
            languages[name] = languages.get(name, 0) + edge["size"]

    return {
        "stats": [
            ("Total contributions", sum(days.values())),
            ("Public repositories", user["repositories"]["totalCount"]),
            ("Stars earned", sum(r["stargazerCount"] for r in repos)),
            ("Pull requests", user["pullRequests"]["totalCount"]),
            ("Issues opened", user["issues"]["totalCount"]),
            ("Followers", user["followers"]["totalCount"]),
        ],
        "languages": sorted(languages.items(), key=lambda item: -item[1])[:6],
        "days": sorted(days.items()),
    }


def streaks(days):
    """Return (current, longest). An empty today does not break the current streak."""
    longest = run = 0
    for _, count in days:
        run = run + 1 if count else 0
        longest = max(longest, run)
    tail = days[:-1] if days and days[-1][1] == 0 else days
    current = 0
    for _, count in reversed(tail):
        if not count:
            break
        current += 1
    return current, longest


def text(x, y, value, size=14, fill=WHITE, weight=400, anchor="start"):
    return (f'<text x="{x}" y="{y}" font-family="{FONT}" font-size="{size}" fill="{fill}" '
            f'font-weight="{weight}" text-anchor="{anchor}">{escape(str(value))}</text>')


def card(name, width, height, title, body):
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
        f'viewBox="0 0 {width} {height}" role="img" aria-label="{escape(title)}">'
        f'<rect x="1" y="1" width="{width - 2}" height="{height - 2}" rx="12" fill="{BG}" '
        f'stroke="{PRI}" stroke-width="2"/>'
        f'<path d="M{width} 0L{width - 90} 0M{width} 0L{width - 70} 50M{width} 0L{width} 80'
        f'M{width - 60} 0Q{width - 40} 20 {width - 47} 33Q{width - 20} 32 {width} 54" '
        f'fill="none" stroke="{WHITE}" stroke-opacity=".18"/>'
        + text(24, 36, title, 18, ACC, 700) + body
        # looping motion: a light runs round the border and the web corner pulses
        + f'<rect x="1" y="1" width="{width - 2}" height="{height - 2}" rx="12" fill="none" stroke="{WHITE}" '
          f'stroke-width="2" pathLength="1000" stroke-dasharray="90 910">'
          f'<animate attributeName="stroke-dashoffset" values="1000;0" dur="6s" repeatCount="indefinite"/></rect>'
        + f'<circle cx="{width - 24}" cy="28" r="5" fill="{ACC}"><animate attributeName="r" values="3;8;3" '
          f'dur="2s" repeatCount="indefinite"/></circle>' + "</svg>"
    )
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as handle:
        handle.write(svg)


def render(data):
    os.makedirs(OUT, exist_ok=True)

    body = ""
    for i, (label, value) in enumerate(data["stats"]):
        y = 68 + i * 22
        body += text(24, y, label, 14, "#BBBBBB") + text(396, y, f"{value:,}", 14, WHITE, 700, "end")
    card("stats.svg", 420, 200, "GitHub Stats", body)

    total = sum(size for _, size in data["languages"])
    colors = [ACC, PRI, WHITE, "#BBBBBB", GREY, "#4D0000"]
    body = "" if total else text(24, 90, "No language data in public repositories yet", 13, GREY)
    for i, (name, size) in enumerate(data["languages"]):
        y, share = 64 + i * 22, size / total
        body += text(24, y + 4, name, 13)
        body += f'<rect x="140" y="{y - 5}" width="190" height="8" rx="4" fill="#1C1C1C"/>'
        body += (f'<rect x="140" y="{y - 5}" width="{max(share * 190, 3):.1f}" height="8" rx="4" '
                 f'fill="{colors[i]}"><animate attributeName="width" from="0" '
                 f'to="{max(share * 190, 3):.1f}" dur="1.2s"/>'
                 f'<animate attributeName="opacity" values="1;.45;1" dur="2.4s" begin="{i * .3}s" repeatCount="indefinite"/></rect>')
        body += text(396, y + 4, f"{share:.1%}", 12, GREY, 400, "end")
    card("languages.svg", 420, 200, "Top Languages", body)

    current, longest = streaks(data["days"])
    total_contributions = sum(count for _, count in data["days"])
    body = ""
    for x, value, label in ((150, total_contributions, "Total contributions"),
                            (425, current, "Current streak (days)"),
                            (700, longest, "Longest streak (days)")):
        body += text(x, 98, f"{value:,}", 44, WHITE, 800, "middle") + text(x, 128, label, 13, GREY, 400, "middle")
    body += (f'<circle cx="425" cy="82" r="38" fill="none" stroke="{ACC}" stroke-width="3" '
             f'stroke-dasharray="190 49"><animateTransform attributeName="transform" type="rotate" '
             f'from="0 425 82" to="360 425 82" dur="8s" repeatCount="indefinite"/></circle>')
    card("streak.svg", 850, 150, "GitHub Streak", body)

    recent = data["days"][-31:]
    peak = max([count for _, count in recent] + [1])
    step = 780 / max(len(recent) - 1, 1)
    points = [(40 + i * step, 180 - count / peak * 115) for i, (_, count) in enumerate(recent)]
    line = " ".join(f"{x:.1f},{y:.1f}" for x, y in points)
    body = "".join(f'<path d="M40 {y}H820" stroke="#1C1C1C"/>' for y in (65, 103, 142, 180))
    body += f'<polygon points="40,180 {line} {points[-1][0]:.1f},180" fill="{PRI}" fill-opacity=".3"/>'
    body += (f'<polyline points="{line}" fill="none" stroke="{ACC}" stroke-width="3" '
             f'stroke-linejoin="round" stroke-dasharray="4000" stroke-dashoffset="0">'
             f'<animate attributeName="stroke-dashoffset" values="4000;0;0" keyTimes="0;.6;1" dur="8s" repeatCount="indefinite"/></polyline>')
    body += "".join(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="3" fill="{WHITE}"/>' for x, y in points)
    body += text(30, 69, peak, 11, GREY, 400, "end") + text(30, 184, 0, 11, GREY, 400, "end")
    body += text(40, 202, recent[0][0].strftime("%d %b"), 11, GREY)
    body += text(820, 202, recent[-1][0].strftime("%d %b"), 11, GREY, 400, "end")
    card("activity.svg", 850, 220, "Contribution Activity, last 31 days", body)


if __name__ == "__main__":
    render(fetch())
