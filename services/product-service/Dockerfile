FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home appuser
COPY --chown=appuser:appuser app.py .
USER appuser
EXPOSE 5002
HEALTHCHECK --interval=15s --timeout=3s --retries=3 CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:5002/health', timeout=2)"
CMD ["gunicorn", "--bind", "0.0.0.0:5002", "app:app"]
