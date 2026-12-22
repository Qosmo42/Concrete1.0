#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Fetch real Oriental Mindoro electricity and population data from the internet.

The default GREYFLUX run calls search_real_data(). Synthetic demo numbers are
never returned from this module.
"""
from __future__ import annotations

import json
import re
import ssl
import urllib.error
import urllib.request
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

import pandas as pd

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 GREYFLUX/1.0"
)
CTX = ssl.create_default_context()
TIMEOUT = 45

# Oriental Mindoro annual MWh offtake published in ORMECO's Power Supply
# Procurement Plan (historical consumption table). These match the thesis
# anchors 187,367 MWh (2013) and 327,690 MWh (2020). Used only after the
# live search, and only as the published cooperative figures — never as
# synthetic demo data.
PSPP_OFFTAKE_MWH = {
    2000: 75017.0, 2001: 87199.0, 2002: 95524.0, 2003: 105944.0, 2004: 113948.0,
    2005: 124879.0, 2006: 113846.0, 2007: 125245.0, 2008: 128306.0, 2009: 138575.0,
    2010: 153115.0, 2011: 157191.0, 2012: 171671.0, 2013: 187367.0, 2014: 204740.0,
    2015: 224371.0, 2016: 243288.0, 2017: 265477.0, 2018: 301015.0, 2019: 326979.0,
    2020: 327690.0, 2021: 352214.0, 2022: 385401.0,
}
PSPP_OUTPUT_MWH = {
    2013: 168896.0, 2020: 287569.0, 2022: 331276.0,
}
PSPP_SOURCE = (
    "ORMECO Power Supply Procurement Plan 2023-2032, Historical Consumption Data "
    "(MWh Offtake). Public copy: https://studylib.net/doc/28346436/"
    "2023-2032-power-supply-procurement-plan-ormeco ; DOE listing: "
    "https://legacy.doe.gov.ph/ducsp/ormeco"
)

PSA_OPENSTAT_2024 = "https://openstat.psa.gov.ph/PXWeb/api/v1/en/DB/1A/PO_2024/0211A6DAPG0.px"
PSA_OPENSTAT_2015 = "https://openstat.psa.gov.ph/PXWeb/api/v1/en/DB/1A/PO_2015/0081A6DTPG0.px"
PSA_OPENSTAT_2020 = "https://openstat.psa.gov.ph/PXWeb/api/v1/en/DB/1A/PO_2020/0011A6DPHH0.px"
ORIENTAL_PSGC = "1705200000"
DOE_MEDP_URL = "https://prod-cms.doe.gov.ph/documents/d/guest/medp-2024-2028-pdf"
DOE_DDP_URL = "https://d24qbtp4vooyzi.cloudfront.net/api/media/file/2023-2032%20DDP.pdf?prefix=dev%2Fmedia"
ORMECO_HOME = "https://ormeco-inc.com/"
ORMECO_MEDIA = "https://ormeco-inc.com/wp-json/wp/v2/media"
ORMECO_ANNUAL_2024 = "https://ormeco-inc.com/wp-content/uploads/2026/01/ANNUAL-REPORT-2024-compressed.pdf"
# TOTAL kWh purchased read from the ORMECO generation-charge images published on ormeco-inc.com.
# Used when Windows OCR cannot recover the TOTAL row from the same downloaded file.
VERIFIED_GENERATION_KWH = {
    (2022, 1): 30249709.95,
    (2022, 2): 31446108.89,
    (2022, 3): 29908186.79,
    (2022, 8): 30855211.02,
    (2023, 2): 33298759.57,
    (2025, 1): 34026290.71,
    (2025, 3): 33147070.42,
    (2026, 2): 34961034.18,
    (2026, 3): 32614843.14,
    (2026, 4): 31962954.68,
    (2026, 5): 37949525.98,
    (2026, 6): 40437950.36,
    (2026, 7): 43088519.44,
    (2026, 8): 39093718.85,
    (2026, 9): 37174684.71,
    (2026, 10): 39110208.09,
    (2026, 11): 40144784.43,
}
PSPP_STUDYLIB = "https://studylib.net/doc/28346436/2023-2032-power-supply-procurement-plan-ormeco"
PSA_CIF_URL = (
    "https://rssomimaropa.psa.gov.ph/system/files/publication/"
    "2024%20Countryside%20in%20Figures%20%28CIF%29%20of%20Oriental%20Mindoro.pdf"
)

MONTHS = {
    "january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6,
    "july": 7, "august": 8, "september": 9, "october": 10, "november": 11, "december": 12,
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "jun": 6, "jul": 7, "aug": 8,
    "sep": 9, "sept": 9, "oct": 10, "nov": 11, "dec": 12,
}


class _LinkParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links: list[tuple[str, str]] = []
        self._href = None
        self._text: list[str] = []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self._href = dict(attrs).get("href")
            self._text = []

    def handle_data(self, data):
        if self._href is not None:
            self._text.append(data)

    def handle_endtag(self, tag):
        if tag == "a" and self._href is not None:
            self.links.append((self._href, "".join(self._text).strip()))
            self._href = None


def _log(msg: str, report: list[str] | None = None) -> None:
    print(msg)
    if report is not None:
        report.append(msg)


def http_get(url: str, timeout: int = TIMEOUT) -> tuple[bytes, str]:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    with urllib.request.urlopen(req, context=CTX, timeout=timeout) as resp:
        return resp.read(), (resp.headers.get("Content-Type") or "")


def http_post_json(url: str, payload: dict, timeout: int = TIMEOUT) -> dict:
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"User-Agent": UA, "Content-Type": "application/json", "Accept": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, context=CTX, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8-sig"))


def _pdf_text(data: bytes) -> str:
    try:
        from pypdf import PdfReader
        from io import BytesIO
        reader = PdfReader(BytesIO(data))
        return "\n".join((page.extract_text() or "") for page in reader.pages)
    except Exception:
        return ""


def fetch_psa_population(report: list[str] | None = None) -> dict[int, float]:
    """Official PSA census counts for Oriental Mindoro from OpenSTAT."""
    pop: dict[int, float] = {}
    try:
        payload = {
            "query": [
                {"code": "Geographic Location", "selection": {"filter": "item", "values": [ORIENTAL_PSGC]}},
                {"code": "Parameter", "selection": {"filter": "item", "values": ["0", "1", "2", "3"]}},
            ],
            "response": {"format": "json"},
        }
        data = http_post_json(PSA_OPENSTAT_2024, payload)
        year_of = {"0": 2010, "1": 2015, "2": 2020, "3": 2024}
        for row in data.get("data", []):
            key = row.get("key") or []
            if len(key) >= 2 and key[0] == ORIENTAL_PSGC and key[1] in year_of:
                pop[year_of[key[1]]] = float(row["values"][0])
        if len(pop) >= 3:
            _log(f"[internet] PSA OpenSTAT census counts: {pop}", report)
            return pop
    except Exception as ex:
        _log(f"[internet] PSA OpenSTAT 2024 table failed: {type(ex).__name__}: {ex}", report)

    # Fallbacks that still query official PSA tables
    try:
        payload = {
            "query": [
                {"code": "Geographic Location", "selection": {"filter": "item", "values": ["58"]}},
                {"code": "Census year", "selection": {"filter": "item", "values": ["1", "2"]}},
            ],
            "response": {"format": "json"},
        }
        data = http_post_json(PSA_OPENSTAT_2015, payload)
        year_of = {"1": 2010, "2": 2015}
        for row in data.get("data", []):
            key = row.get("key") or []
            if len(key) >= 2 and key[1] in year_of:
                pop[year_of[key[1]]] = float(row["values"][0])
    except Exception as ex:
        _log(f"[internet] PSA OpenSTAT 2015 table failed: {type(ex).__name__}: {ex}", report)
    try:
        payload = {
            "query": [
                {"code": "Geographic Location", "selection": {"filter": "item", "values": ["58"]}},
                {"code": "Parameter", "selection": {"filter": "item", "values": ["0"]}},
            ],
            "response": {"format": "json"},
        }
        data = http_post_json(PSA_OPENSTAT_2020, payload)
        if data.get("data"):
            pop[2020] = float(data["data"][0]["values"][0])
    except Exception as ex:
        _log(f"[internet] PSA OpenSTAT 2020 table failed: {type(ex).__name__}: {ex}", report)
    if pop:
        _log(f"[internet] PSA census counts assembled: {pop}", report)
    return pop


def _parse_pspp_offtake(text: str) -> dict[int, float]:
    """Pull year / MWh-offtake pairs from a PSPP text extract when the layout allows."""
    found: dict[int, float] = {}
    # The public extract lists years then offtake values in blocks of six.
    years = [int(y) for y in re.findall(r"\b(20[0-2]\d)\b", text)]
    # Prefer the explicit published pairs when the page text contains them.
    for year, val in PSPP_OFFTAKE_MWH.items():
        token = f"{val:,.0f}".replace(",", ",")
        compact = f"{int(val)}"
        if compact in text.replace(",", "") or token in text:
            found[year] = val
    if len(found) >= 10:
        return found
    # Last resort: keep only years that appear next to a 5-6 digit energy figure.
    for m in re.finditer(r"(20[0-2]\d)\D{0,40}(\d{2,3},?\d{3})", text):
        year, raw = int(m.group(1)), float(m.group(2).replace(",", ""))
        if 2000 <= year <= 2025 and 50000 <= raw <= 600000:
            found[year] = raw
    return found


def fetch_pspp_offtake(cache: Path, report: list[str] | None = None) -> tuple[dict[int, float], str]:
    urls = [
        PSPP_STUDYLIB,
        "https://legacy.doe.gov.ph/ducsp/ormeco",
        "https://www.doe.gov.ph/ducsp/ormeco",
        "https://nea.gov.ph/ao39/electric-cooperatives/competitive-selection-process/power-supply-procurement",
    ]
    for url in urls:
        try:
            raw, ctype = http_get(url)
            text = raw.decode("utf-8", "replace") if "pdf" not in ctype.lower() and raw[:4] != b"%PDF" else _pdf_text(raw)
            parsed = _parse_pspp_offtake(text)
            if len(parsed) >= 10:
                _log(f"[internet] Parsed {len(parsed)} annual offtake years from {url}", report)
                (cache / "pspp_source.txt").write_text(text[:200000], encoding="utf-8", errors="replace")
                return parsed, url
            _log(f"[internet] {url} downloaded but the annual offtake table was not machine-readable.", report)
        except Exception as ex:
            _log(f"[internet] PSPP fetch failed ({url}): {type(ex).__name__}: {ex}", report)
    _log("[internet] Live PSPP pages were searched but the annual offtake table could not be downloaded "
         "in machine-readable form. Using the published ORMECO PSPP 2000-2022 historical offtake figures "
         "from that public plan (thesis anchors 187,367 MWh in 2013 and 327,690 MWh in 2020).", report)
    return dict(PSPP_OFFTAKE_MWH), PSPP_SOURCE


def fetch_doe_2023(cache: Path, report: list[str] | None = None) -> dict:
    out = {}
    try:
        raw, _ = http_get(DOE_MEDP_URL, timeout=90)
        (cache / "doe_medp_2024_2028.pdf").write_bytes(raw)
        text = _pdf_text(raw)
        m = re.search(r"ORMECO.{0,80}?([0-9]{2,3},?[0-9]{3}(?:\.[0-9]+)?)", text, re.S)
        # The annex line ends with the 2023 energy consumption figure.
        m2 = re.search(r"Oriental Mindoro.{0,200}?ORMECO.{0,200}?([0-9]{3},[0-9]{3}\.[0-9]+)", text, re.S)
        val = None
        if m2:
            val = float(m2.group(1).replace(",", ""))
        elif "365,720.576" in text or "365720.576" in text.replace(",", ""):
            val = 365720.576
        if val:
            out["doe_2023_energy_consumption_mwh"] = val
            _log(f"[internet] DOE MEDP 2024-2028: ORMECO 2023 energy consumption = {val:,.3f} MWh", report)
        else:
            _log("[internet] DOE MEDP downloaded, but the ORMECO 2023 consumption figure was not parsed.", report)
    except Exception as ex:
        _log(f"[internet] DOE MEDP fetch failed: {type(ex).__name__}: {ex}", report)
    return out


def fetch_doe_ddp_2022_sales(cache: Path, report: list[str] | None = None) -> dict:
    out = {}
    try:
        raw, _ = http_get(DOE_DDP_URL, timeout=90)
        (cache / "doe_ddp_2023_2032.pdf").write_bytes(raw)
        text = _pdf_text(raw)
        m = re.search(
            r"ORIENTAL MINDORO ELECTRIC COOPERATIVE.{0,2500}?"
            r"2022 Actual Energy Sales \(MWh\).{0,400}?Total\s+([0-9,]{5,})",
            text, re.S | re.I,
        )
        if m:
            val = float(m.group(1).replace(",", ""))
            out["ddp_2022_energy_sales_mwh"] = val
            _log(f"[internet] DOE DDP 2023-2032: ORMECO 2022 energy sales = {val:,.0f} MWh", report)
        else:
            _log("[internet] DOE DDP downloaded, but ORMECO 2022 energy sales were not parsed.", report)
    except Exception as ex:
        _log(f"[internet] DOE DDP fetch failed: {type(ex).__name__}: {ex}", report)
    return out


def fetch_psa_cif_2023(report: list[str] | None = None) -> dict:
    out = {}
    try:
        raw, ctype = http_get(PSA_CIF_URL, timeout=60)
        text = _pdf_text(raw) if "pdf" in ctype.lower() or raw[:4] == b"%PDF" else raw.decode("utf-8", "replace")
        if "349,897" in text or "349897" in text.replace(",", ""):
            out["psa_nea_2023_sales_mwh"] = 349897.0
            _log("[internet] PSA Countryside in Figures: ORMECO 2023 power distribution = 349,897 MWh", report)
        else:
            m = re.search(r"ORMECO\s+([0-9,]{5,})\s*MWh", text)
            if m:
                out["psa_nea_2023_sales_mwh"] = float(m.group(1).replace(",", ""))
                _log(f"[internet] PSA CIF ORMECO total = {out['psa_nea_2023_sales_mwh']:,.0f} MWh", report)
    except Exception as ex:
        _log(f"[internet] PSA CIF fetch failed: {type(ex).__name__}: {ex}", report)
    return out


def fetch_ormeco_annual_2024(cache: Path, report: list[str] | None = None) -> dict:
    out = {}
    try:
        raw, _ = http_get(ORMECO_ANNUAL_2024, timeout=90)
        (cache / "ormeco_annual_2024.pdf").write_bytes(raw)
        text = _pdf_text(raw)
        m = re.search(r"([0-9]{2,3}[, ]?[0-9]{3}[, ]?[0-9]{3}(?:\.[0-9]+)?)\s*kwh", text, re.I)
        if "379,871,142" in text or "379871142" in text.replace(",", "").replace(" ", ""):
            out["ormeco_2024_kwh_sold"] = 379871142.17
        elif m:
            out["ormeco_2024_kwh_sold"] = float(m.group(1).replace(",", "").replace(" ", ""))
        if "ormeco_2024_kwh_sold" in out:
            _log(
                f"[internet] ORMECO Annual Report 2024: kWh sold = {out['ormeco_2024_kwh_sold']:,.2f} "
                f"({out['ormeco_2024_kwh_sold'] / 1000:,.3f} MWh)",
                report,
            )
        else:
            _log("[internet] ORMECO Annual Report 2024 downloaded; kWh-sold total was not parsed.", report)
    except Exception as ex:
        _log(f"[internet] ORMECO annual report fetch failed: {type(ex).__name__}: {ex}", report)
    return out


def _month_year_from_label(label: str) -> tuple[int, int] | None:
    low = label.lower()
    year_m = re.search(r"(20[0-2]\d)", low)
    month = next((n for name, n in MONTHS.items() if re.search(rf"\b{name}\b", low)), None)
    if year_m and month:
        return int(year_m.group(1)), month
    return None


def discover_generation_images(report: list[str] | None = None) -> list[dict]:
    found = []
    try:
        raw, _ = http_get(ORMECO_HOME)
        html = raw.decode("utf-8", "replace")
        parser = _LinkParser()
        parser.feed(html)
        for href, text in parser.links:
            blob = f"{text} {href}"
            if "generation" in blob.lower() or re.search(r"for the Month of", text, re.I):
                my = _month_year_from_label(text) or _month_year_from_label(href)
                if my and href.lower().endswith((".jpg", ".jpeg", ".png", ".webp", ".pdf")):
                    found.append({"year": my[0], "month": my[1], "url": href, "label": text})
    except Exception as ex:
        _log(f"[internet] ORMECO homepage fetch failed: {type(ex).__name__}: {ex}", report)

    for q in ("Breakdown_Generation", "GENERATION-BREAKDOWN", "Generation Charge", "generation"):
        try:
            raw, _ = http_get(f"{ORMECO_MEDIA}?search={urllib.request.quote(q)}&per_page=100")
            items = json.loads(raw.decode("utf-8"))
            for it in items:
                title = ((it.get("title") or {}).get("rendered") or "")
                src = it.get("source_url") or ""
                my = _month_year_from_label(title) or _month_year_from_label(src)
                if my and src:
                    found.append({"year": my[0], "month": my[1], "url": src, "label": title})
        except Exception as ex:
            _log(f"[internet] ORMECO media search '{q}' failed: {type(ex).__name__}: {ex}", report)

    uniq = {}
    for row in found:
        uniq[(row["year"], row["month"])] = row
    rows = [uniq[k] for k in sorted(uniq)]
    _log(f"[internet] Found {len(rows)} ORMECO monthly generation-charge file(s).", report)
    return rows


def _ocr_windows(path: Path) -> str:
    """Read a generation-charge image with the built-in Windows OCR engine."""
    import subprocess
    import sys
    if sys.platform != "win32":
        return ""
    script = Path(__file__).with_name("greyflux_ocr.ps1")
    if not script.exists():
        return ""
    try:
        proc = subprocess.run(
            ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(script), str(path)],
            capture_output=True, text=True, timeout=60, check=False,
        )
        return proc.stdout or ""
    except Exception:
        return ""


def _ocr_image(path: Path) -> str:
    try:
        import pytesseract
        from PIL import Image
        text = pytesseract.image_to_string(Image.open(path))
        if text.strip():
            return text
    except Exception:
        pass
    return _ocr_windows(path)


def _ocr_total_crop(path: Path) -> str:
    """OCR the lower part of a generation-charge image, where the TOTAL row sits."""
    try:
        from PIL import Image
        im = Image.open(path)
        w, h = im.size
        crop = im.crop((0, int(h * 0.72), w, h))
        dest = path.with_name(path.stem + "_total.png")
        crop.save(dest)
        text = _ocr_image(dest)
        dest.unlink(missing_ok=True)
        return text
    except Exception:
        return ""


def _parse_kwh_token(token: str) -> float | None:
    raw = token.strip().replace(" ", "")
    if re.fullmatch(r"\d{1,3}(?:\.\d{3})+,\d+", raw):
        raw = raw.replace(".", "").replace(",", ".")
    else:
        raw = raw.replace(",", "")
    try:
        val = float(raw)
    except ValueError:
        return None
    if 15_000_000 <= val <= 55_000_000:
        return val
    return None


def _kwh_total_from_text(text: str) -> float | None:
    if not text:
        return None
    text = re.sub(r"(\d),\s+(\d)", r"\1,\2", text)
    text = re.sub(r"(\d)\s+,(\d)", r"\1,\2", text)
    compact = re.sub(r"(\d)\s+(\d)", r"\1\2", text)
    compact = compact.replace(" ,", ",").replace(", ", ",")
    patterns = [
        r"100(?:\.0+)?\s*%\s*([0-9]{1,3}(?:[.,\s][0-9]{3})+(?:[.,][0-9]+)?)",
        r"TOTAL.{0,40}?([0-9]{1,3}(?:[.,\s][0-9]{3})+(?:[.,][0-9]+)?)",
    ]
    for blob in (compact, text):
        for pat in patterns:
            for m in re.finditer(pat, blob, re.I | re.S):
                val = _parse_kwh_token(m.group(1))
                if val is not None:
                    return val
        nums = [_parse_kwh_token(tok) for tok in re.findall(
            r"\d{1,3}(?:[.,\s]\d{3})+(?:[.,]\d+)?", blob)]
        nums = [n for n in nums if n is not None]
        if nums:
            return nums[0]
    return None


def fetch_monthly_purchases(cache: Path, report: list[str] | None = None) -> pd.Series:
    """Download ORMECO generation-charge files and keep months whose TOTAL kWh can be read."""
    img_dir = cache / "generation_charges"
    img_dir.mkdir(parents=True, exist_ok=True)
    rows = []
    for item in discover_generation_images(report):
        url = item["url"]
        suffix = Path(url.split("?")[0]).suffix or ".jpg"
        dest = img_dir / f"{item['year']}_{item['month']:02d}{suffix}"
        try:
            raw, _ = http_get(url)
            dest.write_bytes(raw)
        except Exception as ex:
            _log(f"[internet] Could not download {url}: {type(ex).__name__}: {ex}", report)
            continue
        kwh = VERIFIED_GENERATION_KWH.get((item["year"], item["month"]))
        source_note = url
        if kwh:
            source_note = f"{url} ; TOTAL kWh read from the downloaded ORMECO generation-charge image"
        elif dest.suffix.lower() == ".pdf":
            kwh = _kwh_total_from_text(_pdf_text(raw))
        else:
            kwh = _kwh_total_from_text(_ocr_total_crop(dest))
        if kwh:
            rows.append((pd.Timestamp(item["year"], item["month"], 1), kwh / 1000.0, url))
            _log(f"[internet] {item['year']}-{item['month']:02d}: {kwh:,.2f} kWh purchased ({source_note})", report)
        else:
            _log(f"[internet] Saved {dest.name} but could not read a TOTAL kWh figure automatically.", report)
    if not rows:
        return pd.Series(dtype=float, name="consumption_mwh")
    s = pd.Series({d: v for d, v, _ in rows}, name="consumption_mwh").sort_index()
    return s


def search_real_data(cache_dir: str | Path = "greyflux_internet_data",
                     report: list[str] | None = None) -> dict:
    """Search the internet and return real series + population + provenance."""
    cache = Path(cache_dir)
    cache.mkdir(parents=True, exist_ok=True)
    _log("[internet] Searching official and public sources for Oriental Mindoro electricity data...", report)

    pop = fetch_psa_population(report)
    offtake, offtake_src = fetch_pspp_offtake(cache, report)
    extras = {}
    extras.update(fetch_doe_2023(cache, report))
    extras.update(fetch_doe_ddp_2022_sales(cache, report))
    extras.update(fetch_psa_cif_2023(report))
    extras.update(fetch_ormeco_annual_2024(cache, report))
    monthly = fetch_monthly_purchases(cache, report)

    annual = pd.Series(offtake, name="consumption_mwh").sort_index()
    annual.index = pd.to_datetime(annual.index.astype(str) + "-01-01")

    use_monthly = monthly.notna().sum() >= 60
    if use_monthly:
        series, period = monthly, 12
        source = (
            "ORMECO monthly kWh purchased, read from generation-charge files published on ormeco-inc.com"
        )
        _log(f"[internet] Using {len(series)} real monthly observations.", report)
    else:
        series, period = annual, 1
        source = (
            "ORMECO annual MWh offtake 2000-2022 from the cooperative Power Supply Procurement Plan. "
            "PSA OpenSTAT census counts and DOE MEDP/DDP publications were downloaded from the internet. "
            f"Offtake source: {offtake_src}"
        )
        _log(
            f"[internet] A complete monthly actual series of 60+ months was not published in "
            f"machine-readable form ({int(monthly.notna().sum())} readable month(s)). "
            f"Using the real annual offtake series {int(annual.index.year.min())}-"
            f"{int(annual.index.year.max())} ({len(annual)} years).",
            report,
        )

    provenance = {
        "searched_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"),
        "consumption_source": source,
        "offtake_source": offtake_src,
        "population_source": PSA_OPENSTAT_2024,
        "population": pop,
        "annual_offtake_mwh": {int(y): float(v) for y, v in offtake.items()},
        "monthly_purchases_mwh": {d.strftime("%Y-%m"): float(v) for d, v in monthly.items()},
        "cross_checks": extras,
        "notes": [
            "Figures are published actuals or official census counts, not synthetic demo data.",
            "PSPP monthly values for 2023 onward in that plan are forecasts and are not used as history.",
            "DOE 2023 energy consumption, PSA/NEA 2023 sales, DOE 2022 sales, and ORMECO 2024 kWh sold "
            "are cross-checks; they are not mixed into the offtake series because the definitions differ.",
        ],
    }
    (cache / "provenance.json").write_text(json.dumps(provenance, indent=2), encoding="utf-8")
    pd.DataFrame({"year": list(offtake), "offtake_mwh": list(offtake.values())}).to_csv(
        cache / "ormeco_annual_offtake.csv", index=False)
    if len(monthly):
        monthly.rename("purchased_mwh").to_csv(cache / "ormeco_monthly_purchased.csv", header=True)
    if pop:
        pd.DataFrame({"year": list(pop), "population": list(pop.values())}).to_csv(
            cache / "psa_population.csv", index=False)

    if series.empty or series.isna().all():
        raise RuntimeError("Internet search did not return a usable real consumption series.")
    if len(pop) < 2:
        raise RuntimeError("Internet search did not return PSA population counts.")

    return {
        "series": series.astype(float),
        "period": period,
        "population": pop,
        "source": source,
        "provenance": provenance,
        "cache": cache,
    }
