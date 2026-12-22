#!/usr/bin/env python3
r"""
download_open_data.py - open datasets for validating/enriching the Iran fire analysis.

  python download_open_data.py osm        --out data\ext\osm
  python download_open_data.py worldcover --out data\ext\worldcover [--year 2021]
  python download_open_data.py era5land   --out data\ext\era5land --start 2016-10 --end 2026-09

osm        : industrial / power / oil-gas / waste features from OpenStreetMap (Overpass API) -> one CSV of points.
worldcover : ESA WorldCover 10 m land-cover COG tiles covering Iran (public AWS bucket, no login).
era5land   : ERA5-Land (about 9 km) via Copernicus CDS API (free account + ~/.cdsapirc token; pip install cdsapi).
"""
import argparse, calendar, json, math, sys, time
from pathlib import Path
import pandas as pd
import requests

IRAN = dict(W=44.0, S=25.0, E=63.5, N=40.0)
ap = argparse.ArgumentParser()
sub = ap.add_subparsers(dest="cmd", required=True)
p1 = sub.add_parser("osm"); p1.add_argument("--out", default="data/ext/osm"); p1.add_argument("--step", type=float, default=5.0)
p1.add_argument("--contact", required=True, help="your e-mail or project URL; sent in the User-Agent (Overpass requires an identifying agent)")
p2 = sub.add_parser("worldcover"); p2.add_argument("--out", default="data/ext/worldcover"); p2.add_argument("--year", type=int, default=2021, choices=[2020, 2021])
p2.add_argument("--list-only", action="store_true")
p3 = sub.add_parser("era5land"); p3.add_argument("--out", default="data/ext/era5land")
p3.add_argument("--start", default="2016-10"); p3.add_argument("--end", default="2026-09")
p3.add_argument("--times", default="06:00,09:00,12:00", help="UTC hours (Iran = UTC+3:30)")
a = ap.parse_args()
OUT = Path(a.out); OUT.mkdir(parents=True, exist_ok=True)


def hdr(t): print("\n" + "=" * 90 + f"\n{t}\n" + "=" * 90)


# ------------------------------------------------------------------ OSM
OSM_GROUPS = {
    "industrial": ['nwr["landuse"="industrial"]', 'nwr["man_made"="works"]', 'nwr["industrial"]'],
    "oil_gas": ['nwr["man_made"="petroleum_well"]', 'nwr["man_made"="flare"]', 'nwr["man_made"="chimney"]'],
    "power": ['nwr["power"="plant"]', 'nwr["power"="generator"]'],
    "waste": ['nwr["landuse"="landfill"]', 'nwr["amenity"="waste_disposal"]', 'nwr["amenity"="waste_transfer_station"]'],
}
KEEP = ["name", "landuse", "industrial", "man_made", "power", "plant:source", "generator:source", "operator", "amenity"]


def osm_query(parts, s, w, n, e):
    body = "\n".join(f"  {p}({s},{w},{n},{e});" for p in parts)
    return f"[out:json][timeout:240];\n(\n{body}\n);\nout center tags;"


