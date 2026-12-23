"""Web: search, read a page, weather, play a YouTube video."""
import base64
import re
import urllib.parse

import requests
from bs4 import BeautifulSoup

import config

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"}


def _ok(msg, **extra):
    return {"success": True, "output": msg, **extra}


def _fail(msg):
    return {"success": False, "error": msg}


# ------------------------------------------------------------------ search
def _unwrap_ddg(href):
    href = href or ""
    if href.startswith("//"):
        href = "https:" + href
    qs = urllib.parse.parse_qs(urllib.parse.urlparse(href).query)
    return urllib.parse.unquote(qs["uddg"][0]) if "uddg" in qs else href


def _unwrap_bing(href):
    qs = urllib.parse.parse_qs(urllib.parse.urlparse(href or "").query)
    u = qs.get("u", [""])[0]
    if u.startswith("a1"):
        try:
            raw = u[2:] + "=" * (-len(u[2:]) % 4)
            return base64.urlsafe_b64decode(raw).decode("utf-8", "ignore")
        except Exception:
            pass
    return href


def parse_ddg(html, n=5):
    soup = BeautifulSoup(html, "html.parser")
    out = []
    for res in soup.select("div.result"):
        a = res.select_one("a.result__a")
        if not a:
            continue
        sn = res.select_one(".result__snippet")
        out.append({"title": a.get_text(" ", strip=True), "url": _unwrap_ddg(a.get("href")),
                    "snippet": sn.get_text(" ", strip=True) if sn else ""})
        if len(out) >= n:
            break
    return out


def parse_bing(html, n=5):
    soup = BeautifulSoup(html, "html.parser")
    out = []
    for res in soup.select("li.b_algo"):
        a = res.select_one("h2 a")
        if not a:
            continue
        sn = res.select_one(".b_caption p") or res.select_one("p")
        out.append({"title": a.get_text(" ", strip=True), "url": _unwrap_bing(a.get("href")),
                    "snippet": sn.get_text(" ", strip=True) if sn else ""})
        if len(out) >= n:
            break
    return out


def web_search(query, max_results=5):
    results, error = [], None
    try:
        r = requests.post("https://html.duckduckgo.com/html/", data={"q": query}, headers=UA, timeout=10)
        results = parse_ddg(r.text, max_results)
    except Exception as e:
        error = e
    if not results:
        try:
            r = requests.get("https://www.bing.com/search", params={"q": query}, headers=UA, timeout=10)
            results = parse_bing(r.text, max_results)
        except Exception as e:
            error = e
    if not results:
        return _fail("The web search didn't return anything" + (f" ({error})" if error else "") + ".")
    lines = [f"{i}. {x['title']} - {x['snippet']} ({x['url']})" for i, x in enumerate(results, 1)]
    return _ok("\n".join(lines))


# --------------------------------------------------------------- fetch page
def fetch_webpage(url, max_chars=6000):
    if not re.match(r"^https?://", url or ""):
        url = "https://" + (url or "")
    try:
        r = requests.get(url, headers=UA, timeout=12)
    except Exception as e:
        return _fail(f"Couldn't reach {url}: {e}")
    if r.status_code != 200:
        return _fail(f"The page returned HTTP {r.status_code}.")
    if "pdf" in r.headers.get("content-type", "").lower():
        return _fail("That link is a PDF - download it and use summarize_document on the file.")
    soup = BeautifulSoup(r.text, "html.parser")
    title = soup.title.get_text(strip=True) if soup.title else ""
    for tag in soup(["script", "style", "nav", "footer", "header", "aside", "form", "noscript", "svg"]):
        tag.decompose()
    node = soup.find("article") or soup.find("main") or soup.body or soup
    text = " ".join(node.get_text(" ").split())
    if len(text) < 80:
        return _fail("The page has no readable text (it may need JavaScript).")
    return _ok((f"{title}\n" if title else "") + text[:max_chars], topic=title or url)


# ----------------------------------------------------------------- weather
_WMO = {0: "clear sky", 1: "mostly clear", 2: "partly cloudy", 3: "overcast", 45: "foggy", 48: "foggy",
        51: "light drizzle", 53: "drizzle", 55: "heavy drizzle", 61: "light rain", 63: "rain", 65: "heavy rain",
        71: "light snow", 73: "snow", 75: "heavy snow", 80: "rain showers", 81: "rain showers",
        82: "violent showers", 95: "thunderstorm", 96: "thunderstorm with hail", 99: "thunderstorm with hail"}


def get_weather(city=None):
    city = (city or config.DEFAULT_CITY or "").strip()
    if not city:
        return _fail("Which city do you want the weather for?")
    try:
        geo = requests.get("https://geocoding-api.open-meteo.com/v1/search",
                           params={"name": city, "count": 1}, timeout=8).json()
        if not geo.get("results"):
            return _fail(f"I couldn't find a place called {city}.")
        g = geo["results"][0]
        w = requests.get("https://api.open-meteo.com/v1/forecast", params={
            "latitude": g["latitude"], "longitude": g["longitude"], "timezone": "auto", "forecast_days": 2,
            "current": "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m",
            "daily": "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code"},
            timeout=8).json()
        c, d = w["current"], w["daily"]
        sky = _WMO.get(c["weather_code"], "unsettled")
        tomorrow = _WMO.get(d["weather_code"][1], "unsettled")
        return _ok(f"{g['name']}, {g.get('country', '')}: {round(c['temperature_2m'])} degrees C, feels like "
                   f"{round(c['apparent_temperature'])}, {sky}, humidity {c['relative_humidity_2m']} percent, "
                   f"wind {round(c['wind_speed_10m'])} km/h. Today {round(d['temperature_2m_min'][0])} to "
                   f"{round(d['temperature_2m_max'][0])}, rain chance {d['precipitation_probability_max'][0]} percent. "
                   f"Tomorrow {round(d['temperature_2m_min'][1])} to {round(d['temperature_2m_max'][1])}, "
                   f"{tomorrow}, rain chance {d['precipitation_probability_max'][1]} percent.", topic=city)
    except Exception as e:
        return _fail(f"The weather service didn't answer ({type(e).__name__}).")


# ------------------------------------------------------------------ youtube
def play_youtube(query, account=None):
    video = None
    try:
        r = requests.get("https://www.youtube.com/results", params={"search_query": query}, headers=UA, timeout=10)
        ids = re.findall(r'"videoId":"([\w-]{11})"', r.text)
        video = ids[0] if ids else None
    except Exception:
        pass
    from skills.app_control import open_website
    url = (f"https://www.youtube.com/watch?v={video}" if video
           else "https://www.youtube.com/results?search_query=" + urllib.parse.quote_plus(query))
    res = open_website(url, account=account)
    if res["success"]:
        res["output"] = f"Playing '{query}' on YouTube" if video else f"Opened YouTube search for '{query}'"
    return res
