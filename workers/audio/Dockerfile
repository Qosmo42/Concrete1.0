FROM python:3.12-slim
WORKDIR /worker
COPY fit.py main.py ./
USER nobody
ENTRYPOINT ["python", "main.py"]
