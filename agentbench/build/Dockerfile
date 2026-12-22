FROM python:3.12-slim-bookworm
RUN apt-get update -qq && apt-get install -y --no-install-recommends git ripgrep procps patch >/dev/null && rm -rf /var/lib/apt/lists/*
RUN useradd -u 12000 -m runner
