# TaskBridge gateway: stdlib only. Nodes run on the harness hosts, not here.
FROM docker.io/library/python:3.12-slim
WORKDIR /app
COPY taskbridge/__init__.py taskbridge/__main__.py taskbridge/gateway.py taskbridge/usage.py taskbridge/
RUN useradd --system --uid 10001 taskbridge && mkdir /data && chown taskbridge /data
USER taskbridge
VOLUME /data
EXPOSE 8787
ENV TASKBRIDGE_HOST=0.0.0.0 TASKBRIDGE_PORT=8787 TASKBRIDGE_DB=/data/taskbridge.sqlite3
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8787/healthz')"
CMD ["python", "-m", "taskbridge", "gateway"]
