import random
import time
from datetime import datetime
from typing import Dict, Callable, Optional
from playwright.sync_api import sync_playwright
from config import AppConfig, BROWSER_PROFILE_DIR, SCREENSHOTS_DIR
from db import list_internships, update_status, get_applied_today_count, log_event


def open_login_browser(url: str = "https://www.linkedin.com/login") -> None:
    """Opens a visible persistent browser so you can log in once manually."""
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(BROWSER_PROFILE_DIR),
            headless=False,
        )
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(url, wait_until="domcontentloaded")
        input("Log in to LinkedIn and Internshala in the browser window, then press Enter here to save & close...")
        ctx.close()


def _safe_screenshot(page, internship_id: int) -> str:
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    path = SCREENSHOTS_DIR / f"app_{internship_id}_{ts}.png"
    try:
        page.screenshot(path=str(path))
        return str(path)
    except Exception:
        return ""


def run_apply_queue(
    cfg: AppConfig,
    dry_run: bool = True,
    progress_cb: Optional[Callable[[str], None]] = None,
) -> Dict[str, int]:
    """Processes approved internships sequentially with human-paced delays."""
    approved = list_internships(statuses=["approved"])
    stats = {"applied": 0, "needs_manual": 0, "failed": 0, "skipped_cap": 0}
    already_today = get_applied_today_count()

    if not approved:
        return stats

    def emit(msg: str) -> None:
        if progress_cb:
            progress_cb(msg)

    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(BROWSER_PROFILE_DIR),
            headless=False if not dry_run else cfg.headless,
        )
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        try:
            for item in approved:
                if already_today + stats["applied"] >= cfg.max_daily_applications:
                    emit(f"Daily cap ({cfg.max_daily_applications}) reached. Stopping safely.")
                    stats["skipped_cap"] += 1
                    break

                item_id = item["id"]
                url = item["url"]
                emit(f"Opening [{item['source']}] {item['title']} at {item['company']}...")

                if dry_run or url.startswith("demo://"):
                    update_status(item_id, "needs_manual", notes="Dry run: verify form & resume before live submit.")
                    stats["needs_manual"] += 1
                    continue

                try:
                    page.goto(url, wait_until="domcontentloaded", timeout=30000)
                    page.wait_for_timeout(random.randint(cfg.delay_min, cfg.delay_max) * 1000)

                    body_text = page.locator("body").inner_text(timeout=3000).lower()
                    if "captcha" in body_text or "verify you are human" in body_text:
                        shot = _safe_screenshot(page, item_id)
                        update_status(item_id, "needs_manual", notes="CAPTCHA detected — complete manually.", screenshot_path=shot)
                        stats["needs_manual"] += 1
                        continue

                    shot = _safe_screenshot(page, item_id)
                    update_status(
                        item_id,
                        "needs_manual",
                        notes="Opened in persistent browser. Review form fields and confirm submission.",
                        screenshot_path=shot,
                    )
                    log_event("opened_for_apply", url, item_id)
                    stats["needs_manual"] += 1
                    time.sleep(random.uniform(cfg.delay_min, cfg.delay_max))
                except Exception as exc:
                    update_status(item_id, "failed", notes=str(exc))
                    stats["failed"] += 1
        finally:
            ctx.close()
    return stats
