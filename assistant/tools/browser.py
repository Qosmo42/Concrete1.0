"""Playwright-based browser & web automation tools."""

from __future__ import annotations

from pathlib import Path
from typing import Dict, Optional


async def web_navigate_and_extract(
    url: str,
    headless: bool = True,
    timeout_ms: int = 30000,
    max_chars: int = 6000,
) -> str:
    """Navigate to a URL using Chromium and extract page title, text, and top links."""
    try:
        from playwright.async_api import async_playwright
    except ImportError:
        return "Error: playwright is not installed. Run `pip install playwright && playwright install chromium`."

    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=headless)
            page = await browser.new_page()
            await page.goto(url, timeout=timeout_ms, wait_until="domcontentloaded")
            title = await page.title()
            text = await page.inner_text("body")
            links = await page.eval_on_selector_all(
                "a[href]",
                "els => els.slice(0, 15).map(e => `${(e.innerText || '').trim()} -> ${e.href}`)",
            )
            await browser.close()

        clean_text = "\n".join(line.strip() for line in text.splitlines() if line.strip())
        if len(clean_text) > max_chars:
            clean_text = clean_text[:max_chars] + "\n... (truncated)"

        links_block = "\n".join(links) if links else "(no links found)"
        return f"Title: {title}\nURL: {url}\n\n--- Page Text ---\n{clean_text}\n\n--- Top Links ---\n{links_block}"
    except Exception as exc:
        return f"Browser error visiting '{url}': {exc}"


async def web_fill_and_submit(
    url: str,
    fields: Dict[str, str],
    submit_selector: Optional[str] = None,
    headless: bool = False,
    timeout_ms: int = 30000,
) -> str:
    """Open a webpage, fill form inputs by CSS selector, and optionally click submit."""
    try:
        from playwright.async_api import async_playwright
    except ImportError:
        return "Error: playwright is not installed."

    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=headless)
            page = await browser.new_page()
            await page.goto(url, timeout=timeout_ms, wait_until="domcontentloaded")
            for selector, value in fields.items():
                await page.fill(selector, value, timeout=timeout_ms)
            if submit_selector:
                await page.click(submit_selector, timeout=timeout_ms)
                await page.wait_for_load_state("domcontentloaded", timeout=timeout_ms)
            final_url = page.url
            title = await page.title()
            await browser.close()
        return f"Form action completed on '{title}' (final URL: {final_url})."
    except Exception as exc:
        return f"Browser form error on '{url}': {exc}"


async def web_screenshot(
    url: str,
    save_path: str = "screenshots/webpage.png",
    full_page: bool = True,
    timeout_ms: int = 30000,
) -> str:
    """Capture a screenshot of a web page."""
    try:
        from playwright.async_api import async_playwright
    except ImportError:
        return "Error: playwright is not installed."

    out = Path(save_path).expanduser().resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True)
            page = await browser.new_page()
            await page.goto(url, timeout=timeout_ms, wait_until="networkidle")
            await page.screenshot(path=str(out), full_page=full_page)
            await browser.close()
        return f"Saved webpage screenshot of '{url}' to '{out}'."
    except Exception as exc:
        return f"Error capturing webpage screenshot for '{url}': {exc}"