def run_osm():
    url = "https://overpass-api.de/api/interpreter"
    HEADERS = {"User-Agent": f"iran-fire-research/1.0 ({a.contact})", "Accept": "application/json"}
    step = a.step
    tiles = []
    lat = IRAN["S"]
    while lat < IRAN["N"]:
        lon = IRAN["W"]
        while lon < IRAN["E"]:
            tiles.append((lat, lon, min(lat + step, IRAN["N"]), min(lon + step, IRAN["E"])))
            lon += step
        lat += step
    cache = OUT / "cache"; cache.mkdir(exist_ok=True)
    hdr(f"OSM / Overpass: {len(tiles)} tiles x {len(OSM_GROUPS)} groups (each answer cached; re-run resumes)")
    rows, seen, failed = [], set(), []
    total = len(tiles) * len(OSM_GROUPS); k = 0
    for g, parts in OSM_GROUPS.items():
        for (s, w, n, e) in tiles:
            k += 1
            cf = cache / f"{g}_{s:g}_{w:g}.json"
            if cf.exists():
                els = json.loads(cf.read_text(encoding="utf-8"))
            else:
                els = None
                q = osm_query(parts, s, w, n, e)
                for attempt in range(6):
                    try:
                        r = requests.post(url, data={"data": q}, headers=HEADERS, timeout=300)
                        if r.status_code == 406:
                            sys.exit("\nHTTP 406 from Overpass: the User-Agent is blocked or this IP was banned. "
                                     "Do NOT retry repeatedly. Wait a few hours, then re-run with --contact set to a real "
                                     "e-mail/URL, or use another Overpass instance (edit `url`).")
                        if r.status_code == 200:
                            j = r.json()
                            if "runtime error" in str(j.get("remark", "")).lower():
                                raise ValueError("overpass runtime error: " + str(j.get("remark"))[:80])
                            els = j.get("elements", []); break
                        wait = 30 * (attempt + 1)
                        print(f"\n  HTTP {r.status_code}; waiting {wait}s (attempt {attempt + 1}/6)")
                        time.sleep(wait)
                    except (requests.RequestException, ValueError) as ex:
                        wait = 30 * (attempt + 1)
                        print(f"\n  {type(ex).__name__}: {str(ex)[:80]}; retry in {wait}s (attempt {attempt + 1}/6)")
                        time.sleep(wait)
                if els is None:
                    failed.append((g, s, w)); print(f"\n  FAILED {g} tile S{s:g} W{w:g}; continuing"); continue
                cf.write_text(json.dumps(els), encoding="utf-8")
                time.sleep(5)
            for el in els:
                key = (g, el["type"], el["id"])
                if key in seen: continue
                seen.add(key)
                la = el.get("lat") or (el.get("center") or {}).get("lat")
                lo = el.get("lon") or (el.get("center") or {}).get("lon")
                if la is None or lo is None: continue
                tags = el.get("tags", {})
                rows.append({"group": g, "osm_type": el["type"], "osm_id": el["id"], "lat": la, "lon": lo,
                             **{t: tags.get(t) for t in KEEP}})
            print(f"\r  [{k}/{total}] {g:10s} tile S{s:g} W{w:g} -> total features {len(rows)}   ", end="", flush=True)
    print()
    df = pd.DataFrame(rows)
    if len(df):
        df = df[(df.lat.between(IRAN["S"], IRAN["N"])) & (df.lon.between(IRAN["W"], IRAN["E"]))]
        df.to_csv(OUT / "osm_features_iran.csv", index=False)
        print(df.group.value_counts().to_string())
        print(f"Saved {OUT / 'osm_features_iran.csv'} ({len(df)} features). OSM coverage is incomplete: absence of a feature is not evidence of absence.")
    if failed:
        print(f"\n{len(failed)} tile(s) failed: {failed}\nThe CSV is INCOMPLETE. Re-run the same command later: only failed tiles are requested again.")
        sys.exit(1)


# ------------------------------------------------------------------ WorldCover
def wc_tiles():
    tiles = []
    for lat in range(int(math.floor(IRAN["S"] / 3) * 3), int(IRAN["N"]) + 1, 3):
        for lon in range(int(math.floor(IRAN["W"] / 3) * 3), int(IRAN["E"]) + 1, 3):
            tiles.append(f"{'N' if lat >= 0 else 'S'}{abs(lat):02d}{'E' if lon >= 0 else 'W'}{abs(lon):03d}")
    return tiles


