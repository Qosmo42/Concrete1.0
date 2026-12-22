import os
from dataclasses import dataclass
from pathlib import Path
from typing import List
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
SCREENSHOTS_DIR = BASE_DIR / "screenshots"
BROWSER_PROFILE_DIR = BASE_DIR / "browser_profile"
RESUME_DIR = BASE_DIR / "resume"

for d in (DATA_DIR, SCREENSHOTS_DIR, BROWSER_PROFILE_DIR, RESUME_DIR):
    d.mkdir(parents=True, exist_ok=True)

DB_PATH = DATA_DIR / "internships.db"


def _split_csv(value: str) -> List[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


@dataclass
class AppConfig:
    full_name: str
    email: str
    phone: str
    city: str
    college: str
    degree: str
    graduation_year: str
    sgpa: str
    skills: List[str]
    github_url: str
    linkedin_url: str
    leetcode_url: str
    portfolio_url: str
    resume_path: str
    target_roles: List[str]
    preferred_locations: List[str]
    remote_only: bool
    min_stipend_inr: int
    max_daily_applications: int
    linkedin_email_set: bool
    internshala_email_set: bool
    headless: bool
    delay_min: int
    delay_max: int


def load_config() -> AppConfig:
    env_file = BASE_DIR / ".env"
    template_file = BASE_DIR / "profile.template.txt"
    if env_file.exists():
        load_dotenv(env_file, override=True)
    elif template_file.exists():
        load_dotenv(template_file, override=True)
    return AppConfig(
        full_name=os.getenv("FULL_NAME", "").strip(),
        email=os.getenv("EMAIL", "").strip(),
        phone=os.getenv("PHONE", "").strip(),
        city=os.getenv("CITY", "").strip(),
        college=os.getenv("COLLEGE", "").strip(),
        degree=os.getenv("DEGREE", "").strip(),
        graduation_year=os.getenv("GRADUATION_YEAR", "").strip(),
        sgpa=os.getenv("SGPA", "").strip(),
        skills=_split_csv(os.getenv("SKILLS", "")),
        github_url=os.getenv("GITHUB_URL", "").strip(),
        linkedin_url=os.getenv("LINKEDIN_URL", "").strip(),
        leetcode_url=os.getenv("LEETCODE_URL", "").strip(),
        portfolio_url=os.getenv("PORTFOLIO_URL", "").strip(),
        resume_path=os.getenv("RESUME_PATH", "resume/my_resume.pdf").strip(),
        target_roles=_split_csv(os.getenv("TARGET_ROLES", "")),
        preferred_locations=_split_csv(os.getenv("PREFERRED_LOCATIONS", "")),
        remote_only=os.getenv("REMOTE_ONLY", "false").lower() == "true",
        min_stipend_inr=int(os.getenv("MIN_STIPEND_INR", "0") or 0),
        max_daily_applications=int(os.getenv("MAX_DAILY_APPLICATIONS", "15") or 15),
        linkedin_email_set=bool(os.getenv("LINKEDIN_EMAIL", "").strip()),
        internshala_email_set=bool(os.getenv("INTERNSHALA_EMAIL", "").strip()),
        headless=os.getenv("HEADLESS", "false").lower() == "true",
        delay_min=int(os.getenv("ACTION_DELAY_MIN_SEC", "3") or 3),
        delay_max=int(os.getenv("ACTION_DELAY_MAX_SEC", "7") or 7),
    )


def env_exists() -> bool:
    return (BASE_DIR / ".env").exists()
