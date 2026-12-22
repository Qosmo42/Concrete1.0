import re
from typing import Dict, Any
from config import AppConfig


def parse_stipend_inr(stipend_text: str) -> int:
    if not stipend_text:
        return 0
    cleaned = stipend_text.replace(",", "")
    nums = re.findall(r"\d+", cleaned)
    return int(nums[0]) if nums else 0


def score_internship(item: Dict[str, Any], cfg: AppConfig) -> int:
    text = f"{item.get('title', '')} {item.get('summary', '')} {item.get('company', '')}".lower()
    loc_text = item.get("location", "").lower()
    score = 0

    if cfg.target_roles:
        matched_roles = sum(1 for r in cfg.target_roles if r.lower() in text)
        score += min(45, matched_roles * 25)
    else:
        score += 20

    if cfg.skills:
        matched_skills = sum(1 for s in cfg.skills if s.lower() in text)
        score += min(30, matched_skills * 10)

    if cfg.remote_only:
        if "remote" in loc_text or "work from home" in loc_text:
            score += 15
    elif cfg.preferred_locations:
        if any(loc.lower() in loc_text for loc in cfg.preferred_locations) or "work from home" in loc_text:
            score += 15

    stipend_val = parse_stipend_inr(item.get("stipend", ""))
    item["stipend_inr"] = stipend_val
    if stipend_val >= cfg.min_stipend_inr and cfg.min_stipend_inr > 0:
        score += 10
    elif cfg.min_stipend_inr == 0:
        score += 10

    return min(100, score)


def draft_cover_note(item: Dict[str, Any], cfg: AppConfig) -> str:
    name = cfg.full_name or "I"
    skills = ", ".join(cfg.skills[:5]) if cfg.skills else "Python, SQL, and Flask"
    role = item.get("title", "this internship")
    company = item.get("company", "your team")
    degree_part = f" ({cfg.degree}, {cfg.graduation_year})" if cfg.degree else ""
    links = [u for u in (cfg.github_url, cfg.linkedin_url) if u]
    link_line = f" You can view my work here: {' | '.join(links)}." if links else ""
    return (
        f"Hi {company} team, I'm {name}{degree_part} and I'd love to apply for the {role} role. "
        f"I bring hands-on project experience with {skills}, including building a WhatsApp AI auto-reply bot "
        f"using Flask and the Gemini API. I'm eager to contribute quickly while learning from your team.{link_line}"
    )
