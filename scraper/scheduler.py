"""
scheduler.py — Menjalankan scraper.py otomatis setiap N hari
Setelah scraping selesai, langsung jalankan pipeline.py (re-embedding)
Log setiap run ke /data/scraper_log.txt
"""

import asyncio
import os
import sys
from datetime import datetime
from apscheduler.schedulers.blocking import BlockingScheduler
from dotenv import load_dotenv

# Tambah path root agar import lokal bisa berjalan
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.append(BASE_DIR)
ENV_PATH = os.path.join(BASE_DIR, '.env')
DATA_DIR = os.path.join(BASE_DIR, 'data')
LOG_FILE = os.path.join(DATA_DIR, 'scraper_log.txt')

load_dotenv(dotenv_path=ENV_PATH)

# Interval scraping dalam hari (default 3 hari)
INTERVAL_DAYS = int(os.getenv("SCRAPE_INTERVAL_DAYS", "3"))

def log_message(message: str):
    """Tulis log ke console dan file scraper_log.txt"""
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    log_line = f"[{timestamp}] {message}"
    print(log_line)
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(LOG_FILE, 'a', encoding='utf-8') as f:
        f.write(log_line + '\n')

def run_full_pipeline():
    """
    Job utama yang dijalankan oleh scheduler.
    Urutan: scraper → pipeline (re-embedding ke ChromaDB)
    """
    log_message("=" * 60)
    log_message("STATUS: MULAI | Menjalankan job scraping terjadwal...")
    start_time = datetime.now()

    # --- Langkah 1: Jalankan Scraper ---
    try:
        from scraper.scraper import run_scraper
        sukses, gagal = asyncio.run(run_scraper())
        log_message(f"STATUS: SCRAPING SELESAI | Places scraped: {sukses} | Gagal: {gagal}")
    except Exception as e:
        log_message(f"STATUS: ERROR SCRAPER | Detail: {e}")
        sukses = 0

    # --- Langkah 2: Re-embed data baru ke ChromaDB (pipeline) ---
    if sukses > 0:
        try:
            log_message("Memulai re-embedding data baru ke ChromaDB...")
            from scraper.pipeline import main as run_pipeline
            run_pipeline()
            log_message("STATUS: PIPELINE SELESAI | ChromaDB berhasil diperbarui.")
        except Exception as e:
            log_message(f"STATUS: ERROR PIPELINE | Detail: {e}")
    else:
        log_message("Tidak ada data baru, pipeline di-skip.")

    # --- Tulis ringkasan akhir ---
    durasi = (datetime.now() - start_time).total_seconds()
    log_message(
        f"STATUS: SELESAI | Places scraped: {sukses} | Duration: {durasi:.1f}s"
    )
    log_message("=" * 60)


if __name__ == "__main__":
    log_message("Program diaktifkan. Menjalankan proses scraping satu kali...")
    run_full_pipeline()
    log_message("Proses scraping selesai. Program berhenti.")
