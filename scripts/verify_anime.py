#!/usr/bin/env python3
"""
verify_anime.py — Verify anime season structure & episode counts via AniList GraphQL (primary) / Jikan v4 (fallback)
Usage: python3 verify_anime.py "<anime_title>"
Example: python3 verify_anime.py "attack on titan"
"""

import json
import sys
import urllib.request
import urllib.error
import urllib.parse

ANILIST_URL = "https://graphql.anilist.co"
JIKAN_URL_TEMPLATE = "https://api.jikan.moe/v4/anime?q={}&type=tv&sfw=true&limit=20"

ANILIST_QUERY = """
query ($search: String) {
  Page(perPage: 20) {
    media(search: $search, type: ANIME, format: TV) {
      id
      title { romaji english native }
      episodes
      startDate { year month day }
      format
      status
      season
      seasonYear
    }
  }
}
"""


def fetch_anilist(title: str):
    """Fetch TV anime entries from AniList GraphQL."""
    data = {"query": ANILIST_QUERY, "variables": {"search": title}}
    req = urllib.request.Request(
        ANILIST_URL,
        data=json.dumps(data).encode("utf-8"),
        headers={"Content-Type": "application/json", "User-Agent": "ANIME-BANK/verify_anime.sh"},
        method="POST"
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as response:
            result = json.load(response)
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"AniList HTTP {e.code}: {e.reason}")
    except Exception as e:
        raise RuntimeError(f"AniList error: {e}")

    if result.get("errors"):
        raise RuntimeError(f"AniList GraphQL errors: {result['errors']}")

    return result["data"]["Page"]["media"]


def fetch_jikan(title: str):
    """Fetch TV anime entries from Jikan v4 (fallback)."""
    encoded = urllib.parse.quote(title)
    url = JIKAN_URL_TEMPLATE.format(encoded)
    req = urllib.request.Request(url, headers={"User-Agent": "ANIME-BANK/verify_anime.sh"})
    try:
        with urllib.request.urlopen(req, timeout=15) as response:
            return json.load(response)["data"]
    except Exception as e:
        raise RuntimeError(f"Jikan error: {e}")


def format_aired(anilist_entry):
    """Format AniList startDate to YYYY-MM-DD."""
    d = anilist_entry.get("startDate", {})
    if not d or not d.get("year"):
        return "Unknown"
    year = d["year"]
    month = f"{d.get('month') or 1:02d}"
    day = f"{d.get('day') or 1:02d}"
    return f"{year}-{month}-{day}"


def format_status(status):
    """Normalize AniList status."""
    return {
        "FINISHED": "Finished Airing",
        "RELEASING": "Currently Airing",
        "NOT_YET_RELEASED": "Not Yet Aired",
        "CANCELLED": "Cancelled",
        "HIATUS": "Hiatus",
    }.get(status, status)


def main():
    if len(sys.argv) != 2:
        print("Usage: python3 verify_anime.py <anime_title>")
        print('Example: python3 verify_anime.py "attack on titan"')
        sys.exit(1)

    anime_title = sys.argv[1]

    # ---- Try AniList first (primary) ----
    source = "AniList"
    try:
        entries = fetch_anilist(anime_title)
    except Exception as e:
        print(f"[warn] AniList failed: {e}; falling back to Jikan...")
        source = "Jikan"
        try:
            raw = fetch_jikan(anime_title)
            # Convert Jikan format to our internal format
            entries = []
            for e in raw:
                if e.get("type") != "TV":
                    continue
                entries.append({
                    "id": e.get("mal_id"),
                    "title": {"romaji": e.get("title"), "english": e.get("title_english"), "native": e.get("title_japanese")},
                    "episodes": e.get("episodes"),
                    "startDate": {"year": None, "month": None, "day": None},
                    "format": e.get("type"),
                    "status": e.get("status"),
                    "season": e.get("season"),
                    "seasonYear": e.get("year"),
                    "_jikan_aired_from": e.get("aired", {}).get("from"),
                    "_jikan_aired_to": e.get("aired", {}).get("to"),
                })
        except Exception as e2:
            print(f"Error: Both AniList and Jikan failed: {e2}")
            sys.exit(1)

    if not entries:
        print(f"No TV anime results found for '{anime_title}' on {source}")
        sys.exit(0)

    # Sort by start date (AniList: seasonYear + season; Jikan: aired.from)
    def sort_key(e):
        if source == "AniList":
            d = e.get("startDate", {})
            year = d.get("year") or 9999
            season_order = {"WINTER": 1, "SPRING": 2, "SUMMER": 3, "FALL": 4}
            season = season_order.get(e.get("season", ""), 5)
            return (year, season)
        else:
            from_date = e.get("_jikan_aired_from") or "9999-12-31"
            return from_date

    entries.sort(key=sort_key)

    # Print summary table
    print(f"\n{'='*80}")
    print(f"{source} Verification: {anime_title}")
    print(f"{'='*80}")
    print(f"{'#':>3}  {'Title':<45} {'Type':<8} {'Episodes':>8}  {'Aired From':<12}  {'Status'}")
    print(f"{'-'*80}")

    for i, e in enumerate(entries, 1):
        title_obj = e.get("title", {})
        display = title_obj.get("english") or title_obj.get("romaji") or title_obj.get("native") or "N/A"
        if len(display) > 45:
            display = display[:42] + "..."

        eps = e.get("episodes")
        eps_str = str(eps) if eps else "Unknown"

        if source == "AniList":
            aired = format_aired(e)
            status = format_status(e.get("status", "Unknown"))
        else:
            aired = (e.get("_jikan_aired_from") or "Unknown")[:10]
            status = e.get("status", "Unknown")

        print(f"{i:>3}  {display:<45} {e.get('format', 'TV'):<8} {eps_str:>8}  {aired:<12}  {status}")

    print(f"{'-'*80}")
    print(f"Total TV entries found: {len(entries)}")
    print(f"{'='*80}\n")

    # Raw JSON for agent parsing
    print("--- RAW JSON FOR AGENT PARSING ---")
    for e in entries:
        out = {
            "id": e.get("id") or e.get("mal_id"),
            "title": e.get("title", {}).get("romaji") if isinstance(e.get("title"), dict) else e.get("title"),
            "title_english": e.get("title", {}).get("english") if isinstance(e.get("title"), dict) else e.get("title_english"),
            "title_native": e.get("title", {}).get("native") if isinstance(e.get("title"), dict) else e.get("title_japanese"),
            "type": e.get("format", "TV"),
            "episodes": e.get("episodes"),
            "aired_from": format_aired(e) if source == "AniList" else e.get("_jikan_aired_from"),
            "aired_to": e.get("_jikan_aired_to") if source == "Jikan" else None,
            "status": format_status(e.get("status", "Unknown")) if source == "AniList" else e.get("status"),
            "season": e.get("season"),
            "year": e.get("seasonYear"),
        }
        print(json.dumps(out))


if __name__ == "__main__":
    main()