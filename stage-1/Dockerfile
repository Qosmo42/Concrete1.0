FROM python:3.12-slim
WORKDIR /app
COPY server.py storage.py domain.py planner.py ./
ENV PORT=8000 EXPOSURE_DB=/data/exposure.sqlite3 PYTHONDONTWRITEBYTECODE=1
EXPOSE 8000
CMD ["python", "server.py"]
