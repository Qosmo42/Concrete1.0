# Dockerfile untuk Python scraper + RAG API + scheduler
FROM python:3.11-slim

WORKDIR /app

# Install system dependencies untuk Playwright Chromium
RUN apt-get update && apt-get install -y \
    wget curl gnupg \
    libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 \
    libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 \
    libxfixes3 libxrandr2 libgbm1 libasound2 \
    && rm -rf /var/lib/apt/lists/*

# Install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Install Playwright browser (Chromium headless)
RUN playwright install chromium --with-deps

# Copy source code (hanya folder scraper)
COPY scraper/ ./scraper/

# Expose port FastAPI RAG engine
EXPOSE 8001

# Default: jalankan scheduler (scraping + re-embed otomatis)
# Override saat development dengan: docker compose run scraper python scraper/rag_api.py
CMD ["python", "scraper/scheduler.py"]
