FROM node:20-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-pip \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install Node deps as a separate layer for cache
COPY ts/package.json ts/
RUN npm --prefix ts install

# Copy everything else
COPY ts/       ts/
COPY python/   python/
COPY fixtures/ fixtures/

# Install Python package (editable)
RUN pip3 install --break-system-packages -e python/

CMD ["sh", "-c", "cd /app/ts && npm test && python3 /app/python/test/test_merge.py"]
