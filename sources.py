"""Finders: each returns a list of job dicts with the same keys."""
import hashlib
import html
import re
import time
import urllib.parse

import requests
from bs4 import BeautifulSoup

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"}


def job(source, title, company, location, url, stipend="", description="", remote=False):
    url = url.split("?")[0] if "linkedin.com" in url else url
    return {
        "id": hashlib.sha1(f"{source}|{url}".encode()).hexdigest()[:16],
        "source": source,
        "title": " ".join((title or "").split()),
        "company": " ".join((company or "").split()),
        "location": " ".join((location or "").split()),
        "url": url,
        "stipend": " ".join((stipend or "").split()),
        "description": " ".join(re.sub("<[^>]+>", " ", html.unescape(description or "")).split())[:3000],
        "remote": remote,
    }


# ---------------- Internshala ----------------
def internshala(cfg):
    out = []
    for cat in cfg.get("internshala_categories", []):
        for path in (f"work-from-home-{cat}-internships", f"{cat}-internship"):
            url = f"https://internshala.com/internships/{path}/"
            try:
                r = requests.get(url, headers=UA, timeout=30)
                r.raise_for_status()
            except Exception as e:
                print("internshala", url, e)
                continue
            soup = BeautifulSoup(r.text, "html.parser")
            for card in soup.select("div.individual_internship[data-href]"):
                if card.get("employment_type", "internship") != "internship":
                    continue
                t = card.select_one(".job-internship-name")
                c = card.select_one(".company-name")
                loc = card.select_one(".locations")
                st = card.select_one(".stipend")
                about = card.select_one(".about_job .text")
                skills = " ".join(s.get_text(" ") for s in card.select(".job_skill"))
                loc_txt = loc.get_text(" ", strip=True) if loc else ""
                out.append(job("Internshala", t.get_text() if t else "", c.get_text() if c else "",
                               loc_txt or "Work from home",
                               "https://internshala.com" + card["data-href"],
                               st.get_text() if st else "",
                               (about.get_text(" ") if about else "") + " " + skills,
                               remote=("work-from-home" in path) or "home" in loc_txt.lower()))
            time.sleep(1.5)
    return out


# ---------------- Unstop ----------------
def unstop(cfg):
    out = []
    for term in cfg["search_terms"]:
        q = urllib.parse.urlencode({"opportunity": "internships", "per_page": 30,
                                    "searchTerm": term, "oppstatus": "open"})
        try:
            r = requests.get(f"https://unstop.com/api/public/opportunity/search-result?{q}",
                             headers=UA, timeout=30)
            items = r.json()["data"]["data"]
        except Exception as e:
            print("unstop", term, e)
            continue
        for it in items:
            jd = it.get("jobDetail") or {}
            locs = ", ".join(l.get("city", "") if isinstance(l, dict) else str(l)
                             for l in (jd.get("locations") or it.get("locations") or []))
            remote = jd.get("type") == "wfh" or (it.get("region") == "online" and not locs)
            pay = ""
            if jd.get("min_salary"):
                pay = f"Rs {jd['min_salary']}" + (f"-{jd['max_salary']}" if jd.get("max_salary") != jd.get("min_salary") else "")
            skills = " ".join(s.get("skill_name", "") for s in it.get("required_skills") or [])
            out.append(job("Unstop", it.get("title"), (it.get("organisation") or {}).get("name", ""),
                           locs or ("Work from home" if remote else ""),
                           it.get("seo_url") or f"https://unstop.com/{it.get('public_url')}",
                           pay, (it.get("details") or "") + " " + skills, remote=remote))
        time.sleep(1)
    return out


