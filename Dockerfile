# speedtest
FROM python:3.12-alpine
WORKDIR /app
COPY app.py .
RUN adduser -D app
USER app
ENV PORT=8080
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8080/health || exit 1
CMD ["python3", "app.py"]










