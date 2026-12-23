FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# 依赖：PyMuPDF(PDF 文本)、python-docx(DOCX 文本)、pdfminer.six(PDF 兜底)
RUN python3 -m pip install \
        PyMuPDF==1.24.14 \
        python-docx==1.1.2 \
        pdfminer.six==20231228

COPY mailbox_server.py /app/mailbox_server.py

EXPOSE 8190

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD python3 -c "import os,sys,urllib.request; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:%s/health' % os.environ.get('PORT','8190'), timeout=4).status == 200 else 1)"

CMD ["python3", "/app/mailbox_server.py"]