def run_worldcover():
    ver = "v200" if a.year == 2021 else "v100"
    base = "https://esa-worldcover.s3.eu-central-1.amazonaws.com"
    tiles = wc_tiles()
    hdr(f"ESA WorldCover {a.year} ({ver}): {len(tiles)} candidate 3x3-degree tiles")
    print(", ".join(tiles))
    if a.list_only: return
    got = miss = 0
    for i, t in enumerate(tiles, 1):
        fn = f"ESA_WorldCover_10m_{a.year}_{ver}_{t}_Map.tif"
        url = f"{base}/{ver}/{a.year}/map/{fn}"
        dst = OUT / fn
        if dst.exists() and dst.stat().st_size > 1000:
            print(f"[{i}/{len(tiles)}] cached {fn}"); got += 1; continue
        h = None
        for attempt in range(8):
            try:
                h = requests.head(url, timeout=(30, 120), allow_redirects=True); break
            except requests.RequestException as ex:
                print(f"\n  HEAD {type(ex).__name__}; retry {attempt + 1}/8"); time.sleep(5 * (attempt + 1))
        if h is None:
            sys.exit("Cannot reach the WorldCover server; re-run (finished tiles are skipped).")
        if h.status_code == 404:
            print(f"[{i}/{len(tiles)}] no tile (ocean/outside) {t}"); miss += 1; continue
        size = int(h.headers.get("Content-Length", 0))
        part = dst.with_suffix(".part")
        for attempt in range(8):
            try:
                pos = part.stat().st_size if part.exists() else 0
                hd = {"Range": f"bytes={pos}-"} if pos else {}
                with requests.get(url, headers=hd, stream=True, timeout=(30, 120)) as r:
                    r.raise_for_status()
                    with open(part, "ab" if pos else "wb") as f:
                        for ch in r.iter_content(1 << 20):
                            f.write(ch)
                            print(f"\r[{i}/{len(tiles)}] {t}: {part.stat().st_size / 1e6:7.1f} / {size / 1e6:.1f} MB", end="", flush=True)
                if size and part.stat().st_size != size:
                    raise requests.RequestException("size mismatch")
                part.rename(dst); print(); got += 1; break
            except requests.RequestException as ex:
                print(f"\n  {type(ex).__name__}; retry {attempt + 1}/8"); time.sleep(5 * (attempt + 1))
        else:
            sys.exit("Download keeps failing; re-run (partial files resume).")
    print(f"Done: {got} tiles, {miss} missing. Files in {OUT}")


# ------------------------------------------------------------------ ERA5-Land
def run_era5():
    try:
        import cdsapi
    except ImportError:
        sys.exit("pip install cdsapi  (and create ~/.cdsapirc with your CDS personal access token)")
    c = cdsapi.Client()
    y0, m0 = map(int, a.start.split("-")); y1, m1 = map(int, a.end.split("-"))
    months = [(y, m) for y in range(y0, y1 + 1) for m in range(1, 13) if (y, m) >= (y0, m0) and (y, m) <= (y1, m1)]
    times = [t.strip() for t in a.times.split(",")]
    hdr(f"ERA5-Land: {len(months)} monthly requests, times {times} UTC, area N{IRAN['N']} W{IRAN['W']} S{IRAN['S']} E{IRAN['E']}")
    print("Queue time on CDS can be long; the script is resumable (existing months are skipped).")
    for i, (y, m) in enumerate(months, 1):
        dst = OUT / f"era5land_{y}_{m:02d}.nc"
        if dst.exists() and dst.stat().st_size > 1000:
            print(f"[{i}/{len(months)}] cached {dst.name}"); continue
        ndays = calendar.monthrange(y, m)[1]
        req = {"variable": ["2m_temperature", "2m_dewpoint_temperature", "10m_u_component_of_wind",
                            "10m_v_component_of_wind", "volumetric_soil_water_layer_1", "total_precipitation"],
               "year": str(y), "month": f"{m:02d}", "day": [f"{d:02d}" for d in range(1, ndays + 1)],
               "time": times, "area": [IRAN["N"], IRAN["W"], IRAN["S"], IRAN["E"]],
               "data_format": "netcdf", "download_format": "unarchived"}
        for attempt in range(4):
            try:
                print(f"[{i}/{len(months)}] requesting {y}-{m:02d} ...")
                c.retrieve("reanalysis-era5-land", req, str(dst)); break
            except Exception as ex:
                print(f"  {type(ex).__name__}: {str(ex)[:150]}; retry {attempt + 1}/4 in 60s"); time.sleep(60)
        else:
            sys.exit("CDS request keeps failing; check licence acceptance on the dataset page and re-run.")
    print("Done. total_precipitation is accumulated since 00 UTC: use the 12:00 value for a daytime accumulation, not as a daily total.")


{"osm": run_osm, "worldcover": run_worldcover, "era5land": run_era5}[a.cmd]()