# ---------------- LinkedIn (public guest search, no login) ----------------
def linkedin(cfg):
    out = []
    secs = int(cfg.get("only_posted_within_hours", 72)) * 3600
    places = ["India"] if cfg.get("allow_remote") else []
    places += ["Indore, Madhya Pradesh, India", "Bhopal, Madhya Pradesh, India"]
    for term in cfg["search_terms"]:
        for place in places:
            params = {"keywords": term, "location": place, "f_E": "1", "f_TPR": f"r{secs}", "start": 0}
            if place == "India":
                params["f_WT"] = "2"  # remote only
            url = "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?" + urllib.parse.urlencode(params)
            try:
                r = requests.get(url, headers=UA, timeout=30)
                if r.status_code == 429:
                    print("linkedin rate-limited; skipping rest"); return out
            except Exception as e:
                print("linkedin", e); continue
            soup = BeautifulSoup(r.text, "html.parser")
            for card in soup.select("div.base-card"):
                a = card.select_one("a.base-card__full-link")
                t = card.select_one(".base-search-card__title")
                c = card.select_one(".base-search-card__subtitle")
                l = card.select_one(".job-search-card__location")
                if not a:
                    continue
                out.append(job("LinkedIn", t.get_text() if t else "", c.get_text() if c else "",
                               l.get_text() if l else place, a["href"], remote=(place == "India")))
            time.sleep(5)
    return out


# ---------------- Indeed / Naukri / Google via JobSpy ----------------
def jobspy_sites(cfg, sites):
    if not sites:
        return []
    try:
        from jobspy import scrape_jobs
    except ImportError:
        print("python-jobspy not installed; skipping", sites)
        return []
    out = []
    for term in cfg["search_terms"]:
        for place, remote in (("India", True), ("Indore, Madhya Pradesh", False), ("Bhopal, Madhya Pradesh", False)):
            if remote and not cfg.get("allow_remote"):
                continue
            try:
                df = scrape_jobs(site_name=sites, search_term=term, location=place,
                                 google_search_term=f"{term} {'remote' if remote else place} jobs since yesterday",
                                 is_remote=remote, results_wanted=20,
                                 hours_old=int(cfg.get("only_posted_within_hours", 72)),
                                 country_indeed="India", verbose=0)
            except Exception as e:
                print("jobspy", term, place, e)
                continue
            for _, row in df.iterrows():
                def g(k):
                    v = row.get(k)
                    return "" if v is None or (isinstance(v, float) and v != v) else str(v)
                pay = ""
                if g("min_amount"):
                    pay = f"{g('currency')} {g('min_amount')}-{g('max_amount')} {g('interval')}".strip()
                out.append(job(g("site").capitalize(), g("title"), g("company"), g("location"),
                               g("job_url_direct") or g("job_url"), pay, g("description"),
                               remote=g("is_remote") == "True" or remote))
            time.sleep(2)
    return out


def search_all(cfg):
    src = cfg.get("sources", {})
    jobs = []
    for name, fn in (("internshala", internshala), ("unstop", unstop), ("linkedin", linkedin)):
        if src.get(name):
            try:
                found = fn(cfg)
                print(f"{name}: {len(found)}")
                jobs += found
            except Exception as e:
                print(name, "failed:", e)
    spy = [s for s in ("indeed", "naukri", "google") if src.get(s)]
    found = jobspy_sites(cfg, spy)
    print(f"{'/'.join(spy)}: {len(found)}")
    return jobs + found


# ---------------- Matching ----------------
def has(word, text):
    return re.search(r"(?<![a-z0-9])" + re.escape(word.lower().strip()) + r"(?![a-z0-9])", text) is not None


def score(cfg, j):
    """Return (score, matched_words) or (-1, reason) if filtered out."""
    title = j["title"].lower()
    text = title + " " + j["description"].lower()
    for bad in cfg.get("exclude_title", []):
        if has(bad, title):
            return -1, f"excluded:{bad}"
    if not any(has(k, text) for k in cfg.get("must_match_any", [])):
        return -1, "no keyword"
    loc = j["location"].lower()
    near = any(has(c, loc) for c in cfg.get("cities", []))
    remote = j["remote"] or any(w in (loc + " " + title) for w in ("remote", "work from home", "wfh", "virtual"))
    if not (near or (remote and cfg.get("allow_remote"))):
        return -1, "location"
    if cfg.get("skip_unpaid") and "unpaid" in j["stipend"].lower():
        return -1, "unpaid"
    matched = [s for s in cfg["profile"]["skills"] if has(s, text)][:5]  # cap so long descriptions don't dominate
    low = [m.lower() for m in matched]
    for kw in ("intern", "internship", "data", "machine learning", "python", "ai", "ml"):
        if has(kw, title) and kw not in low:
            matched.append(kw); low.append(kw)
    bonus = 3 if near else 0  # prefer MP-city offline internships
    if near:
        matched.insert(0, "📍near you")
    return len(matched) + bonus, matched
