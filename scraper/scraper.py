"""
scraper.py — Scraping Google Maps pakai Playwright
Ambil data: nama tempat, alamat, rating, 10 ulasan terbaru
Simpan ke folder /data sebagai file .txt per tempat
"""

import asyncio
import json
import os
import random
import re
from datetime import datetime
from playwright.async_api import async_playwright

# Setup path dinamis
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, 'data')
TARGET_FILE = os.path.join(DATA_DIR, 'target_places.json')
LOG_FILE = os.path.join(DATA_DIR, 'scraper_log.txt')

def log_message(message: str):
    """Tulis log ke console dan ke file scraper_log.txt"""
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    log_line = f"[{timestamp}] {message}"
    print(log_line)
    with open(LOG_FILE, 'a', encoding='utf-8') as f:
        f.write(log_line + '\n')

def sanitize_filename(name: str) -> str:
    """Ubah nama tempat menjadi nama file yang aman"""
    return re.sub(r'[^\w\s]', '', name).replace(' ', '_').lower()

async def scrape_place(page, place_name: str, area: str) -> dict | None:
    """
    Scraping satu tempat dari Google Maps.
    Return dict berisi nama, alamat, rating, dan list ulasan.
    Return None jika gagal.
    """
    try:
        search_query = f"{place_name} {area}"
        search_url = f"https://www.google.com/maps/search/{search_query.replace(' ', '+')}"
        
        await page.goto(search_url, wait_until="networkidle", timeout=30000)
        await asyncio.sleep(random.uniform(2, 5))  # Delay acak biar tidak diblock

        # Klik hasil pertama kalau ada panel list
        first_result = page.locator('[data-result-index="1"]').first
        if await first_result.count() > 0:
            await first_result.click()
            await asyncio.sleep(random.uniform(2, 4))

        # Ambil nama tempat
        nama = await page.locator('h1.DUwDvf').first.inner_text() if await page.locator('h1.DUwDvf').count() > 0 else place_name
        
        # Ambil alamat
        alamat_el = page.locator('button[data-item-id="address"]')
        alamat = await alamat_el.first.get_attribute('aria-label') if await alamat_el.count() > 0 else area
        alamat = alamat.replace('Address: ', '') if alamat else area

        # Ambil rating
        rating_el = page.locator('div.F7nice span[aria-hidden="true"]')
        rating = await rating_el.first.inner_text() if await rating_el.count() > 0 else "N/A"

        # Klik tab ulasan
        ulasan_list = []
        review_tab = page.locator('button[data-tab-index="1"]')
        if await review_tab.count() > 0:
            await review_tab.click()
            await asyncio.sleep(random.uniform(2, 3))

            # Scroll untuk load lebih banyak ulasan
            review_container = page.locator('div.m6QErb')
            for _ in range(3):
                await review_container.last.evaluate('el => el.scrollTop += 500')
                await asyncio.sleep(1)

            # Expand tombol "Lainnya" di tiap ulasan
            more_buttons = page.locator('button.w8nwRe')
            count = await more_buttons.count()
            for i in range(min(count, 10)):
                try:
                    await more_buttons.nth(i).click()
                    await asyncio.sleep(0.3)
                except Exception:
                    pass

            # Ambil teks ulasan (maksimal 10)
            review_els = page.locator('span.wiI7pd')
            review_count = await review_els.count()
            for i in range(min(review_count, 10)):
                text = await review_els.nth(i).inner_text()
                if text.strip():
                    ulasan_list.append(text.strip())

        return {
            "nama": nama,
            "alamat": alamat,
            "rating": f"{rating}/5",
            "ulasan": ulasan_list
        }

    except Exception as e:
        log_message(f"ERROR saat scraping '{place_name}': {e}")
        return None


async def run_scraper() -> tuple[int, int]:
    """
    Fungsi utama: load target_places.json, loop scraping tiap tempat,
    simpan ke /data/*.txt.
    Return (jumlah berhasil, jumlah gagal).
    """
    # Baca daftar target tempat
    if not os.path.exists(TARGET_FILE):
        log_message("ERROR: target_places.json tidak ditemukan!")
        return 0, 0

    with open(TARGET_FILE, 'r', encoding='utf-8') as f:
        targets = json.load(f)

    log_message(f"Memulai scraping {len(targets)} tempat...")
    berhasil = 0
    gagal = 0

    async with async_playwright() as p:
        # Jalankan browser headless (tidak ada jendela browser)
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        )
        page = await context.new_page()
        # Blokir resource yang tidak perlu agar lebih cepat
        await page.route("**/*.{png,jpg,jpeg,gif,svg,font,woff,woff2}", lambda route: route.abort())

        for target in targets:
            place_name = target.get("name", "")
            area = target.get("area", "Jakarta")

            log_message(f"Scraping: {place_name} ({area})...")
            result = await scrape_place(page, place_name, area)

            if result and result["ulasan"]:
                # Format output
                ulasan_text = " | ".join(result["ulasan"])
                content = (
                    f"Nama: {result['nama']} | "
                    f"Alamat: {result['alamat']} | "
                    f"Rating: {result['rating']} | "
                    f"Ulasan: {ulasan_text}"
                )
                filename = os.path.join(DATA_DIR, f"{sanitize_filename(place_name)}.txt")
                with open(filename, 'w', encoding='utf-8') as f:
                    f.write(content)
                log_message(f"  ✓ Tersimpan: {filename} ({len(result['ulasan'])} ulasan)")
                berhasil += 1
            else:
                log_message(f"  ✗ Gagal atau tidak ada ulasan: {place_name}")
                gagal += 1

            # Jeda acak 2-5 detik antar tempat
            await asyncio.sleep(random.uniform(2, 5))

        await browser.close()

    return berhasil, gagal


if __name__ == "__main__":
    start = datetime.now()
    sukses, gagal = asyncio.run(run_scraper())
    durasi = (datetime.now() - start).total_seconds()
    log_message(f"STATUS: SELESAI | Places scraped: {sukses} | Gagal: {gagal} | Duration: {durasi:.1f}s")
